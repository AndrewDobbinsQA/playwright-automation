import { expect, test } from '@playwright/test';

import {
  createFullRegressionPlan,
  reconcileFullRegression,
  validateFullRegressionManifest,
  validateFullRegressionPlan,
} from '../../../evidence/regression/validate-regression';
import type { FullRegressionManifest } from '../../../evidence/regression/types';
import { validateExecutionEvidence } from '../../../evidence/validation/schema-validator';
import { createSemanticBrowserStackEvidence, createSemanticPlaywrightEvidence } from './fixtures/semantic-evidence';
import { createPerformanceEvidence } from './fixtures/performance-evidence';

import { START, FUNCTIONAL_START, fullInventory, localProvenance, ciProvenance, fixture } from './fixtures/full-regression';

test.describe('Full regression reservations', () => {
  test('reserves distinct identities and independent complete scopes before capture', () => {
    const { plan } = fixture();
    expect(validateFullRegressionPlan(plan)).toEqual({ valid: true, value: plan });
    expect(new Set([plan.regressionId, plan.components.playwright.executionId, plan.components.k6.executionId]).size).toBe(3);
    expect(plan.components.playwright.scope).toEqual({ source: 'playwright', mode: 'full' });
    expect(plan.components.k6.scope).toEqual({ source: 'k6', mode: 'full' });
    expect(Object.keys(plan.components)).toEqual(['playwright', 'k6']);
  });

  test('copies the discovered inventory and provenance into the reservation', () => {
    const inventory = fullInventory();
    const provenance = localProvenance();
    const plan = createFullRegressionPlan(inventory, provenance, START);
    inventory.playwright.pop();
    provenance.application.workingTreeState = 'unknown';
    expect(plan.inventory.playwright).toHaveLength(inventory.playwright.length + 1);
    expect(plan.provenance.application.workingTreeState).toBe('dirty');
  });

  test('accepts explicit coordinated GitHub Actions provenance', () => {
    expect(validateFullRegressionPlan(fixture(ciProvenance()).plan).valid).toBe(true);
  });

  const invalidPlans: [string, (plan: FullRegressionManifest['plan']) => void][] = [
    ['unsupported plan version', plan => { Object.assign(plan, { planVersion: 2 }); }],
    ['unrecognised plan field', plan => { Object.assign(plan, { extra: true }); }],
    ['unsafe regression identifier', plan => { plan.regressionId = '../other'; }],
    ['noncanonical UUID', plan => { plan.regressionId += '\n'; }],
    ['noncanonical timestamp', plan => { plan.startedAt = '2026-12-27T10:00:00Z'; }],
    ['impossible timestamp', plan => { plan.startedAt = '2026-02-30T00:00:00.000Z'; }],
    ['unknown application revision', plan => { plan.provenance.application = { commitSha: null, workingTreeState: 'unknown' }; }],
    ['unknown framework state', plan => { plan.provenance.framework.workingTreeState = 'unknown'; }],
    ['inventory revision mismatch', plan => { plan.inventory.framework.commitSha = 'c'.repeat(40); }],
    ['inventory state mismatch', plan => { plan.inventory.framework.workingTreeState = 'dirty'; }],
    ['omitted configured project', plan => { plan.inventory.playwright = plan.inventory.playwright.filter(entry => entry.project !== 'webkit'); }],
    ['omitted functional capability', plan => { plan.inventory.playwright = plan.inventory.playwright.filter(entry => entry.capabilityId !== 'combined-ui-api-database'); }],
    ['omitted performance scenario', plan => { plan.inventory.performance.pop(); }],
    ['invalid inventory identity', plan => { plan.inventory.playwright[0].testId = 'invalid'; }],
    ['duplicate component identity', plan => { plan.components.k6.executionId = plan.components.playwright.executionId; }],
    ['component identity equals regression identity', plan => { plan.components.k6.executionId = plan.regressionId; }],
    ['targeted component scope', plan => { Object.assign(plan.components.playwright, { scope: { source: 'playwright', mode: 'targeted', projects: ['chromium'] } }); }],
    ['unexpected component', plan => { Object.assign(plan.components, { browserstack: {} }); }],
    ['missing component', plan => { Reflect.deleteProperty(plan.components, 'k6'); }],
  ];

  for (const [name, change] of invalidPlans) {
    test('rejects ' + name, () => {
      const { plan } = fixture();
      change(plan);
      expect(validateFullRegressionPlan(plan).valid).toBe(false);
    });
  }

  for (const [field, value] of [
    ['workflow', 'Playwright Tests'],
    ['eventName', 'push'],
    ['runAttempt', 0],
    ['runId', '1\n'],
    ['ref', 'refs/pull/90/merge'],
  ] as const) {
    test('rejects invalid CI ' + field, () => {
      const { plan } = fixture(ciProvenance());
      Object.assign(plan.provenance, { [field]: value });
      expect(validateFullRegressionPlan(plan).valid).toBe(false);
    });
  }
});

test.describe('Full regression manifests and independent evidence', () => {
  test('accepts historical uncorrelated evidence without changing the v1 contract', () => {
    for (const evidence of [createSemanticPlaywrightEvidence(), createSemanticBrowserStackEvidence(), createPerformanceEvidence()]) {
      expect(validateExecutionEvidence(evidence).valid).toBe(true);
    }
  });

  test('accepts full correlated Playwright and k6 evidence structurally', () => {
    const { playwright, performance } = fixture();
    expect(validateExecutionEvidence(playwright).valid).toBe(true);
    expect(validateExecutionEvidence(performance).valid).toBe(true);
  });

  test('rejects a correlation identifier on targeted Playwright evidence', () => {
    const { plan } = fixture();
    const evidence = createSemanticPlaywrightEvidence();
    evidence.executionId = plan.components.playwright.executionId;
    evidence.regressionId = plan.regressionId;
    expect(validateExecutionEvidence(evidence).valid).toBe(false);
  });

  test('rejects a correlation identifier on targeted k6 evidence', () => {
    const { plan } = fixture();
    const evidence = createPerformanceEvidence();
    evidence.executionId = plan.components.k6.executionId;
    evidence.regressionId = plan.regressionId;
    expect(validateExecutionEvidence(evidence).valid).toBe(false);
  });

  test('rejects a correlation identifier on BrowserStack evidence', () => {
    const { plan } = fixture();
    const evidence = createSemanticBrowserStackEvidence();
    evidence.executionId = plan.components.playwright.executionId;
    expect(validateExecutionEvidence({ ...evidence, regressionId: plan.regressionId }).valid).toBe(false);
  });

  test('rejects unsafe regression or reserved execution identity in the evidence schema', () => {
    const { playwright } = fixture();
    expect(validateExecutionEvidence({ ...playwright, regressionId: 'bad' }).valid).toBe(false);
    expect(validateExecutionEvidence({ ...playwright, executionId: 'bad' }).valid).toBe(false);
  });

  test('rejects unsupported manifest version, extra fields and impossible chronology', () => {
    const { manifest } = fixture();
    expect(validateFullRegressionManifest({ ...manifest, manifestVersion: 2 }).valid).toBe(false);
    expect(validateFullRegressionManifest({ ...manifest, unknown: true }).valid).toBe(false);
    expect(validateFullRegressionManifest({ ...manifest, finishedAt: '2026-12-27T09:59:59.000Z' }).valid).toBe(false);
    expect(validateFullRegressionManifest({ ...manifest, executionStatus: 'passed' }).valid).toBe(false);
  });

  test('reconciles both full components regardless of artifact arrival order', () => {
    const { manifest, playwright, performance, associate } = fixture();
    const assessed = reconcileFullRegression(manifest, [associate(performance), associate(playwright)]);
    expect(assessed.valid).toBe(true);
    if (!assessed.valid) return;
    expect(assessed.value.completeness).toBe('complete');
    expect(assessed.value.components.map(component => component.source)).toEqual(['playwright', 'k6']);
    expect(assessed.value.components.map(component => component.coverage.complete)).toEqual([manifest.plan.inventory.playwright.length, 2]);
  });

  test('accepts both complete components from one coordinated CI attempt', () => {
    const { manifest, playwright, performance, associate } = fixture(ciProvenance());
    expect(reconcileFullRegression(manifest, [associate(playwright), associate(performance)]).valid).toBe(true);
  });

  test('preserves absent evidence and expected coverage with neither component supplied', () => {
    const { manifest } = fixture();
    const assessed = reconcileFullRegression(manifest, []);
    expect(assessed.valid).toBe(true);
    if (!assessed.valid) return;
    expect(assessed.value.completeness).toBe('missing');
    expect(assessed.value.components.map(component => component.evidence)).toEqual([null, null]);
    expect(assessed.value.components.map(component => component.coverage.missing)).toEqual([manifest.plan.inventory.playwright.length, 2]);
    expect(assessed.value.components[0].coverage.capabilities).toHaveLength(5);
  });

  for (const source of ['playwright', 'k6'] as const) {
    test('preserves one complete ' + source + ' component without substituting unrelated evidence', () => {
      const { manifest, playwright, performance, associate } = fixture();
      const assessed = reconcileFullRegression(manifest, [associate(source === 'playwright' ? playwright : performance)]);
      expect(assessed.valid).toBe(true);
      if (!assessed.valid) return;
      expect(assessed.value.completeness).toBe('partial');
      expect(assessed.value.components.find(component => component.source === source)?.coverage.completeness).toBe('complete');
      expect(assessed.value.components.find(component => component.source !== source)?.evidence).toBeNull();
    });
  }

  test('retains a recorded failed-to-start component separately from absent evidence', () => {
    const { manifest, playwright, associate } = fixture();
    playwright.executionStatus = 'failed-to-start';
    playwright.completeness = 'missing';
    playwright.capabilities = [];
    const assessed = reconcileFullRegression(manifest, [associate(playwright)]);
    expect(assessed.valid).toBe(true);
    if (!assessed.valid) return;
    expect(assessed.value.completeness).toBe('missing');
    expect(assessed.value.components[0].evidence?.executionStatus).toBe('failed-to-start');
    expect(assessed.value.components[1].evidence).toBeNull();
  });

  test('preserves recorded partial evidence and independent cancelled orchestration state', () => {
    const { manifest, playwright, associate } = fixture();
    playwright.executionStatus = 'interrupted';
    playwright.completeness = 'partial';
    playwright.capabilities = playwright.capabilities.slice(0, 1);
    const assessed = reconcileFullRegression({ ...manifest, executionStatus: 'cancelled' }, [associate(playwright)]);
    expect(assessed.valid).toBe(true);
    if (!assessed.valid) return;
    expect(assessed.value.completeness).toBe('partial');
    expect(assessed.value.manifest.executionStatus).toBe('cancelled');
    expect(assessed.value.components[0].coverage.complete).toBe(3);
  });

  test('complete coverage does not convert a functional failure or verified expected failure into a pass', () => {
    const { manifest, playwright, performance, associate } = fixture();
    const [failed, expected] = playwright.capabilities[0].results;
    failed.outcome = 'failed';
    failed.attempts[0].status = 'failed';
    expected.outcome = 'expected-failure';
    expected.attempts[0].status = 'failed';
    expected.attempts[0].expectedStatus = 'failed';
    expected.attempts[0].expectedFailure = {
      status: 'verified', issueUrl: 'https://github.com/AndrewDobbinsQA/playwright-automation/issues/24',
    };
    const assessed = reconcileFullRegression(manifest, [associate(playwright), associate(performance)]);
    expect(assessed.valid).toBe(true);
    if (!assessed.valid) return;
    expect(assessed.value.completeness).toBe('complete');
    expect(assessed.value.components[0].evidence?.capabilities[0].results.map(result => result.outcome)).toContain('failed');
    expect(assessed.value.components[0].evidence?.capabilities[0].results.map(result => result.outcome)).toContain('expected-failure');
  });

  test('rejects duplicate components including identical evidence', () => {
    const { manifest, playwright, associate } = fixture();
    expect(reconcileFullRegression(manifest, [associate(playwright), associate(playwright)]).valid).toBe(false);
  });

  test('rejects valid historical evidence that lacks the reserved correlation', () => {
    const { manifest, playwright, associate } = fixture();
    delete playwright.regressionId;
    expect(reconcileFullRegression(manifest, [associate(playwright)]).valid).toBe(false);
  });

  test('rejects a different regression identity at the same revisions', () => {
    const { manifest, playwright, associate } = fixture();
    playwright.regressionId = fixture().plan.regressionId;
    expect(reconcileFullRegression(manifest, [associate(playwright)]).valid).toBe(false);
  });

  test('rejects an unreserved component identity even with the correct regression identity', () => {
    const { manifest, playwright, associate } = fixture();
    playwright.executionId = fixture().plan.components.playwright.executionId;
    expect(reconcileFullRegression(manifest, [associate(playwright)]).valid).toBe(false);
  });

  test('rejects independent BrowserStack evidence even from the same revision', () => {
    const { manifest, associate } = fixture();
    expect(reconcileFullRegression(manifest, [associate(createSemanticBrowserStackEvidence())]).valid).toBe(false);
  });

  test('rejects a different reference inventory even if it still describes the results', () => {
    const { manifest, playwright, associate } = fixture();
    const associated = associate(playwright);
    associated.referenceInventory.browserstack.pop();
    expect(reconcileFullRegression(manifest, [associated]).valid).toBe(false);
  });

  test('rejects a false component completeness declaration', () => {
    const { manifest, playwright, associate } = fixture();
    playwright.capabilities.pop();
    expect(reconcileFullRegression(manifest, [associate(playwright)]).valid).toBe(false);
  });

  test('rejects a different application revision or working state', () => {
    const { manifest, playwright, associate } = fixture();
    playwright.provenance.application.commitSha = 'c'.repeat(40);
    expect(reconcileFullRegression(manifest, [associate(playwright)]).valid).toBe(false);
    const applicationCommitSha = manifest.plan.provenance.application.commitSha;
    if (applicationCommitSha === null) {
      throw new Error('Expected a known application revision.');
    }

    playwright.provenance.application = {
      commitSha: applicationCommitSha,
      workingTreeState: 'clean',
    };
    expect(reconcileFullRegression(manifest, [associate(playwright)]).valid).toBe(false);
  });

  test('rejects a local component substituted into a CI regression', () => {
    const { manifest, playwright, associate } = fixture(ciProvenance());
    playwright.provenance = localProvenance();
    expect(reconcileFullRegression(manifest, [associate(playwright)]).valid).toBe(false);
  });

  for (const [field, value] of [['runId', '123456791'], ['runAttempt', 2], ['ref', 'refs/heads/other']] as const) {
    test('rejects mismatched CI ' + field, () => {
      const { manifest, playwright, associate } = fixture(ciProvenance());
      Object.assign(playwright.provenance, { [field]: value });
      expect(reconcileFullRegression(manifest, [associate(playwright)]).valid).toBe(false);
    });
  }

  test('rejects evidence outside the regression time window', () => {
    const { manifest, playwright, performance, associate } = fixture();
    playwright.startedAt = '2026-12-27T09:59:59.000Z';
    expect(reconcileFullRegression(manifest, [associate(playwright)]).valid).toBe(false);
    performance.finishedAt = '2026-12-27T10:05:12.000Z';
    expect(reconcileFullRegression(manifest, [associate(performance)]).valid).toBe(false);
  });

  test('rejects overlapping functional and performance executions', () => {
    const { manifest, playwright, performance, associate } = fixture();
    performance.startedAt = '2026-12-27T10:02:59.999Z';
    expect(reconcileFullRegression(manifest, [associate(playwright), associate(performance)]).valid).toBe(false);
  });

  test('rejects performance execution preceding functional execution', () => {
    const { manifest, playwright, performance, associate } = fixture();
    performance.startedAt = START;
    performance.finishedAt = FUNCTIONAL_START;
    expect(reconcileFullRegression(manifest, [associate(playwright), associate(performance)]).valid).toBe(false);
  });

  test('rejects a started component under an orchestration that failed to start', () => {
    const { manifest, playwright, associate } = fixture();
    expect(reconcileFullRegression({ ...manifest, executionStatus: 'failed-to-start' }, [associate(playwright)]).valid).toBe(false);
  });
});
