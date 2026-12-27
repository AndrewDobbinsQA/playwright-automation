import { spawn, type ChildProcess } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';

import { classifyPerformanceExecution, createK6PerformanceResult, type K6ProcessResult } from '../../evidence/adapters/k6-results';
import { captureK6ResponseTimeSeries } from '../../evidence/adapters/k6-response-time-series';
import { beginExecutionCapture } from '../../evidence/capture/execution-context';
import { deriveExecutionCompleteness } from '../../evidence/capture/derive-completeness';
import { writeExecutionEvidence } from '../../evidence/capture/write-evidence';
import { generateExpectedInventory } from '../../evidence/inventory/generate-inventory';
import { selectExpectedInventory } from '../../evidence/inventory/scope-selection';
import type { PerformanceInventoryEntry } from '../../evidence/inventory/types';
import type { PerformanceExecutionEvidence } from '../../evidence/types/execution-evidence';
import type { PerformanceResult } from '../../evidence/types/performance-result';
import {
  buildK6Arguments,
  hasRetainedPerformanceMetrics,
  parsePerformanceCaptureArguments,
  preparePerformanceDiagnostics,
  retainPerformanceAssessment,
  withPerformanceLog,
} from './performance-diagnostics';

const SUMMARY_LIMIT_BYTES = 16 * 1024 * 1024;
const SCENARIO_TIMEOUT_MS = 180_000;

function readSummary(file: string): unknown {
  if (!existsSync(file)) return undefined;
  if (statSync(file).size > SUMMARY_LIMIT_BYTES) throw new Error('Oversized k6 summary');
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown;
  } catch {
    throw new Error('Unreadable k6 summary');
  }
}

/** Don't allow ambient K6_* values to silently override the declared workload. */
function k6Environment(summaryFile: string): NodeJS.ProcessEnv {
  return {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('K6_'))),
    K6_NEW_MACHINE_READABLE_SUMMARY: 'false',
    EVIDENCE_K6_SUMMARY_FILE: summaryFile,
  };
}

async function run(): Promise<number> {
  const root = process.cwd();
  const { scope, retainDiagnostics } = parsePerformanceCaptureArguments(process.argv.slice(2));
  const inventory = generateExpectedInventory(root);
  const selected = selectExpectedInventory(inventory, scope).filter(
    (entry): entry is PerformanceInventoryEntry => entry.source === 'k6',
  );
  const session = beginExecutionCapture({
    frameworkRoot: root,
    applicationRoot: process.env.EVIDENCE_APPLICATION_ROOT,
    scope,
    inventory,
  });

  const diagnostics = retainDiagnostics
    ? preparePerformanceDiagnostics(root, selected.map(entry => entry.scenario))
    : undefined;

  const temporary = mkdtempSync(join(tmpdir(), 'portfolio-k6-evidence-'));
  const results: PerformanceResult[] = [];
  let active: ChildProcess | undefined;
  let stopRequested = false;
  let exitCode = 0;

  const stop = () => {
    stopRequested = true;
    active?.kill('SIGTERM');
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  try {
    // Prevent a user's default k6 config or environment options from changing
    // the configured VUs, duration, thresholds, output destinations or scenario.
    const config = join(temporary, 'k6-config.json');
    writeFileSync(config, '{}\n', { mode: 0o600, flag: 'wx' });

    for (const expected of selected) {
      if (stopRequested) break;
      const file = join(temporary, `${expected.scenario}.json`);
      const entryPoint = resolve(root, 'performance/evidence', `${expected.scenario}.ts`);
      console.log(`[Execution Evidence] Running k6 scenario: ${expected.scenario}`);

      const output = diagnostics?.get(expected.scenario);
      const metricsFile = output?.metricsFile ?? join(temporary, `${expected.scenario}.metrics.json`);
      const processResult = await withPerformanceLog(output, consoleOutput =>
        new Promise<K6ProcessResult>(resolveResult => {
          let started = false;
          let timedOut = false;
          let escalation: ReturnType<typeof setTimeout> | undefined;
          const child = spawn('k6', buildK6Arguments(config, entryPoint, metricsFile, output !== undefined), {
            cwd: root,
            env: k6Environment(file),
            stdio: ['ignore', consoleOutput, consoleOutput],
          });
          active = child;
          child.once('spawn', () => { started = true; });
          child.once('error', () => {
            // The close event is still emitted following a spawn failure.
            console.error('[Execution Evidence] Unable to start or signal k6.');
          });
          const timeout = setTimeout(() => {
            timedOut = true;
            child.kill('SIGTERM');
            escalation = setTimeout(() => child.kill('SIGKILL'), 5_000);
          }, SCENARIO_TIMEOUT_MS);

          child.once('close', (code, signal) => {
            active = undefined;
            clearTimeout(timeout);
            if (escalation) clearTimeout(escalation);
            resolveResult({
              exitCode: code,
              signal,
              started,
              interrupted: stopRequested || timedOut,
            });
          });
        }));

      // Replay the retained native console output once the child has closed.
      // Local capture without diagnostics continues to stream directly.
      if (output) {
        await pipeline(createReadStream(output.logFile), process.stdout, { end: false });
      }

      const summary = readSummary(file);
      let result: PerformanceResult;
      try {
        result = createK6PerformanceResult(expected, processResult, summary);
      } catch (error) {
        // Adapter diagnostics contain metric names and validation rules only.
        console.error(`[Execution Evidence] k6 normalisation rejected ${expected.scenario}: ${error instanceof Error ? error.message : 'unknown error'}`);
        throw error;
      }
      const responseTimes = captureK6ResponseTimeSeries(metricsFile, expected, result);
      result = responseTimes.result;
      if (responseTimes.status === 'captured') {
        console.log('[Execution Evidence] Validated workload response-time intervals.');
      } else if (responseTimes.status === 'unavailable') {
        // Keep the independently verified summary and native outcome; a
        // diagnostics failure must not become a performance threshold failure.
        console.error(`[Execution Evidence] Granular response-time capture unavailable: ${responseTimes.reason}; preserving summary without intervals.`);
        if (!exitCode || exitCode === 99) exitCode = 1;
      }
      results.push(result);
      console.log(`[Execution Evidence] ${expected.scenario}: ${result.executionStatus} / ${result.outcome}`);

      if (output) {
        console.log(retainPerformanceAssessment(output, result).trimEnd());
        if (result.executionStatus === 'completed' && !hasRetainedPerformanceMetrics(output)) {
          // A diagnostics failure must fail CI but must not erase valid evidence.
          console.error('[Execution Evidence] Expected granular performance metrics were not retained.');
          if (!exitCode || exitCode === 99) exitCode = 1;
        }
      }

      if (processResult.exitCode !== 0 || result.outcome !== 'passed') {
        const failure = processResult.exitCode !== null && processResult.exitCode > 0 ? processResult.exitCode : 1;
        if (!exitCode || exitCode === 99) exitCode = failure;
      }
      // Threshold breaches are valid measured outcomes; continue the full
      // selected suite. Infrastructure failures stop further workloads.
      if (result.executionStatus !== 'completed' || stopRequested) break;
    }

    const executionStatus = classifyPerformanceExecution(results, selected.length);
    const provisional: PerformanceExecutionEvidence = {
      ...session.finish(executionStatus),
      source: 'k6',
      completeness: 'missing',
      capabilities: [{
        kind: 'performance',
        capabilityId: 'api-performance',
        completeness: 'missing',
        results,
      }],
    };
    const derived = deriveExecutionCompleteness(provisional, session.inventory);
    if (!derived.valid) throw new Error('Performance inventory reconciliation failed');
    const written = writeExecutionEvidence(derived.evidence, session.inventory, resolve(root, 'evidence-results'));
    if (!written.written) throw new Error(`Performance ${written.validation.stage} validation failed`);

    console.log(`[Execution Evidence] Saved ${written.file}`);
    console.log(`[Execution Evidence] Associated inventory: ${written.inventoryFile}`);
    const { coverage } = written;
    console.log(`[Execution Evidence] Coverage: ${coverage.complete} complete, ${coverage.partial} partial, ${coverage.missing} missing of ${coverage.expected} expected.`);
    return exitCode || (coverage.completeness === 'complete' && executionStatus === 'completed' ? 0 : 1);
  } finally {
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    rmSync(temporary, { recursive: true, force: true });
  }
}

run().then(code => {
  process.exitCode = code;
}).catch(() => {
  console.error('[Execution Evidence] Performance capture failed; no validated artifact written.');
  process.exitCode = 1;
});
