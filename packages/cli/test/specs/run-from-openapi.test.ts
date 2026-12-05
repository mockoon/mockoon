import { deepStrictEqual, notStrictEqual, ok, strictEqual } from 'node:assert';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { spawnCli } from '../libs/helpers';

describe('Run from OpenAPI spec', () => {
  for (const useExamples of [false, true]) {
    it(`serves imported examples with useExamples=${useExamples}`, async () => {
      const { instance, output } = await spawnCli([
        'start',
        '--data',
        '../commons/test/data/openapi/response-examples.yaml',
        ...(useExamples ? ['--openapi-examples'] : [])
      ]);

      try {
        const response = await fetch('http://localhost:3000/examples');
        strictEqual(response.status, 200);
        const body = await response.json();
        if (useExamples) {
          ok(['first', 'second'].includes(body.source));
        } else {
          deepStrictEqual(body, { source: 'schema' });
        }

        const exampleOnly = await (
          await fetch('http://localhost:3000/examples-only')
        ).json();
        ok(['first', 'second'].includes(exampleOnly.source));

        const differentStatus = await fetch('http://localhost:3000/statuses');
        const statusBody = await differentStatus.json();
        ok([200, 404].includes(differentStatus.status));
        strictEqual(statusBody.found, differentStatus.status === 200);
      } finally {
        instance.kill();
        await output;
      }
    });
  }

  it('keeps --openapi-examples enabled when watching a specification', async () => {
    await mkdir('./tmp', { recursive: true });
    const path = './tmp/watched-openapi-examples.yaml';
    const spec = await readFile(
      '../commons/test/data/openapi/response-examples.yaml',
      'utf8'
    );
    await writeFile(path, spec);
    const { instance, output } = await spawnCli([
      'start',
      '--data',
      path,
      '--openapi-examples',
      '--watch',
      '--polling-interval',
      '100'
    ]);

    try {
      // Allow the polling watcher to establish its initial file state.
      await new Promise((resolve) => setTimeout(resolve, 500));
      await writeFile(
        path,
        spec
          .replaceAll('source: first', 'source: updated')
          .replaceAll('source: second', 'source: updated')
      );
      let updated = false;
      for (let attempt = 0; attempt < 50; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        try {
          const body = await (
            await fetch('http://localhost:3000/examples')
          ).json();
          if (body.source === 'updated') {
            updated = true;
            break;
          }
        } catch (_error) {
          // The server can briefly be unavailable while restarting.
        }
      }
      strictEqual(updated, true);
    } finally {
      instance.kill();
      await output;
      await rm(path);
    }
  });

  it('should run from YAML OpenAPI spec', async () => {
    const { instance, output } = await spawnCli([
      'start',
      '--data',
      './test/data/openapi/petstore.yaml'
    ]);

    const result = await (await fetch('http://localhost:3000/v1/pets')).json();

    notStrictEqual(result[0].id, undefined);

    instance.kill();

    const { stdout } = await output;

    ok(stdout.includes('Server started'));
  });

  it('should run from JSON OpenAPI spec', async () => {
    const { instance, output } = await spawnCli([
      'start',
      '--data',
      './test/data/openapi/petstore.json'
    ]);

    const result = await (await fetch('http://localhost:3000/v1/pets')).json();

    notStrictEqual(result[0].id, undefined);

    instance.kill();

    const { stdout } = await output;

    ok(stdout.includes('Server started'));
  });

  it('should support --disable-external-refs flag', async () => {
    const { instance, output } = await spawnCli([
      'start',
      '--data',
      './test/data/openapi/petstore.yaml',
      '--disable-external-refs'
    ]);

    const result = await (await fetch('http://localhost:3000/v1/pets')).json();

    notStrictEqual(result[0].id, undefined);

    instance.kill();

    const { stdout } = await output;

    ok(stdout.includes('Server started'));
  });
});
