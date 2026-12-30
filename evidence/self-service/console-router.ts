import { buildConsoleCatalogue } from './console-catalogue';
import { isReservationId } from './correlation';
import { validateExecutionRequest } from './execution-contract';
import { authorizeJsonMutation, type ProtectedRequest } from './request-security';
import { record } from './server-http';

export const COORDINATOR_INSTANCE = 'self-service-execution-v1';
export const CONSOLE_ASSET_TYPES = Object.freeze({
  '/index.html': 'text/html; charset=utf-8',
  '/console.js': 'text/javascript; charset=utf-8',
  '/console-model.js': 'text/javascript; charset=utf-8',
  '/console.css': 'text/css; charset=utf-8',
  '/assets/css/portfolio.css': 'text/css; charset=utf-8',
  '/assets/js/site-navigation.js': 'text/javascript; charset=utf-8',
  '/assets/fonts/Inter-Regular.woff2': 'font/woff2',
  '/assets/fonts/Inter-Medium.woff2': 'font/woff2',
  '/assets/fonts/Inter-SemiBold.woff2': 'font/woff2',
  '/assets/fonts/InterDisplay-SemiBold.woff2': 'font/woff2',
  '/assets/fonts/LICENSE.txt': 'text/plain; charset=utf-8',
  '/assets/brand/colour-strip.svg': 'image/svg+xml',
  '/assets/brand/favicon.svg': 'image/svg+xml',
});

interface ConsoleDependencies {
  guard(request: Request): Promise<ProtectedRequest>;
  asset(request: Request): Promise<Response>;
  coordinate(path: '/start' | '/list' | '/detail', body: object): Promise<Response>;
  mode: 'live' | 'preview';
}

const headers = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

function result(body: unknown, status = 200, head = false): Response {
  return new Response(head ? null : JSON.stringify(body), {
    status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function error(status: number, head = false): Response {
  const messages: Record<number, string> = {
    400: 'invalid-request', 401: 'authentication-required', 403: 'access-denied',
    404: 'not-found', 405: 'method-not-allowed', 415: 'unsupported-media-type',
    503: 'unavailable',
  };
  return result({ error: messages[status] ?? 'unavailable' }, status, head);
}

export function parseConsoleSubmission(body: unknown) {
  const value = record(body);
  if (!value || Object.keys(value).length !== 2 || !Object.hasOwn(value, 'key') ||
      !Object.hasOwn(value, 'request') || !isReservationId(value.key)) return undefined;
  const validated = validateExecutionRequest(value.request);
  if (!validated.valid) return undefined;
  return { key: value.key, request: validated.request };
}

/** Every route, including static files and unknown paths, crosses the guard.
 * Only the local preview harness supplies a simulated guard. The deployed
 * entrypoint always instantiates the signed Access authenticator. */
export function createConsoleRouter(deps: ConsoleDependencies) {
  return async (request: Request): Promise<Response> => {
    const head = request.method === 'HEAD';
    try {
      const url = new URL(request.url);
      const auth = request.method === 'POST' ?
        await authorizeJsonMutation(request, deps.guard) : await deps.guard(request);
      if (!auth.authorized) return error(auth.status, head);
      if (url.search) return error(404, head);
      const path = url.pathname;
      if (request.method === 'POST') {
        if (path !== '/api/executions') return error(404);
        const submission = parseConsoleSubmission('body' in auth ? auth.body : undefined);
        if (!submission) return error(400);
        return await coordinate('/start', { subject: auth.subject, ...submission });
      }
      if (request.method !== 'GET' && !head) return error(405);
      if (path === '/api/catalogue') return result({ mode: deps.mode, categories: buildConsoleCatalogue() }, 200, head);
      if (path === '/api/executions') return head ? result({}, 200, true) : await coordinate('/list', { subject: auth.subject });
      const detail = /^\/api\/executions\/([^/]+)$/.exec(path);
      if (detail) {
        if (!isReservationId(detail[1])) return error(404, head);
        return head ? error(405, true) : await coordinate('/detail', { subject: auth.subject, id: detail[1] });
      }
      const assetPath = path === '/' ? '/index.html' : path;
      if (!Object.hasOwn(CONSOLE_ASSET_TYPES, assetPath)) return error(404, head);
      // Never forward cookies, authorization assertions or arbitrary URLs.
      const asset = await deps.asset(new Request(new URL(assetPath, url.origin), { method: head ? 'HEAD' : 'GET' }));
      if (asset.status !== 200) return error(asset.status === 404 ? 404 : 503, head);
      return new Response(head ? null : asset.body, {
        headers: { ...headers, 'Content-Type': CONSOLE_ASSET_TYPES[assetPath as keyof typeof CONSOLE_ASSET_TYPES] },
      });
    } catch {
      return error(503, head);
    }
  };
  async function coordinate(path: '/start' | '/list' | '/detail', body: object) {
    const response = await deps.coordinate(path, body);
    if (response.status !== 200) return error(response.status === 404 ? 404 : response.status === 400 ? 400 : 503);
    // Only the private coordinator's typed, sanitised JSON responses are
    // exposed. Do not forward any binding headers or provider diagnostics.
    return new Response(response.body, {
      headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}
