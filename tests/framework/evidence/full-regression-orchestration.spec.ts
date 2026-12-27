import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { writeExclusiveJson } from '../../../evidence/capture/artifact-file';
import { beginExecutionCapture } from '../../../evidence/capture/execution-context';
import { captureRepositoryRevision } from '../../../evidence/capture/repository-revision';
import { writeAssociatedExecutionEvidence } from '../../../evidence/capture/inventory-association';
import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import { MAX_ARTIFACT_BYTES } from '../../../evidence/ingestion/read-artifact';
import {
  runCoordinatedRegression,
  type ComponentProcessResult,
} from '../../../evidence/regression/orchestrate-regression';
import { REGRESSION_PLAN_ENVIRONMENT_VARIABLE, resolveRegressionReservation } from '../../../evidence/regression/reservation';
import type { FullRegressionSource } from '../../../evidence/regression/types';
import { createFullRegressionPlan } from '../../../evidence/regression/validate-regression';
import { FINISH, fixture, fullInventory, ciProvenance } from './fixtures/full-regression';

const RUN_PASSED: ComponentProcessResult = { started: true, exitCode: 0, signal: null };

let directory: string;
test.beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'full-regression-')); });
test.afterEach(() => rmSync(directory, { recursive: true, force: true }));

function writePlan(plan = fixture().plan) {
  return writeExclusiveJson(directory, plan.regressionId, plan);
}

test.describe('Reserved execution capture', () => {
  for (const source of ['playwright', 'k6'] as const) {
    test('selects reserved ' + source + ' identity', () => {
      const { plan } = fixture();
      const environment = { [REGRESSION_PLAN_ENVIRONMENT_VARIABLE]: writePlan(plan) };
      const reservation = resolveRegressionReservation(environment, plan.components[source].scope, plan.inventory, plan.provenance, FINISH);
      expect(reservation).toEqual({ regressionId: plan.regressionId, executionId: plan.components[source].executionId });
    });
  }

  test('leaves independent executions uncorrelated in the absence of a plan', () => {
    const { plan } = fixture();
    expect(resolveRegressionReservation({}, plan.components.playwright.scope, plan.inventory, plan.provenance, FINISH)).toBeUndefined();
  });

  test('refuses an unreserved capture in the coordinated CI workflow', () => {
    const { plan } = fixture(ciProvenance());
    expect(() => resolveRegressionReservation({}, plan.components.playwright.scope, plan.inventory, plan.provenance, FINISH)).toThrow('requires its reserved');
  });

  test('rejects a relative plan path', () => {
    const { plan } = fixture();
    expect(() => resolveRegressionReservation({ [REGRESSION_PLAN_ENVIRONMENT_VARIABLE]: 'plan.json' }, plan.components.playwright.scope, plan.inventory, plan.provenance, FINISH)).toThrow('absolute');
  });

  for (const kind of ['missing', 'symlink', 'oversized', 'invalid JSON', 'invalid UTF-8', 'wrong identity'] as const) {
    test('rejects a ' + kind + ' plan file rather than falling back to an independent capture', () => {
      const { plan } = fixture();
      const path = join(directory, plan.regressionId + '.json');
      if (kind === 'symlink') {
        const other = join(directory, 'other.json');
        writeFileSync(other, JSON.stringify(plan));
        symlinkSync(other, path);
      } else if (kind === 'oversized') writeFileSync(path, Buffer.alloc(MAX_ARTIFACT_BYTES + 1));
      else if (kind === 'invalid JSON') writeFileSync(path, '{');
      else if (kind === 'invalid UTF-8') writeFileSync(path, Buffer.from([0xff]));
      else if (kind === 'wrong identity') writeFileSync(path, JSON.stringify(fixture().plan));
      expect(() => resolveRegressionReservation({ [REGRESSION_PLAN_ENVIRONMENT_VARIABLE]: path }, plan.components.playwright.scope, plan.inventory, plan.provenance, FINISH)).toThrow();
    });
  }

  test('rejects targeted and BrowserStack captures with a regression plan', () => {
    const { plan } = fixture();
    const environment = { [REGRESSION_PLAN_ENVIRONMENT_VARIABLE]: writePlan(plan) };
    expect(() => resolveRegressionReservation(environment, { source: 'playwright', mode: 'targeted', projects: ['chromium'] }, plan.inventory, plan.provenance, FINISH)).toThrow('Only full');
    expect(() => resolveRegressionReservation(environment, { source: 'browserstack', mode: 'targeted', project: 'browserstack-chrome-windows', scenario: 'homepage' }, plan.inventory, plan.provenance, FINISH)).toThrow('Only full');
  });

  test('rejects mismatch in independently captured inventory and provenance', () => {
    const { plan } = fixture();
    const environment = { [REGRESSION_PLAN_ENVIRONMENT_VARIABLE]: writePlan(plan) };
    const inventory = structuredClone(plan.inventory);
    inventory.playwright.pop();
    expect(() => resolveRegressionReservation(environment, plan.components.playwright.scope, inventory, plan.provenance, FINISH)).toThrow('inventory differs');
    const provenance = structuredClone(plan.provenance);
    provenance.application = { commitSha: 'c'.repeat(40), workingTreeState: 'clean' };
    expect(() => resolveRegressionReservation(environment, plan.components.playwright.scope, plan.inventory, provenance, FINISH)).toThrow('provenance differs');
  });

  test('rejects a capture preceding its reservation', () => {
    const { plan } = fixture();
    expect(() => resolveRegressionReservation({ [REGRESSION_PLAN_ENVIRONMENT_VARIABLE]: writePlan(plan) }, plan.components.playwright.scope, plan.inventory, plan.provenance, '2026-12-27T09:59:59.000Z')).toThrow('predates');
  });

  test('captures both reserved identities using independently observed Git checkout revisions', () => {
    function repository(name: string) {
      const root = join(directory, name);
      mkdirSync(root);
      const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
      git('init', '-q');
      writeFileSync(join(root, 'fixture.txt'), name);
      git('add', 'fixture.txt');
      git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'Fixture');
      return root;
    }
    const frameworkRoot = repository('framework');
    const applicationRoot = repository('application');
    const inventory = fullInventory();
    inventory.framework = captureRepositoryRevision(frameworkRoot);
    const plan = createFullRegressionPlan(inventory, {
      origin: 'local', framework: inventory.framework, application: captureRepositoryRevision(applicationRoot),
    });
    const environment = { [REGRESSION_PLAN_ENVIRONMENT_VARIABLE]: writePlan(plan) };
    const functional = beginExecutionCapture({ frameworkRoot, applicationRoot, inventory, scope: plan.components.playwright.scope, environment });
    expect(functional.context).toMatchObject({ regressionId: plan.regressionId, executionId: plan.components.playwright.executionId });
    expect(functional.finish('completed').regressionId).toBe(plan.regressionId);
    const performance = beginExecutionCapture({ frameworkRoot, applicationRoot, inventory, scope: plan.components.k6.scope, environment });
    expect(performance.finish('completed')).toMatchObject({ regressionId: plan.regressionId, executionId: plan.components.k6.executionId });
    const independent = beginExecutionCapture({ frameworkRoot, applicationRoot, inventory, scope: plan.components.playwright.scope, environment: {} });
    expect(independent.context).not.toHaveProperty('regressionId');
    expect(independent.context.executionId).not.toBe(plan.components.playwright.executionId);
  });
});

test.describe('Coordinated regression orchestration', () => {
  function setup() {
    const data = fixture();
    const launches: FullRegressionSource[] = [];
    const save = (source: FullRegressionSource) => {
      expect(writeExecutionEvidence(source === 'playwright' ? data.playwright : data.performance, data.plan.inventory, directory).written).toBe(true);
    };
    const run = (
      execute: (source: FullRegressionSource) => Promise<ComponentProcessResult>,
      cancellationSignal: () => NodeJS.Signals | undefined = () => undefined,
    ) => runCoordinatedRegression({
      plan: data.plan, outputDirectory: directory, now: () => FINISH, cancellationSignal,
      async runComponent(source) {
        launches.push(source);
        return execute(source);
      },
    });
    return { ...data, launches, save, run };
  }

  test('awaits functional completion before launching performance and assesses both reserved artifacts', async () => {
    const { run, save, launches } = setup();
    let functionalClosed = false;
    const result = await run(async source => {
      if (source === 'playwright') {
        await new Promise(resolve => setTimeout(resolve, 10));
        functionalClosed = true;
      } else expect(functionalClosed).toBe(true);
      save(source);
      return RUN_PASSED;
    });
    expect(launches).toEqual(['playwright', 'k6']);
    expect(result.assessment.completeness).toBe('complete');
    expect(result.assessment.manifest.executionStatus).toBe('completed');
    expect(result.exitCode).toBe(0);
  });

  test('continues performance after ordinary functional failure and preserves failure exit', async () => {
    const { run, save, launches, playwright } = setup();
    playwright.capabilities[0].results[0].outcome = 'failed';
    playwright.capabilities[0].results[0].attempts[0].status = 'failed';
    const result = await run(async source => {
      save(source);
      return { ...RUN_PASSED, exitCode: source === 'playwright' ? 1 : 0 };
    });
    expect(launches).toEqual(['playwright', 'k6']);
    expect(result.assessment.completeness).toBe('complete');
    expect(result.assessment.manifest.executionStatus).toBe('completed');
    expect(result.exitCode).toBe(1);
  });

  test('preserves a nonzero performance exit even when coverage is complete', async () => {
    const { run, save } = setup();
    const result = await run(async source => {
      save(source);
      return { ...RUN_PASSED, exitCode: source === 'k6' ? 99 : 0 };
    });
    expect(result.exitCode).toBe(99);
    expect(result.assessment.completeness).toBe('complete');
  });

  test('does not turn a recorded failing outcome into a successful process exit', async () => {
    const { run, save, playwright } = setup();
    playwright.capabilities[0].results[0].outcome = 'failed';
    playwright.capabilities[0].results[0].attempts[0].status = 'failed';
    const result = await run(async source => { save(source); return RUN_PASSED; });
    expect(result.exitCode).toBe(1);
  });

  test('reports missing functional evidence without replacing it by a historical result', async () => {
    const { run, save } = setup();
    const unrelated = fixture();
    expect(writeExecutionEvidence(unrelated.playwright, unrelated.plan.inventory, directory).written).toBe(true);
    const result = await run(async source => {
      if (source === 'k6') save(source);
      return RUN_PASSED;
    });
    expect(result.assessment.completeness).toBe('partial');
    expect(result.assessment.manifest.executionStatus).toBe('interrupted');
    expect(result.assessment.components[0].evidence).toBeNull();
    expect(result.exitCode).toBe(1);
  });

  test('reports both missing artifacts even after two native successes', async () => {
    const { run } = setup();
    const result = await run(async () => RUN_PASSED);
    expect(result.assessment.completeness).toBe('missing');
    expect(result.assessment.manifest.executionStatus).toBe('interrupted');
    expect(result.exitCode).toBe(1);
  });

  test('reports startup failure when neither process starts', async () => {
    const { run, launches } = setup();
    const result = await run(async () => ({ started: false, exitCode: null, signal: null }));
    expect(launches).toEqual(['playwright', 'k6']);
    expect(result.assessment.manifest.executionStatus).toBe('failed-to-start');
    expect(result.assessment.completeness).toBe('missing');
    expect(result.exitCode).toBe(1);
  });

  test('preserves cancellation before either runner starts', async () => {
    const { run, launches } = setup();
    const result = await run(async () => RUN_PASSED, () => 'SIGINT');
    expect(launches).toEqual([]);
    expect(result.assessment.manifest.executionStatus).toBe('cancelled');
    expect(result.exitCode).toBe(130);
  });

  test('does not launch performance following cancellation of functional testing', async () => {
    const { run, save, launches } = setup();
    let cancelled = false;
    const result = await run(async source => {
      save(source);
      cancelled = true;
      return RUN_PASSED;
    }, () => cancelled ? 'SIGTERM' : undefined);
    expect(launches).toEqual(['playwright']);
    expect(result.assessment.completeness).toBe('partial');
    expect(result.assessment.manifest.executionStatus).toBe('cancelled');
    expect(result.exitCode).toBe(143);
  });

  test('does not start performance after an externally signalled functional runner', async () => {
    const { run, launches } = setup();
    const result = await run(async () => ({ started: true, exitCode: null, signal: 'SIGKILL' }));
    expect(launches).toEqual(['playwright']);
    expect(result.assessment.manifest.executionStatus).toBe('interrupted');
    expect(result.exitCode).toBe(1);
  });

  test('refuses to reuse a previously captured reservation before starting either runner', async () => {
    const { run, save, launches } = setup();
    save('playwright');
    await expect(run(async () => RUN_PASSED)).rejects.toThrow('already exists');
    expect(launches).toEqual([]);
  });

  test('rejects a component with missing inventory companion', async () => {
    const { run, plan, playwright } = setup();
    await expect(run(async source => {
      if (source === 'playwright') writeExclusiveJson(directory, plan.components.playwright.executionId, playwright);
      return RUN_PASSED;
    })).rejects.toThrow('artifact pair');
  });

  test('rejects tampered component evidence despite the matching reserved filename', async () => {
    const { run, save, plan } = setup();
    await expect(run(async source => {
      save(source);
      if (source === 'playwright') writeFileSync(join(directory, plan.components.playwright.executionId + '.json'), JSON.stringify({ executionId: plan.components.playwright.executionId }));
      return RUN_PASSED;
    })).rejects.toThrow('DIGEST_MISMATCH');
  });

  test('rejects an associated document for an unstarted component', async () => {
    const { run, save } = setup();
    await expect(run(async source => {
      save(source);
      return { started: false, exitCode: null, signal: null };
    })).rejects.toThrow('runner that did not start');
  });

  test('rejects valid evidence reserved by a different regression despite a matching execution ID', async () => {
    const { run, playwright, plan } = setup();
    playwright.regressionId = fixture().plan.regressionId;
    await expect(run(async source => {
      if (source === 'playwright') writeAssociatedExecutionEvidence(playwright, plan.inventory, directory);
      return RUN_PASSED;
    })).rejects.toThrow('reserved regression and component identities');
  });
});
