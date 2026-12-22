import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import {
  createSemanticBrowserStackEvidence,
  createSemanticInventory,
  createSemanticPerformanceEvidence,
  createSemanticPlaywrightEvidence,
} from './fixtures/semantic-evidence';

test.describe('Validated evidence artifact writing', () => {
  let root: string;
  let output: string;

  test.beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'validated-evidence-'));
    output = join(root, 'results');
  });

  test.afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const factories = [
    { source: 'Playwright', create: createSemanticPlaywrightEvidence },
    { source: 'BrowserStack', create: createSemanticBrowserStackEvidence },
    { source: 'k6', create: createSemanticPerformanceEvidence },
  ] as const;

  for (const { source, create } of factories) {
    test(`writes a validated ${source} document without modifying the supplied evidence`, () => {
      const evidence = create();
      const before = structuredClone(evidence);
      const result = writeExecutionEvidence(evidence, createSemanticInventory(), output);

      expect(result).toMatchObject({
        written: true,
        coverage: { expected: 1, complete: 1, completeness: 'complete' },
      });

      if (!result.written) throw new Error('Expected validated evidence artifact');

      expect(JSON.parse(readFileSync(result.file, 'utf8'))).toEqual(before);
      expect(evidence).toEqual(before);
    });
  }

  test('refuses schema-invalid evidence without creating output', () => {
    const result = writeExecutionEvidence({}, createSemanticInventory(), output);
    expect(result).toMatchObject({ written: false, validation: { valid: false, stage: 'schema' } });
    expect(existsSync(output)).toBe(false);
  });

  test('refuses semantic-invalid evidence without creating output', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.capabilities[0].results[0].outcome = 'expected-failure';
    const result = writeExecutionEvidence(evidence, createSemanticInventory(), output);
    expect(result).toMatchObject({ written: false, validation: { valid: false, stage: 'semantic', phase: 'outcomes' } });
    expect(existsSync(output)).toBe(false);
  });

  test('writes valid evidence of a failed test', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.capabilities[0].results[0].outcome = 'failed';
    evidence.capabilities[0].results[0].attempts[0].status = 'failed';
    expect(writeExecutionEvidence(evidence, createSemanticInventory(), output)).toMatchObject({
      written: true, coverage: { complete: 1, completeness: 'complete' },
    });
  });

  test('writes valid evidence of a failed-to-start execution', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.executionStatus = 'failed-to-start';
    evidence.completeness = 'missing';
    evidence.capabilities = [];
    expect(writeExecutionEvidence(evidence, createSemanticInventory(), output)).toMatchObject({
      written: true, coverage: { missing: 1, completeness: 'missing' },
    });
  });

  test('does not overwrite a previously validated artifact', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const first = writeExecutionEvidence(evidence, createSemanticInventory(), output);
    expect(first.written).toBe(true);
    if (!first.written) throw new Error('Expected first artifact');
    const original = readFileSync(first.file);

    evidence.finishedAt = '2026-12-21T18:05:00Z';
    expect(() => writeExecutionEvidence(evidence, createSemanticInventory(), output)).toThrow();
    expect(readFileSync(first.file)).toEqual(original);
  });

  test('rejects unsafe identifiers at the file boundary', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.executionId = '../outside';
    expect(() => writeExecutionEvidence(evidence, createSemanticInventory(), output)).toThrow('Unsafe evidence file identifier');
    expect(existsSync(output)).toBe(false);
  });
});
