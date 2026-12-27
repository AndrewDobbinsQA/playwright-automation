import { spawn, type ChildProcess } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { writeExclusiveJson } from '../../evidence/capture/artifact-file';
import { createExecutionProvenance } from '../../evidence/capture/execution-provenance';
import { captureRepositoryRevision } from '../../evidence/capture/repository-revision';
import { generateExpectedInventory } from '../../evidence/inventory/generate-inventory';
import { runCoordinatedRegression, type ComponentProcessResult } from '../../evidence/regression/orchestrate-regression';
import { REGRESSION_PLAN_ENVIRONMENT_VARIABLE } from '../../evidence/regression/reservation';
import type { FullRegressionSource } from '../../evidence/regression/types';
import { createFullRegressionPlan } from '../../evidence/regression/validate-regression';

async function run(): Promise<number> {
  const arguments_ = process.argv.slice(2);
  if (arguments_.length > 1 || (arguments_.length === 1 && arguments_[0] !== '--retain-diagnostics')) {
    throw new Error('Full regression accepts only the optional --retain-diagnostics flag');
  }
  if (process.env[REGRESSION_PLAN_ENVIRONMENT_VARIABLE] !== undefined) {
    throw new Error('Cannot start a full regression inside an existing reserved capture');
  }
  if (!process.env.EVIDENCE_APPLICATION_ROOT) {
    throw new Error('Set EVIDENCE_APPLICATION_ROOT to the actual application checkout');
  }
  const root = realpathSync(process.cwd());
  const application = realpathSync(process.env.EVIDENCE_APPLICATION_ROOT);
  if (application === root) throw new Error('Framework and application must be separate repository roots');

  const inventory = generateExpectedInventory(root);
  const currentProvenance = () => createExecutionProvenance(
    captureRepositoryRevision(root), captureRepositoryRevision(application), process.env,
  );
  const plan = createFullRegressionPlan(inventory, currentProvenance());
  const outputDirectory = resolve(root, 'evidence-results');
  const historyDirectory = resolve(outputDirectory, 'regressions');
  const planFile = writeExclusiveJson(resolve(historyDirectory, 'plans'), plan.regressionId, plan);
  console.log('[Full Regression] Reserved ' + plan.regressionId);
  console.log('[Full Regression] Plan: ' + planFile);

  let cancellation: NodeJS.Signals | undefined;
  let active: ChildProcess | undefined;
  let escalation: ReturnType<typeof setTimeout> | undefined;
  const detached = process.platform !== 'win32';

  function signalRunner(signal: NodeJS.Signals): void {
    const child = active;
    if (!child?.pid) return;
    try {
      // Both native runners may start subprocesses. On POSIX, signal the
      // complete child process group rather than leaving work running.
      if (detached) process.kill(-child.pid, signal);
      else child.kill(signal);
    } catch {
      console.error('[Full Regression] Unable to signal active process group.');
    }
  }

  function cancel(signal: NodeJS.Signals): void {
    if (cancellation !== undefined) return;
    cancellation = signal;
    signalRunner(signal);
    if (active) escalation = setTimeout(() => signalRunner('SIGKILL'), 15_000);
  }
  const interrupt = () => cancel('SIGINT');
  const terminate = () => cancel('SIGTERM');
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', terminate);

  try {
    const result = await runCoordinatedRegression({
      plan,
      outputDirectory,
      cancellationSignal: () => cancellation,
      async runComponent(source: FullRegressionSource): Promise<ComponentProcessResult> {
        if (!isDeepStrictEqual(currentProvenance(), plan.provenance)) {
          console.error('[Full Regression] Checkout provenance changed before ' + source + '; refusing to start.');
          return { started: false, exitCode: 1, signal: null };
        }
        const args = source === 'playwright'
          ? [require.resolve('@playwright/test/cli'), 'test', '--config=playwright.evidence.config.ts']
          : [
            '--import', 'tsx', resolve(root, 'scripts/evidence/run-performance.ts'),
            ...arguments_,
          ];
        console.log('[Full Regression] Starting ' + source + ': ' + plan.components[source].executionId);
        return new Promise<ComponentProcessResult>(resolveResult => {
          let started = false;
          const child = spawn(process.execPath, args, {
            cwd: root,
            stdio: 'inherit',
            detached,
            env: {
              ...process.env,
              EVIDENCE_APPLICATION_ROOT: application,
              EVIDENCE_SCOPE: JSON.stringify(plan.components[source].scope),
              [REGRESSION_PLAN_ENVIRONMENT_VARIABLE]: planFile,
            },
          });
          active = child;
          child.once('spawn', () => {
            started = true;
            if (cancellation !== undefined) signalRunner(cancellation);
          });
          child.once('error', () => console.error('[Full Regression] Unable to start ' + source + '.'));
          child.once('close', (exitCode, signal) => {
            active = undefined;
            if (escalation) clearTimeout(escalation);
            escalation = undefined;
            console.log('[Full Regression] ' + source + ' finished with ' + (signal ?? exitCode));
            resolveResult({ started, exitCode, signal });
          });
        });
      },
    });

    const manifestFile = writeExclusiveJson(historyDirectory, plan.regressionId, result.assessment.manifest);
    console.log('[Full Regression] Manifest: ' + manifestFile);
    console.log('[Full Regression] ' + result.assessment.manifest.executionStatus + ' / ' + result.assessment.completeness);
    for (const { source, coverage } of result.assessment.components) {
      console.log('[Full Regression] ' + source + ': ' + coverage.complete + ' complete, ' +
        coverage.partial + ' partial, ' + coverage.missing + ' missing of ' + coverage.expected);
    }
    return result.exitCode;
  } finally {
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', terminate);
    if (escalation) clearTimeout(escalation);
  }
}

run().then(code => {
  process.exitCode = code;
}).catch(error => {
  console.error('[Full Regression] Capture failed: ' + (error instanceof Error ? error.message : 'Unknown error'));
  process.exitCode = 1;
});
