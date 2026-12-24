import {
  existsSync,
  lstatSync,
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

import { writeExclusiveJson } from '../../../evidence/capture/artifact-file';
import { deriveExecutionCompleteness } from '../../../evidence/capture/derive-completeness';
import {
  createSemanticBrowserStackEvidence,
  createSemanticInventory,
  createSemanticPerformanceEvidence,
  createSemanticPlaywrightEvidence,
} from './fixtures/semantic-evidence';

test.describe('Shared evidence artifact handling', () => {
  test.describe('Independent completeness derivation', () => {
    const factories = [
      { source: 'Playwright', create: createSemanticPlaywrightEvidence },
      { source: 'BrowserStack', create: createSemanticBrowserStackEvidence },
      { source: 'k6', create: createSemanticPerformanceEvidence },
    ] as const;

    for (const { source, create } of factories) {
      test(`derives complete coverage for assessed ${source} evidence`, () => {
        const evidence = create();
        evidence.completeness = 'missing';
        evidence.capabilities[0].completeness = 'missing';

        const result = deriveExecutionCompleteness(evidence, createSemanticInventory());

        expect(result).toMatchObject({
          valid: true,
          evidence: { completeness: 'complete', capabilities: [{ completeness: 'complete' }] },
          coverage: { expected: 1, complete: 1, completeness: 'complete' },
        });
        expect(evidence.completeness).toBe('missing');
        expect(evidence.capabilities[0].completeness).toBe('missing');
      });
    }

    test('derives partial full regression coverage from an incomplete set of results', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.scope = { source: 'playwright', mode: 'full' };
      expect(deriveExecutionCompleteness(evidence, createSemanticInventory())).toMatchObject({
        valid: true,
        evidence: { completeness: 'partial', capabilities: [{ completeness: 'partial' }] },
        coverage: { expected: 3, complete: 1, missing: 2, completeness: 'partial' },
      });
    });

    test('derives missing coverage without fabricating capability results', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.capabilities = [];
      expect(deriveExecutionCompleteness(evidence, createSemanticInventory())).toMatchObject({
        valid: true,
        evidence: { completeness: 'missing', capabilities: [] },
      });
    });

    test('rejects duplicate identities without returning a derived document', () => {
      const evidence = createSemanticPlaywrightEvidence();
      const results = evidence.capabilities[0].results;
      results.push(structuredClone(results[0]));
      const result = deriveExecutionCompleteness(evidence, createSemanticInventory());

      expect(result).toMatchObject({ valid: false });
      expect(result).not.toHaveProperty('evidence');
      expect(result).not.toHaveProperty('coverage');
    });
  });

  test.describe('Exclusive JSON artifacts', () => {
    let root: string;

    test.beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), 'evidence-artifact-'));
    });

    test.afterEach(() => {
      rmSync(root, { recursive: true, force: true });
    });

    test('creates a complete JSON file inside a new output directory', () => {
      const directory = join(root, 'nested', 'artifacts');
      const data = { schemaVersion: 1, value: 'fixture' };
      const file = writeExclusiveJson(directory, 'fixture-id', data);

      expect(file).toBe(join(directory, 'fixture-id.json'));
      expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(data);
      expect(readFileSync(file, 'utf8').endsWith('\n')).toBe(true);
      expect(readdirSync(directory)).toEqual(['fixture-id.json']);
    });

    test('creates an artifact without granting group or other file permissions', () => {
      const file = writeExclusiveJson(root, 'fixture-id', {});
      expect(lstatSync(file).mode & 0o077).toBe(0);
    });

    test('rejects a duplicate identifier without replacing existing bytes', () => {
      const file = writeExclusiveJson(root, 'fixture-id', { first: true });
      const original = readFileSync(file);
      expect(() => writeExclusiveJson(root, 'fixture-id', { second: true })).toThrow();
      expect(readFileSync(file)).toEqual(original);
      expect(readdirSync(root)).toEqual(['fixture-id.json']);
    });

    test('does not follow or replace an existing destination symlink', () => {
      const target = join(root, 'target.txt');
      writeFileSync(target, 'original fixture');
      symlinkSync(target, join(root, 'fixture-id.json'));
      expect(() => writeExclusiveJson(root, 'fixture-id', {})).toThrow();
      expect(readFileSync(target, 'utf8')).toBe('original fixture');
      expect(lstatSync(join(root, 'fixture-id.json')).isSymbolicLink()).toBe(true);
      expect(readdirSync(root).sort()).toEqual(['fixture-id.json', 'target.txt']);
    });

    for (const identifier of ['', '.', '..', '../escape', 'nested/file', 'nested\\file', '/absolute', 'with space', 'line\n', 'a'.repeat(129)]) {
      test(`rejects unsafe file identifier ${JSON.stringify(identifier)}`, () => {
        const directory = join(root, 'output');
        expect(() => writeExclusiveJson(directory, identifier, {})).toThrow('Unsafe evidence file identifier');
        expect(existsSync(directory)).toBe(false);
      });
    }

    test('does not create an output directory when serialisation fails', () => {
      const directory = join(root, 'output');
      const cyclic: { self?: unknown } = {};
      cyclic.self = cyclic;
      expect(() => writeExclusiveJson(directory, 'fixture-id', cyclic)).toThrow();
      expect(existsSync(directory)).toBe(false);
    });

    test('rejects an undefined JSON document before creating output', () => {
      expect(() => writeExclusiveJson(root, 'fixture-id', undefined)).toThrow('JSON-serialisable');
      expect(readdirSync(root)).toEqual([]);
    });
  });
});
