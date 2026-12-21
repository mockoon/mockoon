import { redactHeaders } from '@mockoon/commons';
import type { EnvironmentLog } from '../models/environment-logs.model';

export const isHarExportable = (log: EnvironmentLog) =>
  log.protocol === 'http' && !!log.response;

export const getHarLocalOrigin = (
  hostname: string,
  port: number,
  tlsEnabled: boolean
) => {
  const host = hostname || 'localhost';
  const authority =
    host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;

  return `http${tlsEnabled ? 's' : ''}://${authority}:${port}`;
};

export const getHarFilename = (request: { method: string; url: string }) => {
  const path = new URL(request.url).pathname
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .slice(0, 80)
    .replace(/^-|-$/g, '');

  return `${request.method.toLowerCase()}-${path || 'root'}.har`;
};

const redactUrlHeader = (value: string, requestUrl: URL) => {
  const reference = value.replace(/[\t\r\n]/g, '').trim();
  const hasAuthorityOnly = /^[/\\]{2}/.test(reference);
  if (!hasAuthorityOnly && !/^[a-z][a-z\d+.-]*:/i.test(reference)) {
    return reference.split(/[?#]/, 1)[0];
  }

  try {
    const url = hasAuthorityOnly
      ? new URL(reference, requestUrl)
      : new URL(reference);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return '[REDACTED]';
    }
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';

    return hasAuthorityOnly ? url.href.slice(url.protocol.length) : url.href;
  } catch {
    return '[REDACTED]';
  }
};

export const buildHar = (
  logs: EnvironmentLog[],
  getBaseUrl: (log: EnvironmentLog) => string | undefined,
  version: string,
  includeSensitiveData = false
) => ({
  log: {
    version: '1.2',
    creator: { name: 'Mockoon', version },
    comment:
      'Exported from retained Mockoon logs, not a wire capture. Timestamps are log timestamps; phase timings and wire sizes are unavailable. Review URLs and headers for sensitive data before sharing.',
    entries: logs.filter(isHarExportable).flatMap((log) => {
      const timestamp = new Date(log.timestampMs);
      if (!Number.isFinite(timestamp.getTime())) {
        return [];
      }

      let url: URL;
      try {
        if (log.type === 'callback') {
          url = new URL(log.url);
        } else {
          const baseUrl = getBaseUrl(log);
          if (!baseUrl) {
            return [];
          }
          const path = log.url.startsWith('/') ? log.url : `/${log.url}`;
          url = new URL(`${baseUrl.replace(/\/$/, '')}${path}`);
        }
      } catch {
        return [];
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return [];
      }

      if (
        includeSensitiveData &&
        log.type !== 'callback' &&
        !url.search &&
        log.request.query
      ) {
        url.search = `?${log.request.query}`;
      }
      url.username = '';
      url.password = '';
      url.hash = '';
      if (!includeSensitiveData) {
        url.search = '';
      }

      const getHeader = (
        headers: EnvironmentLog['request']['headers'],
        name: string
      ) =>
        headers.find((header) => header.key.toLowerCase() === name)?.value ??
        '';
      const exportHeaders = (headers: EnvironmentLog['request']['headers']) =>
        (includeSensitiveData ? headers : redactHeaders(headers)).map(
          ({ key, value }) => {
            const name = key.toLowerCase();

            return {
              name: key,
              value:
                !includeSensitiveData &&
                (name === 'referer' || name === 'location')
                  ? redactUrlHeader(value, url)
                  : value
            };
          }
        );
      const responseMimeType = getHeader(log.response.headers, 'content-type');
      const responseText =
        includeSensitiveData && !log.response.binaryBody
          ? log.response.body
          : undefined;

      return [
        {
          startedDateTime: timestamp.toISOString(),
          time: 0,
          request: {
            method: log.method.toUpperCase(),
            url: url.href,
            httpVersion: '',
            cookies: [],
            headers: exportHeaders(log.request.headers),
            queryString: Array.from(url.searchParams, ([name, value]) => ({
              name,
              value
            })),
            ...(includeSensitiveData && log.request.bodyUnformatted
              ? {
                  postData: {
                    mimeType: getHeader(log.request.headers, 'content-type'),
                    text: log.request.bodyUnformatted
                  }
                }
              : {}),
            headersSize: -1,
            bodySize: -1
          },
          response: {
            status: log.response.status,
            statusText: includeSensitiveData
              ? (log.response.statusMessage ?? '')
              : '',
            httpVersion: '',
            cookies: [],
            headers: exportHeaders(log.response.headers),
            content: {
              size:
                responseText === undefined
                  ? 0
                  : new TextEncoder().encode(responseText).length,
              mimeType: includeSensitiveData
                ? responseMimeType
                : responseMimeType.split(';')[0].trim(),
              text: responseText
            },
            redirectURL: includeSensitiveData
              ? getHeader(log.response.headers, 'location')
              : '',
            headersSize: -1,
            bodySize: -1
          },
          cache: {},
          timings: { send: 0, wait: 0, receive: 0 }
        }
      ];
    })
  }
});
