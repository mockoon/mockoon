const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Check if a hostname refers to a local loopback interface
 */
export const isLoopbackHostname = (hostname: string): boolean =>
  LOOPBACK_HOSTNAMES.has(hostname) || hostname.endsWith('.localhost');

/**
 * Normalize an API URL configured in settings.
 * Allows https: for any host and http: only for loopback hosts.
 */
export const normalizeApiUrl = (apiUrl?: string | null): string | null => {
  const trimmed = apiUrl?.trim();

  if (!trimmed) {
    return null;
  }

  try {
    const normalizedApiUrl = new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    );

    if (
      normalizedApiUrl.protocol === 'http:' &&
      !isLoopbackHostname(normalizedApiUrl.hostname)
    ) {
      return null;
    }

    normalizedApiUrl.pathname = normalizedApiUrl.pathname.replace(/\/?$/, '/');

    return normalizedApiUrl.toString();
  } catch {
    return null;
  }
};
