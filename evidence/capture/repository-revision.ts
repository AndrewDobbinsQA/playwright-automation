import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';

import type { RepositoryRevision } from '../types/provenance';

function git(directory: string, args: string[]): string {
  // Capture the actual supplied checkout, not a Git directory or index
  // inherited from a parent process such as a Git hook.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  );

  return execFileSync('git', ['--no-optional-locks', ...args], {
    cwd: directory,
    env,
    encoding: 'utf8',
    timeout: 30_000,
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

export function resolveGitRepositoryRoot(directory: string): string {
  return realpathSync(git(realpathSync(directory), ['rev-parse', '--show-toplevel']));
}

export function captureRepositoryRevision(
  directory: string,
): Extract<RepositoryRevision, { commitSha: string }> {
  const root = realpathSync(directory);

  if (resolveGitRepositoryRoot(root) !== root) {
    throw new Error('Revision capture requires the repository root');
  }

  const commitSha = git(root, ['rev-parse', 'HEAD']);

  if (!/^[a-f0-9]{40}$/.test(commitSha)) {
    throw new Error('Invalid repository commit SHA');
  }

  const changes = git(root, ['status', '--porcelain=v1', '--untracked-files=all']);

  return { commitSha, workingTreeState: changes ? 'dirty' : 'clean' };
}

export function sameRepositoryRevision(
  left: RepositoryRevision,
  right: RepositoryRevision,
): boolean {
  return left.commitSha === right.commitSha &&
    left.workingTreeState === right.workingTreeState;
}
