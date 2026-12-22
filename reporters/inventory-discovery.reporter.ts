import { resolve } from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite } from '@playwright/test/reporter';
import { extractPlaywrightMetadata } from '../evidence/inventory/playwright-metadata';
import { buildPlaywrightInventory } from '../evidence/inventory/playwright-inventory';
import type { PlaywrightInventoryEntry } from '../evidence/inventory/types';

export default class InventoryDiscoveryReporter implements Reporter {
  private entries?: PlaywrightInventoryEntry[];
  private invalid = false;

  onBegin(config: FullConfig, suite: Suite): void {
    try {
      if (!config.configFile) throw new Error('Missing Playwright configuration file');
      const root = resolve(config.configFile, '..');
      this.entries = buildPlaywrightInventory(suite.allTests().map(test => extractPlaywrightMetadata(root, test)));
    } catch (error) {
      this.invalid = true;
      console.error(error instanceof Error ? error.message : String(error));
    }
  }

  onError(): void { this.invalid = true; }
  onTestBegin(): void { this.invalid = true; }

  async onEnd(result: FullResult): Promise<{ status: 'failed' } | void> {
    if (this.invalid || !this.entries || result.status !== 'passed') {
      console.error('Inventory discovery unsuccessful; no inventory emitted');
      return { status: 'failed' };
    }
    console.log(JSON.stringify(this.entries, null, 2));
  }

  printsToStdio(): boolean { return true; }
}
