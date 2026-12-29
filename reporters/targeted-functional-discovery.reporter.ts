import { dirname, resolve } from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite } from '@playwright/test/reporter';
import type { DiscoveredPlaywrightExecution } from '../evidence/adapters/playwright-results';
import { extractPlaywrightMetadata } from '../evidence/inventory/playwright-metadata';

/** List-only discovery for the exact targeted execution arguments. Never
 * writes execution evidence or runs application tests. */
export default class TargetedFunctionalDiscoveryReporter implements Reporter {
  private discovered?: DiscoveredPlaywrightExecution[];
  private invalid = false;

  onBegin(config: FullConfig, suite: Suite): void {
    try {
      if (!config.configFile) throw new Error('Missing configuration');
      const root = dirname(resolve(config.configFile));
      this.discovered = suite.allTests().map(test => ({
        ...extractPlaywrightMetadata(root, test), nativeId: test.id,
      }));
    } catch {
      this.invalid = true;
    }
  }

  onError(): void { this.invalid = true; }
  onTestBegin(): void { this.invalid = true; }

  async onEnd(result: FullResult): Promise<{ status: 'failed' } | void> {
    if (this.invalid || !this.discovered?.length || result.status !== 'passed') {
      console.error('Targeted functional discovery unsuccessful');
      return { status: 'failed' };
    }
    console.log(JSON.stringify(this.discovered));
  }

  printsToStdio(): boolean { return true; }
}
