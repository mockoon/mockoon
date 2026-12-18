import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildHar,
  getHarFilename,
  getHarLocalOrigin
} from '../../src/renderer/app/libs/har.lib';
import type { EnvironmentLog } from '../../src/renderer/app/models/environment-logs.model';

const log: EnvironmentLog = {
  uuid: 'example-log',
  origin: 'local',
  routeUUID: 'example-route',
  route: '/endpoint',
  protocol: 'http',
  url: '/endpoint',
  method: 'post',
  timestampMs: 1,
  proxied: true,
  request: {
    params: [],
    query:
      'token=fake-secret&token=another-value&filter%5Bstate%5D=open&q=%2520',
    body: 'fake-secret',
    isInvalidJson: false,
    headers: [
      { key: 'Authorization', value: 'Bearer fake-secret' },
      { key: 'Accept', value: 'text/plain' },
      { key: 'X-API-Key', value: 'fake-secret' },
      { key: 'X-Request-ID', value: 'example-request' },
      {
        key: 'Referer',
        value:
          'https://example-user:fake-secret@example.test/?token=fake-secret'
      }
    ],
    queryParams: [
      { name: 'token.0', value: 'fake-secret' },
      { name: 'token.1', value: 'another-value' },
      { name: 'filter.state', value: 'open' },
      { name: 'q', value: '%20' }
    ],
    bodyUnformatted: 'fake-secret'
  },
  response: {
    status: 302,
    statusMessage: 'Found',
    isInvalidJson: false,
    headers: [
      { key: 'Content-Type', value: 'text/plain; charset=utf-8' },
      { key: 'Set-Cookie', value: 'session=fake-secret' },
      { key: 'lOcAtIoN', value: '/next?code=fake-secret#fake-secret' }
    ],
    body: 'caf\u00e9',
    binaryBody: false
  }
};

const baseUrl = () => 'https://example.test/mocks';

test('names single exports from the method and path only', () => {
  assert.equal(
    getHarFilename({
      method: 'GET',
      url: 'https://user:fake-secret@example.test/api/orders/42?token=fake-secret#details'
    }),
    'get-api-orders-42.har'
  );
  assert.equal(
    getHarFilename({ method: 'POST', url: 'https://example.test/' }),
    'post-root.har'
  );
  assert.match(
    getHarFilename({
      method: 'GET',
      url: `https://example.test/api:orders/${'x'.repeat(200)}`
    }),
    /^get-api-orders-x{1,80}\.har$/
  );
});

test('redacts known sensitive headers and omits bodies and request queries by default', () => {
  const har = buildHar([log], baseUrl, '1');
  const [entry] = har.log.entries;
  assert.ok(entry);
  assert.equal(har.log.version, '1.2');
  assert.equal(entry.request.url, 'https://example.test/mocks/endpoint');
  assert.deepEqual(entry.request.headers, [
    { name: 'Authorization', value: 'Bearer [REDACTED]' },
    { name: 'Accept', value: 'text/plain' },
    { name: 'X-API-Key', value: '[REDACTED]' },
    { name: 'X-Request-ID', value: 'example-request' },
    { name: 'Referer', value: 'https://example.test/' }
  ]);
  assert.deepEqual(entry.response.headers, [
    { name: 'Content-Type', value: 'text/plain; charset=utf-8' },
    { name: 'Set-Cookie', value: '[REDACTED]' },
    { name: 'lOcAtIoN', value: '/next' }
  ]);
  assert.equal(entry.response.content.mimeType, 'text/plain');
  assert.equal(entry.response.content.text, undefined);
  assert.equal(entry.response.redirectURL, '');
  assert.doesNotMatch(JSON.stringify(har), /fake-secret|another-value/);
});

test('includes captured request bodies and repeated query values on opt-in', () => {
  const [entry] = buildHar([log], baseUrl, '1', true).log.entries;
  assert.ok(entry);
  assert.equal(entry.request.postData?.text, 'fake-secret');
  assert.deepEqual(
    entry.request.headers,
    log.request.headers.map(({ key, value }) => ({ name: key, value }))
  );
  assert.deepEqual(
    entry.response.headers,
    log.response.headers.map(({ key, value }) => ({ name: key, value }))
  );
  assert.equal(new URL(entry.request.url).search, `?${log.request.query}`);
  assert.deepEqual(entry.request.queryString, [
    { name: 'token', value: 'fake-secret' },
    { name: 'token', value: 'another-value' },
    { name: 'filter[state]', value: 'open' },
    { name: 'q', value: '%20' }
  ]);
  assert.equal(
    entry.response.redirectURL,
    '/next?code=fake-secret#fake-secret'
  );
  assert.equal(entry.response.content.size, 5);
  assert.equal(entry.response.bodySize, -1);
});

test('removes credentials from scheme-relative URL headers by default', () => {
  const redirect =
    '/\t\r\n/example-user:fake-secret@example.test/next?code=fake-secret';
  const redirectLog: EnvironmentLog = {
    ...log,
    response: {
      ...log.response,
      headers: [{ key: 'Location', value: redirect }]
    }
  };
  const [entry] = buildHar([redirectLog], baseUrl, '1').log.entries;
  assert.deepEqual(entry.response.headers, [
    { name: 'Location', value: '//example.test/next' }
  ]);
  const [sensitiveEntry] = buildHar([redirectLog], baseUrl, '1', true).log
    .entries;
  assert.equal(sensitiveEntry.response.redirectURL, redirect);
});

test('exports IPv6 local logs and skips cloud routes without a deployment URL', () => {
  const localUrl = getHarLocalOrigin('::1', 3000, true);
  assert.equal(getHarLocalOrigin('[::1]', 3000, true), localUrl);
  const har = buildHar(
    [log, { ...log, origin: 'cloud' }],
    (entry) => (entry.origin === 'local' ? localUrl : undefined),
    '1'
  );
  assert.deepEqual(
    har.log.entries.map((entry) => entry.request.url),
    ['https://[::1]:3000/endpoint']
  );
});

test('handles callbacks and skips malformed or non-HTTP entries', () => {
  const callback: EnvironmentLog = {
    ...log,
    type: 'callback',
    url: 'https://user:fake-secret@example.test/callback?id=1#fragment',
    response: { ...log.response, binaryBody: true }
  };
  const har = buildHar(
    [
      callback,
      { ...callback, url: 'invalid' },
      { ...log, timestampMs: NaN },
      { ...log, protocol: 'ws' }
    ],
    (entry) => (entry.type === 'callback' ? undefined : baseUrl()),
    '1',
    true
  );
  assert.equal(har.log.entries.length, 1);
  assert.equal(
    har.log.entries[0].request.url,
    'https://example.test/callback?id=1'
  );
  assert.equal(har.log.entries[0].response.content.text, undefined);
});
