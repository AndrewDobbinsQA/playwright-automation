import { decodeBase64Url, decodeJwtJson, RS256 } from './server-crypto';
import { readBoundedJson, record, type ServerFetch, UPSTREAM_TIMEOUT_MS } from './server-http';

export interface AccessConfiguration {
  /** Canonical Access team origin, not a value obtained from the token. */
  teamIssuer: string;
  audience: string;
  /** Exact verified email as recorded by Access. Never sent to the browser. */
  ownerEmail: string;
  /** Optional additional binding to the signed Access subject. */
  ownerSubject?: string;
}

export type AccessAuthorization =
  | { authorized: true; subject: string }
  | { authorized: false; status: 401 | 403 | 503 };

const denied = (status: 401 | 403 | 503): AccessAuthorization => ({ authorized: false, status });
const JWKS_CACHE_MS = 5 * 60_000;
const JWKS_ROTATION_REFRESH_MS = 30_000;
const MAX_ASSERTION_LENGTH = 12_288;

function nonEmpty(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max && value.trim() === value;
}

function validConfiguration(config: AccessConfiguration): boolean {
  return /^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.cloudflareaccess\.com$/.test(config.teamIssuer) &&
    /^[a-f0-9]{64}$/.test(config.audience) &&
    nonEmpty(config.ownerEmail, 254) && /^[^\s@]+@[^\s@]+$/.test(config.ownerEmail) &&
    (config.ownerSubject === undefined || nonEmpty(config.ownerSubject, 256));
}

function timestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function validClaims(claims: Record<string, unknown>, config: AccessConfiguration, now: number): boolean {
  return claims.iss === config.teamIssuer && claims.type === 'app' &&
    Array.isArray(claims.aud) && claims.aud.every(aud => typeof aud === 'string') &&
    claims.aud.includes(config.audience) &&
    timestamp(claims.exp) && claims.exp > now &&
    timestamp(claims.iat) && claims.iat <= now && claims.iat < claims.exp &&
    timestamp(claims.nbf) && claims.nbf <= now && claims.nbf < claims.exp &&
    nonEmpty(claims.email, 254) && nonEmpty(claims.sub, 256);
}

interface SigningKeys {
  fetchedAt: number;
  keys: Map<string, CryptoKey>;
}

/** Authenticate each operation using only the signed assertion. Cache public
 * verification keys, never authorization decisions or unverified identities.
 * Unknown keys cause a bounded refresh to support Cloudflare key rotation.
 */
export function createAccessAuthenticator(
  configuration: AccessConfiguration,
  fetcher: ServerFetch = fetch,
  clock: () => number = Date.now,
): (request: Request) => Promise<AccessAuthorization> {
  const config = { ...configuration };
  let cache: SigningKeys | undefined;

  async function fetchKeys(): Promise<SigningKeys> {
    const response = await fetcher(`${config.teamIssuer}/cdn-cgi/access/certs`, {
      method: 'GET', redirect: 'error',
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error('Signing keys unavailable');
    const body = record(await readBoundedJson(response, 32_768));
    if (!body || !Array.isArray(body.keys) || body.keys.length < 1 || body.keys.length > 10) {
      throw new Error('Invalid signing key set');
    }
    const keys = new Map<string, CryptoKey>();
    for (const value of body.keys) {
      const jwk = record(value);
      if (!jwk || !nonEmpty(jwk.kid, 256) || keys.has(jwk.kid) ||
          jwk.kty !== 'RSA' || jwk.alg !== 'RS256' || jwk.use !== 'sig' ||
          !nonEmpty(jwk.n, 2048) || !nonEmpty(jwk.e, 16)) {
        throw new Error('Invalid signing key');
      }
      // Import only the public RSA fields using the fixed verification algorithm.
      const key = await crypto.subtle.importKey('jwk', {
        kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', use: 'sig',
      }, RS256, false, ['verify']);
      if ((key.algorithm as RsaKeyAlgorithm).modulusLength < 2048) throw new Error('Weak signing key');
      keys.set(jwk.kid, key);
    }
    return { fetchedAt: clock(), keys };
  }

  return async request => {
    if (!validConfiguration(config)) return denied(503);
    const assertion = request.headers.get('Cf-Access-Jwt-Assertion');
    if (!assertion || assertion.length > MAX_ASSERTION_LENGTH) return denied(401);
    const parts = assertion.split('.');
    if (parts.length !== 3) return denied(401);
    let claims: Record<string, unknown>;
    let kid: string;
    let signature: Uint8Array<ArrayBuffer>;
    try {
      const header = record(decodeJwtJson(parts[0]));
      const payload = record(decodeJwtJson(parts[1]));
      if (!header || !payload || header.alg !== 'RS256' ||
          (header.typ !== undefined && header.typ !== 'JWT') ||
          Object.keys(header).some(key => !['alg', 'kid', 'typ'].includes(key)) ||
          !nonEmpty(header.kid, 256) ||
          !validClaims(payload, config, Math.floor(clock() / 1000))) return denied(401);
      kid = header.kid;
      claims = payload;
      signature = decodeBase64Url(parts[2]);
    } catch {
      return denied(401);
    }
    let key: CryptoKey | undefined;
    try {
      const age = cache ? clock() - cache.fetchedAt : Infinity;
      if (!cache || age < 0 || age >= JWKS_CACHE_MS ||
          (!cache.keys.has(kid) && age >= JWKS_ROTATION_REFRESH_MS)) {
        cache = await fetchKeys();
      }
      key = cache.keys.get(kid);
    } catch {
      // Never authorize using expired cached keys when their refresh fails.
      return denied(503);
    }
    if (!key) return denied(401);
    try {
      const verified = await crypto.subtle.verify(RS256, key, signature,
        new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
      if (!verified || !validClaims(claims, config, Math.floor(clock() / 1000))) return denied(401);
    } catch {
      return denied(401);
    }
    if (claims.email !== config.ownerEmail ||
        (config.ownerSubject !== undefined && claims.sub !== config.ownerSubject)) return denied(403);
    return { authorized: true, subject: claims.sub as string };
  };
}
