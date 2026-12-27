import { appendFileSync, closeSync, lstatSync, mkdirSync, openSync } from 'node:fs';
import { resolve } from 'node:path';

import { parsePerformanceScope } from '../../evidence/adapters/k6-scope';
import type { PerformanceResult } from '../../evidence/types/performance-result';
import type { PerformanceScenario } from '../../evidence/types/scope';

const RETAIN_DIAGNOSTICS = '--retain-diagnostics';

export function parsePerformanceCaptureArguments(args: readonly string[]) {
  const retainDiagnostics = args[0] === RETAIN_DIAGNOSTICS;
  const scope = parsePerformanceScope(retainDiagnostics ? args.slice(1) : args);
  return { scope, retainDiagnostics };
}

export interface PerformanceDiagnosticFiles {
  metricsFile: string;
  logFile: string;
}

/**
 * Raw diagnostics are deliberately separate from the normalised evidence.
 * Use only known scenario names and refuse to replace previous diagnostics.
 */
export function preparePerformanceDiagnostics(
  frameworkRoot: string,
  scenarios: readonly PerformanceScenario[],
): ReadonlyMap<PerformanceScenario, PerformanceDiagnosticFiles> {
  const directory = resolve(frameworkRoot, 'performance-results');
  mkdirSync(directory, { recursive: true });
  if (!lstatSync(directory).isDirectory()) {
    throw new Error('Unsafe performance diagnostics directory');
  }

  const files = new Map<PerformanceScenario, PerformanceDiagnosticFiles>();
  for (const scenario of scenarios) {
    // Also reject unexpected values at runtime; callers cannot supply paths.
    if (scenario !== 'catalogue-browsing' && scenario !== 'product-details') {
      throw new Error('Unsupported performance diagnostics scenario');
    }
    const metricsFile = resolve(directory, `${scenario}.json`);
    const logFile = resolve(directory, `${scenario}.log`);
    if (files.has(scenario) ||
        lstatSync(metricsFile, { throwIfNoEntry: false }) ||
        lstatSync(logFile, { throwIfNoEntry: false })) {
      throw new Error('Performance diagnostics already exist');
    }
    files.set(scenario, { metricsFile, logFile });
  }
  return files;
}

export function buildK6Arguments(
  config: string,
  entryPoint: string,
  metricsFile: string,
  retainDiagnostics = false,
): string[] {
  return [
    'run', '--config', config, '--no-color',
    ...(retainDiagnostics ? ['--quiet'] : []),
    '--out', `json=${metricsFile}`,
    entryPoint,
  ];
}

/**
 * Direct both child console streams to the same exclusive log descriptor.
 * Closing the parent's descriptor does not truncate the child's output.
 */
export async function withPerformanceLog<T>(
  diagnostics: PerformanceDiagnosticFiles | undefined,
  run: (output: 'inherit' | number) => Promise<T>,
): Promise<T> {
  if (!diagnostics) return run('inherit');
  const descriptor = openSync(diagnostics.logFile, 'wx', 0o600);
  try {
    return await run(descriptor);
  } finally {
    closeSync(descriptor);
  }
}

export function retainPerformanceAssessment(
  diagnostics: PerformanceDiagnosticFiles,
  result: PerformanceResult,
): string {
  // The native handleSummary is machine-readable and suppresses its default
  // text summary. Append the already normalised assessment instead.
  const summary = `\n=== Validated workload assessment: ${result.scenario} ===\n${JSON.stringify(result, null, 2)}\n`;
  appendFileSync(diagnostics.logFile, summary, { encoding: 'utf8', flag: 'a' });
  return summary;
}

export function hasRetainedPerformanceMetrics(diagnostics: PerformanceDiagnosticFiles): boolean {
  const file = lstatSync(diagnostics.metricsFile, { throwIfNoEntry: false });
  return file?.isFile() === true && file.size > 0;
}
