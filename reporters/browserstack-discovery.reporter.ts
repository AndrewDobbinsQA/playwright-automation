import { resolve } from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite } from '@playwright/test/reporter';
import { extractPlaywrightMetadata } from '../evidence/inventory/playwright-metadata';
import type { PlaywrightMetadata } from '../evidence/inventory/playwright-metadata';

export default class BrowserStackDiscoveryReporter implements Reporter {
  private metadata?: PlaywrightMetadata[];
  private invalid = false;

  onBegin(config: FullConfig, suite: Suite): void {
    try {
      if (!config.configFile) throw new Error('Missing Playwright configuration file');
      const root = resolve(config.configFile, '..');
      const metadata = suite.allTests().map(test => extractPlaywrightMetadata(root, test));
      if (!metadata.length) throw new Error('Empty BrowserStack discovery');
      if (metadata.some(entry => entry.project !== '')) {
        throw new Error('Expected unwrapped BrowserStack discovery project');
      }
      if (new Set(metadata.map(entry => entry.testId)).size !== metadata.length) {
        throw new Error('Duplicate BrowserStack discovery identity');
      }
      this.metadata = metadata.sort((a, b) => a.testId < b.testId ? -1 : a.testId > b.testId ? 1 : 0);
    } catch (error) {
      this.invalid = true;
      console.error(error instanceof Error ? error.message : String(error));
    }
  }

  onError(): void { this.invalid = true; }
  onTestBegin(): void { this.invalid = true; }

  async onEnd(result: FullResult): Promise<{ status: 'failed' } | void> {
    if (this.invalid || !this.metadata || result.status !== 'passed') {
      console.error('BrowserStack discovery unsuccessful; no metadata emitted');
      return { status: 'failed' };
    }
    console.log(JSON.stringify(this.metadata, null, 2));
  }

  printsToStdio(): boolean { return true; }
}
