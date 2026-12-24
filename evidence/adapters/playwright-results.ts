import type { FullResult } from '@playwright/test/reporter';

import { classifyPlaywrightCapability } from '../inventory/capability-classification';
import type { PlaywrightMetadata } from '../inventory/playwright-metadata';
import type { PlaywrightInventoryEntry } from '../inventory/types';
import type { ExecutionStatus } from '../types/common';
import type { PlaywrightExecutionEvidence } from '../types/execution-evidence';
import { createFunctionalHistory } from './functional-history';
import { deriveFunctionalOutcome, validateFunctionalResult } from '../validation/functional-outcomes';

type CapabilityEvidence = PlaywrightExecutionEvidence['capabilities'][number];

export interface DiscoveredPlaywrightExecution extends PlaywrightMetadata {
  nativeId: string;
}

function executionKey(project: string, testId: string): string {
  return JSON.stringify([project, testId]);
}

export function createPlaywrightResults(
  expected: readonly PlaywrightInventoryEntry[],
  discovered: readonly DiscoveredPlaywrightExecution[],
) {
  if (!expected.length) throw new Error('Empty expected Playwright scope');
  const entries = new Map(expected.map(entry => [executionKey(entry.project, entry.testId), entry]));
  if (entries.size !== expected.length) throw new Error('Duplicate expected execution');

  const byNativeId = new Map<string, PlaywrightInventoryEntry>();
  const seen = new Set<string>();

  for (const test of discovered) {
    const key = executionKey(test.project, test.testId);
    const entry = entries.get(key);
    if (!entry || entry.file !== test.file ||
        JSON.stringify(entry.titlePath) !== JSON.stringify(test.titlePath) ||
        entry.capabilityId !== classifyPlaywrightCapability(test.project, test.tags)) {
      throw new Error('Discovered execution does not match the selected inventory');
    }
    if (!test.nativeId || byNativeId.has(test.nativeId) || seen.has(key)) {
      throw new Error('Duplicate discovered execution');
    }
    byNativeId.set(test.nativeId, structuredClone(entry));
    seen.add(key);
  }

  if (seen.size !== entries.size) {
    throw new Error('Discovered execution scope does not match the selected inventory');
  }

  const histories = createFunctionalHistory(byNativeId.keys());

  return {
    record: histories.record,

    get observationCount(): number {
      return histories.observationCount;
    },

    get hasStarted(): boolean {
      return histories.hasStarted;
    },

    get hasSafeguardViolation(): boolean {
      return histories.hasSafeguardViolation;
    },

    capabilities(): CapabilityEvidence[] {
      const groups = new Map<CapabilityEvidence['capabilityId'], CapabilityEvidence>();
      const ordered = [...byNativeId.entries()].sort(([, a], [, b]) => {
        const left = executionKey(a.project, a.testId);
        const right = executionKey(b.project, b.testId);
        return left < right ? -1 : left > right ? 1 : 0;
      });

      for (const [nativeId, entry] of ordered) {
        const history = histories.snapshot(nativeId);
        if (!history) continue;
        const result: CapabilityEvidence['results'][number] = {
          kind: 'functional',
          source: 'playwright',
          project: entry.project,
          testId: entry.testId,
          file: entry.file,
          titlePath: [...entry.titlePath],
          attempts: history,
          outcome: deriveFunctionalOutcome(history),
        };
        if (validateFunctionalResult(result, '').length) {
          throw new Error('Invalid functional attempt history');
        }
        const group: CapabilityEvidence = groups.get(entry.capabilityId) ?? {
          kind: 'functional',
          capabilityId: entry.capabilityId,
          completeness: 'missing',
          results: [],
        };
        group.results.push(result);
        groups.set(entry.capabilityId, group);
      }

      return [...groups.values()].sort((a, b) =>
        a.capabilityId < b.capabilityId ? -1 : a.capabilityId > b.capabilityId ? 1 : 0,
      );
    },
  };
}

export function classifyPlaywrightExecution(
  status: FullResult['status'],
  globalError: boolean,
  hasStarted: boolean,
): ExecutionStatus {
  if (status === 'interrupted' || status === 'timedout') return 'interrupted';
  if (globalError) return hasStarted ? 'interrupted' : 'failed-to-start';
  return 'completed';
}
