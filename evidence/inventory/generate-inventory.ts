import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { captureRepositoryRevision, resolveGitRepositoryRoot, sameRepositoryRevision } from '../capture/repository-revision';
import { buildBrowserStackInventory } from './browserstack-inventory';
import { validateBrowserStackDiscovery } from './browserstack-discovery';
import { buildPerformanceInventory } from './performance-inventory';
import type { PlaywrightMetadata } from './playwright-metadata';
import type { ExpectedExecutionInventory, PlaywrightInventoryEntry } from './types';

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
  const root = realpathSync(repositoryRoot);
  if (resolveGitRepositoryRoot(root) !== root) {
    throw new Error('Inventory generation requires the repository root');
  }
  const framework = captureRepositoryRevision(root);
  const playwright = discover<PlaywrightInventoryEntry>(root, 'playwright');
  const metadata = discover<PlaywrightMetadata>(root, 'browserstack');
  const browserstack = buildBrowserStackInventory(playwright);
  validateBrowserStackDiscovery(browserstack, metadata);
  const performance = buildPerformanceInventory();
  if (!sameRepositoryRevision(framework, captureRepositoryRevision(root))) {
    throw new Error('Framework revision or working tree state changed during discovery');
  }
  return { framework, playwright, browserstack, performance };
}
