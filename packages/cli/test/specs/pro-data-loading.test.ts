import { doesNotMatch, equal, match } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { spawnCli } from '../libs/helpers';

describe('Pro data loading', () => {
  const token = 'example-test-token';
  const id = 'b7c42d90-6e81-4f3a-9c54-21f8a03e7d12';
  const definition = readFileSync(
    join(__dirname, '../data/mocks/cloud-api.json')
  );
  let proUrl: string;
  let receivedAuthorization: string | undefined;
  let status = 200;
  let redirectTargetRequests = 0;
  const server = createServer((req, res) => {
    receivedAuthorization = req.headers.authorization;
    if (req.url === '/redirect-target') {
      redirectTargetRequests++;
    }
    if (status === 302 && req.url === `/api/v1/environments/${id}`) {
      res.setHeader('Location', '/redirect-target');
    }
    res.writeHead(req.url === `/api/v1/environments/${id}` ? status : 404);
    res.end(status === 200 ? definition : undefined);
  });

  before(async () => {
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve)
    );
    const address = server.address();
    if (typeof address !== 'object' || !address) {
      throw new Error('No test listener');
    }
    proUrl = `http://127.0.0.1:${address.port}`;
  });

  after(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const start = (envToken: string, ...flags: string[]) =>
    spawnCli(
      [
        'start',
        '--data',
        `${proUrl}/api/v1/environments/${id}`,
        '--port',
        '0',
        '-X',
        ...flags
      ],
      {
        ...process.env,
        MOCKOON_PRO_TOKEN: envToken
      }
    );

  it('starts from the Pro API using an environment-only credential', async () => {
    const { instance, output } = await start(token);
    instance.kill();
    const { stdout, stderr } = await output;
    equal(receivedAuthorization, `Bearer ${token}`);
    match(stdout, /Server started/);
    doesNotMatch(stdout + stderr, /example-test-token/);
  });

  it('uses --token in preference to the environment variable', async () => {
    const { instance, output } = await start('unused-token', '--token', token);
    instance.kill();
    const { stdout, stderr } = await output;
    equal(receivedAuthorization, `Bearer ${token}`);
    match(stdout, /Server started/);
    doesNotMatch(stdout + stderr, /example-test-token|unused-token/);
  });

  it('loads a public URL without an Authorization header', async () => {
    const { instance, output } = await start('');
    instance.kill();
    match((await output).stdout, /Server started/);
    equal(receivedAuthorization, undefined);
  });

  it('reports authentication failure when a protected URL needs a token', async () => {
    status = 401;
    const { output } = await start('');
    match((await output).stderr, /Authentication failed \(401\)/);
    equal(receivedAuthorization, undefined);
  });

  it('reports authentication failure without suggesting start-only flags in validate', async () => {
    status = 401;
    const { output } = await spawnCli([
      'validate',
      '--data',
      `${proUrl}/api/v1/environments/${id}`
    ]);
    const { stderr } = await output;
    match(stderr, /Authentication failed \(401\)/);
    doesNotMatch(stderr, /--token|MOCKOON_PRO_TOKEN/);
  });

  for (const [code, message] of [
    [401, /Authentication failed/],
    [403, /Access denied/],
    [404, /Data not found/]
  ] as const) {
    it(`reports HTTP ${code} without revealing the token`, async () => {
      status = code;
      const { output } = await start(token);
      const { stdout, stderr } = await output;
      match(stderr, message);
      doesNotMatch(stdout + stderr, /example-test-token/);
    });
  }

  it('rejects legacy Cloud URLs', async () => {
    const { output } = await spawnCli(['start', '--data', `cloud://${id}`]);
    match((await output).stderr, /Cloud URLs are no longer supported/);
  });

  it('rejects a token on non-loopback HTTP URLs', async () => {
    const { output } = await spawnCli(
      ['start', '--data', 'http://pro.example.invalid/environment.json'],
      { ...process.env, MOCKOON_PRO_TOKEN: token }
    );
    match(
      (await output).stderr,
      /A token requires an HTTPS data URL or a loopback HTTP URL/
    );
  });

  it('does not follow redirects when a token is supplied', async () => {
    status = 302;
    redirectTargetRequests = 0;
    const { output } = await start(token);
    match(
      (await output).stderr,
      /Authenticated data requests do not follow redirects/
    );
    equal(redirectTargetRequests, 0);
  });

  it('does not echo a malformed token in a fetch error', async () => {
    const { output } = await start('example-test-token\ninvalid');
    const { stdout, stderr } = await output;
    match(stderr, /Could not fetch the data URL with the provided token/);
    doesNotMatch(stdout + stderr, /example-test-token/);
  });
});
