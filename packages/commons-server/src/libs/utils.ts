import { search } from '@jmespath-community/jmespath';
import {
  Callback,
  generateUUID,
  Header,
  InFlightRequest,
  InvokedCallback,
  Methods,
  ParsedJSONBodyMimeTypes,
  ParsedXMLBodyMimeTypes,
  Route,
  stringIncludesArrayItems,
  Transaction
} from '@mockoon/commons';
import { Request, Response } from 'express';
import { SafeString } from 'handlebars';
import {
  IncomingHttpHeaders,
  IncomingMessage,
  OutgoingHttpHeaders
} from 'http';
import { JSONPath } from 'jsonpath-plus';
import { get as objectGet } from 'object-path';
import { isAbsolute, resolve } from 'path';
import { parse as parseUrl, URL } from 'url';
import { xml2js } from 'xml-js';
import { brotliDecompressSync, inflateSync, unzipSync } from 'zlib';
import { ServerRequest } from './requests';

export { lookup as mimeTypeLookup } from 'mime-types';
export { get as objectGetPath } from 'object-path';

/**
 * Header names whose values are redacted before transactions are exposed
 * outside of the original process trust boundary.
 *
 * Applied to:
 *  - Admin API output (SSE stream + GET /logs)
 *  - CLI / serverless transaction logs (--log-transaction)
 *
 * NOT applied to:
 *  - Desktop "Logs" tab (transactions reach the renderer through local IPC
 *    and are only visible to the user running the app)
 */
const SENSITIVE_TRANSACTION_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'api-key',
  'x-auth-token'
]);

const REDACTED_VALUE = '[REDACTED]';

/**
 * Headers whose value starts with an auth scheme (e.g. "Bearer xyz",
 * "Basic xyz"). For these, the scheme is preserved and only the credential
 * portion is redacted ("Bearer [REDACTED]"), which is useful for debugging
 * client configuration without leaking the secret.
 */
const SCHEME_PRESERVING_HEADERS = new Set([
  'authorization',
  'proxy-authorization'
]);

const redactHeaderValue = (key: string, value: string): string => {
  if (SCHEME_PRESERVING_HEADERS.has(key)) {
    const [scheme, ...rest] = value.split(' ');

    return rest.length === 0 ? REDACTED_VALUE : `${scheme} ${REDACTED_VALUE}`;
  }

  return REDACTED_VALUE;
};

/**
 * Return a copy of the given header list with sensitive values replaced.
 */
export const redactHeaders = (headers: Header[]): Header[] =>
  headers.map((header) => {
    const lowerKey = header.key.toLowerCase();

    return SENSITIVE_TRANSACTION_HEADERS.has(lowerKey)
      ? { ...header, value: redactHeaderValue(lowerKey, header.value) }
      : header;
  });

/**
 * Return a shallow copy of a transaction with sensitive request/response
 * header values redacted.
 */
export const redactTransaction = (transaction: Transaction): Transaction => ({
  ...transaction,
  request: {
    ...transaction.request,
    headers: redactHeaders(transaction.request.headers)
  },
  response: {
    ...transaction.response,
    headers: redactHeaders(transaction.response.headers)
  }
});

/**
 * Mutate the given in-flight request in place, redacting sensitive header
 * values. The input is expected to be a clone (e.g. via CloneObject) so the
 * underlying transaction reference held elsewhere stays unchanged.
 */
export const redactInFlightRequestInPlace = (
  inflightRequest: InFlightRequest
): InFlightRequest => {
  if (inflightRequest.request?.headers) {
    inflightRequest.request.headers = redactHeaders(
      inflightRequest.request.headers
    );
  }

  return inflightRequest;
};

/**
 * Transform http headers objects to Mockoon's Header key value object
 *
 * @param object
 */
const TransformHeaders = (
  headers: IncomingHttpHeaders | OutgoingHttpHeaders
): Header[] =>
  Object.keys(headers).reduce<Header[]>((newHeaders, key) => {
    const headerValue = headers[key];
    let value = '';

    if (headerValue !== undefined) {
      if (Array.isArray(headerValue)) {
        value = headerValue.join(',');
      } else {
        value = headerValue.toString();
      }
    }

    newHeaders.push({ key, value });

    return newHeaders;
  }, []);

/**
 * Sort by ascending order
 *
 * @param a
 * @param b
 */
const AscSort = (a: { key: string }, b: { key: string }) => {
  if (a.key < b.key) {
    return -1;
  } else {
    return 1;
  }
};

/**
 * Check if an Object or Array is empty
 *
 * @param obj
 */
export const IsEmpty = (obj: any) =>
  (Array.isArray(obj) || (obj instanceof Object && obj !== null)) &&
  !Object.entries(obj || {}).length;

/**
 * Decompress body based on content-encoding
 *
 * Zstd support requires Node.js 22 or higher, thus it is conditionally applied
 *
 * @param response
 */
export const DecompressBody = (response: Response) => {
  if (!response.body) {
    return response.body;
  }

  const contentEncoding = response.getHeader('content-encoding');
  let body = response.body;

  switch (contentEncoding) {
    case 'gzip':
      body = unzipSync(body);
      break;
    case 'br':
      body = brotliDecompressSync(body);
      break;
    case 'deflate':
      body = inflateSync(body);
      break;
    case 'zstd':
      {
        // eslint-disable-next-line
        const zlib = require('zlib');

        if (zlib.zstdDecompressSync) {
          body = zlib.zstdDecompressSync(body);
        }
      }
      break;
    default:
      break;
  }

  return body.toString('utf-8');
};

/**
 * Returns true if given HTTP method is a body supporting one. Otherwise false.
 * @param method
 */
export function isBodySupportingMethod(method: Methods): boolean {
  return [Methods.put, Methods.post, Methods.patch].includes(method);
}

/**
 * Creates a callback invocation record which has information
 * about the invoked details.
 * @param callback
 * @param url
 * @param requestBody
 * @param requestHeaders
 * @param fetchResponse
 * @param responseBody
 */
export function CreateCallbackInvocation(
  callback: Callback,
  url: string,
  requestBody: string | null | undefined,
  requestHeaders: Header[],
  fetchResponse: globalThis.Response,
  responseBody: any
): InvokedCallback {
  const resHeadersObj = Object.fromEntries(fetchResponse.headers.entries());

  return {
    name: callback.name,
    url,
    method: callback.method,
    requestBody,
    requestHeaders,
    status: fetchResponse.status,
    responseBody,
    responseHeaders: Object.keys(resHeadersObj).map(
      (k) => ({ key: k, value: resHeadersObj[k] }) as Header
    )
  };
}

/**
 * Creates in-flight request object.
 *
 * @param requestUuid
 * @param request
 * @param route
 */
export function CreateInFlightRequest(
  requestUuid: string,
  request: IncomingMessage,
  route: Route
): InFlightRequest {
  const parsedUrl = parseUrl(request.url || '', true);

  return {
    uuid: requestUuid,
    routeUUID: route.uuid,
    request: {
      method: (request.method as keyof typeof Methods) || 'get',
      urlPath: parsedUrl.pathname,
      route: route.endpoint,
      headers: TransformHeaders(request.headers).sort(AscSort),
      body: request.body,
      query: parsedUrl.search,
      params: [], // we don't support params yet
      queryParams: parsedUrl.query
        ? Object.keys(parsedUrl.query).map((k) => ({
            name: k,
            value: parsedUrl.query[k]
          }))
        : []
    },
    completed: false
  };
}

/**
 * Adapt an outbound callback invocation to the shared transaction log format.
 */
export function CreateCallbackTransaction(
  callback: InvokedCallback,
  statusMessage: string
): Transaction {
  // Invalid rendered URLs can themselves be the cause of a failed callback.
  let query = '';
  let queryParams = {};
  try {
    query = new URL(callback.url).search.slice(1);
    queryParams = parseUrl(callback.url, true).query;
  } catch (_error) {}

  return {
    type: 'callback',
    uuid: generateUUID(),
    timestampMs: Date.now(),
    routeUUID: '',
    routeResponseUUID: '',
    proxied: false,
    request: {
      method: callback.method,
      urlPath: callback.url,
      route: null,
      params: [],
      query,
      queryParams,
      body: callback.requestBody,
      headers: callback.requestHeaders
    },
    response: {
      statusCode: callback.status,
      statusMessage,
      headers: callback.responseHeaders,
      body: callback.responseBody
    }
  };
}

/** Create a transaction from Express req/res after the response closes. */
export function CreateTransaction(
  request: Request,
  response: Response
): Transaction {
  const requestUrl = new URL(request.originalUrl, 'http://localhost/');
  let queryString = requestUrl.search.slice(1);
  try {
    queryString = decodeURI(queryString);
  } catch (_error) {}

  return {
    request: {
      method: request.method.toLowerCase() as keyof typeof Methods,
      urlPath: requestUrl.pathname,
      route: request.effectiveRoute ? request.effectiveRoute : null,
      params: request.params
        ? Object.keys(request.params).map((paramName) => {
            const value = request.params[paramName];

            return {
              name: paramName,
              value: Array.isArray(value) ? value.join('/') : value
            };
          })
        : [],
      query: requestUrl ? queryString : null,
      queryParams: request.query,
      body: request.stringBody,
      headers: TransformHeaders(request.headers).sort(AscSort)
    },
    response: {
      statusCode: response.statusCode,
      statusMessage: response.statusMessage,
      headers: TransformHeaders(response.getHeaders()).sort(AscSort),
      body: DecompressBody(response)
    },
    routeResponseUUID: response.routeResponseUUID,
    routeUUID: response.routeUUID,
    proxied: request.proxied || false,
    timestampMs: Date.now(),
    uuid: generateUUID()
  };
}

/**
 * Convert a string to base64
 *
 * @param text
 */
export const ToBase64 = (text: string): string =>
  Buffer.from(text, 'utf-8').toString('base64');

/**
 * Convert a string to base64url
 *
 * @param text
 */
export const ToBase64URL = (text: string): string =>
  Buffer.from(text, 'utf-8').toString('base64url');

/**
 * Convert base64 to a string
 *
 * @param base64
 */
export const FromBase64 = (base64: string): string =>
  Buffer.from(base64, 'base64').toString('utf-8');

/**
 * Convert base64url to a string
 *
 * @param base64url
 */
export const FromBase64URL = (base64url: string): string =>
  Buffer.from(base64url, 'base64url').toString('utf-8');

/**
 * Extract the string value from a SafeString
 *
 * @param value
 * @returns
 */
export const fromSafeString = (value: any | SafeString) =>
  value instanceof SafeString ? value.toString() : value;

/**
 * Parse a number from a SafeString if needed.
 *
 * @param text
 * @returns
 */
export const numberFromSafeString = (text: string | SafeString) => {
  const parsedText = text instanceof SafeString ? text.toString() : text;

  return parseInt(parsedText, 10);
};

/**
 *
 * @param text
 * @returns object | null
 */
export const objectFromSafeString = (text: string | SafeString) => {
  const parsedText = text instanceof SafeString ? text.toString() : text;
  // Remove any escape slashes used to escape double-quotes or single-quotes
  // (Check test case).
  // Surround all object keys with double-quotes to make it valid JSON text.
  const objectText = parsedText
    .replace(/\\/g, '')
    .replace(/(['"])?([a-zA-Z0-9_]+)(['"])?:/g, '"$2": ');
  try {
    return JSON.parse(objectText);
  } catch (_error) {
    return null;
  }
};

/**
 * Resolve a file path relatively to the current environment folder if provided
 */
export const resolvePathFromEnvironment = (
  filePath: string,
  environmentDirectory?: string
) => {
  if (environmentDirectory && !isAbsolute(filePath)) {
    return resolve(environmentDirectory, filePath);
  }

  return filePath;
};

/**
 * Convert an object path (for the object-path lib) containing escaped dots '\.'
 * to an array of strings to allow fetching properties containing dots.
 *
 * Example:
 * 'get.a.property\.with\.dots => ['get', 'a', 'property.with.dots']
 *
 * To query an object like this:
 *
 * ```
 * {
 *   get: {
 *     a: {
 *       'property.with.dots': "value"
 *     }
 *   }
 * }
 * ```
 * @param str
 */
export const convertPathToArray = (str: string): string | string[] => {
  if (str.includes('\\.')) {
    return str
      .replace(/\\\./g, '%#%')
      .split('.')
      .map((s) => s.replace(/%#%/g, '.'));
  }

  return str;
};

/**
 * Escape special characters in a string to be used in a regex
 * Taken from Lodash escapeRegExp
 *
 * @param text
 * @returns
 */
export const escapeRegExp = (text: string) => {
  return text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
};

const matchFullTextSearch = (object: unknown, regex: RegExp): boolean => {
  if (typeof object === 'object' || typeof object === 'boolean') {
    return Object.values(object ?? []).some((value) =>
      matchFullTextSearch(value, regex)
    );
  }

  return regex.test(String(object));
};

/**
 * Perform a full text search on an object. The object can be any valid JSON type
 *
 * @param object
 * @param query
 * @returns
 */
export const fullTextSearch = (object: unknown, query: string): boolean => {
  if (typeof query !== 'string') {
    return false;
  }

  const regex = new RegExp(escapeRegExp(query), 'i');

  return matchFullTextSearch(object, regex);
};

/**
 * Validates a given JSONPath string to check if the filter expressions are safe for evaluation.
 * If no filter expression is found in the path, it returns the path as valid.
 * If filter expressions are found, each one is checked against a regular expression to ensure it is safe.
 * The function returns a boolean indicating whether the path is valid.
 *
 * If path is too long, it is considered unsafe due to the time complexity of the hasFilter check.
 *
 * @param {string} path - The JSONPath string to be validated.
 * @returns {boolean} - whether JSONPath string is safe or not
 */
export const isSafeJSONPath = (path: string): boolean => {
  /* filterRE is used to match each individual filter expression */
  const FILTER_RE = new RegExp(
    '^' +
      // eventually wrapped in parentheses: e.g. (@property === 'price')
      '[(]*' +
      // Group 1: Allow l.h.s names like - @price or @.group or @['Account Name'] or length-1 or @.match(/regex/)
      // Keys with spaces are allowed
      "(@{0,1}\\.{0,1}[_a-zA-Z0-9\\-\\[\\]\\.]*|@{0,1}\\['[_a-zA-Z0-9\\s]*'\\]|@[a-zA-Z0-9_\\s'\\-\\[\\]\\.]*.match\\(.*\\))" +
      '\\s*' + // ignore any whitespaces before the operator
      // Group 2 (optional): Supported operators ==, !=, ===, !==, <, >, <=, >=
      '(==|!=|===|!==|<|<=|>|>=)?' +
      '\\s*' + // ignore any whitespaces after the operator
      // Group 3 (optional): Supported r.h.s - single/double quoted strings, numbers, boolean, undefined,
      // reference to other properties like @. or $.
      // Keys with spaces are allowed
      "(\"[^\"]*\"|'[^']*'|[0-9.]+|@{0,1}\\${0,1}[\\.a-zA-Z0-9_\\[\\]\\s']*|true|false|undefined)?" +
      // eventually wrapped in parentheses: e.g. (@property === 'price')
      '[)]*' +
      '$'
  );

  /*
   * groupRE is used to capture each individual filter in case && or || are being used
   * Returns individual filter expression groups (value without ())
   */
  const GROUP_RE = new RegExp(
    '\\s*&&\\s*|\\s*\\|\\|\\s*', // Non capturing group matching ' && ' or ' || ' or EOL
    'g'
  );

  if (path.length > 1000) {
    return false;
  }

  const hasFilter = (/\((.*)\)/.exec(path) ?? [])[1];

  if (!hasFilter) {
    return true;
  }

  const filters = hasFilter.split(GROUP_RE);

  if (!filters) {
    return true;
  }

  let isValid = true;

  // Recursively test each filter expression
  for (let filter of filters) {
    filter = filter.trim();

    if (!FILTER_RE.test(filter)) {
      isValid = false;
    }
  }

  return isValid;
};

/**
 * Look for a value in an object or array using a path (dot notation or JSONPath).
 * If no path is provided, return the full data.
 * If the value is not found, return the default value.
 *
 * @param data
 * @param path
 * @param defaultValue
 * @returns
 */
export const getValueFromPath = (
  data: any,
  path: string,
  defaultValue: any
) => {
  if (
    (Array.isArray(data) || typeof data === 'object') &&
    typeof path === 'string' &&
    path !== ''
  ) {
    let foundValue: any;

    // Added wrap = false (Check https://github.com/mockoon/mockoon/issues/1297)
    if (path.startsWith('$')) {
      if (isSafeJSONPath(path)) {
        foundValue = JSONPath({ json: data, path: path, wrap: false });
      }
    } else {
      foundValue = objectGet(data, convertPathToArray(path));
    }

    return foundValue !== undefined ? foundValue : defaultValue;
  }

  return data;
};

/**
 * Look for a value in an object or array using JMESPath.
 *
 * @param data
 * @param path
 * @param defaultValue
 * @returns
 */
getValueFromPath.jmesPath = (data: any, path: string, defaultValue: any) => {
  if (
    (Array.isArray(data) || typeof data === 'object') &&
    typeof path === 'string' &&
    path !== ''
  ) {
    let foundValue: any;

    try {
      foundValue = search(data, path);
    } catch (_error) {
      // silently fail if the path is invalid (same as JSONPath)
    }

    // JMESPath returns null if the value is not found (unlike JSONPath which returns undefined)
    return foundValue ?? defaultValue;
  }

  return data;
};

/**
 * Look for a value in an object or array using JSONPath.
 *
 * @param data
 * @param path
 * @param defaultValue
 * @returns
 */
getValueFromPath.jsonPath = (data: any, path: string, defaultValue: any) => {
  if (
    (Array.isArray(data) || typeof data === 'object') &&
    typeof path === 'string' &&
    path !== ''
  ) {
    let foundValue: any;

    if (isSafeJSONPath(path)) {
      // Added wrap = false (Check https://github.com/mockoon/mockoon/issues/1297)
      foundValue = JSONPath({ json: data, path: path, wrap: false });
    }

    return foundValue !== undefined ? foundValue : defaultValue;
  }

  return data;
};

/**
 * Get a value from an object or array using object-path.
 *
 * @param data
 * @param path
 * @param defaultValue
 * @returns
 */
getValueFromPath.objectPath = (data: any, path: string, defaultValue: any) => {
  if (
    (Array.isArray(data) || typeof data === 'object') &&
    typeof path === 'string' &&
    path !== ''
  ) {
    const foundValue = objectGet(data, convertPathToArray(path));

    return foundValue !== undefined ? foundValue : defaultValue;
  }

  return data;
};

/**
 * Returns data based on the content type.
 *
 * @param data
 * @param contentType
 */
const parseByContentType = (data: string, contentType?: string): any => {
  if (contentType) {
    if (stringIncludesArrayItems(ParsedJSONBodyMimeTypes, contentType)) {
      return JSON.parse(data || '{}');
    } else if (stringIncludesArrayItems(ParsedXMLBodyMimeTypes, contentType)) {
      return xml2js(data, { compact: true });
    }
  }

  return data;
};

/**
 * Parses a websocket message based on the content-type specified in the socket connection.
 * We have to use this function, because this has to be called when creating a Mockoon
 * ServerRequest object from a WS connection request.
 *
 * @param messageData
 * @param request
 */
export const parseWebSocketMessage = (
  messageData: string,
  request?: IncomingMessage
): any => {
  const contentType = request?.headers['content-type'];

  return parseByContentType(messageData, contentType);
};

/**
 * Returns appropriate object by parsing it as necessary.
 * This will check content-type header and will parse messageData based on the type.
 *
 * @param data
 * @param request
 */
export const parseRequestMessage = (
  data: string,
  request?: ServerRequest
): any => {
  const contentType = request?.header('content-type') as string;

  return parseByContentType(data, contentType);
};

/**
 * Validate status code (100-999)
 *
 * @param statusCode - The status code to validate
 * @returns boolean
 */
export const isValidStatusCode = (statusCode: number): boolean => {
  return Number.isInteger(statusCode) && statusCode >= 100 && statusCode <= 999;
};

interface FormPathStep {
  type: 'object' | 'array';
  key: string | number;
  nextType?: 'object' | 'array';
  append?: boolean;
  last?: boolean;
}

const DANGEROUS_KEYS_REGEX =
  /(^|\[|\.)(__proto__|constructor|prototype)(\]|\.|$)/;

const MAX_ARRAY_INDEX = 10000;
const RE_FIRST_KEY = /^[^[]*/;
const RE_DIGIT_PATH = /^\[(\d+)\]/;
const RE_NORMAL_PATH = /^\[([^\]]+)\]/;

const isDangerousPropertyKey = (propertyKey: unknown): boolean =>
  propertyKey === '__proto__' ||
  propertyKey === 'constructor' ||
  propertyKey === 'prototype';

const setFormProperty = (
  context: Record<string | number, any>,
  key: string | number,
  value: any
) => {
  Object.defineProperty(context, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true
  });
};

const parseFormPath = (key: string): FormPathStep[] => {
  const failure = (): FormPathStep[] => {
    if (isDangerousPropertyKey(key)) {
      return [];
    }

    return [{ type: 'object', key, last: true }];
  };

  const firstKeyMatch = RE_FIRST_KEY.exec(key);
  const firstKey = firstKeyMatch ? firstKeyMatch[0] : '';
  if (!firstKey) {
    return failure();
  }

  const len = key.length;
  let pos = firstKey.length;
  let tail: FormPathStep = { type: 'object', key: firstKey };
  const steps: FormPathStep[] = [tail];

  while (pos < len) {
    if (key[pos] === '[' && key[pos + 1] === ']') {
      pos += 2;
      tail.append = true;
      if (pos !== len) {
        return failure();
      }
      continue;
    }

    const digitMatch = RE_DIGIT_PATH.exec(key.substring(pos));
    if (digitMatch !== null) {
      const index = parseInt(digitMatch[1], 10);

      if (!Number.isSafeInteger(index) || index > MAX_ARRAY_INDEX) {
        return failure();
      }

      pos += digitMatch[0].length;
      tail.nextType = 'array';
      tail = { type: 'array', key: index };
      steps.push(tail);
      continue;
    }

    const normalMatch = RE_NORMAL_PATH.exec(key.substring(pos));
    if (normalMatch !== null) {
      const segmentKey = normalMatch[1];

      if (isDangerousPropertyKey(segmentKey)) {
        return failure();
      }

      pos += normalMatch[0].length;
      tail.nextType = 'object';
      tail = { type: 'object', key: segmentKey };
      steps.push(tail);
      continue;
    }

    return failure();
  }

  tail.last = true;

  return steps;
};

const getFormValueType = (
  value: any
): 'undefined' | 'array' | 'object' | 'scalar' => {
  if (value === undefined) {
    return 'undefined';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  if (typeof value === 'object' && value !== null) {
    return 'object';
  }

  return 'scalar';
};

const setLastFormValue = (
  context: Record<string, any>,
  step: FormPathStep,
  currentValue: any,
  entryValue: any
): Record<string, any> => {
  if (isDangerousPropertyKey(step.key)) {
    return context;
  }

  switch (getFormValueType(currentValue)) {
    case 'undefined':
      if (step.append) {
        setFormProperty(context, step.key, [entryValue]);
      } else {
        setFormProperty(context, step.key, entryValue);
      }
      break;
    case 'array':
      context[step.key].push(entryValue);
      break;
    case 'object':
      if (Object.prototype.hasOwnProperty.call(currentValue, '')) {
        return setLastFormValue(
          currentValue,
          { type: 'object', key: '', last: true },
          currentValue[''],
          entryValue
        );
      }

      setFormProperty(context, step.key, [currentValue, entryValue]);
      break;
    case 'scalar':
      setFormProperty(context, step.key, [context[step.key], entryValue]);
      break;
  }

  return context;
};

const setStepFormValue = (
  context: Record<string, any>,
  step: FormPathStep,
  currentValue: any,
  entryValue: any
): any => {
  if (isDangerousPropertyKey(step.key)) {
    return context;
  }

  if (step.last) {
    return setLastFormValue(context, step, currentValue, entryValue);
  }

  switch (getFormValueType(currentValue)) {
    case 'undefined':
      if (step.nextType === 'array') {
        setFormProperty(context, step.key, []);
      } else {
        setFormProperty(context, step.key, {});
      }

      return context[step.key];
    case 'object':
      return context[step.key];
    case 'array': {
      if (step.nextType === 'array') {
        return currentValue;
      }

      const obj: Record<string, any> = {};
      setFormProperty(context, step.key, obj);
      currentValue.forEach((item: any, i: number) => {
        if (item !== undefined) {
          obj[String(i)] = item;
        }
      });

      return obj;
    }
    case 'scalar': {
      const obj: Record<string, any> = {};
      obj[''] = currentValue;
      setFormProperty(context, step.key, obj);

      return obj;
    }
  }
};

/**
 * Append a field key-value pair to a target object supporting nested bracket notation
 * (e.g. key[subkey], key[], key[0]). Safe against prototype pollution.
 *
 * @param store - The target object to append property into
 * @param key - The field key path
 * @param value - The value to append
 */
export const appendField = (
  store: Record<string, any>,
  key: string,
  value: any
): void => {
  if (!store || typeof store !== 'object' || !key || typeof key !== 'string') {
    return;
  }

  if (DANGEROUS_KEYS_REGEX.test(key)) {
    return;
  }

  const steps = parseFormPath(key);

  for (const step of steps) {
    if (
      step.key === '__proto__' ||
      step.key === 'constructor' ||
      step.key === 'prototype'
    ) {
      return;
    }
  }

  steps.reduce((context, step) => {
    if (!context || typeof context !== 'object') {
      return context;
    }

    const current = Object.prototype.hasOwnProperty.call(context, step.key)
      ? context[step.key]
      : undefined;

    return setStepFormValue(context, step, current, value);
  }, store);
};
