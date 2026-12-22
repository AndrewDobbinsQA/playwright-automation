/**
 * Only the opt-in k6 entry points export a machine-readable summary.
 * The orchestrator supplies a private, per-scenario temporary file.
 */
export function handleSummary(data: unknown): Record<string, string> {
  const file = __ENV.EVIDENCE_K6_SUMMARY_FILE;
  if (!file) throw new Error('Missing evidence summary destination');
  return { [file]: JSON.stringify(data) };
}
