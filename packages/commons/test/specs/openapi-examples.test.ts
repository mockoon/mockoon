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
                  ? examples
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
          [{ id: 1 }, { id: 2 }]
        );
        strictEqual(route.responseMode, ResponseMode.RANDOM);
        deepStrictEqual(
          route.responses.map((r) => r.default),
          [true, false]
        );
      });

      it(`selects schema or examples according to the option (${context})`, async () => {
        const route = await convert(
          { 200: response(true, { first: { id: 1 }, second: { id: 2 } }) },
          useExamples
        );
        strictEqual(route.responses.length, useExamples ? 2 : 3);
        strictEqual(route.responses[0].default, true);
        strictEqual(
          route.responseMode,
          useExamples ? ResponseMode.RANDOM : null
        );
        deepStrictEqual(
          route.responses
            .slice(useExamples ? 0 : 1)
            .map((r) => JSON.parse(r.body)),
          [{ id: 1 }, { id: 2 }]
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

      it(`preserves falsy example values (${context})`, async () => {
        const route = await convert(
          {
            200: response(false, { zero: 0, no: false, empty: '', nil: null })
          },
          useExamples
        );
        deepStrictEqual(
          route.responses.map((r) => JSON.parse(r.body)),
          [0, false, '', null]
        );
      });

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
