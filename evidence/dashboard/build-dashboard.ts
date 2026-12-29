import { createHash } from 'node:crypto';

import type {
  AggregatedExecutionEvidence,
  CapabilitySummary,
  ExecutionSummary,
} from '../aggregation/types';
import { CAPABILITY_IDS, type CapabilityId } from '../types/common';
import type { ExecutionScope } from '../types/scope';
import type { ExecutionTrends } from '../trends/build-execution-trends';
import type { FullRegressionDashboardGroup } from './build-regression-dashboard';

export interface DashboardExecution {
  executionId: string;
  regressionId?: string;
  startedAt: string;
  finishedAt: string;
  executionStatus: ExecutionSummary['executionStatus'];
  executionCoverage: ExecutionSummary['coverage'];
  provenance: ExecutionSummary['provenance'];
  result: CapabilitySummary;
}

export interface DashboardGroup {
  groupId: string;
  origin: ExecutionSummary['provenance']['origin'];
  scope: ExecutionScope;
  latestAttemptId: string;
  lastCompleteId: string | null;
  executions: DashboardExecution[];
}

export interface CapabilityDashboard {
  capabilityId: CapabilityId;
  groups: DashboardGroup[];
}

export interface ExecutionDashboard {
  dashboardVersion: 1;
  // A presentation label, not proof of publication authorisation.
  mode: 'local-preview' | 'published';
  generatedAt: string;
  capabilities: CapabilityDashboard[];
  // Optional for compatibility with previously generated snapshots.
  fullRegressions?: FullRegressionDashboardGroup[];
  // Older snapshots remain valid without the additive versioned projection.
  trends?: ExecutionTrends;
}

function normaliseScope(scope: ExecutionScope): ExecutionScope {
  if (scope.mode === 'full' || scope.source === 'browserstack') {
    return structuredClone(scope);
  }
  if (scope.source === 'k6') {
    return { ...scope, scenarios: [...scope.scenarios].sort() };
  }
  return {
    source: 'playwright',
    mode: 'targeted',
    projects: [...scope.projects].sort(),
    ...(scope.testIds === undefined ? {} : { testIds: [...scope.testIds].sort() }),
  };
}

function scopeKey(scope: ExecutionScope): unknown[] {
  if (scope.mode === 'full') return [scope.source, 'full'];
  if (scope.source === 'browserstack') {
    return [scope.source, scope.mode, scope.project, scope.scenario];
  }
  return scope.source === 'k6'
    ? [scope.source, scope.mode, scope.scenarios]
    : [scope.source, scope.mode, scope.projects, scope.testIds ?? null];
}

/**
 * Project validated aggregation results, already in deterministic newest-first
 * order, into capability-specific histories. No cross-scope or cross-origin
 * summation, and no inference of publication eligibility from completeness.
 */
export function buildDashboard(
  aggregation: AggregatedExecutionEvidence,
  generatedAt: string,
  mode: ExecutionDashboard['mode'] = 'local-preview',
): ExecutionDashboard {
  const capabilities = CAPABILITY_IDS.map((capabilityId): CapabilityDashboard => {
    const groups = new Map<string, DashboardGroup>();

    for (const execution of aggregation.executions) {
      const result = execution.capabilities.find(entry => entry.capabilityId === capabilityId);
      if (!result) continue;

      const scope = normaliseScope(execution.scope);
      const origin = execution.provenance.origin;
      const groupId = createHash('sha256')
        .update(JSON.stringify([capabilityId, origin, scopeKey(scope)]))
        .digest('hex');

      let group = groups.get(groupId);
      if (!group) {
        group = {
          groupId,
          origin,
          scope,
          latestAttemptId: execution.executionId,
          lastCompleteId: null,
          executions: [],
        };
        groups.set(groupId, group);
      }

      const entry: DashboardExecution = {
        executionId: execution.executionId,
        ...(execution.regressionId === undefined ? {} : { regressionId: execution.regressionId }),
        startedAt: execution.startedAt,
        finishedAt: execution.finishedAt,
        executionStatus: execution.executionStatus,
        executionCoverage: execution.coverage,
        provenance: execution.provenance,
        result,
      };
      group.executions.push(structuredClone(entry));

      // Complete failed assessments are valid evidence too. A newer failed
      // attempt with missing coverage cannot supersede the last complete run.
      if (
        group.lastCompleteId === null &&
        execution.executionStatus === 'completed' &&
        execution.coverage.completeness === 'complete' &&
        result.coverage.completeness === 'complete'
      ) {
        group.lastCompleteId = execution.executionId;
      }
    }

    return {
      capabilityId,
      // Full regressions are shown first; within each mode the newest group
      // comes first, following the established aggregate ordering.
      groups: [...groups.values()].sort((a, b) =>
        Number(b.scope.mode === 'full') - Number(a.scope.mode === 'full'),
      ),
    };
  });

  return { dashboardVersion: 1, mode, generatedAt, capabilities };
}
