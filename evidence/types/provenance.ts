
import type { ExecutionOrigin } from './common';

export const WORKING_TREE_STATES = [
  'clean',
  'dirty',
  'unknown',
] as const;

export type WorkingTreeState =
  (typeof WORKING_TREE_STATES)[number];

export type RepositoryRevision =
  | {
      commitSha: string;
      workingTreeState: WorkingTreeState;
    }
  | {
      commitSha: null;
      workingTreeState: 'unknown';
    };

interface BaseExecutionProvenance {
  origin: ExecutionOrigin;
  framework: RepositoryRevision;
  application: RepositoryRevision;
}

export interface LocalExecutionProvenance
  extends BaseExecutionProvenance {
  origin: 'local';
}

export interface GitHubActionsExecutionProvenance
  extends BaseExecutionProvenance {
  origin: 'github-actions';
  workflow: string;
  runId: string;
  runAttempt: number;
  ref: string;
  eventName: string;
}

export type ExecutionProvenance =
  | LocalExecutionProvenance
  | GitHubActionsExecutionProvenance;
