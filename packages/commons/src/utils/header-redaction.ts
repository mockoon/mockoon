import type { Header } from '../models/route.model';

const sensitiveHeaders = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'api-key',
  'x-auth-token'
]);

const redactedValue = '[REDACTED]';

export const redactHeaders = (headers: Header[]): Header[] =>
  headers.map((header) => {
    const name = header.key.toLowerCase();
    if (!sensitiveHeaders.has(name)) {
      return header;
    }

    if (name === 'authorization' || name === 'proxy-authorization') {
      const [scheme, ...rest] = header.value.split(' ');
      if (rest.length) {
        return { ...header, value: `${scheme} ${redactedValue}` };
      }
    }

    return { ...header, value: redactedValue };
  });
