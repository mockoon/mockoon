import { deepStrictEqual, ok, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';
import { OpenApiConverter, ResponseMode } from '../../src';

describe('OpenAPI example response selection', () => {
  for (const version of ['SWAGGER', 'OPENAPI_V3'] as const) {
    const makeSpec = (responses: Record<string, any>) =>
      JSON.stringify({
        ...(version === 'SWAGGER'
          ? { swagger: '2.0', produces: ['application/json'] }
          : { openapi: '3.0.0' }),
        info: { title: 'Example selection', version: '1.0.0' },
        paths: { '/examples': { get: { responses } } }
      });
    const response = (schema: boolean, examples?: Record<string, unknown>) => {
      const media = {
        ...(schema ? { schema: { type: 'string', enum: ['generated'] } } : {}),
        ...(examples
          ? {
              examples:
                version === 'SWAGGER'
                  ? Object.keys(examples).length
                    ? { 'application/json': Object.values(examples)[0] }
                    : {}
                  : Object.fromEntries(
                      Object.entries(examples).map(([name, value]) => [
                        name,
                        { value }
                      ])
                    )
            }
          : {})
      };

      return {
        description: 'Response',
        ...(version === 'SWAGGER'
          ? media
          : { content: { 'application/json': media } })
      };
    };
    const convert = async (
      responses: Record<string, any>,
      useExamples: boolean
    ) => {
      const environment = await new OpenApiConverter().convertFromOpenAPI(
        makeSpec(responses),
        undefined,
        { useExamples }
      );
      ok(environment);

      return environment.routes[0];
    };

    for (const useExamples of [false, true]) {
      const context = `${version}, useExamples=${useExamples}`;
      // Swagger allows one example per media type, while OpenAPI 3 names them.
      const expectedExamples =
        version === 'SWAGGER' ? [{ id: 1 }] : [{ id: 1 }, { id: 2 }];

      it(`keeps schema-only responses (${context})`, async () => {
        const route = await convert({ 200: response(true) }, useExamples);
        strictEqual(route.responses.length, 1);
        strictEqual(route.responses[0].default, true);
        strictEqual(route.responseMode, null);
      });

      it(`uses only examples when no schema exists (${context})`, async () => {
        const route = await convert(
          { 200: response(false, { first: { id: 1 }, second: { id: 2 } }) },
          useExamples
        );
        deepStrictEqual(
          route.responses.map((r) => JSON.parse(r.body)),
          expectedExamples
        );
        strictEqual(route.responseMode, ResponseMode.RANDOM);
        deepStrictEqual(
          route.responses.map((r) => r.default),
          expectedExamples.map((_, index) => index === 0)
        );
      });

      it(`selects schema or examples according to the option (${context})`, async () => {
        const route = await convert(
          { 200: response(true, { first: { id: 1 }, second: { id: 2 } }) },
          useExamples
        );
        strictEqual(
          route.responses.length,
          expectedExamples.length + (useExamples ? 0 : 1)
        );
        strictEqual(route.responses[0].default, true);
        strictEqual(
          route.responseMode,
          useExamples ? ResponseMode.RANDOM : null
        );
        deepStrictEqual(
          route.responses
            .slice(useExamples ? 0 : 1)
            .map((r) => JSON.parse(r.body)),
          expectedExamples
        );
      });

      it(`retains empty responses and empty example maps (${context})`, async () => {
        const route = await convert(
          { 200: response(true, {}), 204: { description: 'No content' } },
          useExamples
        );
        deepStrictEqual(
          route.responses.map((r) => r.statusCode),
          [200, 204]
        );
        strictEqual(route.responses[1].body, '');
        strictEqual(route.responseMode, null);
      });

      for (const value of [0, false, '', null]) {
        it(`preserves example value ${JSON.stringify(value)} (${context})`, async () => {
          const route = await convert(
            { 200: response(false, { example: value }) },
            useExamples
          );
          strictEqual(route.responses.length, 1);
          strictEqual(JSON.parse(route.responses[0].body), value);
        });
      }

      it(`randomizes example-only responses across HTTP status codes (${context})`, async () => {
        const route = await convert(
          {
            200: response(false, { ok: { ok: true } }),
            404: response(false, { missing: { ok: false } })
          },
          useExamples
        );
        deepStrictEqual(
          route.responses.map((r) => r.statusCode),
          [200, 404]
        );
        strictEqual(route.responseMode, ResponseMode.RANDOM);
      });

      it(`keeps schema fallbacks for statuses without examples (${context})`, async () => {
        const route = await convert(
          { 200: response(false, { ok: { ok: true } }), 400: response(true) },
          useExamples
        );
        deepStrictEqual(
          route.responses.map((r) => r.statusCode),
          [200, 400]
        );
        strictEqual(
          route.responseMode,
          useExamples ? ResponseMode.RANDOM : null
        );
      });
    }
  }
});

describe('OpenAPI example response fallbacks', () => {
  for (const useExamples of [false, true]) {
    for (const operationProduces of [false, true]) {
      it(`selects the Swagger JSON example (useExamples=${useExamples}, operationProduces=${operationProduces})`, async () => {
        const produces = ['application/xml', 'application/json'];
        const environment = await new OpenApiConverter().convertFromOpenAPI(
          JSON.stringify({
            swagger: '2.0',
            info: { title: 'Swagger media types', version: '1' },
            produces: operationProduces ? ['application/xml'] : produces,
            paths: {
              '/examples': {
                get: {
                  ...(operationProduces ? { produces } : {}),
                  responses: {
                    200: {
                      description: 'Response',
                      schema: { type: 'string', enum: ['generated'] },
                      examples: {
                        'application/xml': '<example>xml</example>',
                        'application/json': { id: 1 }
                      }
                    },
                    404: {
                      description: 'Fallback',
                      schema: { type: 'string', enum: ['fallback'] },
                      examples: { 'application/xml': '<error>missing</error>' }
                    }
                  }
                }
              }
            }
          }),
          undefined,
          { useExamples }
        );
        ok(environment);
        const route = environment.routes[0];
        deepStrictEqual(
          route.responses.map((r) => JSON.parse(r.body)),
          useExamples
            ? [{ id: 1 }, "{{oneOf 'fallback'}}"]
            : ["{{oneOf 'generated'}}", { id: 1 }, "{{oneOf 'fallback'}}"]
        );
        ok(
          route.responses.every((r) =>
            r.headers.some(
              (header) =>
                header.key === 'Content-Type' &&
                header.value === 'application/json'
            )
          )
        );
        strictEqual(
          route.responseMode,
          useExamples ? ResponseMode.RANDOM : null
        );
      });
    }

    for (const unavailable of [
      { externalValue: 'https://example.invalid/example.json' },
      { $ref: 'https://example.invalid/example.json' }
    ]) {
      for (const withSchema of [false, true]) {
        for (const withInlineExample of [false, true]) {
          it(`ignores unavailable examples (useExamples=${useExamples}, type=${Object.keys(unavailable)[0]}, schema=${withSchema}, inline=${withInlineExample})`, async () => {
            const environment = await new OpenApiConverter().convertFromOpenAPI(
              JSON.stringify({
                openapi: '3.0.0',
                info: { title: 'Unavailable examples', version: '1' },
                paths: {
                  '/examples': {
                    get: {
                      responses: {
                        200: {
                          description: 'Response',
                          content: {
                            'application/json': {
                              ...(withSchema
                                ? {
                                    schema: {
                                      type: 'string',
                                      enum: ['generated']
                                    }
                                  }
                                : {}),
                              examples: {
                                unavailable,
                                ...(withInlineExample
                                  ? { inline: { value: false } }
                                  : {})
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }),
              undefined,
              { useExamples, disableExternalRefs: true }
            );
            ok(environment);
            const route = environment.routes[0];
            const expectedBodies = withInlineExample
              ? withSchema && !useExamples
                ? ['"{{oneOf \'generated\'}}"', 'false']
                : ['false']
              : [withSchema ? '"{{oneOf \'generated\'}}"' : ''];
            deepStrictEqual(
              route.responses.map((r) => r.body),
              expectedBodies
            );
            ok(route.responses.every((r) => r.label !== 'unavailable'));
            strictEqual(
              route.responseMode,
              withInlineExample && (useExamples || !withSchema)
                ? ResponseMode.RANDOM
                : null
            );
            strictEqual(route.responses[0].default, true);
          });
        }
      }
    }
  }
});

describe('OpenAPI singular examples and selected media types', () => {
  for (const useExamples of [false, true]) {
    for (const withSchema of [false, true]) {
      for (const example of [{ id: 1 }, 'example', 0, false, '', null]) {
        it(`imports singular example ${JSON.stringify(example)} (schema=${withSchema}, useExamples=${useExamples})`, async () => {
          const environment = await new OpenApiConverter().convertFromOpenAPI(
            JSON.stringify({
              openapi: '3.0.0',
              info: { title: 'Singular example', version: '1' },
              paths: {
                '/examples': {
                  get: {
                    responses: {
                      200: {
                        description: 'Response',
                        content: {
                          'application/json': {
                            ...(withSchema
                              ? {
                                  schema: {
                                    type: 'string',
                                    enum: ['generated']
                                  }
                                }
                              : {}),
                            example
                          }
                        }
                      }
                    }
                  }
                }
              }
            }),
            undefined,
            { useExamples }
          );
          ok(environment);
          const route = environment.routes[0];
          deepStrictEqual(
            route.responses.map((r) => JSON.parse(r.body)),
            withSchema && !useExamples
              ? ["{{oneOf 'generated'}}", example]
              : [example]
          );
          strictEqual(route.responses[0].default, true);
          strictEqual(
            route.responseMode,
            useExamples || !withSchema ? ResponseMode.RANDOM : null
          );
        });
      }
    }

    for (const version of ['SWAGGER', 'OPENAPI_V3'] as const) {
      for (const contentTypes of [
        ['application/xml', 'application/problem+json'],
        ['application/problem+json', 'application/json'],
        ['application/xml', 'application/json']
      ]) {
        it(`uses the selected JSON media type (${version}, ${contentTypes.join(', ')}, useExamples=${useExamples})`, async () => {
          const selected = contentTypes.find(
            (type) => type !== 'application/xml'
          );
          const response = {
            description: 'Response',
            ...(version === 'SWAGGER'
              ? {
                  examples: Object.fromEntries(
                    contentTypes.map((type) => [type, { type }])
                  )
                }
              : {
                  content: Object.fromEntries(
                    contentTypes.map((type) => [
                      type,
                      { examples: { example: { value: { type } } } }
                    ])
                  )
                })
          };
          const environment = await new OpenApiConverter().convertFromOpenAPI(
            JSON.stringify({
              ...(version === 'SWAGGER'
                ? { swagger: '2.0', produces: contentTypes }
                : { openapi: '3.0.0' }),
              info: { title: 'Selected media type', version: '1' },
              paths: { '/examples': { get: { responses: { 200: response } } } }
            }),
            undefined,
            { useExamples }
          );
          ok(environment);
          const route = environment.routes[0];
          strictEqual(route.responses.length, 1);
          deepStrictEqual(JSON.parse(route.responses[0].body), {
            type: selected
          });
          deepStrictEqual(route.responses[0].headers, [
            { key: 'Content-Type', value: selected }
          ]);
          strictEqual(route.responseMode, ResponseMode.RANDOM);
        });
      }
    }
  }
});
