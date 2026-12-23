import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { serialiseArtifactJson } from '../../../evidence/capture/artifact-file';
import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import {
  ingestExecutionEvidence,
  MAX_INGESTION_EXECUTIONS,
  type IngestionPolicy,
} from '../../../evidence/ingestion/ingest-evidence';
import { MAX_ARTIFACT_BYTES } from '../../../evidence/ingestion/read-artifact';
import type { ExecutionEvidence } from '../../../evidence/types/execution-evidence';
import {
  createSemanticBrowserStackEvidence,
  createSemanticInventory,
  createSemanticPerformanceEvidence,
  createSemanticPlaywrightEvidence,
} from './fixtures/semantic-evidence';

const local: IngestionPolicy = { mode: 'local-preview' };

function digest(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

test.describe('Controlled evidence ingestion and aggregation', () => {
  let root: string;

  test.beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'controlled-ingestion-'));
  });

  test.afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function capture(evidence: ExecutionEvidence = createSemanticPlaywrightEvidence()) {
    const inventory = createSemanticInventory();
    const result = writeExecutionEvidence(evidence, inventory, root);
    if (!result.written) throw new Error('Unable to create fixture capture');
    return { evidence, inventory, id: evidence.executionId, file: result.file, companion: result.inventoryFile };
  }

  test('ingests and aggregates explicit Playwright, BrowserStack and k6 captures', () => {
    const captures = [
      capture(createSemanticPlaywrightEvidence()),
      capture(createSemanticBrowserStackEvidence()),
      capture(createSemanticPerformanceEvidence()),
    ];
    const result = ingestExecutionEvidence(root, captures.map(entry => entry.id), local);
    expect(result).toMatchObject({
      valid: true, mode: 'local-preview',
      aggregation: {
        executions: [
          { source: 'browserstack', coverage: { expected: 1, complete: 1 } },
          { source: 'playwright', coverage: { expected: 1, complete: 1 } },
          { source: 'k6', coverage: { expected: 1, complete: 1 } },
        ],
        capabilities: [
          { capabilityId: 'api-performance', executionIds: [captures[2].id] },
          { capabilityId: 'standalone-ui', executionIds: [captures[1].id, captures[0].id] },
        ],
      },
    });
  });

  test('does not scan, ingest or modify unrelated legacy artefacts', () => {
    const selected = capture();
    const legacy = join(root, 'unassociated.json');
    writeFileSync(legacy, '{}');
    const originalEvidence = readFileSync(selected.file);
    const originalCompanion = readFileSync(selected.companion);

    expect(ingestExecutionEvidence(root, [selected.id], local)).toMatchObject({
      valid: true, aggregation: { executions: [{ executionId: selected.id }] },
    });
    expect(readFileSync(legacy, 'utf8')).toBe('{}');
    expect(readFileSync(selected.file)).toEqual(originalEvidence);
    expect(readFileSync(selected.companion)).toEqual(originalCompanion);
  });

  test('accepts a matched independently supplied inventory in reference-checked mode', () => {
    const selected = capture();
    expect(ingestExecutionEvidence(root, [selected.id], {
      mode: 'reference-checked',
      references: new Map([[selected.id, selected.inventory]]),
    })).toMatchObject({ valid: true, mode: 'reference-checked' });
  });

  test('requires an independent reference for every execution in reference-checked mode', () => {
    const selected = capture();
    expect(ingestExecutionEvidence(root, [selected.id], {
      mode: 'reference-checked', references: new Map(),
    })).toEqual({ valid: false, error: { code: 'REFERENCE_INVENTORY_MISSING', executionId: selected.id } });
  });

  test('rejects an independent inventory mismatch outside the targeted scope', () => {
    const selected = capture();
    selected.inventory.playwright.pop();
    expect(ingestExecutionEvidence(root, [selected.id], {
      mode: 'reference-checked', references: new Map([[selected.id, selected.inventory]]),
    })).toEqual({ valid: false, error: { code: 'REFERENCE_INVENTORY_MISMATCH', executionId: selected.id } });
  });

  test('rejects a missing evidence file', () => {
    const selected = capture();
    rmSync(selected.file);
    expect(ingestExecutionEvidence(root, [selected.id], local)).toEqual({
      valid: false, error: { code: 'ASSOCIATION_REJECTED', executionId: selected.id, reason: 'MISSING_EVIDENCE' },
    });
  });

  test('rejects legacy evidence without its companion directory', () => {
    const selected = capture();
    rmSync(join(root, 'inventories'), { recursive: true });
    expect(ingestExecutionEvidence(root, [selected.id], local)).toEqual({
      valid: false,
      error: { code: 'ASSOCIATION_REJECTED', executionId: selected.id, reason: 'MISSING_INVENTORY_ASSOCIATION' },
    });
  });

  test('rejects an entire selected batch when one association is missing', () => {
    const first = capture();
    const second = capture(createSemanticBrowserStackEvidence());
    rmSync(second.companion);
    const result = ingestExecutionEvidence(root, [first.id, second.id], local);
    expect(result).toMatchObject({ valid: false, error: { code: 'ASSOCIATION_REJECTED', executionId: second.id } });
    expect(result).not.toHaveProperty('aggregation');
  });

  test('rejects modified evidence even if its claims remain semantically valid', () => {
    const selected = capture();
    writeFileSync(selected.file, Buffer.concat([readFileSync(selected.file), Buffer.from('\n')]));
    expect(ingestExecutionEvidence(root, [selected.id], local)).toMatchObject({
      valid: false, error: { code: 'ASSOCIATION_REJECTED', reason: 'EVIDENCE_DIGEST_MISMATCH' },
    });
  });

  test('rejects digest-matching but structurally invalid inventories', () => {
    const selected = capture();
    const companion = JSON.parse(readFileSync(selected.companion, 'utf8'));
    const inventory = { unrelated: true };
    writeFileSync(selected.companion, serialiseArtifactJson({
      ...companion, inventory, inventorySha256: digest(serialiseArtifactJson(inventory)),
    }));
    expect(ingestExecutionEvidence(root, [selected.id], local)).toMatchObject({
      valid: false, error: { code: 'INVALID_INVENTORY', executionId: selected.id, instancePath: '' },
    });
  });

  test('revalidates semantically inconsistent evidence even when its digest matches', () => {
    const selected = capture();
    const evidence = createSemanticPlaywrightEvidence();
    evidence.capabilities[0].results[0].outcome = 'failed';
    const serialised = serialiseArtifactJson(evidence);
    const companion = JSON.parse(readFileSync(selected.companion, 'utf8'));
    writeFileSync(selected.file, serialised);
    writeFileSync(selected.companion, serialiseArtifactJson({
      ...companion, evidenceSha256: digest(serialised),
    }));

    expect(ingestExecutionEvidence(root, [selected.id], local)).toMatchObject({
      valid: false, error: {
        code: 'AGGREGATION_REJECTED', error: {
          code: 'INVALID_EXECUTION_EVIDENCE',
          validation: { stage: 'semantic', phase: 'outcomes' },
        },
      },
    });
  });

  test('rejects invalid selections before reading any artefact', () => {
    for (const selection of [
      [], ['../outside'], ['a', 'a'], Array.from({ length: MAX_INGESTION_EXECUTIONS + 1 }, (_, i) => `id-${i}`),
    ]) {
      expect(ingestExecutionEvidence(root, selection, local)).toEqual({
        valid: false, error: { code: 'INVALID_SELECTION' },
      });
    }
  });

  test('rejects a symlinked evidence directory', () => {
    const selected = capture();
    const alias = join(root, 'alias');
    symlinkSync(root, alias);
    expect(ingestExecutionEvidence(alias, [selected.id], local)).toEqual({
      valid: false, error: { code: 'UNSAFE_DIRECTORY' },
    });
  });

  test('rejects a symlinked inventory directory', () => {
    const selected = capture();
    const directory = join(root, 'inventories');
    rmSync(directory, { recursive: true });
    const alternative = join(root, 'alternative');
    mkdirSync(alternative);
    symlinkSync(alternative, directory);
    expect(ingestExecutionEvidence(root, [selected.id], local)).toEqual({
      valid: false, error: { code: 'UNSAFE_DIRECTORY' },
    });
  });

  for (const artifact of ['evidence', 'inventory'] as const) {
    test(`rejects a symlinked ${artifact} artefact`, () => {
      const selected = capture();
      const file = artifact === 'evidence' ? selected.file : selected.companion;
      const target = join(root, 'target.json');
      writeFileSync(target, readFileSync(file));
      rmSync(file);
      symlinkSync(target, file);

      expect(ingestExecutionEvidence(root, [selected.id], local)).toEqual({
        valid: false, error: {
          code: 'ARTIFACT_READ_REJECTED', executionId: selected.id,
          artifact, reason: 'UNSAFE_ARTIFACT',
        },
      });
    });

    test(`rejects an oversized ${artifact} artefact before reading it`, () => {
      const selected = capture();
      const file = artifact === 'evidence' ? selected.file : selected.companion;
      truncateSync(file, MAX_ARTIFACT_BYTES + 1);
      expect(ingestExecutionEvidence(root, [selected.id], local)).toEqual({
        valid: false, error: {
          code: 'ARTIFACT_READ_REJECTED', executionId: selected.id,
          artifact, reason: 'ARTIFACT_TOO_LARGE',
        },
      });
    });
  }
});
