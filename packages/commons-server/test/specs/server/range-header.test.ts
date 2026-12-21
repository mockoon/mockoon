import { Environment } from '@mockoon/commons';
import { strictEqual } from 'node:assert';
import { existsSync, readdirSync, ReadStream } from 'node:fs';
import { resolve as pathResolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { MockoonServer } from '../../../src';
import { getEnvironment } from '../../libs/environment';

describe('Range headers', () => {
  let environment: Environment;
  let server: MockoonServer;

  before(async () => {
    environment = await getEnvironment('test');
    environment.port = 3010;

    server = new MockoonServer(environment, {
      environmentDirectory: pathResolve('./test/data/environments/')
    });

    await new Promise((resolve, reject) => {
      server.on('started', () => {
        resolve(true);
      });

      server.on('error', (error) => {
        reject(error);
      });

      server.start();
    });
  });

  after(() => {
    server.stop();
  });

  it('should return 400 when Range header is malformed', async () => {
    const response = await fetch('http://localhost:3010/file', {
      headers: {
        Range: 'bytes0-5'
      }
    });
    const body = await response.text();

    strictEqual(response.status, 400);
    strictEqual(body, 'Malformed range header');
  });

  it('should return 416 when Range header is unsatisfiable', async () => {
    const response = await fetch('http://localhost:3010/file', {
      headers: {
        Range: 'bytes=5000-5005'
      }
    });
    const body = await response.text();

    strictEqual(response.status, 416);
    strictEqual(body, 'Requested range not satisfiable');
  });

  it('should handle correct range headers', async () => {
    const response = await fetch('http://localhost:3010/file', {
      headers: {
        Range: 'bytes=0-5'
      }
    });
    const body = await response.text();

    // 206 Partial Content
    strictEqual(response.status, 206);
    // assuming the server should respond with the first 5 bytes of a 1234-byte file
    strictEqual(response.headers.get('Content-Range'), 'bytes 0-5/144');
    strictEqual(response.headers.get('Accept-Ranges'), 'bytes');
    strictEqual(response.headers.get('Content-Length'), '6');

    strictEqual(body, 'abcdef');
  });

  it('should create at most one ReadStream and destroy all streams without leaking file descriptors', async (t) => {
    const constructSpy = t.mock.method(ReadStream.prototype, '_construct');
    const destroySpy = t.mock.method(ReadStream.prototype, '_destroy');

    // Warm up keep-alive/socket state and wait for warmup stream cleanup before taking baseline
    const warmup = await fetch('http://localhost:3010/file');
    await warmup.text();
    strictEqual(warmup.status, 200);

    for (let attempt = 0; attempt < 20; attempt++) {
      if (destroySpy.mock.callCount() >= constructSpy.mock.callCount()) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    constructSpy.mock.resetCalls();
    destroySpy.mock.resetCalls();

    const fdDir = '/proc/self/fd';
    const baselineFds = existsSync(fdDir) ? readdirSync(fdDir).length : null;

    for (let i = 0; i < 5; i++) {
      const okRes = await fetch('http://localhost:3010/file');
      await okRes.text();
      strictEqual(okRes.status, 200);

      const rangeRes = await fetch('http://localhost:3010/file', {
        headers: { Range: 'bytes=0-5' }
      });
      await rangeRes.text();
      strictEqual(rangeRes.status, 206);

      const unsatisfiableRes = await fetch('http://localhost:3010/file', {
        headers: { Range: 'bytes=5000-5005' }
      });
      await unsatisfiableRes.text();
      strictEqual(unsatisfiableRes.status, 416);

      const malformedRes = await fetch('http://localhost:3010/file', {
        headers: { Range: 'bytes0-5' }
      });
      await malformedRes.text();
      strictEqual(malformedRes.status, 400);
    }

    // Wait briefly for stream close/_destroy callbacks after responses finish
    for (let attempt = 0; attempt < 20; attempt++) {
      if (destroySpy.mock.callCount() >= constructSpy.mock.callCount()) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    // 5 full (200) + 5 partial (206) = 10 streams; 416 and 400 open 0 streams
    strictEqual(constructSpy.mock.callCount(), 10);
    strictEqual(destroySpy.mock.callCount(), 10);

    if (baselineFds !== null) {
      strictEqual(readdirSync(fdDir).length, baselineFds);
    }
  });
});
