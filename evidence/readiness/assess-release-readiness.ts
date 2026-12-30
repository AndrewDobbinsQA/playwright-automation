import { isDeepStrictEqual } from 'node:util';
import type { FullRegressionAssessment } from '../regression/types';
import { CAPABILITY_IDS, type CapabilityId } from '../types/common';
import type { FunctionalResult } from '../types/functional-result';
import type { PerformanceResult } from '../types/performance-result';
import type { RepositoryRevision } from '../types/provenance';

import {
  READINESS_POLICY_VERSION, READINESS_FRESHNESS_MS, READINESS_REASONS, readinessStatus,
  type ReadinessReason, type ReadinessStatus,
} from './policy';
export { READINESS_FRESHNESS_MS } from './policy';

export interface CandidateRevision {
  framework: RepositoryRevision;
  application: RepositoryRevision;
}
export interface CapabilityReadiness {
  capabilityId: CapabilityId;
  executionId: string;
  status: ReadinessStatus;
  reasons: ReadinessReason[];
  // These are references recorded in independently verified expected failures,
  // not a live query of issue state or a count of distinct failing executions.
  verifiedIssueUrls: string[];
}
export interface ReleaseReadiness {
  policyVersion: typeof READINESS_POLICY_VERSION;
  regressionId: string;
  candidate: CandidateRevision;
  assessedAt: string;
  freshUntil: string;
  status: ReadinessStatus;
  reasons: ReadinessReason[];
  capabilities: CapabilityReadiness[];
}

function ordered(reasons: Set<ReadinessReason>): ReadinessReason[] {
  return READINESS_REASONS.filter(reason => reasons.has(reason));
}

function assessFunctional(results: readonly FunctionalResult[], reasons: Set<ReadinessReason>, issues: Set<string>) {
  for (const result of results) {
    switch (result.outcome) {
      case 'failed':
      case 'timed-out': reasons.add('unexpected-failures'); break;
      case 'skipped':
      case 'interrupted': reasons.add('incomplete-evidence'); break;
      case 'flaky': reasons.add('flaky-tests'); break;
      case 'unexpected-pass': reasons.add('unexpected-passes'); break;
      case 'expected-failure':
        reasons.add('expected-failures');
        for (const attempt of result.attempts) {
          if (attempt.expectedFailure.status === 'verified') issues.add(attempt.expectedFailure.issueUrl);
        }
        break;
    }
    if (result.attempts.some(attempt => attempt.retry > 0)) reasons.add('retries');
  }
}

function assessPerformance(results: readonly PerformanceResult[], reasons: Set<ReadinessReason>) {
  for (const result of results) {
    if (result.outcome === 'failed' || result.thresholds.some(threshold => threshold.outcome === 'failed')) {
      reasons.add('performance-threshold-failures');
    }
    if (result.outcome === 'not-assessed' || result.executionStatus !== 'completed' ||
        !result.thresholds.length || result.thresholds.some(threshold => threshold.outcome === 'not-assessed')) {
      reasons.add('incomplete-evidence');
    }
  }
}

function clean(revision: RepositoryRevision): boolean {
  return revision.workingTreeState === 'clean' && revision.commitSha !== null &&
    /^[a-f0-9]{40}$/.test(revision.commitSha);
}

/** Derive the recorded assessment from an independently reconciled coordinated
 * regression only. No latest-result lookups, arbitrary scores, publication
 * authority, or mutable issue-state queries. Historical status is deterministic.
 */
export function assessReleaseReadiness(assessment: FullRegressionAssessment): ReleaseReadiness {
  const { manifest, components, completeness } = assessment;
  const { plan, finishedAt, executionStatus } = manifest;
  const capabilities = CAPABILITY_IDS.map((capabilityId): CapabilityReadiness => {
    const source = capabilityId === 'api-performance' ? 'k6' : 'playwright';
    const component = components.find(entry => entry.source === source);
    if (!component || component.executionId !== plan.components[source].executionId) {
      throw new Error('Missing coordinated readiness reservation');
    }
    const coverage = component.coverage.capabilities.find(entry => entry.capabilityId === capabilityId);
    const reasons = new Set<ReadinessReason>();
    const issues = new Set<string>();
    if (!coverage || coverage.completeness !== 'complete' || component.evidence?.executionStatus !== 'completed') {
      reasons.add('incomplete-evidence');
    }
    if (component.evidence?.source === 'playwright') {
      const evidence = component.evidence.capabilities.find(entry => entry.capabilityId === capabilityId);
      if (evidence) assessFunctional(evidence.results, reasons, issues);
      else reasons.add('incomplete-evidence');
    } else if (component.evidence?.source === 'k6') {
      const evidence = component.evidence.capabilities.find(entry => entry.capabilityId === capabilityId);
      if (evidence) assessPerformance(evidence.results, reasons);
      else reasons.add('incomplete-evidence');
    }
    return { capabilityId, executionId: component.executionId, status: readinessStatus([...reasons]),
      reasons: ordered(reasons), verifiedIssueUrls: [...issues].sort() };
  });
  const reasons = new Set(capabilities.flatMap(capability => capability.reasons));
  if (executionStatus !== 'completed' || completeness !== 'complete') reasons.add('incomplete-evidence');
  if (!clean(plan.provenance.framework) || !clean(plan.provenance.application)) reasons.add('unverified-revision');
  return {
    policyVersion: READINESS_POLICY_VERSION,
    regressionId: plan.regressionId,
    candidate: { framework: structuredClone(plan.provenance.framework), application: structuredClone(plan.provenance.application) },
    assessedAt: finishedAt,
    freshUntil: new Date(Date.parse(finishedAt) + READINESS_FRESHNESS_MS).toISOString(),
    status: readinessStatus([...reasons]),
    reasons: ordered(reasons),
    capabilities,
  };
}

export type ReadinessApplicability = 'applicable' | 'stale' | 'incomparable' | 'not-yet-recorded';

/** Separate current applicability from the immutable recorded findings.
 * The caller must explicitly supply the intended framework/application pair.
 * The portfolio has no independent live release candidate designation.
 */
export function readinessApplicability(
  assessment: ReleaseReadiness, intended: CandidateRevision, at: number,
): ReadinessApplicability {
  const recorded = assessment.candidate;
  if (!clean(recorded.framework) || !clean(recorded.application) ||
      !clean(intended.framework) || !clean(intended.application) ||
      !isDeepStrictEqual(recorded.framework, intended.framework) ||
      !isDeepStrictEqual(recorded.application, intended.application)) return 'incomparable';
  if (!Number.isFinite(at) || at < Date.parse(assessment.assessedAt)) return 'not-yet-recorded';
  return at >= Date.parse(assessment.freshUntil) ? 'stale' : 'applicable';
}
