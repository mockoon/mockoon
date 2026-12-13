import { OpenApiConverter } from '@mockoon/commons';
import { notStrictEqual, ok, strictEqual } from 'node:assert';
import { it } from 'node:test';
import { SetFakerSeed } from '../../src/libs/faker';
import { TemplateParser } from '../../src/libs/template-parser';

it('renders fresh values at each use of a shared OpenAPI template', async () => {
  const item = { $ref: '#/definitions/Item' };
  const spec = JSON.stringify({
    swagger: '2.0',
    info: { title: 'Items', version: '1' },
    produces: ['application/json'],
    definitions: {
      Item: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          title: { type: 'string', example: 'x'.repeat(1500) }
        }
      }
    },
    paths: {
      '/items': {
        get: {
          responses: {
            200: {
              schema: {
                type: 'object',
                properties: { first: item, second: item }
              }
            }
          }
        }
      }
    }
  });

  const environment = await new OpenApiConverter().convertFromOpenAPI(spec);
  ok(environment);
  const render = () =>
    JSON.parse(
      TemplateParser({
        content: environment.routes[0].responses[0].body,
        environment,
        shouldOmitDataHelper: false,
        processedDatabuckets: [],
        globalVariables: {},
        envVarsPrefix: ''
      })
    );

  SetFakerSeed(1);
  const result = render();
  strictEqual(result.first.title, 'x'.repeat(1500));
  strictEqual(result.second.title, result.first.title);
  strictEqual(typeof result.first.id, 'number');
  notStrictEqual(result.first.id, result.second.id);
  notStrictEqual(result.first.id, render().first.id);
});
