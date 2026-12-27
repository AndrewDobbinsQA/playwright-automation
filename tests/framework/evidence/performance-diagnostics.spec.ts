import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

import type { PerformanceScenario } from '../../../evidence/types/scope';
import {
  buildK6Arguments,
  hasRetainedPerformanceMetrics,
  parsePerformanceCaptureArguments,
  preparePerformanceDiagnostics,
  retainPerformanceAssessment,
  withPerformanceLog,
} from '../../../scripts/evidence/performance-diagnostics';
import { createSemanticPerformanceEvidence } from './fixtures/semantic-evidence';

test.describe('Performance diagnostic selection', () => {
  test('preserves the default full capture without raw diagnostics', () => {
    expect(parsePerformanceCaptureArguments([])).toEqual({
      scope: { source: 'k6', mode: 'full' }, retainDiagnostics: false,
    });
  });

  test('enables diagnostics without changing the full scope', () => {
    expect(parsePerformanceCaptureArguments(['--retain-diagnostics'])).toEqual({
      scope: { source: 'k6', mode: 'full' }, retainDiagnostics: true,
    });
  });

  test('retains diagnostics for an explicitly selected workload', () => {
    expect(parsePerformanceCaptureArguments(['--retain-diagnostics', 'product-details'])).toEqual({
      scope: { source: 'k6', mode: 'targeted', scenarios: ['product-details'] },
      retainDiagnostics: true,
    });
  });

  for (const args of [
    ['--retain-diagnostics', '--retain-diagnostics'],
    ['catalogue-browsing', '--retain-diagnostics'],
    ['--retain-diagnostics', '--out', 'json=elsewhere'],
    ['--retain-diagnostics', '--vus', '1'],
  ]) {
    test(`rejects unsupported capture arguments: ${args.join(' ')}`, () => {
      expect(() => parsePerformanceCaptureArguments(args)).toThrow();
    });
  }
});

test.describe('Performance diagnostic retention', () => {
  let root: string;

  test.beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'k6-diagnostics-test-')); });
  test.afterEach(() => { rmSync(root, { recursive: true, force: true }); });

  function files() {
    return preparePerformanceDiagnostics(root, ['catalogue-browsing']).get('catalogue-browsing')!;
  }

  test('allocates distinct established filenames and preserves environment metadata', () => {
    const directory = join(root, 'performance-results');
    mkdirSync(directory);
    writeFileSync(join(directory, 'environment.txt'), 'environment');
    const prepared = preparePerformanceDiagnostics(root, ['catalogue-browsing', 'product-details']);
    expect([...prepared.values()]).toEqual([
      { metricsFile: join(directory, 'catalogue-browsing.json'), logFile: join(directory, 'catalogue-browsing.log') },
      { metricsFile: join(directory, 'product-details.json'), logFile: join(directory, 'product-details.log') },
    ]);
    expect(readFileSync(join(directory, 'environment.txt'), 'utf8')).toBe('environment');
    for (const file of prepared.values()) {
      expect(existsSync(file.metricsFile)).toBe(false);
      expect(existsSync(file.logFile)).toBe(false);
    }
  });

  for (const extension of ['json', 'log']) {
    test(`refuses to overwrite an existing ${extension} file`, () => {
      const directory = join(root, 'performance-results');
      mkdirSync(directory);
      const existing = join(directory, `product-details.${extension}`);
      writeFileSync(existing, 'previous execution');
      expect(() => preparePerformanceDiagnostics(root, ['catalogue-browsing', 'product-details'])).toThrow();
      expect(readFileSync(existing, 'utf8')).toBe('previous execution');
    });
  }

  test('rejects a symlinked diagnostics directory', () => {
    const destination = join(root, 'other');
    mkdirSync(destination);
    symlinkSync(destination, join(root, 'performance-results'), 'dir');
    expect(() => files()).toThrow();
  });

  test('rejects a dangling diagnostics file symlink', () => {
    const output = files();
    symlinkSync(join(root, 'nonexistent'), output.metricsFile);
    expect(() => files()).toThrow();
  });

  test('rejects duplicate workloads', () => {
    expect(() => preparePerformanceDiagnostics(root, ['catalogue-browsing', 'catalogue-browsing'])).toThrow();
  });

  test('rejects unsupported paths at runtime', () => {
    expect(() => preparePerformanceDiagnostics(root, ['../other' as PerformanceScenario])).toThrow();
  });

  test('captures temporary raw metrics while streaming local console output', () => {
    expect(buildK6Arguments('/config', '/scenario.ts', '/temporary/metrics.json')).toEqual([
      'run', '--config', '/config', '--no-color', '--out', 'json=/temporary/metrics.json', '/scenario.ts',
    ]);
  });

  test('adds only controlled diagnostic output options', () => {
    const output = files();
    expect(buildK6Arguments('/config', '/scenario.ts', output.metricsFile, true)).toEqual([
      'run', '--config', '/config', '--no-color', '--quiet',
      '--out', `json=${output.metricsFile}`, '/scenario.ts',
    ]);
  });

  test('inherits console output when diagnostics are disabled', async () => {
    await expect(withPerformanceLog(undefined, async output => output)).resolves.toBe('inherit');
  });

  test('retains both child streams and preserves the native threshold failure code', async () => {
    const output = files();
    const status = await withPerformanceLog(output, async descriptor => {
      const child = spawnSync(process.execPath, [
        '-e', 'console.log("stdout"); console.error("stderr"); process.exitCode = 99;',
      ], { stdio: ['ignore', descriptor, descriptor] });
      return child.status;
    });
    expect(status).toBe(99);
    expect(readFileSync(output.logFile, 'utf8')).toContain('stdout\n');
    expect(readFileSync(output.logFile, 'utf8')).toContain('stderr\n');
  });

  test('does not overwrite a log created after diagnostics preflight', async () => {
    const output = files();
    writeFileSync(output.logFile, 'existing');
    let launched = false;
    await expect(withPerformanceLog(output, async () => { launched = true; })).rejects.toThrow();
    expect(launched).toBe(false);
    expect(readFileSync(output.logFile, 'utf8')).toBe('existing');
  });

  test('retains native logs when the child callback fails', async () => {
    const output = files();
    await expect(withPerformanceLog(output, async () => { throw new Error('child failed'); })).rejects.toThrow('child failed');
    expect(existsSync(output.logFile)).toBe(true);
  });

  test('appends the normalised workload assessment without replacing the native log', () => {
    const output = files();
    writeFileSync(output.logFile, 'native output');
    const result = createSemanticPerformanceEvidence().capabilities[0].results[0];
    const summary = retainPerformanceAssessment(output, result);
    expect(summary).toContain('Validated workload assessment:');
    expect(summary).toContain(JSON.stringify(result, null, 2));
    expect(readFileSync(output.logFile, 'utf8')).toBe('native output' + summary);
  });

  test('distinguishes missing and empty granular data from retained metric samples', () => {
    const output = files();
    expect(hasRetainedPerformanceMetrics(output)).toBe(false);
    writeFileSync(output.metricsFile, '');
    expect(hasRetainedPerformanceMetrics(output)).toBe(false);
    writeFileSync(output.metricsFile, '{"type":"Point"}\n');
    expect(hasRetainedPerformanceMetrics(output)).toBe(true);
  });

  test('does not accept a symlink as retained metrics', () => {
    const output = files();
    const target = join(root, 'other.json');
    writeFileSync(target, '{"type":"Point"}\n');
    symlinkSync(target, output.metricsFile);
    expect(hasRetainedPerformanceMetrics(output)).toBe(false);
  });
});
