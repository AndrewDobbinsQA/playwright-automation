// Shared server-only primitives for the Workers adapters. No Node.js runtime
// dependencies, generic public proxy, or upstream diagnostics.
export type ServerFetch = typeof fetch;

export function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

export const UPSTREAM_TIMEOUT_MS = 10_000;

export async function readBoundedJson(
  message: Request | Response, limit: number,
): Promise<unknown> {
  const length = message.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) {
    throw new Error('JSON body exceeds limit');
  }
  if (!message.body) throw new Error('Missing JSON body');
  const reader = message.body.getReader();
  const bytes = new Uint8Array(limit);
  let used = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (used + value.byteLength > limit) throw new Error('JSON body exceeds limit');
      bytes.set(value, used);
      used += value.byteLength;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, used)));
  } catch (error) {
    // Don't continue consuming an untrusted or oversized stream.
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export function positiveId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
