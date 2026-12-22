import {
  BodyTypes,
  Environment,
  Methods,
  RouteType,
  ServerErrorCodes
} from '@mockoon/commons';
import { equal, ok, throws } from 'node:assert';
import {
  mkdirSync,
  mkdtempSync,
  ReadStream,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { get as httpGet } from 'node:http';
import { tmpdir } from 'node:os';
import {
  join,
  join as pathJoin,
  parse as pathParse,
  resolve as pathResolve
} from 'node:path';
import { after, before, describe, it } from 'node:test';
import { WebSocket } from 'ws';
import { MockoonServer } from '../../../src';
import { ServerRequest } from '../../../src/libs/requests';

describe('Server file serving', () => {
  const environment: Environment = {
    uuid: 'c6199444-5116-490a-99a2-074876253a4a',
    lastMigration: 32,
    name: 'Test env',
    port: 3010,
    hostname: '',
    endpointPrefix: '',
    latency: 0,
    routes: [
      {
        uuid: '85e236c4-decc-467c-b288-d243181a250f',
        documentation: 'doc',
        method: 'get',
        endpoint: 'test',
        responses: [
          {
            uuid: 'cd4eb020-310f-4bca-adda-98410cf65a62',
            rules: [],
            rulesOperator: 'OR',
            statusCode: 200,
            label: 'Route',
            headers: [],
            latency: 0,
            filePath: 'test.data',
            sendFileAsBody: false,
            disableTemplating: false,
            fallbackTo404: false,
            body: '',
            default: true,
            databucketID: '',
            bodyType: BodyTypes.FILE,
            crudKey: 'id',
            callbacks: []
          }
        ],
        responseMode: null,
        type: RouteType.HTTP,
        streamingInterval: 0,
        streamingMode: null
      },
      {
        uuid: '87a9537f-f3df-41df-a974-bf1ce697c88a',
        documentation: 'doc',
        method: 'get',
        endpoint: 'test2',
        responses: [
          {
            uuid: 'e101b4da-46b2-4b0a-8159-f90e64599e9b',
            rules: [],
            rulesOperator: 'OR',
            statusCode: 200,
            label: 'Route',
            headers: [],
            latency: 0,
            filePath: 'おはよう.data',
            sendFileAsBody: false,
            disableTemplating: false,
            fallbackTo404: false,
            body: '',
            default: true,
            databucketID: '',
            bodyType: BodyTypes.FILE,
            crudKey: 'id',
            callbacks: []
          }
        ],
        responseMode: null,
        type: RouteType.HTTP,
        streamingInterval: 0,
        streamingMode: null
      }
    ],
    proxyMode: false,
    proxyRemovePrefix: false,
    proxyHost: '',
    proxyReqHeaders: [],
    proxyResHeaders: [],
    cors: false,
    headers: [
      {
        key: 'Content-Type',
        value: 'application/json'
      }
    ],
    tlsOptions: {
      enabled: false,
      type: 'CERT',
      pfxPath: '',
      certPath: '',
      keyPath: '',
      caPath: '',
      passphrase: ''
    },
    data: [],
    folders: [],
    rootChildren: [
      {
        type: 'route',
        uuid: '85e236c4-decc-467c-b288-d243181a250f'
      },
      {
        type: 'route',
        uuid: '87a9537f-f3df-41df-a974-bf1ce697c88a'
      }
    ],
    callbacks: []
  };

  describe('Content-Disposition header', () => {
    let server: MockoonServer;

    before((_context, done) => {
      server = new MockoonServer(environment, {
        environmentDirectory: './test/data/'
      });
      server.on('error', () => {
        // empty
      });
      server.on('started', () => {
        done();
      });

      server.start();
    });

    it('should send the content-disposition header', async () => {
      const res = await fetch('http://localhost:3010/test');

      equal(res.status, 200);
      equal(
        res.headers.get('content-disposition'),
        'attachment; filename="test.data"'
      );
    });

    it('should send the content-disposition header encoded when the file name contains UTF-8 characters', async () => {
      const res = await fetch('http://localhost:3010/test2');

      equal(res.status, 200);
      equal(
        res.headers.get('content-disposition'),
        'attachment; filename="%E3%81%8A%E3%81%AF%E3%82%88%E3%81%86.data"'
      );
    });

    after(() => {
      server.stop();
    });
  });

  describe('Templated file path safety', () => {
    const buildRequest = (query: Record<string, string>): ServerRequest => ({
      body: undefined,
      cookies: {},
      header: () => undefined,
      headers: {},
      get: () => undefined,
      hostname: 'localhost',
      ip: '127.0.0.1',
      method: 'GET',
      originalPath: '/test',
      originalRequest: {},
      params: {},
      query,
      stringBody: ''
    });
    const callGetSafeFilePath = (
      server: MockoonServer,
      filePath: string,
      request?: ServerRequest
    ) =>
      (
        server as unknown as {
          getSafeFilePath: (input: string, req?: ServerRequest) => string;
        }
      ).getSafeFilePath(filePath, request);

    it('should block absolute templated paths escaping to a sibling directory with a shared prefix', () => {
      const server = new MockoonServer(environment, {
        environmentDirectory: pathResolve('./test/data/environments')
      });
      const publicDir = pathResolve('./test/data/public');

      throws(
        () =>
          callGetSafeFilePath(
            server,
            `${publicDir}/{{queryParam 'name'}}`,
            buildRequest({ name: '../public_backup/secret.txt' })
          ),
        /outside of the original static base directory/
      );
    });

    it('should block relative templated paths from escaping a nested static base when the environment directory is root', () => {
      const server = new MockoonServer(environment, {
        environmentDirectory: pathParse(pathResolve('./test/data')).root
      });

      throws(
        () =>
          callGetSafeFilePath(
            server,
            `./static/{{queryParam 'name'}}`,
            buildRequest({ name: '../static_secret.txt' })
          ),
        /outside of the allowed base directory/
      );
    });

    it('should reject templated file paths when the only allowed base directory is the filesystem root', () => {
      const server = new MockoonServer(environment, {
        environmentDirectory: pathParse(pathResolve('./test/data')).root
      });

      throws(
        () =>
          callGetSafeFilePath(
            server,
            `./{{queryParam 'name'}}`,
            buildRequest({ name: 'test.data' })
          ),
        /requires a non-root base directory/
      );
    });

    it('should allow templated relative paths that stay within their static base', () => {
      const server = new MockoonServer(environment, {
        environmentDirectory: pathParse(pathResolve('./test/data')).root
      });

      equal(
        callGetSafeFilePath(
          server,
          `./static/{{queryParam 'name'}}`,
          buildRequest({ name: 'asset.txt' })
        ),
        pathResolve(
          pathParse(pathResolve('./test/data')).root,
          'static/asset.txt'
        )
      );
    });

    it('should allow templated relative paths when the helper is in the middle of the file name', () => {
      const server = new MockoonServer(environment, {
        environmentDirectory: pathResolve('./test/data')
      });

      equal(
        callGetSafeFilePath(
          server,
          `./static/file{{queryParam 'name'}}.json`,
          buildRequest({ name: '1' })
        ),
        pathResolve('./test/data', 'static/file1.json')
      );
    });

    it('should allow an absolute partially templated file path', () => {
      const server = new MockoonServer(environment, {
        environmentDirectory: pathResolve('./test/data')
      });
      const publicDir = pathResolve('./test/data/public');

      equal(
        callGetSafeFilePath(
          server,
          `${publicDir}\\file{{queryParam 'name'}}.json`,
          buildRequest({ name: '1' })
        ),
        pathResolve(publicDir, 'file1.json')
      );
    });

    it('should block templated paths escaping the static base when the helper is in the middle of the file name', () => {
      const server = new MockoonServer(environment, {
        environmentDirectory: pathResolve('./test/data')
      });
      const publicDir = pathResolve('./test/data/public');

      throws(
        () =>
          callGetSafeFilePath(
            server,
            `${publicDir}/file{{queryParam 'name'}}.json`,
            buildRequest({ name: '/../../secret' })
          ),
        /outside of the original static base directory/
      );
    });

    it('should block templated paths escaping the allowed base directory through a symlink', () => {
      const tempRoot = realpathSync(
        mkdtempSync(pathJoin(tmpdir(), 'mockoon-symlink-test-'))
      );
      const baseDir = pathJoin(tempRoot, 'public');
      const outsideDir = pathJoin(tempRoot, 'outside');
      const symlinkDir = pathJoin(baseDir, 'escape');

      try {
        mkdirSync(baseDir, { recursive: true });
        mkdirSync(outsideDir, { recursive: true });
        writeFileSync(pathJoin(baseDir, 'allowed.txt'), 'ok', 'utf-8');
        writeFileSync(pathJoin(baseDir, '..inside.txt'), 'dots', 'utf-8');
        writeFileSync(pathJoin(outsideDir, 'secret.txt'), 'secret', 'utf-8');
        symlinkSync(
          outsideDir,
          symlinkDir,
          process.platform === 'win32' ? 'junction' : 'dir'
        );

        const server = new MockoonServer(environment, {
          environmentDirectory: baseDir
        });

        equal(
          callGetSafeFilePath(
            server,
            `./{{queryParam 'name'}}`,
            buildRequest({ name: 'allowed.txt' })
          ),
          pathResolve(baseDir, 'allowed.txt')
        );

        equal(
          callGetSafeFilePath(
            server,
            `./{{queryParam 'name'}}`,
            buildRequest({ name: '..inside.txt' })
          ),
          pathResolve(baseDir, '..inside.txt')
        );

        throws(
          () =>
            callGetSafeFilePath(
              server,
              `./{{queryParam 'name'}}`,
              buildRequest({ name: 'escape/secret.txt' })
            ),
          /outside of the allowed base directory/
        );
      } finally {
        rmSync(tempRoot, { recursive: true, force: true });
      }
    });

    it('should preserve rendered filename metadata and templating for in-base symlinks, preserve fallbackTo404 on ENAMETOOLONG, and handle WS file errors', async () => {
      const tempRoot = realpathSync(
        mkdtempSync(pathJoin(tmpdir(), 'mockoon-templated-edge-'))
      );
      const baseDir = pathJoin(tempRoot, 'public');
      const targetBin = pathJoin(baseDir, 'payload.bin');
      const symlinkJson = pathJoin(baseDir, 'response.json');
      let canSymlinkFiles = true;

      try {
        mkdirSync(baseDir, { recursive: true });
        writeFileSync(targetBin, '{"value":"{{queryParam \'v\'}}"}', 'utf-8');

        try {
          symlinkSync(targetBin, symlinkJson);
        } catch (error: unknown) {
          if ((error as NodeJS.ErrnoException)?.code === 'EPERM') {
            canSymlinkFiles = false;
          } else {
            throw error;
          }
        }

        const env: Environment = {
          ...environment,
          port: 3015,
          headers: [],
          rootChildren: [
            { type: 'route', uuid: 'r-symlink' },
            { type: 'route', uuid: 'r-fallback' },
            { type: 'route', uuid: 'r-ws-file' }
          ],
          routes: [
            {
              ...environment.routes[0],
              uuid: 'r-symlink',
              endpoint: 'symlink',
              responses: [
                {
                  ...environment.routes[0].responses[0],
                  filePath: "./{{queryParam 'name'}}",
                  sendFileAsBody: false,
                  disableTemplating: false
                }
              ]
            },
            {
              ...environment.routes[0],
              uuid: 'r-fallback',
              endpoint: 'fallback',
              responses: [
                {
                  ...environment.routes[0].responses[0],
                  filePath: "./{{queryParam 'name'}}.txt",
                  fallbackTo404: true,
                  body: 'fallback ok'
                }
              ]
            },
            {
              ...environment.routes[0],
              uuid: 'r-ws-file',
              type: RouteType.WS,
              endpoint: 'ws-file',
              responses: [
                {
                  ...environment.routes[0].responses[0],
                  filePath: "./{{queryParam 'name'}}.txt"
                }
              ]
            }
          ]
        };

        const server = new MockoonServer(env, {
          environmentDirectory: baseDir
        });
        const emittedErrors: ServerErrorCodes[] = [];

        server.on('error', (code) => {
          emittedErrors.push(code);
        });

        await new Promise<void>((resolve, reject) => {
          const onError = (code: ServerErrorCodes) => reject(new Error(code));
          server.once('error', onError);
          server.once('started', () => {
            server.off('error', onError);
            resolve();
          });
          server.start();
        });

        try {
          if (canSymlinkFiles) {
            const symlinkRes = await fetch(
              'http://localhost:3015/symlink?name=response.json&v=ok'
            );
            equal(symlinkRes.status, 200);
            equal(
              symlinkRes.headers.get('content-disposition'),
              'attachment; filename="response.json"'
            );
            equal(
              symlinkRes.headers.get('content-type'),
              'application/json; charset=utf-8'
            );
            equal(await symlinkRes.text(), '{"value":"ok"}');
          }

          const longName = 'a'.repeat(300);
          const longRes = await fetch(
            `http://localhost:3015/fallback?name=${longName}`
          );
          equal(longRes.status, 404);
          equal(await longRes.text(), 'fallback ok');

          const traversalRes = await fetch(
            'http://localhost:3015/fallback?name=../secret'
          );
          equal(traversalRes.status, 200);
          ok(
            (await traversalRes.text()).includes(
              'Error while serving the content'
            )
          );

          const wsMessage = await new Promise<string>((resolve, reject) => {
            const client = new WebSocket(
              `ws://localhost:3015/ws-file?name=${longName}`
            );

            client.on('open', () => {
              client.send('hi');
            });
            client.on('message', (data) => {
              resolve(data.toString());
            });
            client.on('error', reject);
          });

          ok(wsMessage.includes('Status: 500, File reading error!'));
          ok(emittedErrors.includes(ServerErrorCodes.ROUTE_FILE_SERVING_ERROR));
        } finally {
          server.stop();
        }
      } finally {
        rmSync(tempRoot, { recursive: true, force: true });
      }
    });
  });

  describe('Stream error and abort cleanup', () => {
    it('should handle ReadStream errors gracefully without crashing', async () => {
      const env: Environment = {
        ...environment,
        port: 3011,
        routes: [
          {
            ...environment.routes[0],
            endpoint: 'dir',
            responses: [
              {
                ...environment.routes[0].responses[0],
                filePath: pathResolve('./test/data/environments'),
                disableTemplating: true
              }
            ]
          }
        ]
      };

      const server = new MockoonServer(env, {
        environmentDirectory: pathResolve('./test/data')
      });
      const emittedErrors: ServerErrorCodes[] = [];

      server.on('error', (errorCode) => {
        emittedErrors.push(errorCode);
      });

      await new Promise<void>((resolve) => {
        server.on('started', () => resolve());
        server.start();
      });

      try {
        const res = await fetch('http://localhost:3011/dir');
        const body = await res.text();

        ok(body.includes('Error while serving the file'));
        ok(emittedErrors.includes(ServerErrorCodes.ROUTE_FILE_SERVING_ERROR));
      } finally {
        server.stop();
      }
    });

    it('should destroy the ReadStream when the client aborts mid-transfer', async (t) => {
      const largeFilePath = join(
        tmpdir(),
        `mockoon-abort-test-${process.pid}-${Date.now()}.bin`
      );
      writeFileSync(largeFilePath, Buffer.alloc(1024 * 1024, 0x61));

      const env: Environment = {
        ...environment,
        port: 3012,
        routes: [
          {
            ...environment.routes[0],
            endpoint: 'large',
            responses: [
              {
                ...environment.routes[0].responses[0],
                filePath: largeFilePath,
                disableTemplating: true
              }
            ]
          }
        ]
      };

      const server = new MockoonServer(env, {
        environmentDirectory: pathResolve('./test/data')
      });
      server.on('error', () => {
        // empty
      });

      await new Promise<void>((resolve) => {
        server.on('started', () => resolve());
        server.start();
      });

      try {
        const constructSpy = t.mock.method(ReadStream.prototype, '_construct');
        const destroySpy = t.mock.method(ReadStream.prototype, '_destroy');

        await new Promise<void>((resolve, reject) => {
          const req = httpGet('http://localhost:3012/large', (res) => {
            res.once('data', () => {
              req.destroy();
              res.destroy();
              resolve();
            });
          });
          req.on('error', (err: any) => {
            if (err.code !== 'ECONNRESET') {
              reject(err);
            }
          });
        });

        for (let attempt = 0; attempt < 20; attempt++) {
          if (destroySpy.mock.callCount() >= constructSpy.mock.callCount()) {
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 10));
        }

        equal(constructSpy.mock.callCount(), 1);
        equal(destroySpy.mock.callCount(), 1);
      } finally {
        server.stop();
        unlinkSync(largeFilePath);
      }
    });

    it('should clear partial-content state and execute callbacks once when a ranged stream fails', async (t) => {
      const callbackUuid = '4e148f82-84df-458a-8db6-4c0f4d8e2e20';
      const env: Environment = {
        ...environment,
        port: 3013,
        callbacks: [
          {
            uuid: callbackUuid,
            id: 'cb1',
            name: 'test callback',
            documentation: '',
            method: Methods.post,
            uri: 'http://localhost:3013/cb-target',
            headers: [],
            body: 'ok',
            bodyType: BodyTypes.INLINE
          }
        ],
        rootChildren: [
          {
            type: 'route',
            uuid: environment.routes[0].uuid
          },
          {
            type: 'route',
            uuid: 'f4b86a9e-8b58-4a31-9fd9-1b2c3d4e5f60'
          },
          {
            type: 'route',
            uuid: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e'
          }
        ],
        routes: [
          {
            ...environment.routes[0],
            endpoint: 'dir-error',
            responses: [
              {
                ...environment.routes[0].responses[0],
                filePath: 'test.data',
                disableTemplating: true,
                fallbackTo404: false
              }
            ]
          },
          {
            ...environment.routes[0],
            uuid: 'f4b86a9e-8b58-4a31-9fd9-1b2c3d4e5f60',
            endpoint: 'dir-fallback',
            responses: [
              {
                ...environment.routes[0].responses[0],
                uuid: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
                filePath: 'test.data',
                disableTemplating: true,
                fallbackTo404: true,
                body: 'fallback body',
                callbacks: [{ uuid: callbackUuid, latency: 0 }]
              }
            ]
          },
          {
            ...environment.routes[0],
            uuid: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
            method: Methods.post,
            endpoint: 'cb-target',
            responses: [
              {
                ...environment.routes[0].responses[0],
                uuid: '3c4d5e6f-7a8b-4c9d-0e1f-2a3b4c5d6e7f',
                bodyType: BodyTypes.INLINE,
                filePath: '',
                body: 'ok'
              }
            ]
          }
        ]
      };

      const server = new MockoonServer(env, {
        environmentDirectory: pathResolve('./test/data')
      });
      let callbackCount = 0;

      server.on('error', () => {
        // empty
      });
      server.on('callback-invoked', () => {
        callbackCount += 1;
      });

      await new Promise<void>((resolve) => {
        server.on('started', () => resolve());
        server.start();
      });

      t.mock.method(ReadStream.prototype, '_read', function (this: ReadStream) {
        this.destroy(new Error('Simulated read error'));
      });

      try {
        const errRes = await fetch('http://localhost:3013/dir-error', {
          headers: { Range: 'bytes=0-5' }
        });
        const errBody = await errRes.text();

        equal(errRes.status, 200);
        equal(errRes.headers.get('content-range'), null);
        equal(errRes.headers.get('accept-ranges'), null);
        ok(errBody.includes('Error while serving the file'));

        const fallbackRes = await fetch('http://localhost:3013/dir-fallback', {
          headers: { Range: 'bytes=0-5' }
        });
        const fallbackBody = await fallbackRes.text();

        equal(fallbackRes.status, 404);
        equal(fallbackRes.headers.get('content-range'), null);
        equal(fallbackRes.headers.get('accept-ranges'), null);
        equal(fallbackBody, 'fallback body');

        for (let attempt = 0; attempt < 20; attempt++) {
          if (callbackCount >= 1) {
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 10));
        }

        // Wait briefly to ensure no second callback invocation is queued
        await new Promise((resolve) => setTimeout(resolve, 50));
        equal(callbackCount, 1);
      } finally {
        server.stop();
      }
    });

    it('should not create a ReadStream when the client aborts during route latency', async (t) => {
      const env: Environment = {
        ...environment,
        port: 3014,
        routes: [
          {
            ...environment.routes[0],
            endpoint: 'delayed-file',
            responses: [
              {
                ...environment.routes[0].responses[0],
                filePath: 'test.data',
                disableTemplating: true,
                latency: 100
              }
            ]
          }
        ]
      };

      const server = new MockoonServer(env, {
        environmentDirectory: pathResolve('./test/data')
      });
      server.on('error', () => {
        // empty
      });

      await new Promise<void>((resolve) => {
        server.on('started', () => resolve());
        server.start();
      });

      try {
        const constructSpy = t.mock.method(ReadStream.prototype, '_construct');

        await new Promise<void>((resolve, reject) => {
          const req = httpGet('http://localhost:3014/delayed-file');
          req.on('error', (err: any) => {
            if (err.code !== 'ECONNRESET') {
              reject(err);
            }
          });

          setTimeout(() => {
            req.destroy();
            resolve();
          }, 20);
        });

        // Wait past the 100ms route latency so sendFile finishes running
        await new Promise((resolve) => setTimeout(resolve, 150));

        equal(constructSpy.mock.callCount(), 0);
      } finally {
        server.stop();
      }
    });
  });
});
