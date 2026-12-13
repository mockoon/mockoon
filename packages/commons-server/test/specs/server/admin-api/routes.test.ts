import {
  BuildEnvironment,
  BuildFolder,
  BuildHTTPRoute,
  BuildRouteResponse,
  BuildWebSocketRoute,
  ResponseMode
} from '@mockoon/commons';
import { deepStrictEqual, strictEqual } from 'node:assert';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import { MockoonServer } from '../../../../src';
import { adminFetch, testAdminApiToken } from '../../../libs/utils';

describe('Admin API: routes', () => {
  const environment = BuildEnvironment({
    hasDefaultRoute: false,
    hasContentTypeHeader: false,
    hasCorsHeaders: false,
    port: 3010
  });
  environment.hostname = '127.0.0.1';
  const server = new MockoonServer(environment, {
    adminApiAuthToken: testAdminApiToken
  });
  const url = `http://127.0.0.1:${environment.port}`;
  const routes = '/mockoon-admin/routes';
  const write = (path: string, method: string, body: unknown) =>
    adminFetch(url, path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

  before(async () => {
    await new Promise<void>((resolve, reject) => {
      server.on('started', () => resolve());
      server.on('error', reject);
      server.start();
    });
  });

  beforeEach(() => server.updateEnvironment(environment));

  after(() => server.stop());

  it('creates, reads, replaces and removes a route without restarting', async () => {
    const route = BuildHTTPRoute(true, { endpoint: 'hello', body: 'first' });
    const path = `${routes}/${route.uuid}`;
    const created = await write(routes, 'POST', route);
    strictEqual(created.status, 201);
    deepStrictEqual(await created.json(), route);
    deepStrictEqual(await (await adminFetch(url, routes)).json(), [route]);
    deepStrictEqual(await (await adminFetch(url, path)).json(), route);
    strictEqual(await (await fetch(`${url}/hello`)).text(), 'first');

    const replacement = { ...route, endpoint: 'updated', method: 'post' };
    strictEqual((await write(path, 'PUT', replacement)).status, 200);
    strictEqual((await fetch(`${url}/hello`)).status, 404);
    strictEqual(
      (await fetch(`${url}/updated`, { method: 'POST' })).status,
      200
    );

    strictEqual(
      (await adminFetch(url, path, { method: 'DELETE' })).status,
      204
    );
    strictEqual(
      (await fetch(`${url}/updated`, { method: 'POST' })).status,
      404
    );
    strictEqual((await adminFetch(url, path)).status, 404);
    strictEqual((await write(path, 'PUT', replacement)).status, 404);
    strictEqual(
      (await adminFetch(url, path, { method: 'DELETE' })).status,
      404
    );
  });

  it('assigns a UUID on creation and preserves it on replacement', async () => {
    const route = { ...BuildHTTPRoute(), uuid: undefined };
    const created = await write(routes, 'POST', route);
    strictEqual(created.status, 201);
    const { uuid } = await created.json();
    strictEqual(typeof uuid, 'string');

    const updated = await write(`${routes}/${uuid}`, 'PUT', route);
    strictEqual(updated.status, 200);
    strictEqual((await updated.json()).uuid, uuid);
  });

  it('rejects invalid edits and duplicate IDs without changing the live route', async () => {
    const route = BuildHTTPRoute(true, { endpoint: 'stable', body: 'kept' });
    const path = `${routes}/${route.uuid}`;
    strictEqual((await write(routes, 'POST', {})).status, 400);
    strictEqual((await write(routes, 'POST', route)).status, 201);
    strictEqual((await write(routes, 'POST', route)).status, 409);
    for (const change of [
      { method: 'invalid' },
      { endpoint: 'invalid/:' },
      { uuid: BuildHTTPRoute().uuid },
      { responses: [] }
    ]) {
      strictEqual(
        (await write(path, 'PUT', { ...route, ...change })).status,
        400
      );
    }
    strictEqual(await (await fetch(`${url}/stable`)).text(), 'kept');
  });

  it('rejects fractional status codes before creating or replacing a route', async () => {
    const route = BuildHTTPRoute();
    const invalid = {
      ...route,
      responses: [
        ...route.responses,
        { ...BuildRouteResponse(), statusCode: 200.5 }
      ]
    };
    strictEqual((await write(routes, 'POST', invalid)).status, 400);
    strictEqual((await write(routes, 'POST', route)).status, 201);

    const path = `${routes}/${route.uuid}`;
    strictEqual((await write(path, 'PUT', invalid)).status, 400);
    deepStrictEqual(await (await adminFetch(url, path)).json(), route);
  });

  it('adds and removes WebSocket routes with only a request listener', async () => {
    const listener = new MockoonServer(environment, {
      adminApiAuthToken: testAdminApiToken
    });
    const httpServer = createServer(listener.createRequestListener());
    httpServer.listen(0, '127.0.0.1');
    await once(httpServer, 'listening');

    try {
      const base = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
      const route = BuildWebSocketRoute();
      const created = await adminFetch(base, routes, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(route)
      });
      strictEqual(created.status, 201);
      deepStrictEqual(await (await adminFetch(base, routes)).json(), [route]);

      const removed = await adminFetch(base, `${routes}/${route.uuid}`, {
        method: 'DELETE'
      });
      strictEqual(removed.status, 204);
      deepStrictEqual(await (await adminFetch(base, routes)).json(), []);
    } finally {
      httpServer.close();
    }
  });

  it('uses the latest environment and clears the sequence when a route is removed', async () => {
    const route = BuildHTTPRoute(true, { endpoint: 'sequence', body: 'first' });
    route.responseMode = ResponseMode.SEQUENTIAL;
    route.responses.push({ ...BuildRouteResponse(), body: 'second' });
    const folder = {
      ...BuildFolder(),
      name: 'Nested',
      children: [{ type: 'route' as const, uuid: route.uuid }]
    };
    server.updateEnvironment({
      ...environment,
      routes: [route],
      folders: [folder],
      rootChildren: [{ type: 'folder', uuid: folder.uuid }]
    });
    deepStrictEqual(await (await adminFetch(url, routes)).json(), [route]);
    strictEqual(await (await fetch(`${url}/sequence`)).text(), 'first');
    const removed = await adminFetch(url, `${routes}/${route.uuid}`, {
      method: 'DELETE'
    });
    strictEqual(removed.status, 204);
    strictEqual((await write(routes, 'POST', route)).status, 201);
    strictEqual(await (await fetch(`${url}/sequence`)).text(), 'first');
  });

  it('requires admin authorization', async () => {
    strictEqual((await fetch(url + routes)).status, 401);
    strictEqual((await fetch(url + routes, { method: 'POST' })).status, 401);
  });
});
