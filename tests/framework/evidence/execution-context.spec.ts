import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { beginExecutionCapture } from '../../../evidence/capture/execution-context';
import { createExecutionProvenance } from '../../../evidence/capture/execution-provenance';
import {
  captureRepositoryRevision,
  resolveGitRepositoryRoot,
  sameRepositoryRevision,
} from '../../../evidence/capture/repository-revision';
import type { RepositoryRevision } from '../../../evidence/types/provenance';
import type { ExecutionScope } from '../../../evidence/types/scope';
import { createSemanticInventory, HOMEPAGE_TEST_ID } from './fixtures/semantic-evidence';

function git(root: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function initialise(root: string, content: string): void {
  mkdirSync(root);
  git(root, ['init', '-q']);
  writeFileSync(join(root, 'tracked.txt'), content);
  writeFileSync(join(root, '.gitignore'), 'ignored-output/\n');
  git(root, ['add', 'tracked.txt', '.gitignore']);
  commit(root, 'Initial test revision');
}

function commit(root: string, message: string): void {
  git(root, [
    '-c', 'user.name=Evidence fixture',
    '-c', 'user.email=evidence@example.test',
    '-c', 'commit.gpgsign=false',
    '-c', 'core.hooksPath=/dev/null',
    'commit', '-qm', message,
  ]);
}

const environment: NodeJS.ProcessEnv = {
  GITHUB_ACTIONS: 'true',
  GITHUB_WORKFLOW: 'Evidence fixture workflow',
  GITHUB_RUN_ID: '1234567890123',
  GITHUB_RUN_ATTEMPT: '2',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_EVENT_NAME: 'workflow_dispatch',
  GITHUB_SHA: 'c'.repeat(40),
  SECRET_TOKEN: 'synthetic-secret-not-to-be-copied',
};

test.describe('Shared execution capture foundation', () => {
  test.describe('GitHub Actions metadata', () => {
    const framework: RepositoryRevision = {
      commitSha: 'a'.repeat(40), workingTreeState: 'clean',
    };
    const application: RepositoryRevision = {
      commitSha: 'b'.repeat(40), workingTreeState: 'clean',
    };

    test('captures local provenance without copying environment variables', () => {
      expect(createExecutionProvenance(framework, application, {
        CI: 'true', SECRET_TOKEN: 'fixture',
      })).toEqual({ origin: 'local', framework, application });
    });

    test('captures only the supported CI metadata and actual checkout revisions', () => {
      expect(createExecutionProvenance(framework, application, environment)).toEqual({
        origin: 'github-actions',
        framework,
        application,
        workflow: 'Evidence fixture workflow',
        runId: '1234567890123',
        runAttempt: 2,
        ref: 'refs/heads/main',
        eventName: 'workflow_dispatch',
      });
    });

    for (const name of [
      'GITHUB_WORKFLOW', 'GITHUB_RUN_ID', 'GITHUB_RUN_ATTEMPT',
      'GITHUB_REF', 'GITHUB_EVENT_NAME',
    ]) {
      test(`rejects missing GitHub Actions metadata ${name}`, () => {
        const missing = { ...environment };
        delete missing[name];
        expect(() => createExecutionProvenance(framework, application, missing))
          .toThrow(`Missing GitHub Actions execution metadata: ${name}`);
      });
    }

    for (const runId of ['0', '1.5', 'abc', '01', '123\n']) {
      test(`rejects an invalid run identifier ${JSON.stringify(runId)}`, () => {
        expect(() => createExecutionProvenance(framework, application, {
          ...environment, GITHUB_RUN_ID: runId,
        })).toThrow('Invalid GitHub Actions run ID');
      });
    }

    for (const attempt of ['0', '-1', '1.5', '01', '9007199254740992', '2\n']) {
      test(`rejects an invalid run attempt ${JSON.stringify(attempt)}`, () => {
        expect(() => createExecutionProvenance(framework, application, {
          ...environment, GITHUB_RUN_ATTEMPT: attempt,
        })).toThrow('Invalid GitHub Actions run attempt');
      });
    }

    test('rejects a malformed GitHub Actions origin flag', () => {
      expect(() => createExecutionProvenance(framework, application, {
        ...environment, GITHUB_ACTIONS: 'TRUE',
      })).toThrow('Invalid GitHub Actions origin flag');
    });

    test('does not mutate or retain references to supplied revisions', () => {
      const first = { ...framework };
      const provenance = createExecutionProvenance(first, application, {});
      first.commitSha = 'd'.repeat(40);

      expect(provenance.framework).toEqual(framework);
      expect(provenance.application).toEqual(application);
    });
  });

  test.describe('Captured Git repositories and execution sessions', () => {
    let root: string;
    let framework: string;
    let application: string;

    test.beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), 'execution-capture-'));
      framework = join(root, 'framework');
      application = join(root, 'application');
      initialise(framework, 'framework fixture\n');
      initialise(application, 'application fixture\n');
    });

    test.afterEach(() => {
      rmSync(root, { recursive: true, force: true });
    });

    function options() {
      const inventory = createSemanticInventory();
      inventory.framework = captureRepositoryRevision(framework);
      const scope: Extract<ExecutionScope, { source: 'playwright' }> = {
        source: 'playwright',
        mode: 'targeted',
        projects: ['chromium'],
        testIds: [HOMEPAGE_TEST_ID],
      };

      return { frameworkRoot: framework, applicationRoot: application, inventory, scope, environment: {} };
    }

    test('reads the actual framework commit from a clean checkout', () => {
      expect(captureRepositoryRevision(framework)).toEqual({
        commitSha: git(framework, ['rev-parse', 'HEAD']),
        workingTreeState: 'clean',
      });
    });

    test('identifies tracked modifications as dirty', () => {
      writeFileSync(join(framework, 'tracked.txt'), 'modified fixture');
      expect(captureRepositoryRevision(framework).workingTreeState).toBe('dirty');
    });

    test('identifies staged modifications as dirty', () => {
      writeFileSync(join(framework, 'tracked.txt'), 'staged fixture');
      git(framework, ['add', 'tracked.txt']);
      expect(captureRepositoryRevision(framework).workingTreeState).toBe('dirty');
    });

    test('identifies untracked modifications as dirty', () => {
      writeFileSync(join(framework, 'untracked.txt'), 'fixture');
      expect(captureRepositoryRevision(framework).workingTreeState).toBe('dirty');
    });

    test('does not mark ignored execution output as dirty', () => {
      mkdirSync(join(framework, 'ignored-output'));
      writeFileSync(join(framework, 'ignored-output', 'result.json'), '{}');
      expect(captureRepositoryRevision(framework).workingTreeState).toBe('clean');
    });

    test('captures the actual HEAD in a detached checkout', () => {
      const commitSha = git(framework, ['rev-parse', 'HEAD']);
      git(framework, ['checkout', '--detach', '-q', commitSha]);
      expect(captureRepositoryRevision(framework)).toEqual({
        commitSha, workingTreeState: 'clean',
      });
    });

    test('discovers the repository root but refuses to capture a subdirectory as a checkout', () => {
      mkdirSync(join(framework, 'nested'));
      expect(resolveGitRepositoryRoot(join(framework, 'nested'))).toBe(resolveGitRepositoryRoot(framework));
      expect(() => captureRepositoryRevision(join(framework, 'nested')))
        .toThrow('Revision capture requires the repository root');
    });

    test('rejects a directory outside a Git repository', () => {
      expect(() => captureRepositoryRevision(root)).toThrow();
    });

    test('rejects an initialised repository without a commit', () => {
      const empty = join(root, 'empty');
      mkdirSync(empty);
      git(empty, ['init', '-q']);
      expect(() => captureRepositoryRevision(empty)).toThrow();
    });

    test('compares both the commit and recorded working tree state', () => {
      const first = captureRepositoryRevision(framework);
      expect(sameRepositoryRevision(first, { ...first })).toBe(true);
      expect(sameRepositoryRevision(first, { commitSha: 'd'.repeat(40), workingTreeState: 'clean' })).toBe(false);
      expect(sameRepositoryRevision(first, { ...first, workingTreeState: 'dirty' })).toBe(false);
    });

    test('records independent framework and application revisions at capture start', () => {
      const session = beginExecutionCapture(options());
      expect(session.context.provenance).toEqual({
        origin: 'local',
        framework: captureRepositoryRevision(framework),
        application: captureRepositoryRevision(application),
      });
      expect(session.context.schemaVersion).toBe(1);
      expect(session.context.executionId).toMatch(/^[a-f0-9-]{36}$/);
    });

    test('generates a unique execution identifier for each session', () => {
      const first = beginExecutionCapture(options());
      const second = beginExecutionCapture(options());
      expect(first.context.executionId).not.toBe(second.context.executionId);
    });

    test('records GitHub Actions provenance using actual Git revisions rather than GITHUB_SHA', () => {
      const session = beginExecutionCapture({ ...options(), environment });
      expect(session.context.provenance).toMatchObject({
        origin: 'github-actions',
        framework: captureRepositoryRevision(framework),
        application: captureRepositoryRevision(application),
        runId: environment.GITHUB_RUN_ID,
        runAttempt: 2,
      });
    });

    test('records an explicitly unavailable application checkout as unknown', () => {
      const session = beginExecutionCapture({ ...options(), applicationRoot: undefined });
      expect(session.context.provenance.application).toEqual({
        commitSha: null, workingTreeState: 'unknown',
      });
      expect(session.finish('completed').provenance.application.commitSha).toBeNull();
    });

    test('rejects an invalid explicitly supplied application directory', () => {
      expect(() => beginExecutionCapture({ ...options(), applicationRoot: join(root, 'missing') })).toThrow();
    });

    test('refuses to substitute the framework checkout for the application', () => {
      expect(() => beginExecutionCapture({ ...options(), applicationRoot: framework }))
        .toThrow('Framework and application must be separate repository roots');
    });

    test('rejects execution scope that is not present in the inventory', () => {
      expect(() => beginExecutionCapture({
        ...options(),
        scope: { source: 'playwright', mode: 'targeted', projects: ['api'] },
      })).toThrow('No matching execution');
    });

    test('rejects a mismatched inventory framework commit', () => {
      const input = options();
      input.inventory.framework.commitSha = 'c'.repeat(40);
      expect(() => beginExecutionCapture(input))
        .toThrow('Framework revision does not match the expected execution inventory');
    });

    test('rejects an inventory with unavailable framework revision', () => {
      const input = options();
      input.inventory.framework = { commitSha: null, workingTreeState: 'unknown' };
      expect(() => beginExecutionCapture(input))
        .toThrow('Framework revision does not match the expected execution inventory');
    });

    test('rejects a changed working tree state since inventory creation', () => {
      const input = options();
      writeFileSync(join(framework, 'tracked.txt'), 'modified after inventory');
      expect(() => beginExecutionCapture(input))
        .toThrow('Framework revision does not match the expected execution inventory');
    });

    test('captures and retains the recorded dirty state without claiming a clean revision', () => {
      writeFileSync(join(framework, 'tracked.txt'), 'modified fixture');
      const session = beginExecutionCapture(options());
      expect(session.finish('completed').provenance.framework.workingTreeState).toBe('dirty');
    });

    for (const status of ['completed', 'failed-to-start', 'interrupted', 'cancelled'] as const) {
      test(`finalises a capture with ${status} status and chronological timestamps`, () => {
        const session = beginExecutionCapture(options());
        const result = session.finish(status);
        expect(result.executionStatus).toBe(status);
        expect(result.executionId).toBe(session.context.executionId);
        expect(result.startedAt.endsWith('Z')).toBe(true);
        expect(result.finishedAt.endsWith('Z')).toBe(true);
        expect(Date.parse(result.finishedAt)).toBeGreaterThanOrEqual(Date.parse(result.startedAt));
      });
    }

    test('refuses to finalise the same execution twice', () => {
      const session = beginExecutionCapture(options());
      session.finish('completed');
      expect(() => session.finish('completed')).toThrow('already finished');
    });

    test('rejects an unsupported finalisation status', () => {
      const session = beginExecutionCapture(options());
      expect(() => session.finish('passed' as never)).toThrow('Unsupported execution status');
    });

    for (const repository of ['framework', 'application'] as const) {
      test(`rejects a changed ${repository} commit during execution`, () => {
        const session = beginExecutionCapture(options());
        const checkout = repository === 'framework' ? framework : application;
        writeFileSync(join(checkout, 'tracked.txt'), 'new committed revision');
        git(checkout, ['add', 'tracked.txt']);
        commit(checkout, 'Changed revision');
        expect(() => session.finish('completed')).toThrow(/revision or working tree state changed during execution/);
      });

      test(`rejects a changed ${repository} working tree state during execution`, () => {
        const session = beginExecutionCapture(options());
        const checkout = repository === 'framework' ? framework : application;
        writeFileSync(join(checkout, 'tracked.txt'), 'dirty during execution');
        expect(() => session.finish('completed')).toThrow(/revision or working tree state changed during execution/);
      });
    }

    test('cannot finalise again after a checkout consistency failure', () => {
      const session = beginExecutionCapture(options());
      writeFileSync(join(framework, 'tracked.txt'), 'dirty during execution');
      expect(() => session.finish('completed')).toThrow('Framework revision or working tree state changed');
      git(framework, ['restore', 'tracked.txt']);
      expect(() => session.finish('completed')).toThrow('already finished');
    });

    test('snapshots scope and inventory rather than retaining mutable caller state', () => {
      const input = options();
      const session = beginExecutionCapture(input);
      const originalContext = session.context;
      const originalInventory = session.inventory;
      input.inventory.playwright.length = 0;
      if (input.scope.mode === 'targeted') input.scope.projects.push('firefox');
      const exposed = session.context;
      exposed.executionId = 'changed';
      session.inventory.playwright.length = 0;
      expect(session.context).toEqual(originalContext);
      expect(session.inventory).toEqual(originalInventory);
      expect(session.finish('completed').executionId).toBe(originalContext.executionId);
    });
  });
});
