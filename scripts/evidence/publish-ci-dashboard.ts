/** Trusted main-branch job entry point; it stages history and the public
 * dashboard only. Git commits/push and Pages publication are separate steps.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

import { isSafeArtifactIdentifier, writeExclusiveJson } from '../../evidence/capture/artifact-file';
import { isRealDirectory } from '../../evidence/ingestion/read-artifact';
import { validateExpectedInventory } from '../../evidence/inventory/inventory-validator';
import type { ExpectedExecutionInventory } from '../../evidence/inventory/types';
import { MAX_DOWNLOAD_BYTES, type CiArtifactCandidate } from '../../evidence/publication/github-artifacts';
import { projectCombinedPublicationHistory } from '../../evidence/publication/project-combined-history';
import { reconcileCiPublication, ARTIFACT_PAGE_SIZE, type PublicationAdapters } from '../../evidence/publication/reconcile-ci';

const repoRoot = process.cwd();

function git(args: string[], cwd = repoRoot): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function githubApi(endpoint: string, maxBuffer = 16 * 1024 * 1024): Buffer {
  try {
    return execFileSync('gh', [
      'api', '--hostname', 'github.com', '--method', 'GET',
      '-H', 'X-GitHub-Api-Version: 2022-11-28', endpoint,
    ], { cwd: repoRoot, timeout: 120_000, maxBuffer, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch {
    // Avoid exposing API response bodies, credentials or signed download URLs.
    throw new Error('GitHub API request failed');
  }
}

function json(endpoint: string): unknown {
  return JSON.parse(githubApi(endpoint).toString('utf8'));
}

function isVerifiedMainAncestor(sha: string): boolean {
  if (sha.length !== 40 || !/^[0-9a-f]{40}$/.test(sha)) return false;
  const result = spawnSync('git', ['merge-base', '--is-ancestor', sha, 'HEAD'], {
    cwd: repoRoot, stdio: 'ignore', timeout: 60_000,
  });
  return result.status === 0;
}

function discoveryEnvironment(): NodeJS.ProcessEnv {
  // Reference discovery needs no CI/API/application secrets. Do not pass
  // the Actions token or the runner's entire environment to old revisions.
  const environment: NodeJS.ProcessEnv = { CI: 'true' };
  for (const key of ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TMPDIR', 'SystemRoot'] as const) {
    if (process.env[key] !== undefined) environment[key] = process.env[key];
  }
  return environment;
}

function discoverReference(sha: string): ExpectedExecutionInventory {
  if (!isVerifiedMainAncestor(sha)) throw new Error('Reference revision is not an ancestor of checked-out main');
  const current = git(['rev-parse', 'HEAD']) === sha;
  const temporary = mkdtempSync(join(tmpdir(), 'publication-reference-'));
  const worktree = current ? repoRoot : join(temporary, 'framework');
  let added = false;
  try {
    if (!current) {
      git(['worktree', 'add', '--detach', worktree, sha]);
      added = true;
      execFileSync('npm', ['ci'], {
        cwd: worktree, env: discoveryEnvironment(), timeout: 300_000, stdio: 'inherit',
      });
    }
    const stdout = execFileSync(join(worktree, 'node_modules', '.bin', 'tsx'), [
      '-e', "import { generateExpectedInventory } from './evidence/inventory/generate-inventory'; console.log(JSON.stringify(generateExpectedInventory(process.cwd())));",
    ], {
      cwd: worktree, env: discoveryEnvironment(), encoding: 'utf8', timeout: 150_000,
      maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
    });
    const reference = validateExpectedInventory(JSON.parse(stdout));
    if (!reference.valid || reference.inventory.framework.commitSha !== sha ||
        reference.inventory.framework.workingTreeState !== 'clean') {
      throw new Error('Unable to independently regenerate the clean framework reference inventory');
    }
    return reference.inventory;
  } finally {
    if (added) git(['worktree', 'remove', '--force', worktree]);
    rmSync(temporary, { recursive: true, force: true });
  }
}

function makeAdapters(repo: string): PublicationAdapters {
  const base = `repos/${repo}/actions`;
  return {
    async listArtifacts(page) {
      const result = json(`${base}/artifacts?per_page=${ARTIFACT_PAGE_SIZE}&page=${page}`);
      if (typeof result !== 'object' || result === null || !('artifacts' in result) || !Array.isArray(result.artifacts)) {
        throw new Error('Invalid GitHub artifact listing');
      }
      return result.artifacts;
    },
    async getRun(candidate) {
      return json(`${base}/runs/${candidate.runId}/attempts/${candidate.attempt}`);
    },
    async getWorkflow(id) { return json(`${base}/workflows/${id}`); },
    isVerifiedMainAncestor,
    async download(candidate: CiArtifactCandidate) {
      return githubApi(`${base}/artifacts/${candidate.artifact.id}/zip`, MAX_DOWNLOAD_BYTES);
    },
    unpack(archive, source) {
      const root = mkdtempSync(join(tmpdir(), 'publication-artifact-'));
      const directory = join(root, 'pair');
      try {
        mkdirSync(directory, { mode: 0o700 });
        const zip = join(root, 'artifact.zip');
        writeFileSync(zip, archive, { flag: 'wx', mode: 0o600 });
        const executionId = execFileSync('python3', [
          resolve(repoRoot, 'scripts/evidence/unpack-publication-artifact.py'), zip, directory,
          ...(source === 'full-regression' ? ['full-regression'] : []),
        ], { encoding: 'utf8', timeout: 60_000, maxBuffer: 4096, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
        if (!isSafeArtifactIdentifier(executionId)) throw new Error('Invalid extracted execution identifier');
        return { directory, executionId, dispose: () => rmSync(root, { recursive: true, force: true }) };
      } catch {
        rmSync(root, { recursive: true, force: true });
        throw new Error('Unable to safely unpack the execution evidence artifact');
      }
    },
    discoverReference,
  };
}

async function run(): Promise<void> {
  const [historyPath, sitePath, ...extra] = process.argv.slice(2);
  const repository = process.env.GITHUB_REPOSITORY;
  const repositoryId = process.env.GITHUB_REPOSITORY_ID;
  if (!historyPath || !sitePath || extra.length || !repository || !/^[\w.-]+\/[\w.-]+$/.test(repository) ||
      !repositoryId || !/^[1-9][0-9]*$/.test(repositoryId) ||
      process.env.GITHUB_ACTIONS !== 'true' || process.env.GITHUB_REF !== 'refs/heads/main' || !process.env.GH_TOKEN) {
    throw new Error('Publication requires the trusted main GitHub Actions job');
  }
  if (git(['rev-parse', 'HEAD']) !== git(['rev-parse', 'refs/remotes/origin/main']) ||
      git(['status', '--porcelain=v1', '--untracked-files=all']) !== '') {
    throw new Error('Publication code must be a clean checkout of origin/main');
  }
  const history = resolve(historyPath);
  const site = resolve(sitePath);
  if (!isRealDirectory(history) || !isRealDirectory(site)) throw new Error('Unsafe staging directory');
  const summary = await reconcileCiPublication(history, repositoryId, makeAdapters(repository), () => new Date().toISOString());
  const projection = projectCombinedPublicationHistory(dirname(history), repositoryId, new Date().toISOString());
  if (!projection.valid) throw new Error(`History projection rejected: ${projection.code}`);
  // Staging is outside the source tree and exclusive: never deploy a stale
  // dashboard accidentally left in a checked-in docs directory.
  mkdirSync(join(site, 'execution-evidence'), { mode: 0o700 });
  writeExclusiveJson(join(site, 'execution-evidence'), 'dashboard', projection.dashboard);
  for (const id of summary.excludedDirtyFramework) {
    console.warn(`[Publication] Excluded artifact ${id}: dirty CI framework (not published).`);
  }
  console.log(`[Publication] Added: ${summary.added}; retained: ${summary.retained}; ignored non-eligible or pending artifacts: ${summary.ignored}; excluded dirty CI framework artifacts: ${summary.excludedDirtyFramework.length}.`);
}

run().catch(error => {
  // Only intentional errors are printed; subprocess failures can include
  // command output. Those are reported generically.
  const message = error instanceof Error && !('status' in error) ? error.message : 'Publication stage failed';
  console.error(`[Publication] ${message}`);
  process.exitCode = 1;
});
