import { expect, test } from '@playwright/test';

import { createBrowserStackResults } from '../../../evidence/adapters/browserstack-results';
import { parseBrowserStackScope } from '../../../evidence/adapters/browserstack-scope';
import type { DiscoveredPlaywrightExecution } from '../../../evidence/adapters/playwright-results';
import { deriveExecutionCompleteness } from '../../../evidence/capture/derive-completeness';
import { BROWSERSTACK_SCENARIO_DEFINITIONS } from '../../../evidence/inventory/browserstack-scenarios';
import { createTestId } from '../../../evidence/inventory/test-identity';
import type { BrowserStackInventoryEntry } from '../../../evidence/inventory/types';
import { BROWSERSTACK_PROJECTS, BROWSERSTACK_SCENARIOS, type BrowserStackProject, type BrowserStackScenario } from '../../../evidence/types/scope';
import type { FunctionalAttempt } from '../../../evidence/types/functional-result';
import { validateSemanticExecutionEvidence } from '../../../evidence/validation/semantic-validator';
import { createSemanticBrowserStackEvidence, createSemanticInventory } from './fixtures/semantic-evidence';

function fixture(
  project: BrowserStackProject = 'browserstack-chrome-windows',
  scenario: BrowserStackScenario = 'homepage',
) {
  const definition = BROWSERSTACK_SCENARIO_DEFINITIONS[scenario];
  const entry: BrowserStackInventoryEntry = {
    source: 'browserstack',
    project,
    scenario,
    capabilityId: scenario === 'homepage' ? 'standalone-ui' : 'combined-ui-api-database',
    file: definition.file,
    titlePath: [...definition.titlePath],
    testId: createTestId(definition.file, definition.titlePath),
  };
  const discovered: DiscoveredPlaywrightExecution = {
    nativeId: 'browserstack-native-id',
    project,
    file: entry.file,
    testId: entry.testId,
    titlePath: [...entry.titlePath],
    tags: scenario === 'homepage' ? [] : ['@combined-ui-api-database'],
  };
  return { entry, discovered };
}

function attempt(overrides: Partial<FunctionalAttempt> = {}): FunctionalAttempt {
  return {
    retry: 0,
    status: 'passed',
    durationMs: 100,
    expectedStatus: 'passed',
    expectedFailure: { status: 'not-applicable' },
    ...overrides,
  };
}

test.describe('BrowserStack evidence scope', () => {
  for (const project of BROWSERSTACK_PROJECTS) {
    for (const scenario of BROWSERSTACK_SCENARIOS) {
      test(`accepts ${project} / ${scenario}`, () => {
        const scope = { source: 'browserstack', mode: 'targeted', project, scenario };
        expect(parseBrowserStackScope(JSON.stringify(scope))).toEqual(scope);
      });
    }
  }

  const invalid: [string, string | undefined][] = [
    ['absent scope', undefined],
    ['blank scope', ''],
    ['malformed JSON', '{'],
    ['null scope', 'null'],
    ['array scope', '[]'],
    ['other source', '{"source":"playwright","mode":"targeted","project":"browserstack-chrome-windows","scenario":"homepage"}'],
    ['full scope', '{"source":"browserstack","mode":"full","project":"browserstack-chrome-windows","scenario":"homepage"}'],
    ['missing project', '{"source":"browserstack","mode":"targeted","scenario":"homepage"}'],
    ['missing scenario', '{"source":"browserstack","mode":"targeted","project":"browserstack-chrome-windows"}'],
    ['local project', '{"source":"browserstack","mode":"targeted","project":"chromium","scenario":"homepage"}'],
    ['unsupported scenario', '{"source":"browserstack","mode":"targeted","project":"browserstack-chrome-windows","scenario":"unknown"}'],
    ['unexpected field', '{"source":"browserstack","mode":"targeted","project":"browserstack-chrome-windows","scenario":"homepage","testIds":["a"]}'],
  ];

  for (const [name, input] of invalid) {
    test(`rejects ${name}`, () => expect(() => parseBrowserStackScope(input)).toThrow());
  }
});

test.describe('BrowserStack evidence observations', () => {
  for (const project of BROWSERSTACK_PROJECTS) {
    for (const scenario of BROWSERSTACK_SCENARIOS) {
      test(`captures canonical ${project} / ${scenario}`, () => {
        const { entry, discovered } = fixture(project, scenario);
        const collection = createBrowserStackResults([entry], [discovered]);
        collection.record(discovered.nativeId, attempt());

        expect(collection.capabilities()).toEqual([{
          kind: 'functional',
          capabilityId: entry.capabilityId,
          completeness: 'missing',
          results: [{
            kind: 'functional',
            source: 'browserstack',
            project,
            testId: entry.testId,
            file: entry.file,
            titlePath: entry.titlePath,
            attempts: [attempt()],
            outcome: 'passed',
          }],
        }]);
        expect(collection.hasStarted).toBe(true);
        expect(collection.hasSafeguardViolation).toBe(false);
      });
    }
  }

  test('rejects missing expected selection', () => {
    const { discovered } = fixture();
    expect(() => createBrowserStackResults([], [discovered])).toThrow('exactly one');
  });

  test('rejects multiple expected entries', () => {
    const { entry, discovered } = fixture();
    expect(() => createBrowserStackResults([entry, entry], [discovered])).toThrow('exactly one');
  });

  test('rejects missing discovery', () => {
    const { entry } = fixture();
    expect(() => createBrowserStackResults([entry], [])).toThrow('exactly one');
  });

  test('rejects multiple discovered executions', () => {
    const { entry, discovered } = fixture();
    expect(() => createBrowserStackResults([entry], [discovered, discovered])).toThrow('exactly one');
  });

  const invalidMetadata: [string, Partial<DiscoveredPlaywrightExecution>][] = [
    ['local unnamed project', { project: '' }],
    ['wrong remote project', { project: 'browserstack-edge-windows' }],
    ['wrong identity', { testId: 'different' }],
    ['wrong file', { file: 'tests/ui/products.spec.ts' }],
    ['wrong title', { titlePath: ['different title'] }],
    ['missing native ID', { nativeId: '' }],
    ['combined scope tag on UI', { tags: ['@combined-ui-api-database'] }],
  ];

  for (const [name, overrides] of invalidMetadata) {
    test(`rejects ${name}`, () => {
      const { entry, discovered } = fixture();
      expect(() => createBrowserStackResults([entry], [{ ...discovered, ...overrides }])).toThrow();
    });
  }

  test('rejects a mismatched combined capability', () => {
    const { entry, discovered } = fixture('browserstack-chrome-windows', 'customer-profile-persistence');
    discovered.tags = ['@combined-ui-api'];
    expect(() => createBrowserStackResults([entry], [discovered])).toThrow('capability');
  });

  test('rejects a combined scenario with no explicit capability tag', () => {
    const { entry, discovered } = fixture('browserstack-chrome-windows', 'customer-profile-integrity');
    discovered.tags = [];
    expect(() => createBrowserStackResults([entry], [discovered])).toThrow();
  });

  test('rejects a callback for an unknown native ID', () => {
    const { entry, discovered } = fixture();
    expect(() => createBrowserStackResults([entry], [discovered]).record('unknown', attempt())).toThrow('Undiscovered');
  });

  test('rejects a missing initial retry', () => {
    const { entry, discovered } = fixture();
    expect(() => createBrowserStackResults([entry], [discovered]).record(discovered.nativeId, attempt({ retry: 1 }))).toThrow('retry');
  });

  test('rejects a duplicate retry', () => {
    const { entry, discovered } = fixture();
    const collection = createBrowserStackResults([entry], [discovered]);
    collection.record(discovered.nativeId, attempt());
    expect(() => collection.record(discovered.nativeId, attempt())).toThrow('retry');
  });

  test('rejects invalid duration', () => {
    const { entry, discovered } = fixture();
    expect(() => createBrowserStackResults([entry], [discovered]).record(discovered.nativeId, attempt({ durationMs: -1 }))).toThrow('duration');
  });

  test('does not fabricate a result when no callback is received', () => {
    const { entry, discovered } = fixture();
    const collection = createBrowserStackResults([entry], [discovered]);
    expect(collection.capabilities()).toEqual([]);
    expect(collection.observationCount).toBe(0);
    expect(collection.hasStarted).toBe(false);
  });

  test('retains an explicit skipped observation', () => {
    const { entry, discovered } = fixture();
    const collection = createBrowserStackResults([entry], [discovered]);
    collection.record(discovered.nativeId, attempt({ status: 'skipped', expectedStatus: 'skipped' }));
    expect(collection.capabilities()[0].results[0].outcome).toBe('skipped');
    expect(collection.hasStarted).toBe(false);
  });

  test('retains a genuine unexpected failure', () => {
    const { entry, discovered } = fixture();
    const collection = createBrowserStackResults([entry], [discovered]);
    collection.record(discovered.nativeId, attempt({ status: 'failed' }));
    expect(collection.capabilities()[0].results[0].outcome).toBe('failed');
  });

  test('retains retries using the shared functional outcome derivation', () => {
    const { entry, discovered } = fixture();
    const collection = createBrowserStackResults([entry], [discovered]);
    collection.record(discovered.nativeId, attempt({ status: 'failed' }));
    collection.record(discovered.nativeId, attempt({ retry: 1 }));
    expect(collection.capabilities()[0].results[0].outcome).toBe('flaky');
  });

  test('retains a verified known defect', () => {
    const { entry, discovered } = fixture();
    const collection = createBrowserStackResults([entry], [discovered]);
    collection.record(discovered.nativeId, attempt({
      status: 'failed',
      expectedStatus: 'failed',
      expectedFailure: { status: 'verified', issueUrl: 'https://github.com/example/project/issues/1' },
    }));
    expect(collection.capabilities()[0].results[0].outcome).toBe('expected-failure');
    expect(collection.hasSafeguardViolation).toBe(false);
  });

  test('retains a safeguard violation across retries', () => {
    const { entry, discovered } = fixture();
    const collection = createBrowserStackResults([entry], [discovered]);
    collection.record(discovered.nativeId, attempt({
      expectedStatus: 'failed',
      expectedFailure: { status: 'violated' },
    }));
    collection.record(discovered.nativeId, attempt({ retry: 1 }));
    expect(collection.hasSafeguardViolation).toBe(true);
    expect(collection.capabilities()[0].results[0].outcome).toBe('unexpected-pass');
  });

  test('snapshots input and exposed result data', () => {
    const { entry, discovered } = fixture();
    const collection = createBrowserStackResults([entry], [discovered]);
    const original = attempt();
    collection.record(discovered.nativeId, original);
    original.durationMs = 500;
    entry.titlePath[0] = 'Changed';
    collection.capabilities()[0].results[0].attempts[0].durationMs = 900;
    expect(collection.capabilities()[0].results[0]).toMatchObject({
      titlePath: ['homepage loads successfully'],
      attempts: [attempt()],
    });
  });

  test('omits runner-specific identifiers and tags', () => {
    const { entry, discovered } = fixture();
    const collection = createBrowserStackResults([entry], [discovered]);
    collection.record(discovered.nativeId, attempt());
    const serialised = JSON.stringify(collection.capabilities());
    expect(serialised).not.toContain(discovered.nativeId);
    expect(serialised).not.toContain('"tags"');
  });
});

test.describe('BrowserStack evidence reconciliation', () => {
  for (const status of ['passed', 'failed', 'skipped', 'interrupted'] as const) {
    test(`derives consistent evidence for ${status}`, () => {
      const { entry, discovered } = fixture();
      const inventory = createSemanticInventory();
      const collection = createBrowserStackResults([entry], [discovered]);
      collection.record(discovered.nativeId, attempt({ status }));
      const evidence = createSemanticBrowserStackEvidence();
      evidence.capabilities = collection.capabilities();
      const result = deriveExecutionCompleteness(evidence, inventory);
      expect(result.valid).toBe(true);
      if (!result.valid) throw new Error('Evidence reconciliation failed');
      const definitive = status === 'passed' || status === 'failed';
      expect(result.coverage).toMatchObject({
        expected: 1,
        complete: definitive ? 1 : 0,
        partial: definitive ? 0 : 1,
        missing: 0,
      });
      expect(validateSemanticExecutionEvidence(result.evidence, inventory).valid).toBe(true);
    });
  }

  test('missing observation remains missing, never a pass', () => {
    const { entry, discovered } = fixture();
    const inventory = createSemanticInventory();
    const evidence = createSemanticBrowserStackEvidence();
    evidence.executionStatus = 'failed-to-start';
    evidence.capabilities = createBrowserStackResults([entry], [discovered]).capabilities();
    const result = deriveExecutionCompleteness(evidence, inventory);
    expect(result.valid).toBe(true);
    if (!result.valid) throw new Error('Evidence reconciliation failed');
    expect(result.coverage).toMatchObject({ expected: 1, complete: 0, partial: 0, missing: 1 });
    expect(validateSemanticExecutionEvidence(result.evidence, inventory).valid).toBe(true);
  });
});
