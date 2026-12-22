import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { buildBrowserStackInventory } from './browserstack-inventory';
import { validateBrowserStackDiscovery } from './browserstack-discovery';
import { buildPerformanceInventory } from './performance-inventory';
import type { PlaywrightMetadata } from './playwright-metadata';
import type { ExpectedExecutionInventory, PlaywrightInventoryEntry } from './types';
import type { RepositoryRevision } from '../types/provenance';

function git(root: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd: root, encoding: 'utf8', timeout: 30_000,
    maxBuffer: 16 * 1024 * 1024,
  }).trim();
}

function captureRevision(root: string): RepositoryRevision {
  const commitSha = git(root, ['rev-parse', 'HEAD']);
  if (!/^[a-f0-9]{40}$/.test(commitSha)) {
    throw new Error('Invalid framework commit SHA');
  }
  const changes = git(root, ['status', '--porcelain=v1', '--untracked-files=all']);
  return { commitSha, workingTreeState: changes ? 'dirty' : 'clean' };
}

function discover<T>(root: string, source: 'playwright' | 'browserstack'): T[] {
  const config = source === 'playwright'
    ? 'playwright.config.ts' : 'playwright.browserstack.config.ts';
  const reporter = source === 'playwright'
    ? './reporters/inventory-discovery.reporter.ts'
    : './reporters/browserstack-discovery.reporter.ts';
  const stdout = execFileSync(process.execPath, [
    require.resolve('@playwright/test/cli'), 'test',
    `--config=${config}`, '--list', '--forbid-only', `--reporter=${reporter}`,
  ], {
    cwd: root, encoding: 'utf8', timeout: 60_000,
    maxBuffer: 16 * 1024 * 1024,
  });
  const parsed: unknown = JSON.parse(stdout);
  if (!Array.isArray(parsed) || !parsed.length) {
    throw new Error(`Empty or invalid ${source} discovery output`);
  }
  // These arrays originate from our own discovery reporters, not external evidence.
  return parsed as T[];
}

export function generateExpectedInventory(repositoryRoot: string): ExpectedExecutionInventory {
  const root = resolve(repositoryRoot);
  if (resolve(git(root, ['rev-parse', '--show-toplevel'])) !== root) {
    throw new Error('Inventory generation requires the repository root');
  }
  const framework = captureRevision(root);
  const playwright = discover<PlaywrightInventoryEntry>(root, 'playwright');
  const metadata = discover<PlaywrightMetadata>(root, 'browserstack');
  const browserstack = buildBrowserStackInventory(playwright);
  validateBrowserStackDiscovery(browserstack, metadata);
  const performance = buildPerformanceInventory();
  if (JSON.stringify(framework) !== JSON.stringify(captureRevision(root))) {
    throw new Error('Framework revision or working tree state changed during discovery');
  }
  return { framework, playwright, browserstack, performance };
}
