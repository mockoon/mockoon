import { Route } from '@mockoon/commons';
import { Request } from 'express';
import { ParamsDictionary, Query } from 'express-serve-static-core';
import { deepStrictEqual, notStrictEqual, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';
import {
  fromExpressRequest,
  fromServerRequest,
  fromWsRequest
} from '../../src/libs/requests';

describe('Requests', () => {
  describe('fromExpressRequest', () => {
    it('should create ServerRequest correctly from empty express request', () => {
      const req = { route: { path: '' } } as Request;
      const result = fromExpressRequest(req);

      strictEqual(result.body, undefined);
      strictEqual(result.stringBody, '');
      strictEqual(result.cookies, undefined);
      strictEqual(result.hostname, undefined);
      strictEqual(result.ip, undefined);
      strictEqual(result.method, undefined);
      strictEqual(result.params, undefined);
      strictEqual(result.query, undefined);
      notStrictEqual(result.header, undefined);
      notStrictEqual(result.get, undefined);

      strictEqual(result.header('content-type'), undefined);
      strictEqual(result.get('content-type'), undefined);
    });

    it('should return body and stringBody correctly', () => {
      const req = {
        body: { a: 1, text: 'hello' },
        stringBody: "{ a: 1, text: 'hello' }",
        route: { path: '' }
      } as Request;
      const result = fromExpressRequest(req);
      deepStrictEqual(result.body, { a: 1, text: 'hello' });
      strictEqual(result.stringBody, "{ a: 1, text: 'hello' }");
    });

    it('should return cookies correctly', () => {
      const req = {
        cookies: { 'session-id': 'abc' } as any,
        route: { path: '' }
      } as Request;
      const result = fromExpressRequest(req);
      deepStrictEqual(result.cookies, { 'session-id': 'abc' });
    });

    it('should return headers correctly and should return via header and get methods', () => {
      const headers = {
        'content-type': 'application/json',
        accept: 'text/html'
      };
      const req = {
        header: (name: string) => headers[name],
        route: { path: '' }
      } as Request;
      const result = fromExpressRequest(req);
      strictEqual(result.header('content-type'), 'application/json');
      strictEqual(result.get('content-type'), 'application/json');
      strictEqual(result.get('non-existence-header'), undefined);
    });

    it('should return params correctly', () => {
      const req = {
        params: {
          path1: 'value1',
          path2: 'value2'
        } as ParamsDictionary,
        route: { path: '' }
      } as Request;
      const result = fromExpressRequest(req);
      deepStrictEqual(result.params, {
        path1: 'value1',
        path2: 'value2'
      });
    });

    it('should return queries correctly', () => {
      const req = {
        query: {
          search: 'abc',
          range: '1'
        } as Query,
        route: { path: '' }
      } as Request;
      const result = fromExpressRequest(req);
      deepStrictEqual(result.query, {
        search: 'abc',
        range: '1'
      });
    });

    it('should return hostname, ip and method correctly', () => {
      const req = {
        hostname: 'localhost',
        ip: '127.0.0.2',
        method: 'GET',
        route: { path: '' }
      } as Request;
      const result = fromExpressRequest(req);
      strictEqual(result.hostname, 'localhost');
      strictEqual(result.ip, '127.0.0.2');
      strictEqual(result.method, 'GET');
    });
  });

  describe('fromWsRequest', () => {
    it('should parse url correctly from http IncomingMessage', () => {
      const req = {
        url: 'api/path1/test?q=1&p=abc',
        route: { path: '' }
      } as Request;

      const result = fromWsRequest(req, {
        endpoint: 'api/path1/test'
      } as Route);
      deepStrictEqual(result.query, { q: '1', p: 'abc' });
      deepStrictEqual(result.params, {});
      strictEqual(result.originalRequest, req);
    });

    it('should parse url path variables correctly from url', () => {
      const req = {
        url: '/api/path1/test?q=1&p=abc',
        route: { path: '' }
      } as Request;

      const result = fromWsRequest(req, {
        endpoint: 'api/:var1/:var2'
      } as Route);
      deepStrictEqual(result.query, { q: '1', p: 'abc' });
      deepStrictEqual(result.params, { var1: 'path1', var2: 'test' });
      strictEqual(result.originalRequest, req);
    });

    it('should return body and stringBody correctly when message is not given', () => {
      const req = {
        url: 'api/path1/test?q=1&p=abc',
        body: { a: 1, text: 'hello' },
        route: { path: '' }
      } as Request;
      const result = fromWsRequest(req, {
        endpoint: 'api/path1/test'
      } as Route);
      deepStrictEqual(result.body, { a: 1, text: 'hello' });
      strictEqual(result.stringBody, JSON.stringify({ a: 1, text: 'hello' }));
    });

    it('should return body and stringBody correctly when message is given', () => {
      const req = {
        url: 'api/path1/test?q=1&p=abc',
        body: { a: 1, text: 'hello' },
        headers: {
          'content-type': 'application/json'
        } as NodeJS.Dict<string | string[]>,
        route: { path: '' }
      } as Request;
      const result = fromWsRequest(
        req,
        {
          endpoint: 'api/path1/test'
        } as Route,
        JSON.stringify({ b: 2, hello: 'world' })
      );
      deepStrictEqual(result.body, { b: 2, hello: 'world' });
      strictEqual(result.stringBody, JSON.stringify({ b: 2, hello: 'world' }));
    });

    it('should parse headers and metadata correctly', () => {
      const req = {
        url: 'api/path1/test?q=1&p=abc',
        headers: {
          'content-type': 'application/json',
          accept: 'text/html'
        } as NodeJS.Dict<string | string[]>,
        route: { path: '' }
      } as Request;
      const result = fromWsRequest(req, {
        endpoint: 'api/path1/test'
      } as Route);
      strictEqual(result.header('content-type'), 'application/json');
      strictEqual(result.get('accept'), 'text/html');
      strictEqual(result.get('non-existence-header'), undefined);
      strictEqual(result.hostname, undefined);
      strictEqual(result.ip, undefined);
    });

    it('should parse hostname and ip from headers if specified', () => {
      const req = {
        headers: {
          'content-type': 'application/json',
          accept: 'text/html',
          host: 'localhost',
          'x-forwarded-for': '192.168.1.1'
        } as NodeJS.Dict<string | string[]>,
        route: { path: '' }
      } as Request;
      const result = fromWsRequest(req, {
        endpoint: 'api/path1/test'
      } as Route);
      strictEqual(result.hostname, 'localhost');
      strictEqual(result.ip, '192.168.1.1');
    });

    it('should cookies be not empty, if it is given in header', () => {
      const req = {
        headers: {
          cookie: 'a=1;b=hello%20this%20is%20%2521%3D4'
        },
        route: { path: '' }
      } as Request;
      const result = fromWsRequest(req, {
        endpoint: 'api/path1/test'
      } as Route);
      deepStrictEqual(result.cookies, {
        a: '1',
        b: 'hello this is %21=4'
      });
    });

    it('should fall back to raw cookie value when percent-encoding is malformed', () => {
      const req = {
        headers: {
          cookie: 'a=1; bad=%E0%A4%A; c=hello%20world'
        },
        route: { path: '' }
      } as Request;
      const result = fromWsRequest(req, {
        endpoint: 'api/path1/test'
      } as Route);
      deepStrictEqual(result.cookies, {
        a: '1',
        bad: '%E0%A4%A',
        c: 'hello world'
      });
    });

    it('should fall back to raw message when JSON or XML payload is malformed', () => {
      const jsonReq = {
        url: 'api/path1/test',
        headers: {
          'content-type': 'application/json'
        } as NodeJS.Dict<string | string[]>,
        route: { path: '' }
      } as Request;
      const jsonResult = fromWsRequest(
        jsonReq,
        { endpoint: 'api/path1/test' } as Route,
        '{invalid'
      );
      strictEqual(jsonResult.body, '{invalid');
      strictEqual(jsonResult.stringBody, '{invalid');

      const xmlReq = {
        url: 'api/path1/test',
        headers: {
          'content-type': 'application/xml'
        } as NodeJS.Dict<string | string[]>,
        route: { path: '' }
      } as Request;
      const xmlResult = fromWsRequest(
        xmlReq,
        { endpoint: 'api/path1/test' } as Route,
        '<a></b>'
      );
      strictEqual(xmlResult.body, '<a></b>');
      strictEqual(xmlResult.stringBody, '<a></b>');
    });

    it('should preserve falsy parsed JSON payloads', () => {
      const req = {
        url: 'api/path1/test',
        body: { previous: true },
        headers: {
          'content-type': 'application/json'
        } as NodeJS.Dict<string | string[]>,
        route: { path: '' }
      } as Request;

      strictEqual(
        fromWsRequest(req, { endpoint: 'api/path1/test' } as Route, 'false')
          .body,
        false
      );
      strictEqual(
        fromWsRequest(req, { endpoint: 'api/path1/test' } as Route, '0').body,
        0
      );
      strictEqual(
        fromWsRequest(req, { endpoint: 'api/path1/test' } as Route, 'null')
          .body,
        null
      );
    });
  });

  describe('fromServerRequest', () => {
    it('should always have root request as the original request', () => {
      const originalReq = {
        url: 'api/path1/test?q=1&p=abc',
        headers: {
          'content-type': 'application/json'
        } as NodeJS.Dict<string | string[]>,
        route: { path: '' }
      } as Request;
      const req = fromWsRequest(originalReq, {
        endpoint: 'api/path1/test'
      } as Route);
      const result = fromServerRequest(
        req,
        JSON.stringify({ b: 2, hello: 'world' })
      );

      strictEqual(result.originalRequest, originalReq);
    });

    it('should return empty when no message or no body is specified', () => {
      const req = fromWsRequest(
        {
          url: 'api/path1/test?q=1&p=abc',
          headers: {
            'content-type': 'application/json'
          } as NodeJS.Dict<string | string[]>,
          route: { path: '' }
        } as Request,
        {
          endpoint: 'api/path1/test'
        } as Route
      );
      const result = fromServerRequest(req);

      strictEqual(result.body, undefined);
      strictEqual(result.stringBody, '');
    });

    it('should update body and stringBody correctly when parsing from existing request', () => {
      const req = fromWsRequest(
        {
          url: 'api/path1/test?q=1&p=abc',
          body: { a: 1, text: 'hello' },
          headers: {
            'content-type': 'application/json'
          } as NodeJS.Dict<string | string[]>,
          route: { path: '' }
        } as Request,
        {
          endpoint: 'api/path1/test'
        } as Route
      );
      const result = fromServerRequest(
        req,
        JSON.stringify({ b: 2, hello: 'world' })
      );

      deepStrictEqual(result.body, { b: 2, hello: 'world' });
      strictEqual(result.stringBody, JSON.stringify({ b: 2, hello: 'world' }));
      // other props should remain as it is
      deepStrictEqual(result.query, { q: '1', p: 'abc' });
      deepStrictEqual(result.params, {});
      strictEqual(result.header('content-type'), 'application/json');
      strictEqual(result.get('content-type'), 'application/json');
    });

    it('should fallback to original body and stringBody is message is not given', () => {
      const req = fromWsRequest(
        {
          url: 'api/path1/test?q=1&p=abc',
          body: { a: 1, text: 'hello' },
          stringBody: JSON.stringify({ a: 1, text: 'hello' }),
          headers: {
            'content-type': 'application/json'
          } as NodeJS.Dict<string | string[]>,
          route: { path: '' }
        } as Request,
        {
          endpoint: 'api/path1/test'
        } as Route
      );
      const result = fromServerRequest(req);

      deepStrictEqual(result.body, { a: 1, text: 'hello' });
      strictEqual(result.stringBody, JSON.stringify({ a: 1, text: 'hello' }));
    });

    it('should preserve falsy parsed JSON payloads', () => {
      const req = fromWsRequest(
        {
          url: 'api/path1/test',
          body: { previous: true },
          headers: {
            'content-type': 'application/json'
          } as NodeJS.Dict<string | string[]>,
          route: { path: '' }
        } as Request,
        {
          endpoint: 'api/path1/test'
        } as Route
      );

      strictEqual(fromServerRequest(req, 'false').body, false);
      strictEqual(fromServerRequest(req, '0').body, 0);
      strictEqual(fromServerRequest(req, 'null').body, null);
    });
  });
});
