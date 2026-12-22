import { Response } from 'express';
import fs from 'fs';
import { SafeString } from 'handlebars';
import { deepStrictEqual, equal, strictEqual } from 'node:assert';
import { afterEach, describe, it } from 'node:test';
import { major } from 'semver';
import {
  appendField,
  DecompressBody,
  FromBase64,
  FromBase64URL,
  fromSafeString,
  fullTextSearch,
  getValueFromPath,
  isSafeJSONPath,
  parseWebSocketMessage,
  ToBase64,
  ToBase64URL
} from '../../src/libs/utils';

describe('Utils', () => {
  describe('toBase64', () => {
    it('should return string converted to base64 when btoa available', () => {
      global.btoa = () => Buffer.from('text').toString('base64');

      const base64 = ToBase64('text');

      strictEqual(base64, 'dGV4dA==');
    });

    it('should return string converted to base64 when only Buffer available', () => {
      const base64 = ToBase64('text');

      strictEqual(base64, 'dGV4dA==');
    });

    afterEach(() => {
      (global.btoa as unknown) = undefined;
    });
  });

  describe('toBase64URL', () => {
    it('should return string converted to base64url', () => {
      const base64url = ToBase64URL('subjects?_d=1');

      strictEqual(base64url, 'c3ViamVjdHM_X2Q9MQ');
    });
  });

  describe('fromBase64', () => {
    it('should return string converted from base64', () => {
      const text = FromBase64('dGV4dA==');

      strictEqual(text, 'text');
    });
  });

  describe('fromBase64URL', () => {
    it('should return string converted from base64url', () => {
      const text = FromBase64URL('c3ViamVjdHM_X2Q9MQ');

      strictEqual(text, 'subjects?_d=1');
    });
  });

  describe('DecompressBody', () => {
    it('should decompress gzip encoded data', () => {
      const response = {
        getHeader: (_: any) => 'gzip',
        body: fs.readFileSync('./test/data/gzip.data')
      };

      strictEqual(DecompressBody(response as Response), 'gzipTest');
    });

    it('should decompress brotli encoded data', () => {
      const response = {
        getHeader: (_: any) => 'br',
        body: fs.readFileSync('./test/data/br.data')
      };

      strictEqual(DecompressBody(response as Response), 'brTest');
    });

    it('should decompress deflate encoded data', () => {
      const response = {
        getHeader: (_: any) => 'deflate',
        body: fs.readFileSync('./test/data/deflate.data')
      };

      strictEqual(DecompressBody(response as Response), 'deflateTest');
    });

    it('should decompress zstd encoded data', () => {
      const testFileContent = fs.readFileSync('./test/data/zstd.data');

      const response = {
        getHeader: (_: any) => 'zstd',
        body: testFileContent
      };

      // zstd is supported since Node.js 22
      if (major(process.version) >= 22) {
        // expect decompression
        strictEqual(DecompressBody(response as Response), 'zstdTest');
      } else {
        // expect no decompression
        equal(DecompressBody(response as Response), testFileContent);
      }
    });

    it('should handle plain data', () => {
      const response = {
        getHeader: (_: any) => undefined,
        body: fs.readFileSync('./test/data/plain.data')
      };

      strictEqual(DecompressBody(response as Response), 'plainTest');
    });
  });

  describe('fromSafeString', () => {
    it('should return a string if input is a string', () => {
      const newString = fromSafeString('text');

      strictEqual(newString, 'text');
    });

    it('should return a string if input is a SafeString', () => {
      const newString = fromSafeString(new SafeString('text'));

      strictEqual(newString, 'text');
    });
  });

  describe('fullTextSearch', () => {
    it('should return true if query matches a property value in the object', () => {
      const object = { name: 'John', age: 30 };
      const query = 'John';

      strictEqual(fullTextSearch(object, query), true);
    });

    it('should return false if query does not match any property value in the object', () => {
      const object = { name: 'John', age: 30 };
      const query = 'Mike';

      strictEqual(fullTextSearch(object, query), false);
    });

    it('should return true if query matches a property value in the nested object', () => {
      const object = { name: 'John', age: 30, address: { city: 'New York' } };
      const query = 'New York';

      strictEqual(fullTextSearch(object, query), true);
    });

    it('should return false if query does not match any property value in the nested object', () => {
      const object = { name: 'John', age: 30, address: { city: 'New York' } };
      const query = 'Los Angeles';

      strictEqual(fullTextSearch(object, query), false);
    });

    it('should return true if query matches a value in the array', () => {
      const object = {
        name: 'John',
        age: 30,
        hobbies: ['reading', 'swimming']
      };
      const query = 'swimming';

      strictEqual(fullTextSearch(object, query), true);
    });

    it('should return false if query does not match any value in the array', () => {
      const object = {
        name: 'John',
        age: 30,
        hobbies: ['reading', 'swimming']
      };
      const query = 'dancing';

      strictEqual(fullTextSearch(object, query), false);
    });

    it('should be case insensitive', () => {
      const object = { name: 'John', age: 30 };
      const query = 'john';

      strictEqual(fullTextSearch(object, query), true);
    });

    it('should find a number', () => {
      const object = { name: 'John', age: 30 };
      const query = '30';

      strictEqual(fullTextSearch(object, query), true);
    });

    it('should return true for partial match', () => {
      const object = { name: 'John', age: 30 };
      const query = 'Jo';

      strictEqual(fullTextSearch(object, query), true);
    });

    it('should return true for partial match with numbers', () => {
      const object = { name: 'John', age: 30 };
      const query = '3';

      strictEqual(fullTextSearch(object, query), true);
    });

    it('should return true when object is an array', () => {
      const object = ['John', 'Doe', 30];
      const query = 'Doe';

      strictEqual(fullTextSearch(object, query), true);
    });

    it('should return true when object is a simple string', () => {
      const object = 'John';
      const query = 'John';

      strictEqual(fullTextSearch(object, query), true);
    });

    it('should return true when object is a simple number', () => {
      const object = 30;
      const query = '30';

      strictEqual(fullTextSearch(object, query), true);
    });

    it('should return false when object is true and query is "true"', () => {
      const object = true;
      const query = 'true';

      strictEqual(fullTextSearch(object, query), false);
    });

    it('should return false when object is false and query is "false"', () => {
      const object = false;
      const query = 'false';

      strictEqual(fullTextSearch(object, query), false);
    });

    it('should return false when object is null and query is "null"', () => {
      const object = null;
      const query = 'null';

      strictEqual(fullTextSearch(object, query), false);
    });

    it('should return true when query is an empty string', () => {
      const object = { name: 'John', age: 30 };
      const query = '';

      strictEqual(fullTextSearch(object, query), true);
    });

    it('should return false when object is an empty object', () => {
      const object = {};
      const query = 'John';

      strictEqual(fullTextSearch(object, query), false);
    });

    it('should return false when object is an empty array', () => {
      const object = [];
      const query = 'John';

      strictEqual(fullTextSearch(object, query), false);
    });

    it('should match regex punctuation literally', () => {
      const object = { name: '[draft] a.b', note: 'axb' };

      strictEqual(fullTextSearch(object, '[draft'), true);
      strictEqual(fullTextSearch(object, 'a.b'), true);
      strictEqual(fullTextSearch({ note: 'axb' }, 'a.b'), false);
    });
  });

  describe('isSafeJSONPath', () => {
    it('should return true if path has no filter expressions', () => {
      const path = '$.store.book[*].author';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path is a simple filter expression', () => {
      const path = '$..book[?(@.isbn)]';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has greater than filter expression', () => {
      const path = '$.store.book[?(@.price>10)]"';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has equating filter expressions', () => {
      const path = '$.[?(@[\'Account Name\'] === "Firefly")]';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has selects multiple fields', () => {
      const path = '$..book[0][category,author]';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has length operand in filter expression', () => {
      const path = '$.store.book[(@.length-1)].title';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has match function filter expression', () => {
      const path = '$..book.*[?(@property.match(/bn$/i))]^';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has not equating filter expressions (simple equality)', () => {
      const path = '$..book[?(@property != 0)]';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has multiple filter expressions (simple equality)', () => {
      const path = "$..*[?(@property == 'price']";
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has not equating filter expressions', () => {
      const path = '$..book[?(@property !== 0)]';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has multiple filter expressions', () => {
      const path = "$..*[?(@property === 'price' && @ !== 8.95)]";
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has multiple filter expressions enclosed in parentheses', () => {
      const path = "$..*[?((@property === 'price') && (@ !== 8.95))]";
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has multiple filter expressions enclosed in parentheses, without white space', () => {
      const path = "$..*[?((@property === 'price')&&(@ !== 8.95))]";
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has multiple complex filter expressions', () => {
      const path =
        '$..book[?(@parent.bicycle && @parent.bicycle.color === "red")].category';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has self referencing filter expressions', () => {
      const path = "$.store.book[?(@path !== \"$['store']['book'][0]\")]";
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has self referencing deep nested filter expressions', () => {
      const path =
        '$.Account.Order.[?(@.ProductID===@root.Account.Order[0].Product[0].ProductID)]';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has filter expressions with match function', () => {
      const path =
        '$..book.*[?(@property === "category" && @.match(/TION$/i))]';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has filter expressions with parts enclosed in parentheses', () => {
      const path = "$[?(@.status==='enabled' && (@.id===1 || @.id===2))]";
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has child property filter expression', () => {
      const path = '$[?(@.name.match(/lex/))]';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return true if path has property containing match with OR operator', () => {
      const path =
        '$.[?(@property.match(/property1/))][?(@property.match(/property2|property3/))]._text';
      strictEqual(isSafeJSONPath(path), true);
    });

    it('should return false if path has unsafe filter expression', () => {
      const path =
        '$..book[0][((this.constructor.constructor(\'return this.process\')()).mainModule.require("child_process").exec("calc").toString())]';
      strictEqual(isSafeJSONPath(path), false);
    });
  });

  describe('getValueFromPath', () => {
    /**
     * This method is also tested elsewhere, when testing the various helpers (data, body, etc) and also in the desktop app tests. The goal here is to test:
     * - using JMESPath by default
     * - retrocompatibility with the old object-path syntax (covered by JMESPath)
     * - triggering of JSONPath when the path starts with "$"
     *
     */
    const complexObject = {
      'property.with.dots': 'value',
      deep: {
        'property.with.dots': 'deepValue'
      },
      user: {
        name: 'John',
        age: 30,
        address: {
          city: 'New York',
          zip: '10001'
        },
        hobbies: [{ name: 'reading' }, { name: 'swimming' }]
      },
      deepArray: [
        [{ id: 1, name: 'Item 1' }],
        [{ id: 2, name: 'Item 2' }],
        [{ id: 3, name: 'Item 3', items: [['a', 'b', 'c']] }]
      ],
      active: true,
      tags: ['tag1', 'tag2'],
      metadata: {
        createdAt: '2023-01-01',
        updatedAt: '2023-01-02'
      }
    };
    const simpleArray = [
      { id: 1, name: 'Item 1' },
      { id: 2, name: 'Item 2' },
      { id: 3, name: 'Item 3' }
    ];
    const deepArray = [
      [{ id: 1, name: 'Item 1' }],
      [{ id: 2, name: 'Item 2' }],
      [{ id: 3, name: 'Item 3', items: [['a', 'b', 'c']] }]
    ];

    it('should return the data as-is if not an array or object, or if the path is empty', () => {
      const result1 = getValueFromPath('simpleString', 'property', null);
      const result2 = getValueFromPath(42, 'property', null);
      const result3 = getValueFromPath(true, 'property', null);
      const result4 = getValueFromPath(null, 'property', null);
      const result5 = getValueFromPath(undefined, 'property', null);
      const result6 = getValueFromPath('simpleString', '', null);

      strictEqual(result1, 'simpleString');
      strictEqual(result2, 42);
      strictEqual(result3, true);
      strictEqual(result4, null);
      strictEqual(result5, undefined);
      strictEqual(result6, 'simpleString');
    });

    it('should be retrocompatible with the object-path syntax (covered by JMESPath)', () => {
      const result1 = getValueFromPath(complexObject, 'user.name', null);
      const result2 = getValueFromPath(
        complexObject,
        'user.address.city',
        null
      );
      const result3 = getValueFromPath(complexObject, 'tags.0', null);
      const result4 = getValueFromPath(
        complexObject,
        'metadata.createdAt',
        null
      );
      const result5 = getValueFromPath(
        complexObject,
        'user.hobbies.1.name',
        null
      );
      const result6 = getValueFromPath(
        complexObject,
        'property\\.with\\.dots',
        null
      );
      const result7 = getValueFromPath(
        complexObject,
        'deep.property\\.with\\.dots',
        null
      );
      const result8 = getValueFromPath(simpleArray, '1.name', null);
      const result9 = getValueFromPath(simpleArray, '2', null);
      const result10 = getValueFromPath(deepArray, '1.0.name', null);
      const result11 = getValueFromPath(
        complexObject,
        'deepArray.1.0.name',
        null
      );
      const result12 = getValueFromPath(
        complexObject,
        'deepArray.2.0.items.0.1',
        null
      );

      strictEqual(result1, 'John');
      strictEqual(result2, 'New York');
      strictEqual(result3, 'tag1');
      strictEqual(result4, '2023-01-01');
      strictEqual(result5, 'swimming');
      strictEqual(result6, 'value');
      strictEqual(result7, 'deepValue');
      strictEqual(result8, 'Item 2');
      deepStrictEqual(result9, { id: 3, name: 'Item 3' });
      strictEqual(result10, 'Item 2');
      strictEqual(result11, 'Item 2');
      strictEqual(result12, 'b');
    });

    it('should use JSONPath if the path is starting with "$"', () => {
      const result1 = getValueFromPath(complexObject, '$.user.name', null);
      const result2 = getValueFromPath(
        complexObject,
        '$.user.address.city',
        null
      );
      const result3 = getValueFromPath(complexObject, '$.tags[0]', null);
      const result4 = getValueFromPath(
        complexObject,
        '$.metadata.createdAt',
        null
      );
      const result5 = getValueFromPath(
        complexObject,
        '$.user.hobbies[1].name',
        null
      );
      const result6 = getValueFromPath(
        complexObject,
        '$["property.with.dots"]',
        null
      );
      const result7 = getValueFromPath(
        complexObject,
        '$.deep.["property.with.dots"]',
        null
      );

      strictEqual(result1, 'John');
      strictEqual(result2, 'New York');
      strictEqual(result3, 'tag1');
      strictEqual(result4, '2023-01-01');
      strictEqual(result5, 'swimming');
      strictEqual(result6, 'value');
      strictEqual(result7, 'deepValue');
    });
  });

  describe('appendField', () => {
    it('should append simple key-value pairs', () => {
      const store: Record<string, any> = {};
      appendField(store, 'field1', 'value1');
      appendField(store, 'field2', 'value2');

      deepStrictEqual(store, {
        field1: 'value1',
        field2: 'value2'
      });
    });

    it('should handle duplicate keys as arrays', () => {
      const store: Record<string, any> = {};
      appendField(store, 'field', 'value1');
      appendField(store, 'field', 'value2');
      appendField(store, 'field', 'value3');

      deepStrictEqual(store, {
        field: ['value1', 'value2', 'value3']
      });
    });

    it('should handle empty bracket array notation', () => {
      const store: Record<string, any> = {};
      appendField(store, 'tags[]', 'tag1');
      appendField(store, 'tags[]', 'tag2');

      deepStrictEqual(store, {
        tags: ['tag1', 'tag2']
      });
    });

    it('should handle nested object notation', () => {
      const store: Record<string, any> = {};
      appendField(store, 'user[name]', 'Alice');
      appendField(store, 'user[address][city]', 'Paris');

      deepStrictEqual(store, {
        user: {
          name: 'Alice',
          address: {
            city: 'Paris'
          }
        }
      });
    });

    it('should preserve repeated nested object values as arrays', () => {
      const store: Record<string, any> = {};
      const firstFile = { filename: 'first.txt', size: 1 };
      const secondFile = { filename: 'second.txt', size: 2 };

      appendField(store, 'user[file]', firstFile);
      appendField(store, 'user[file]', secondFile);

      deepStrictEqual(store, {
        user: {
          file: [firstFile, secondFile]
        }
      });
    });

    it('should handle array index notation', () => {
      const store: Record<string, any> = {};
      appendField(store, 'items[0]', 'first');
      appendField(store, 'items[1]', 'second');

      deepStrictEqual(store, {
        items: ['first', 'second']
      });
    });

    it('should handle complex nested structures with arrays and objects', () => {
      const store: Record<string, any> = {};
      appendField(store, 'users[0][name]', 'Alice');
      appendField(store, 'users[0][roles][]', 'admin');
      appendField(store, 'users[0][roles][]', 'user');
      appendField(store, 'users[1][name]', 'Bob');

      deepStrictEqual(store, {
        users: [{ name: 'Alice', roles: ['admin', 'user'] }, { name: 'Bob' }]
      });
    });

    it('should prevent prototype pollution via __proto__, constructor, and prototype', () => {
      const store: Record<string, any> = {};

      appendField(store, '__proto__[polluted]', 'pwned');
      appendField(store, 'constructor[prototype][polluted]', 'pwned');
      appendField(store, 'user[__proto__][polluted]', 'pwned');
      appendField(store, '__proto__.polluted', 'pwned');
      appendField(store, 'prototype[polluted]', 'pwned');

      strictEqual(({} as any).polluted, undefined);
      strictEqual(
        Object.prototype.hasOwnProperty.call(store, '__proto__'),
        false
      );
      strictEqual(
        Object.prototype.hasOwnProperty.call(store, 'constructor'),
        false
      );
      strictEqual(
        Object.prototype.hasOwnProperty.call(store, 'prototype'),
        false
      );
    });

    it('should safely handle built-in Object prototype keys as fields', () => {
      const store: Record<string, any> = {};
      appendField(store, 'toString', 'customToString');
      appendField(store, 'hasOwnProperty', 'customHasOwnProperty');

      strictEqual(store.toString, 'customToString');
      strictEqual(store.hasOwnProperty, 'customHasOwnProperty');
      strictEqual(typeof {}.toString, 'function');
      strictEqual(typeof {}.hasOwnProperty, 'function');
    });

    it('should reject or safely handle excessively large array indices without allocating huge sparse arrays', () => {
      const store: Record<string, any> = {};
      appendField(store, 'items[4294967294]', 'hugeIndex');

      strictEqual(Array.isArray(store.items), false);
      strictEqual(store.items, undefined);
      strictEqual(store['items[4294967294]'], 'hugeIndex');
    });

    it('should gracefully handle invalid inputs', () => {
      const store: Record<string, any> = {};
      appendField(null as any, 'key', 'value');
      appendField(store, '', 'value');
      appendField(store, null as any, 'value');

      deepStrictEqual(store, {});
    });
  });

  describe('parseWebSocketMessage', () => {
    it('should parse valid JSON and XML messages', () => {
      deepStrictEqual(
        parseWebSocketMessage('{"ok":true}', {
          headers: { 'content-type': 'application/json' }
        } as any),
        { ok: true }
      );
      deepStrictEqual(
        parseWebSocketMessage('<a>1</a>', {
          headers: { 'content-type': 'application/xml' }
        } as any),
        { a: { _text: '1' } }
      );
    });

    it('should return raw message when JSON or XML is malformed', () => {
      strictEqual(
        parseWebSocketMessage('{invalid', {
          headers: { 'content-type': 'application/json' }
        } as any),
        '{invalid'
      );
      strictEqual(
        parseWebSocketMessage('<a></b>', {
          headers: { 'content-type': 'application/xml' }
        } as any),
        '<a></b>'
      );
    });
  });
});
