import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { serialiseArtifactJson } from '../../../evidence/capture/artifact-file';
import {
  INVENTORY_ASSOCIATION_VERSION,
  INVENTORY_DIRECTORY,
  verifyExecutionInventoryAssociation,
  type ExecutionInventoryAssociation,
} from '../../../evidence/capture/inventory-association';
import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import type { ExecutionEvidence } from '../../../evidence/types/execution-evidence';
import {
  createSemanticBrowserStackEvidence,
  createSemanticInventory,
  createSemanticPerformanceEvidence,
  createSemanticPlaywrightEvidence,
} from './fixtures/semantic-evidence';

function digest(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function bytes(value: unknown): Buffer {
  return Buffer.from(serialiseArtifactJson(value), 'utf8');
}

test.describe('Persistent execution inventory association', () => {
  let root: string;
  let output: string;

  test.beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'evidence-inventory-association-'));
    output = join(root, 'results');
  });

  test.afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function paths(executionId: string) {
    return {
      file: join(output, `${executionId}.json`),
      inventoryFile: join(output, INVENTORY_DIRECTORY, `${executionId}.json`),
    };
  }

  function capture(evidence: ExecutionEvidence = createSemanticPlaywrightEvidence()) {
    const inventory = createSemanticInventory();
    const written = writeExecutionEvidence(evidence, inventory, output);
    expect(written.written).toBe(true);
    if (!written.written) throw new Error('Expected validated capture');
    const evidenceBytes = readFileSync(written.file);
    const inventoryBytes = readFileSync(written.inventoryFile);
    const association: ExecutionInventoryAssociation = JSON.parse(inventoryBytes.toString('utf8'));

    return {
      evidence,
      inventory,
      written,
      evidenceBytes,
      inventoryBytes,
      association,
    };
  }

  const factories = [
    { source: 'Playwright', create: createSemanticPlaywrightEvidence },
    { source: 'BrowserStack', create: createSemanticBrowserStackEvidence },
    { source: 'k6', create: createSemanticPerformanceEvidence },
  ] as const;

  for (const { source, create } of factories) {
    test(`persists and associates exact ${source} evidence and reference inventory`, () => {
      const original = create();
      const before = structuredClone(original);
      const captured = capture(original);
      const { inventory, written, evidenceBytes, inventoryBytes, association } = captured;

      expect(written).toMatchObject(paths(original.executionId));
      expect(JSON.parse(evidenceBytes.toString('utf8'))).toEqual(before);
      expect(original).toEqual(before);
      // The complete expected inventory is retained, not merely the targeted
      // selection or the inventory entries observed in this particular run.
      expect(association).toEqual({
        associationVersion: INVENTORY_ASSOCIATION_VERSION,
        executionId: original.executionId,
        evidenceSha256: digest(evidenceBytes),
        inventorySha256: digest(bytes(inventory)),
        inventory,
      });
      expect(verifyExecutionInventoryAssociation(
        original.executionId, evidenceBytes, inventoryBytes,
      )).toEqual({ matched: true, evidence: before, inventory });
    });
  }

  test('retains the original framework revision and independent full inventory', () => {
    const inventory = createSemanticInventory();
    const original = structuredClone(inventory);
    const evidence = createSemanticPlaywrightEvidence();

    const written = writeExecutionEvidence(evidence, inventory, output);
    if (!written.written) throw new Error('Expected capture');
    expect(inventory).toEqual(original);

    inventory.framework.commitSha = 'c'.repeat(40);
    inventory.playwright.pop();

    const persisted = JSON.parse(readFileSync(written.inventoryFile, 'utf8'));
    expect(persisted.inventory).toEqual(original);
    expect(persisted.inventory.framework).toEqual(evidence.provenance.framework);
  });

  test('preserves both documents with private file permissions', () => {
    const { written } = capture();
    for (const file of [written.file, written.inventoryFile]) {
      expect(lstatSync(file).mode & 0o077).toBe(0);
    }
    expect(readdirSync(output).sort()).toEqual(
      [INVENTORY_DIRECTORY, 'fixture-playwright-execution.json'].sort(),
    );
    expect(readdirSync(join(output, INVENTORY_DIRECTORY))).toEqual(['fixture-playwright-execution.json']);
  });

  test('persists valid missing evidence and does not fabricate results', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.executionStatus = 'failed-to-start';
    evidence.completeness = 'missing';
    evidence.capabilities = [];

    const { written, evidenceBytes, inventoryBytes } = capture(evidence);
    expect(written.coverage).toMatchObject({ expected: 1, missing: 1, completeness: 'missing' });
    expect(verifyExecutionInventoryAssociation(evidence.executionId, evidenceBytes, inventoryBytes)).toMatchObject({
      matched: true, evidence: { executionStatus: 'failed-to-start', capabilities: [] },
    });
  });

  test('creates neither file when schema validation rejects the input', () => {
    const result = writeExecutionEvidence({}, createSemanticInventory(), output);
    expect(result).toMatchObject({ written: false, validation: { stage: 'schema' } });
    expect(existsSync(output)).toBe(false);
  });

  test('creates neither file when semantic validation rejects the input', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.capabilities[0].results[0].outcome = 'expected-failure';

    expect(writeExecutionEvidence(evidence, createSemanticInventory(), output)).toMatchObject({
      written: false, validation: { stage: 'semantic' },
    });
    expect(existsSync(output)).toBe(false);
  });

  test('revalidates against the serialised inventory rather than relying on the original object', () => {
    const inventory = createSemanticInventory();
    const changed = structuredClone(inventory);
    changed.framework.commitSha = 'c'.repeat(40);
    Object.defineProperty(inventory, 'toJSON', { value: () => changed });

    expect(writeExecutionEvidence(createSemanticPlaywrightEvidence(), inventory, output)).toMatchObject({
      written: false, validation: { stage: 'semantic', phase: 'execution' },
    });
    expect(existsSync(output)).toBe(false);
  });

  test('does not overwrite either document for a repeated execution ID', () => {
    const original = capture();
    original.evidence.finishedAt = '2026-12-21T18:05:00Z';

    expect(() => writeExecutionEvidence(original.evidence, original.inventory, output)).toThrow();
    expect(readFileSync(original.written.file)).toEqual(original.evidenceBytes);
    expect(readFileSync(original.written.inventoryFile)).toEqual(original.inventoryBytes);
  });

  test('does not retrospectively attach an inventory to a legacy evidence file', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const { file, inventoryFile } = paths(evidence.executionId);
    mkdirSync(output);
    writeFileSync(file, bytes(evidence));

    expect(() => writeExecutionEvidence(evidence, createSemanticInventory(), output)).toThrow();
    expect(readFileSync(file)).toEqual(bytes(evidence));
    expect(existsSync(inventoryFile)).toBe(false);
  });

  test('does not publish new evidence over an orphaned companion', () => {
    const original = capture();
    rmSync(original.written.file);

    expect(() => writeExecutionEvidence(original.evidence, original.inventory, output)).toThrow();
    expect(existsSync(original.written.file)).toBe(false);
    expect(readFileSync(original.written.inventoryFile)).toEqual(original.inventoryBytes);
  });

  test('does not publish evidence when inventory persistence is blocked', () => {
    const evidence = createSemanticPlaywrightEvidence();
    mkdirSync(output);
    writeFileSync(join(output, INVENTORY_DIRECTORY), 'not a directory');

    expect(() => writeExecutionEvidence(evidence, createSemanticInventory(), output)).toThrow();
    expect(existsSync(paths(evidence.executionId).file)).toBe(false);
    expect(readFileSync(join(output, INVENTORY_DIRECTORY), 'utf8')).toBe('not a directory');
  });

  test('does not overwrite or follow a companion destination symlink', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const { file, inventoryFile } = paths(evidence.executionId);
    const target = join(root, 'original.txt');
    writeFileSync(target, 'original');
    mkdirSync(join(output, INVENTORY_DIRECTORY), { recursive: true });
    symlinkSync(target, inventoryFile);

    expect(() => writeExecutionEvidence(evidence, createSemanticInventory(), output)).toThrow();
    expect(existsSync(file)).toBe(false);
    expect(lstatSync(inventoryFile).isSymbolicLink()).toBe(true);
    expect(readFileSync(target, 'utf8')).toBe('original');
  });

  test('rejects even a dangling evidence destination symlink before writing its inventory', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const { file, inventoryFile } = paths(evidence.executionId);
    mkdirSync(output);
    symlinkSync(join(root, 'nonexistent.json'), file);

    expect(() => writeExecutionEvidence(evidence, createSemanticInventory(), output)).toThrow();
    expect(lstatSync(file).isSymbolicLink()).toBe(true);
    expect(existsSync(inventoryFile)).toBe(false);
  });

  test('rejects an unsafe identifier before creating any files', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.executionId = '../outside';

    expect(() => writeExecutionEvidence(evidence, createSemanticInventory(), output)).toThrow();
    expect(existsSync(output)).toBe(false);
  });

  test('reports missing evidence for an orphaned inventory', () => {
    const { evidence, inventoryBytes } = capture();
    expect(verifyExecutionInventoryAssociation(evidence.executionId, undefined, inventoryBytes)).toEqual({
      matched: false, code: 'MISSING_EVIDENCE',
    });
  });

  test('reports an unassociated historical evidence file', () => {
    const { evidence, evidenceBytes } = capture();
    expect(verifyExecutionInventoryAssociation(evidence.executionId, evidenceBytes, undefined)).toEqual({
      matched: false, code: 'MISSING_INVENTORY_ASSOCIATION',
    });
  });

  test('rejects unsafe selected identities before inspecting file contents', () => {
    expect(verifyExecutionInventoryAssociation('../outside', undefined, undefined)).toEqual({
      matched: false, code: 'UNSAFE_EXECUTION_ID',
    });
  });

  for (const malformed of [
    Buffer.from('{"executionId":'),
    Buffer.from([0xc3, 0x28]),
  ]) {
    test(`rejects malformed evidence bytes ${malformed.toString('hex')}`, () => {
      const { evidence, inventoryBytes } = capture();
      expect(verifyExecutionInventoryAssociation(evidence.executionId, malformed, inventoryBytes)).toEqual({
        matched: false, code: 'INVALID_EVIDENCE_JSON',
      });
    });

    test(`rejects malformed companion bytes ${malformed.toString('hex')}`, () => {
      const { evidence, evidenceBytes } = capture();
      expect(verifyExecutionInventoryAssociation(evidence.executionId, evidenceBytes, malformed)).toEqual({
        matched: false, code: 'INVALID_INVENTORY_ASSOCIATION_JSON',
      });
    });
  }

  test('rejects an unsupported companion version', () => {
    const { evidence, evidenceBytes, association } = capture();
    expect(verifyExecutionInventoryAssociation(evidence.executionId, evidenceBytes, bytes({
      ...association, associationVersion: 2,
    }))).toEqual({ matched: false, code: 'UNSUPPORTED_ASSOCIATION_VERSION' });
  });

  for (const invalid of [
    { label: 'array', modify: (_: ExecutionInventoryAssociation) => [] },
    { label: 'unexpected property', modify: (a: ExecutionInventoryAssociation) => ({ ...a, extra: true }) },
    { label: 'missing digest', modify: (a: ExecutionInventoryAssociation) => ({ ...a, inventorySha256: undefined }) },
    { label: 'malformed digest', modify: (a: ExecutionInventoryAssociation) => ({ ...a, evidenceSha256: 'abc' }) },
    { label: 'null inventory', modify: (a: ExecutionInventoryAssociation) => ({ ...a, inventory: null }) },
  ]) {
    test(`rejects invalid association structure: ${invalid.label}`, () => {
      const { evidence, evidenceBytes, association } = capture();
      expect(verifyExecutionInventoryAssociation(
        evidence.executionId, evidenceBytes, bytes(invalid.modify(association)),
      )).toEqual({ matched: false, code: 'INVALID_INVENTORY_ASSOCIATION' });
    });
  }

  test('rejects a companion from a different execution even if its inventory is identical', () => {
    const first = capture();
    const second = capture(createSemanticBrowserStackEvidence());
    expect(verifyExecutionInventoryAssociation(
      first.evidence.executionId, first.evidenceBytes, second.inventoryBytes,
    )).toEqual({ matched: false, code: 'EXECUTION_ID_MISMATCH' });
  });

  test('rejects evidence with an identity different from the selected filename', () => {
    const { evidence, association, inventoryBytes } = capture();
    const changed = { ...evidence, executionId: 'another-execution' };
    expect(verifyExecutionInventoryAssociation(
      association.executionId, bytes(changed), inventoryBytes,
    )).toEqual({ matched: false, code: 'EXECUTION_ID_MISMATCH' });
  });

  test('rejects changed evidence bytes even with unchanged logical coverage', () => {
    const { evidence, evidenceBytes, inventoryBytes } = capture();
    const changed = Buffer.concat([evidenceBytes, Buffer.from('\n')]);
    expect(verifyExecutionInventoryAssociation(
      evidence.executionId, changed, inventoryBytes,
    )).toEqual({ matched: false, code: 'EVIDENCE_DIGEST_MISMATCH' });
  });

  test('does not imply structural inventory validity or authenticity from matching digests', () => {
    const { evidence, evidenceBytes, association } = capture();
    const untrustedInventory = { unrelated: true };

    expect(verifyExecutionInventoryAssociation(evidence.executionId, evidenceBytes, bytes({
      ...association,
      inventory: untrustedInventory,
      inventorySha256: digest(bytes(untrustedInventory)),
    }))).toEqual({
      matched: true, evidence, inventory: untrustedInventory,
    });
  });

  test('rejects an edited inventory even when the changed entry is outside the execution scope', () => {
    const { evidence, evidenceBytes, association } = capture();
    association.inventory.playwright.pop();

    expect(verifyExecutionInventoryAssociation(
      evidence.executionId, evidenceBytes, bytes(association),
    )).toEqual({ matched: false, code: 'INVENTORY_DIGEST_MISMATCH' });
  });
});
