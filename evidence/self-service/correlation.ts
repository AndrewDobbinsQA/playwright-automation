// An opaque server-generated UUID, not an execution selector, user identity,
// idempotency key or credential. It appears only in GitHub's run display name.
export function isReservationId(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.exec(value)?.[0] === value;
}

export function correlationTitle(id: string): string {
  return `Self-service ${id}`;
}
