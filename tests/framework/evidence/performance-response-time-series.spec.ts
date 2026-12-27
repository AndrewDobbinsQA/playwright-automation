import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import {
  appendPublicationHistory,
  prepareHistoryRecord,
  projectPublicationHistory,
} from '../../../evidence/publication/publication-history';
import {
  MAX_RESPONSE_TIME_INTERVALS,
  RESPONSE_TIME_INTERVAL_MS,
  type PerformanceResponseTimeSeries,
} from '../../../evidence/types/performance-result';
import { validateExecutionEvidenceAgainstInventory } from '../../../evidence/validation/evidence-validator';
import { validatePerformanceResult } from '../../../evidence/validation/performance-outcomes';
import { validateExecutionEvidence } from '../../../evidence/validation/schema-validator';
import {
  createSemanticInventory,
  createSemanticPerformanceEvidence,
} from './fixtures/semantic-evidence';

// Synthetic contract fixture: 590 samples and a sample-weighted mean of
// 25 ms, matching the existing semantic performance fixture.
function series(): PerformanceResponseTimeSeries {
  const otherMean = (590 * 25 - 50 * 20) / 540;
  return {
    metric: 'http_req_duration{phase:workload}',
    unit: 'milliseconds',
    origin: 'first-workload-response',
    intervalMs: RESPONSE_TIME_INTERVAL_MS,
    intervals: Array.from({ length: 13 }, (_, index) => ({
      startMs: index * RESPONSE_TIME_INTERVAL_MS,
      endMs: (index + 1) * RESPONSE_TIME_INTERVAL_MS,
      sampleCount: index === 2 ? 0 : index === 12 ? 40 : 50,
      statistics: index === 2 ? null : {
        averageMs: index === 0 ? 20 : otherMean,
        minimumMs: index === 0 ? 10 : 15,
        maximumMs: index === 12 ? 87.48 : index === 0 ? 30 : 40,
      },
    })),
  };
}

function fixture() {
  const evidence = createSemanticPerformanceEvidence();
  const result = evidence.capabilities[0].results[0];
  if (!result.metrics) throw new Error('Expected fixture metrics');
  const intervals = series();
  result.metrics.responseTimeSeries = intervals;
  return { evidence, result, metrics: result.metrics, intervals };
}

const inventory = createSemanticInventory();
const expected = inventory.performance.find(entry => entry.scenario === 'catalogue-browsing')!;
const path = '/capabilities/0/results/0';
const seriesPath = `${path}/metrics/responseTimeSeries`;

test.describe('Response-time interval evidence safeguards', () => {
  test('retains compatibility with legacy version-one performance evidence without intervals', () => {
    const evidence = createSemanticPerformanceEvidence();
    expect(validateExecutionEvidenceAgainstInventory(evidence, inventory).valid).toBe(true);
    expect(evidence.capabilities[0].results[0].metrics?.responseTimeSeries).toBeUndefined();
  });

  test('accepts a bounded series with an explicit gap and reconciles a sample-weighted mean', () => {
    const { evidence, intervals } = fixture();
    expect(validateExecutionEvidenceAgainstInventory(evidence, inventory).valid).toBe(true);
    expect(intervals.intervals[2]).toEqual({
      startMs: 10000, endMs: 15000, sampleCount: 0, statistics: null,
    });
  });

  type Mutation = (value: ReturnType<typeof fixture>) => void;
  const schemaCases: [string, Mutation][] = [
    ['warm-up metric', ({ intervals }) => Object.assign(intervals, { metric: 'http_req_duration{phase:warmup}' })],
    ['unknown measurement unit', ({ intervals }) => Object.assign(intervals, { unit: 'seconds' })],
    ['unknown time origin', ({ intervals }) => Object.assign(intervals, { origin: 'setup' })],
    ['incorrect interval width', ({ intervals }) => Object.assign(intervals, { intervalMs: 1000 })],
    ['raw metric tags', ({ intervals }) => Object.assign(intervals, { tags: { url: 'http://example.test' } })],
    ['raw sample values', ({ intervals }) => Object.assign(intervals.intervals[0], { samples: [20] })],
    ['missing interval boundaries', ({ intervals }) => Reflect.deleteProperty(intervals.intervals[0], 'endMs')],
    ['empty interval array', ({ intervals }) => { intervals.intervals = []; }],
    ['oversized interval array', ({ intervals }) => {
      intervals.intervals = Array.from({ length: MAX_RESPONSE_TIME_INTERVALS + 1 },
        () => structuredClone(intervals.intervals[0]));
    }],
    ['negative sample count', ({ intervals }) => { intervals.intervals[0].sampleCount = -1; }],
    ['fractional sample count', ({ intervals }) => { intervals.intervals[0].sampleCount = 1.5; }],
    ['unsafe sample count', ({ intervals }) => { intervals.intervals[0].sampleCount = Number.MAX_SAFE_INTEGER + 1; }],
    ['negative interval start', ({ intervals }) => { intervals.intervals[0].startMs = -1; }],
    ['fractional interval endpoint', ({ intervals }) => { intervals.intervals[0].endMs = 4999.5; }],
    ['negative measured latency', ({ intervals }) => { intervals.intervals[0].statistics!.averageMs = -1; }],
    ['non-finite measured latency', ({ intervals }) => { intervals.intervals[0].statistics!.averageMs = Infinity; }],
    ['statistics with no observations', ({ intervals }) => {
      intervals.intervals[2].statistics = { averageMs: 0, minimumMs: 0, maximumMs: 0 };
    }],
    ['null statistics with observations', ({ intervals }) => { intervals.intervals[0].statistics = null; }],
  ];

  for (const [name, mutate] of schemaCases) {
    test(`rejects structurally invalid interval evidence: ${name}`, () => {
      const value = fixture();
      mutate(value);
      expect(validateExecutionEvidence(value.evidence).valid).toBe(false);
    });
  }

  const semanticCases: [string, string, Mutation][] = [
    ['incorrect first boundary', '/intervals/0', ({ intervals }) => { intervals.intervals[0].startMs = 1; }],
    ['incorrect end boundary', '/intervals/0', ({ intervals }) => { intervals.intervals[0].endMs = 6000; }],
    ['duplicate interval', '/intervals/1', ({ intervals }) => {
      intervals.intervals[1] = structuredClone(intervals.intervals[0]);
    }],
    ['omitted gap', '/intervals/2', ({ intervals }) => { intervals.intervals.splice(2, 1); }],
    ['out-of-order intervals', '/intervals/0', ({ intervals }) => {
      [intervals.intervals[0], intervals.intervals[1]] = [intervals.intervals[1], intervals.intervals[0]];
    }],
    ['leading empty interval', '/intervals', ({ intervals }) => {
      intervals.intervals[0].sampleCount = 0;
      intervals.intervals[0].statistics = null;
    }],
    ['trailing empty interval', '/intervals', ({ intervals }) => {
      intervals.intervals[12].sampleCount = 0;
      intervals.intervals[12].statistics = null;
    }],
    ['intervals beyond the workload window', '/intervals', ({ intervals }) => {
      intervals.intervals.push(
        { startMs: 65000, endMs: 70000, sampleCount: 0, statistics: null },
        { startMs: 70000, endMs: 75000, sampleCount: 1,
          statistics: { averageMs: 25, minimumMs: 25, maximumMs: 25 } },
      );
    }],
    ['reversed extrema', '/intervals/0/statistics', ({ intervals }) => {
      intervals.intervals[0].statistics!.minimumMs = 31;
    }],
    ['mean beyond observed maximum', '/intervals/0/statistics', ({ intervals }) => {
      intervals.intervals[0].statistics!.averageMs = 31;
    }],
    ['impossible mean given observed extrema', '/intervals/0/statistics', ({ intervals }) => {
      intervals.intervals[0].statistics!.averageMs = 10;
    }],
    ['contradictory one-sample extrema', '/intervals/0/statistics', ({ intervals }) => {
      intervals.intervals[0].sampleCount = 1;
    }],
    ['response count mismatch', '/intervals', ({ intervals }) => { intervals.intervals[0].sampleCount--; }],
    ['unsafe accumulated response count', '/intervals/1/sampleCount', ({ intervals }) => {
      intervals.intervals[0].sampleCount = Number.MAX_SAFE_INTEGER;
    }],
    ['weighted mean mismatch', '/intervals', ({ intervals }) => { intervals.intervals[0].statistics!.averageMs = 21; }],
    ['minimum mismatch', '/intervals', ({ intervals }) => { intervals.intervals[0].statistics!.minimumMs = 9; }],
    ['maximum mismatch', '/intervals', ({ intervals }) => { intervals.intervals[12].statistics!.maximumMs = 100; }],
  ];

  for (const [name, relativePath, mutate] of semanticCases) {
    test(`rejects inconsistent interval evidence: ${name}`, () => {
      const value = fixture();
      mutate(value);
      expect(validateExecutionEvidence(value.evidence).valid).toBe(true);
      expect(validatePerformanceResult(value.result, expected, path)).toContainEqual(expect.objectContaining({
        code: 'PERFORMANCE_RESPONSE_TIME_SERIES_INCONSISTENCY',
        instancePath: `${seriesPath}${relativePath}`,
      }));
    });
  }

  test('permits the half-open interval containing the configured graceful-stop boundary', () => {
    const { result, intervals } = fixture();
    const last = intervals.intervals[12];
    intervals.intervals[12] = { startMs: 60000, endMs: 65000, sampleCount: 0, statistics: null };
    intervals.intervals.push({ ...last, startMs: 65000, endMs: 70000 });
    expect(validatePerformanceResult(result, expected, path)).toEqual([]);
  });

  test('retains internally consistent interrupted observations without assessing thresholds', () => {
    const { result } = fixture();
    const interrupted = {
      ...result,
      executionStatus: 'interrupted' as const,
      outcome: 'not-assessed' as const,
      thresholds: result.thresholds.map(({ metric, expression, unit }) => ({
        metric, expression, unit, outcome: 'not-assessed' as const,
      })),
    };
    expect(validatePerformanceResult(interrupted, expected, path)).toEqual([]);
  });

  test('preserves legacy and interval-enabled evidence through capture, admission and projection', () => {
    const root = mkdtempSync(join(tmpdir(), 'interval-history-'));
    try {
      const captures = join(root, 'captures');
      const history = join(root, 'history');
      mkdirSync(captures);
      mkdirSync(history);
      const legacy = createSemanticPerformanceEvidence();
      const { evidence: measured, intervals } = fixture();
      legacy.executionId = 'legacy-performance';
      measured.executionId = 'measured-performance';
      measured.startedAt = '2026-12-22T18:00:00Z';
      measured.finishedAt = '2026-12-22T18:01:15Z';
      const repositoryId = '1466991328';
      const admittedAt = '2026-12-24T10:00:00.000Z';
      const authority = { kind: 'local', explicitlyApproved: true };
      const legacyFile = join(history, 'legacy-performance.json');
      let original: string | undefined;
      for (const evidence of [legacy, measured]) {
        evidence.provenance = {
          origin: 'local',
          framework: evidence.provenance.framework,
          application: evidence.provenance.application,
        };
        expect(writeExecutionEvidence(evidence, inventory, captures).written).toBe(true);
        const prepared = prepareHistoryRecord(captures, evidence.executionId, inventory,
          authority, repositoryId, admittedAt);
        expect(prepared.valid).toBe(true);
        if (!prepared.valid) throw new Error('Expected eligible performance evidence');
        expect(appendPublicationHistory(history, prepared.record, repositoryId).valid).toBe(true);
        if (evidence === legacy) original = readFileSync(legacyFile, 'utf8');
      }
      expect(original).toBeDefined();
      const projected = projectPublicationHistory(history, repositoryId, admittedAt);
      expect(projected.valid).toBe(true);
      if (!projected.valid) throw new Error('Expected valid publication history');
      const capability = projected.dashboard.capabilities.find(entry => entry.capabilityId === 'api-performance')!;
      expect(capability.groups).toHaveLength(1);
      const entries = capability.groups[0].executions;
      expect(entries).toHaveLength(2);
      const measuredResult = entries.find(entry => entry.executionId === measured.executionId)!.result;
      const legacyResult = entries.find(entry => entry.executionId === legacy.executionId)!.result;
      if (measuredResult.kind !== 'performance' || legacyResult.kind !== 'performance') {
        throw new Error('Expected performance projections');
      }
      expect(measuredResult.scenarios[0].result?.metrics?.responseTimeSeries).toEqual(intervals);
      expect(legacyResult.scenarios[0].result?.metrics?.responseTimeSeries).toBeUndefined();
      expect(readFileSync(legacyFile, 'utf8')).toBe(original);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
