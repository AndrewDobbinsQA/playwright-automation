import type { AccessAuthorization } from './access-authentication';
import { readBoundedJson } from './server-http';

export const SELF_SERVICE_CSRF_HEADER = 'X-Self-Service-Request';
export const SELF_SERVICE_CSRF_VALUE = '1';
export const SELF_SERVICE_JSON_LIMIT = 2048;

export type ProtectedRequest =
  | { authorized: true; subject: string }
  | { authorized: false; status: 400 | 401 | 403 | 405 | 415 | 503 };

function validOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' && origin === url.origin && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** All console routes must pass this boundary. GET/HEAD are read-only; POST
 * accepts only same-origin JSON requests bearing the non-simple CSRF header.
 * Do not attach permissive CORS headers or handle OPTIONS as a mutation.
 */
export function createRequestGuard(
  consoleOrigin: string,
  authenticate: (request: Request) => Promise<AccessAuthorization>,
): (request: Request) => Promise<ProtectedRequest> {
  return async request => {
    if (!validOrigin(consoleOrigin)) return { authorized: false, status: 503 };
    if (new URL(request.url).origin !== consoleOrigin) return { authorized: false, status: 403 };
    if (!['GET', 'HEAD', 'POST'].includes(request.method)) return { authorized: false, status: 405 };
    if (request.method === 'POST') {
      const fetchSite = request.headers.get('Sec-Fetch-Site');
      if (request.headers.get('Origin') !== consoleOrigin ||
          (fetchSite !== null && fetchSite !== 'same-origin') ||
          request.headers.get(SELF_SERVICE_CSRF_HEADER) !== SELF_SERVICE_CSRF_VALUE) {
        return { authorized: false, status: 403 };
      }
      const mediaType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
      if (mediaType !== 'application/json') return { authorized: false, status: 415 };
      const length = request.headers.get('Content-Length');
      if (length !== null && (!/^\d+$/.test(length) || Number(length) > SELF_SERVICE_JSON_LIMIT)) {
        return { authorized: false, status: 400 };
      }
    }
    try {
      return await authenticate(request);
    } catch {
      return { authorized: false, status: 503 };
    }
  };
}

export type ProtectedJsonRequest =
  | { authorized: true; subject: string; body: unknown }
  | { authorized: false; status: 400 | 401 | 403 | 405 | 415 | 503 };

/** Authorize first, then bound the actual stream independently of the
 * Content-Length header. This helper is exclusively for JSON mutations.
 */
export async function authorizeJsonMutation(
  request: Request,
  guard: (request: Request) => Promise<ProtectedRequest>,
): Promise<ProtectedJsonRequest> {
  if (request.method !== 'POST') return { authorized: false, status: 405 };
  const authorization = await guard(request);
  if (!authorization.authorized) return authorization;
  try {
    return { ...authorization, body: await readBoundedJson(request, SELF_SERVICE_JSON_LIMIT) };
  } catch {
    return { authorized: false, status: 400 };
  }
}
