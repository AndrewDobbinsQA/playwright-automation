import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from '@playwright/test';

import { BROWSERSTACK_SCENARIO_DEFINITIONS } from '../../../evidence/inventory/browserstack-scenarios';
import type { PlaywrightMetadata } from '../../../evidence/inventory/playwright-metadata';
import { createTestId } from '../../../evidence/inventory/test-identity';
import { BROWSERSTACK_SCENARIOS } from '../../../evidence/types/scope';

const root = resolve(__dirname, '../../..');

for (const scenario of BROWSERSTACK_SCENARIOS) {
  test(`BrowserStack CI grep discovers exactly the selected ${scenario} scenario, including tags`, () => {
    test.setTimeout(90_000);
    const definition = BROWSERSTACK_SCENARIO_DEFINITIONS[scenario];
    const title = definition.titlePath[definition.titlePath.length - 1];
    const workflow = readFileSync(resolve(root, '.github/workflows/browserstack.yml'), 'utf8');
    // Exercise the actual workflow's selection rather than an independently
    // assumed grep. Both combined tests have tags in the searchable title.
    expect(workflow).toContain(`TEST_TITLE="${title}"`);
    expect(workflow).toContain(`TEST_FILE="${definition.file}"`);
    const match = /--grep="\$\{TEST_TITLE\}([^"]*)"/.exec(workflow);
    expect(match).not.toBeNull();
    const stdout = execFileSync(process.execPath, [
      require.resolve('@playwright/test/cli'), 'test',
      '--config=playwright.browserstack-evidence.config.ts',
      '--list', '--forbid-only', '--reporter=./reporters/browserstack-discovery.reporter.ts',
      definition.file, `--grep=${title}${match![1]}`,
    ], { cwd: root, encoding: 'utf8', timeout: 60_000, maxBuffer: 16 * 1024 * 1024 });
    const selected: PlaywrightMetadata[] = JSON.parse(stdout);
    expect(selected).toHaveLength(1);
    expect(selected[0]).toMatchObject({
      file: definition.file,
      titlePath: [...definition.titlePath],
      testId: createTestId(definition.file, definition.titlePath),
    });
  });
}
