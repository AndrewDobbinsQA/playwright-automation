import { expect, test } from '@playwright/test';

import { createPlaywrightResults, classifyPlaywrightExecution, type DiscoveredPlaywrightExecution } from '../../../evidence/adapters/playwright-results';
import { parsePlaywrightScope } from '../../../evidence/adapters/playwright-scope';
import { deriveExecutionCompleteness } from '../../../evidence/capture/derive-completeness';
import { createSemanticInventory, createSemanticPlaywrightEvidence } from './fixtures/semantic-evidence';
import type { FunctionalAttempt } from '../../../evidence/types/functional-result';

function fixture() {
  const inventory = createSemanticInventory();
  const expected = inventory.playwright;
  const discovered: DiscoveredPlaywrightExecution[] = expected.map((entry, index) => ({
    ...structuredClone(entry), nativeId: `native-${index}`, tags: [],
  }));
  return { inventory, expected, discovered };
}

function attempt(overrides: Partial<FunctionalAttempt> = {}): FunctionalAttempt {
  return {
    retry: 0, status: 'passed', durationMs: 20, expectedStatus: 'passed',
    expectedFailure: { status: 'not-applicable' }, ...overrides,
  };
}

test.describe('Playwright evidence scope', () => {
  test('defaults to full execution', () => {
    expect(parsePlaywrightScope()).toEqual({ source: 'playwright', mode: 'full' });
  });

  test('accepts an explicit targeted scope', () => {
    const scope = { source: 'playwright', mode: 'targeted', projects: ['chromium'], testIds: ['canonical'] };
    expect(parsePlaywrightScope(JSON.stringify(scope))).toEqual(scope);
  });

  test('accepts a project-only targeted scope', () => {
    const scope = { source: 'playwright', mode: 'targeted', projects: ['api', 'database'] };
    expect(parsePlaywrightScope(JSON.stringify(scope))).toEqual(scope);
  });

  for (const [name, value] of [
    ['malformed JSON', '{'],
    ['empty value', ''],
    ['null', 'null'],
    ['array', '[]'],
    ['other source', '{"source":"browserstack","mode":"full"}'],
    ['other mode', '{"source":"playwright","mode":"unknown"}'],
    ['full with filter', '{"source":"playwright","mode":"full","projects":["chromium"]}'],
    ['missing projects', '{"source":"playwright","mode":"targeted"}'],
    ['empty projects', '{"source":"playwright","mode":"targeted","projects":[]}'],
    ['duplicate projects', '{"source":"playwright","mode":"targeted","projects":["api","api"]}'],
    ['unknown project', '{"source":"playwright","mode":"targeted","projects":["unknown"]}'],
    ['empty test IDs', '{"source":"playwright","mode":"targeted","projects":["api"],"testIds":[]}'],
    ['duplicate test IDs', '{"source":"playwright","mode":"targeted","projects":["api"],"testIds":["a","a"]}'],
    ['numeric test ID', '{"source":"playwright","mode":"targeted","projects":["api"],"testIds":[1]}'],
    ['whitespace test ID', '{"source":"playwright","mode":"targeted","projects":["api"],"testIds":[" "]}'],
    ['unknown property', '{"source":"playwright","mode":"targeted","projects":["api"],"filter":"x"}'],
  ]) {
    test(`rejects ${name}`, () => expect(() => parsePlaywrightScope(value)).toThrow());
  }
});

test.describe('Playwright evidence collection', () => {
  test('rejects incomplete discovery instead of claiming a full scope', () => {
    const { expected, discovered } = fixture();
    expect(() => createPlaywrightResults(expected, discovered.slice(0, 1))).toThrow('scope');
  });

  test('rejects discovery outside the selected scope', () => {
    const { expected, discovered } = fixture();
    expect(() => createPlaywrightResults(expected.slice(0, 1), discovered)).toThrow('inventory');
  });

  test('rejects a duplicate native execution', () => {
    const { expected, discovered } = fixture();
    discovered[1].nativeId = discovered[0].nativeId;
    expect(() => createPlaywrightResults(expected, discovered)).toThrow('Duplicate');
  });

  test('rejects a duplicate canonical execution', () => {
    const { expected, discovered } = fixture();
    expect(() => createPlaywrightResults(expected, [...discovered, { ...discovered[0], nativeId: 'extra' }])).toThrow('Duplicate');
  });

  test('rejects duplicate expected inventory', () => {
    const { expected, discovered } = fixture();
    expect(() => createPlaywrightResults([...expected, expected[0]], discovered)).toThrow('Duplicate');
  });

  test('rejects incorrect metadata on a known identity', () => {
    const { expected, discovered } = fixture();
    discovered[0].file = 'tests/ui/incorrect.spec.ts';
    expect(() => createPlaywrightResults(expected, discovered)).toThrow('inventory');
  });

  test('rejects incorrect capability tags', () => {
    const { expected, discovered } = fixture();
    discovered[0].tags = ['@combined-ui-api'];
    expect(() => createPlaywrightResults(expected, discovered)).toThrow();
  });

  test('rejects callbacks for undiscovered tests', () => {
    const { expected, discovered } = fixture();
    const collection = createPlaywrightResults(expected, discovered);
    expect(() => collection.record('unknown', attempt())).toThrow('Undiscovered');
  });

  test('rejects retry history starting after zero', () => {
    const { expected, discovered } = fixture();
    const collection = createPlaywrightResults(expected, discovered);
    expect(() => collection.record('native-0', attempt({ retry: 1 }))).toThrow('retry');
  });

  test('rejects duplicate retry observations', () => {
    const { expected, discovered } = fixture();
    const collection = createPlaywrightResults(expected, discovered);
    collection.record('native-0', attempt());
    expect(() => collection.record('native-0', attempt())).toThrow('retry');
  });

  test('rejects a negative duration', () => {
    const { expected, discovered } = fixture();
    expect(() => createPlaywrightResults(expected, discovered).record('native-0', attempt({ durationMs: -1 }))).toThrow('duration');
  });

  test('retains browser-independent logical identity but separate executions', () => {
    const { expected, discovered } = fixture();
    const collection = createPlaywrightResults(expected, discovered);
    collection.record('native-0', attempt());
    collection.record('native-1', attempt({ status: 'failed' }));
    const results = collection.capabilities()[0].results;
    expect(results.map(result => result.project)).toEqual(['chromium', 'firefox']);
    expect(new Set(results.map(result => result.testId)).size).toBe(1);
    expect(results.map(result => result.outcome)).toEqual(['passed', 'failed']);
  });

  test('derives a flaky outcome from ordered retry observations', () => {
    const { expected, discovered } = fixture();
    const collection = createPlaywrightResults(expected, discovered);
    collection.record('native-0', attempt({ status: 'failed' }));
    collection.record('native-0', attempt({ retry: 1 }));
    expect(collection.capabilities()[0].results[0].outcome).toBe('flaky');
  });

  test('retains an unexpected pass across retries', () => {
    const { expected, discovered } = fixture();
    const collection = createPlaywrightResults(expected, discovered);
    collection.record('native-0', attempt({ expectedStatus: 'failed', expectedFailure: { status: 'violated' } }));
    collection.record('native-0', attempt({ retry: 1 }));
    expect(collection.hasSafeguardViolation).toBe(true);
    expect(collection.capabilities()[0].results[0].outcome).toBe('unexpected-pass');
  });

  test('retains verified expected failures as definitive evidence', () => {
    const { expected, discovered } = fixture();
    const collection = createPlaywrightResults(expected, discovered);
    collection.record('native-0', attempt({
      status: 'failed', expectedStatus: 'failed',
      expectedFailure: { status: 'verified', issueUrl: 'https://github.com/example/project/issues/1' },
    }));
    expect(collection.hasSafeguardViolation).toBe(false);
    expect(collection.capabilities()[0].results[0].outcome).toBe('expected-failure');
  });

  test('never fabricates observations for unexecuted tests', () => {
    const { inventory, expected, discovered } = fixture();
    const collection = createPlaywrightResults(expected, discovered);
    collection.record('native-0', attempt());
    const evidence = createSemanticPlaywrightEvidence();
    evidence.scope = { source: 'playwright', mode: 'full' };
    evidence.capabilities = collection.capabilities();
    const result = deriveExecutionCompleteness(evidence, inventory);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.coverage).toMatchObject({ expected: 3, complete: 1, partial: 0, missing: 2, completeness: 'partial' });
    }
    expect(collection.observationCount).toBe(1);
  });

  test('retains explicit skipped evidence without claiming completion', () => {
    const { inventory, expected, discovered } = fixture();
    const collection = createPlaywrightResults(expected, discovered);
    collection.record('native-0', attempt({ status: 'skipped' }));
    const evidence = createSemanticPlaywrightEvidence();
    evidence.capabilities = collection.capabilities();
    const derived = deriveExecutionCompleteness(evidence, inventory);
    expect(derived.valid).toBe(true);
    if (derived.valid) expect(derived.coverage).toMatchObject({ complete: 0, partial: 1, missing: 0 });
    expect(collection.hasStarted).toBe(false);
  });

  test('output is stable across callback ordering', () => {
    const { expected, discovered } = fixture();
    const first = createPlaywrightResults(expected, discovered);
    const second = createPlaywrightResults(expected, [...discovered].reverse());
    for (const index of [0, 1, 2]) first.record(`native-${index}`, attempt());
    for (const index of [2, 0, 1]) second.record(`native-${index}`, attempt());
    expect(first.capabilities()).toEqual(second.capabilities());
  });

  test('does not retain native IDs or tags in the serialised result', () => {
    const { expected, discovered } = fixture();
    const collection = createPlaywrightResults(expected, discovered);
    collection.record('native-0', attempt());
    const json = JSON.stringify(collection.capabilities());
    expect(json).not.toContain('native-0');
    expect(json).not.toContain('"tags"');
  });

  test('snapshots attempt input and result output', () => {
    const { expected, discovered } = fixture();
    const collection = createPlaywrightResults(expected, discovered);
    const original = attempt();
    collection.record('native-0', original);
    original.durationMs = 100;
    const results = collection.capabilities();
    results[0].results[0].attempts[0].durationMs = 200;
    expect(collection.capabilities()[0].results[0].attempts[0].durationMs).toBe(20);
  });
});

test.describe('Playwright execution status', () => {
  for (const [native, globalError, started, expected] of [
    ['passed', false, true, 'completed'],
    ['failed', false, true, 'completed'],
    ['failed', true, false, 'failed-to-start'],
    ['failed', true, true, 'interrupted'],
    ['interrupted', false, true, 'interrupted'],
    ['timedout', false, false, 'interrupted'],
  ] as const) {
    test(`classifies ${native} (global error ${globalError}, started ${started})`, () => {
      expect(classifyPlaywrightExecution(native, globalError, started)).toBe(expected);
    });
  }
});
