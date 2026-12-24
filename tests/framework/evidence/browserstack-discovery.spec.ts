import { test, expect } from '@playwright/test';
import { validateBrowserStackDiscovery } from '../../../evidence/inventory/browserstack-discovery';
import { createTestId } from '../../../evidence/inventory/test-identity';
import type { BrowserStackInventoryEntry } from '../../../evidence/inventory/types';
import type { PlaywrightMetadata } from '../../../evidence/inventory/playwright-metadata';

function fixture() {
  const metadata: PlaywrightMetadata[] = [
    { file: 'tests/ui/homepage.spec.ts', titlePath: ['homepage loads successfully'], testId: '', project: '', tags: [] },
    { file: 'tests/combined/customer/profile.spec.ts', titlePath: ['Combined customer profile', 'should persist customer profile changes made through the UI'], testId: '', project: '', tags: ['@combined-ui-api-database'] },
  ];
  for (const entry of metadata) entry.testId = createTestId(entry.file, entry.titlePath);
  const inventory: BrowserStackInventoryEntry[] = metadata.map((entry, index) => ({
    source: 'browserstack', project: 'browserstack-chrome-windows',
    scenario: index === 0 ? 'homepage' : 'customer-profile-persistence',
    capabilityId: index === 0 ? 'standalone-ui' : 'combined-ui-api-database',
    file: entry.file, titlePath: [...entry.titlePath], testId: entry.testId,
  }));
  return { inventory, metadata };
}

test('accepts matching discovery without modifying inputs', () => {
  const { inventory, metadata } = fixture();
  const before = JSON.stringify({ inventory, metadata });
  expect(() => validateBrowserStackDiscovery(inventory, metadata)).not.toThrow();
  expect(JSON.stringify({ inventory, metadata })).toBe(before);
});

test('permits additional discoverable specifications', () => {
  const { inventory, metadata } = fixture();
  const file = 'tests/ui/extra.spec.ts';
  const titlePath = ['extra test'];
  metadata.push({ file, titlePath, testId: createTestId(file, titlePath), project: '', tags: [] });
  expect(() => validateBrowserStackDiscovery(inventory, metadata)).not.toThrow();
});

test('accepts multiple remote projects for one logical identity', () => {
  const { inventory, metadata } = fixture();
  inventory.push({ ...inventory[0], project: 'browserstack-edge-windows' });
  expect(() => validateBrowserStackDiscovery(inventory, metadata)).not.toThrow();
});

const cases: { name: string; change: (inventory: BrowserStackInventoryEntry[], metadata: PlaywrightMetadata[]) => void; error: RegExp }[] = [
  { name: 'empty inventory', change: i => { i.length = 0; }, error: /Empty BrowserStack/ },
  { name: 'empty discovery', change: (_, m) => { m.length = 0; }, error: /Empty BrowserStack/ },
  { name: 'named discovery project', change: (_, m) => { m[0].project = 'chromium'; }, error: /Unexpected BrowserStack discovery project/ },
  { name: 'unsupported specification', change: (_, m) => { m[0].file = 'tests/api/example.spec.ts'; }, error: /Unsupported BrowserStack specification/ },
  { name: 'invalid canonical identity', change: (_, m) => { m[0].testId = 'invalid'; }, error: /Invalid BrowserStack discovery identity/ },
  { name: 'duplicate discovery identity', change: (_, m) => { m.push({ ...m[0] }); }, error: /Duplicate BrowserStack discovery identity/ },
  { name: 'missing supported scenario', change: (_, m) => { m.pop(); }, error: /Missing BrowserStack discovery scenario/ },
  { name: 'inconsistent expected file', change: i => { i[0].file = 'tests/ui/other.spec.ts'; }, error: /Inconsistent BrowserStack discovery metadata/ },
  { name: 'inconsistent expected title', change: i => { i[0].titlePath = ['different title']; }, error: /Inconsistent BrowserStack discovery metadata/ },
  { name: 'inconsistent capability', change: (_, m) => { m[1].tags = ['@combined-ui-api']; }, error: /Inconsistent BrowserStack discovery capability/ },
  { name: 'missing combined classification', change: (_, m) => { m[1].tags = []; }, error: /tag/i },
];

for (const { name, change, error } of cases) {
  test(`rejects ${name}`, () => {
    const { inventory, metadata } = fixture();
    change(inventory, metadata);
    expect(() => validateBrowserStackDiscovery(inventory, metadata)).toThrow(error);
  });
}
