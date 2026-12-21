import { expect } from '@playwright/test';

import { validateExecutionEvidence } from '../../../evidence/validation/schema-validator';

export function expectInvalidEvidence(evidence: unknown, instancePath: string, keyword: string): void {
  const result = validateExecutionEvidence(evidence);
  expect(result.valid).toBe(false);
  if (result.valid) throw new Error('Expected schema validation to fail');
  expect(result.errors).toContainEqual(expect.objectContaining({ instancePath, keyword }));
}

export function expectValidEvidence(evidence: unknown): void {
  expect(validateExecutionEvidence(evidence)).toEqual({ valid: true, evidence });
}
