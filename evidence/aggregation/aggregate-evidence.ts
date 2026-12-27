import { selectExpectedInventory } from '../inventory/scope-selection';
import type {
  ExpectedExecutionInventory,
  FunctionalInventoryEntry,
} from '../inventory/types';
import type { FunctionalCapabilityId } from '../types/capability-evidence';
import type { CapabilityId } from '../types/common';
import type {
  ExecutionEvidence,
  PerformanceExecutionEvidence,
} from '../types/execution-evidence';
import type { FunctionalResult } from '../types/functional-result';
import { validateExecutionEvidenceAgainstInventory } from '../validation/evidence-validator';
import type {
  CapabilityCoverage,
  CoverageCounts,
  ExecutionCoverage,
} from '../validation/inventory-coverage';
import type {
  AggregationInput,
  ExecutionAggregationResult,
  ExecutionSummary,
  FunctionalCapabilitySummary,
  PerformanceCapabilitySummary,
  SelectedFunctionalExecution,
  SelectedLogicalTest,
} from './types';

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareTimestamps(left: string, right: string): number {
  const milliseconds = Date.parse(left) - Date.parse(right);
  if (milliseconds !== 0) return milliseconds;

  // Valid evidence timestamps are UTC. Preserve sub-millisecond ordering
  // rather than treating distinct fractional timestamps as equal.
  const a = /\.(\d+)Z$/.exec(left)?.[1] ?? '';
  const b = /\.(\d+)Z$/.exec(right)?.[1] ?? '';
  const length = Math.max(a.length, b.length);
  return compareText(a.padEnd(length, '0'), b.padEnd(length, '0'));
}

function coverageCounts(coverage: CoverageCounts): CoverageCounts {
  const { expected, complete, partial, missing, completeness } = coverage;
  return { expected, complete, partial, missing, completeness };
}

function summariseFunctional(
  capabilityId: FunctionalCapabilityId,
  coverage: CapabilityCoverage,
  results: readonly FunctionalResult[],
  selected: readonly FunctionalInventoryEntry[],
): FunctionalCapabilitySummary {
  const outcomes: FunctionalCapabilitySummary['outcomes'] = {
    passed: 0,
    failed: 0,
    flaky: 0,
    'expected-failure': 0,
    'unexpected-pass': 0,
    skipped: 0,
    'timed-out': 0,
    interrupted: 0,
  };

  let attempts = 0;
  let retries = 0;
  for (const result of results) {
    outcomes[result.outcome]++;
    attempts += result.attempts.length;
    retries += result.attempts.length - 1;
  }

  // Inventory selection, not observed results, determines the names displayed
  // even for skipped or failed-to-start runs. A logical test can be selected
  // in several browser projects but is listed only once on this capability.
  const logicalTests = new Map<string, SelectedLogicalTest & {
    executions: SelectedFunctionalExecution[];
  }>();
  const executionKey = (entry: FunctionalInventoryEntry | FunctionalResult) =>
    JSON.stringify([entry.source, entry.project, entry.testId]);
  const resultsByKey = new Map(results.map(result => [executionKey(result), result]));

  for (const entry of selected) {
    let logicalTest = logicalTests.get(entry.testId);
    if (!logicalTest) {
      logicalTest = {
        testId: entry.testId,
        file: entry.file,
        titlePath: [...entry.titlePath],
        executions: [],
      };
      logicalTests.set(entry.testId, logicalTest);
    }

    const result = resultsByKey.get(executionKey(entry));
    // A verified attempt alone must never disguise an overall safeguard
    // failure, unexpected pass or other non-expected-failure outcome.
    const verifiedIssueUrls = result?.outcome === 'expected-failure'
      ? [...new Set(result.attempts.flatMap(attempt =>
          attempt.expectedFailure.status === 'verified'
            ? [attempt.expectedFailure.issueUrl]
            : [],
        ))].sort(compareText)
      : [];

    logicalTest.executions.push({
      project: entry.project,
      outcome: result?.outcome ?? null,
      verifiedIssueUrls,
    });
  }

  for (const test of logicalTests.values()) {
    test.executions.sort((a, b) => compareText(a.project, b.project));
  }

  return {
    kind: 'functional',
    capabilityId,
    selection: {
      projects: [...new Set(selected.map(entry => entry.project))].sort(compareText),
      logicalTests: [...logicalTests.values()].sort((a, b) =>
        compareText(a.titlePath.join(' › '), b.titlePath.join(' › ')) ||
        compareText(a.testId, b.testId),
      ),
    },
    coverage: coverageCounts(coverage),
    outcomes,
    recordedResults: results.length,
    attempts,
    retries,
  };
}

function summarisePerformance(
  evidence: PerformanceExecutionEvidence,
  coverage: CapabilityCoverage,
  inventory: ExpectedExecutionInventory,
): PerformanceCapabilitySummary {
  const results = evidence.capabilities.find(
    capability => capability.capabilityId === coverage.capabilityId,
  )?.results ?? [];
  const outcomes: PerformanceCapabilitySummary['outcomes'] = {
    passed: 0,
    failed: 0,
    'not-assessed': 0,
  };

  for (const result of results) outcomes[result.outcome]++;

  const scenarios: PerformanceCapabilitySummary['scenarios'] =
    selectExpectedInventory(inventory, evidence.scope)
      .filter(entry => entry.source === 'k6')
      .map(entry => ({
        scenario: entry.scenario,
        result: structuredClone(results.find(result => result.scenario === entry.scenario) ?? null),
      }))
      .sort((a, b) => compareText(a.scenario, b.scenario));

  return {
    kind: 'performance',
    capabilityId: 'api-performance',
    coverage: coverageCounts(coverage),
    outcomes,
    recordedResults: results.length,
    scenarios,
  };
}

/** Private: only called after structural and semantic validation succeeds. */
function summariseExecution(
  evidence: ExecutionEvidence,
  coverage: ExecutionCoverage,
  inventory: ExpectedExecutionInventory,
): ExecutionSummary {
  const metadata = {
    evidenceSchemaVersion: evidence.schemaVersion,
    executionId: evidence.executionId,
    ...('regressionId' in evidence && evidence.regressionId !== undefined ? { regressionId: evidence.regressionId } : {}),
    provenance: structuredClone(evidence.provenance),
    startedAt: evidence.startedAt,
    finishedAt: evidence.finishedAt,
    executionStatus: evidence.executionStatus,
    coverage: coverageCounts(coverage),
  };

  if (evidence.source === 'k6') {
    return {
      ...metadata,
      source: 'k6',
      scope: structuredClone(evidence.scope),
      capabilities: coverage.capabilities.map(entry =>
        summarisePerformance(evidence, entry, inventory),
      ),
    };
  }

  // Iterate independently derived coverage, not the reported capabilities.
  // This preserves selected capabilities even if no result was recorded.
  const selected = selectExpectedInventory(inventory, evidence.scope)
    .filter((entry): entry is FunctionalInventoryEntry => entry.source !== 'k6');

  const capabilities = coverage.capabilities.map(entry => {
    if (entry.capabilityId === 'api-performance') {
      throw new Error('Unexpected performance capability in functional coverage');
    }

    const reported = evidence.capabilities.find(
      capability => capability.capabilityId === entry.capabilityId,
    );
    return summariseFunctional(
      entry.capabilityId,
      entry,
      reported?.results ?? [],
      selected.filter(item => item.capabilityId === entry.capabilityId),
    );
  });

  return evidence.source === 'playwright'
    ? { ...metadata, source: 'playwright', scope: structuredClone(evidence.scope), capabilities }
    : { ...metadata, source: 'browserstack', scope: structuredClone(evidence.scope), capabilities };
}

/**
 * Revalidate each document against its independently supplied inventory before
 * deriving summaries. Reject the entire batch on invalid evidence or duplicate
 * execution identifiers; do not silently discard or overwrite history.
 *
 * Each entry remains a separate execution. The capability index is a
 * navigation aid, not an assessment of combined coverage or release readiness.
 * This pure function neither reads nor publishes evidence artefacts.
 */
export function aggregateExecutionEvidence(
  inputs: readonly AggregationInput[],
): ExecutionAggregationResult {
  const seen = new Map<string, number>();
  const executions: ExecutionSummary[] = [];

  for (const [inputIndex, input] of inputs.entries()) {
    const validation = validateExecutionEvidenceAgainstInventory(input.evidence, input.inventory);

    if (!validation.valid) {
      return {
        valid: false,
        error: { code: 'INVALID_EXECUTION_EVIDENCE', inputIndex, validation },
      };
    }

    const { evidence, coverage } = validation;
    const firstInputIndex = seen.get(evidence.executionId);
    if (firstInputIndex !== undefined) {
      return {
        valid: false,
        error: {
          code: 'DUPLICATE_EXECUTION_ID',
          inputIndex,
          firstInputIndex,
          executionId: evidence.executionId,
        },
      };
    }

    seen.set(evidence.executionId, inputIndex);
    executions.push(summariseExecution(evidence, coverage, input.inventory));
  }

  executions.sort((a, b) =>
    compareTimestamps(b.finishedAt, a.finishedAt) ||
    compareText(a.executionId, b.executionId),
  );

  const capabilityIndex = new Map<CapabilityId, string[]>();
  for (const execution of executions) {
    for (const capability of execution.capabilities) {
      const ids = capabilityIndex.get(capability.capabilityId) ?? [];
      ids.push(execution.executionId);
      capabilityIndex.set(capability.capabilityId, ids);
    }
  }

  return {
    valid: true,
    aggregation: {
      executions,
      capabilities: [...capabilityIndex.entries()]
        .map(([capabilityId, executionIds]) => ({ capabilityId, executionIds }))
        .sort((a, b) => compareText(a.capabilityId, b.capabilityId)),
    },
  };
}
