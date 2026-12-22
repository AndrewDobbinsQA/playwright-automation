import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';
import type { FullProject } from '@playwright/test/reporter';
import { extractPlaywrightMetadata, type MetadataTest } from '../../../evidence/inventory/playwright-metadata';
import { createTestId } from '../../../evidence/inventory/test-identity';

const root = resolve('metadata-fixture');
const file = 'tests/combined/customer/profile.spec.ts';
const title = 'preserves customer profile';
const hierarchy = ['Customer profile', title];

function fixture(project = 'combined-chromium'): MetadataTest {
  return {
    location: { file: resolve(root, file), line: 10, column: 3 },
    title,
    titlePath: () => ['', project, 'combined/customer/profile.spec.ts', ...hierarchy],
    tags: ['@combined-ui-api-database'],
    repeatEachIndex: 0,
    parent: { project: () => ({ name: project, testDir: resolve(root, 'tests') } as FullProject) },
  };
}

test.describe('Playwright metadata extraction', () => {
  test('extracts canonical metadata', () => {
    expect(extractPlaywrightMetadata(root, fixture())).toEqual({
      file, titlePath: hierarchy, testId: createTestId(file, hierarchy),
      project: 'combined-chromium', tags: ['@combined-ui-api-database'],
    });
  });
  test('preserves identity across projects', () => {
    expect(extractPlaywrightMetadata(root, fixture('combined-firefox')).testId)
      .toBe(extractPlaywrightMetadata(root, fixture()).testId);
  });
  test('supports unnamed discovery projects', () => {
    expect(extractPlaywrightMetadata(root, fixture('')).testId)
      .toBe(extractPlaywrightMetadata(root, fixture()).testId);
  });
  test('supports tests without describe blocks', () => {
    const input = fixture();
    input.titlePath = () => ['', 'combined-chromium', 'combined/customer/profile.spec.ts', title];
    expect(extractPlaywrightMetadata(root, input).titlePath).toEqual([title]);
  });
  test('copies tags without mutating input', () => {
    const input = fixture();
    extractPlaywrightMetadata(root, input).tags.push('@smoke');
    expect(input.tags).toEqual(['@combined-ui-api-database']);
  });
  test('rejects missing project', () => {
    const input = fixture();
    input.parent = { project: () => undefined };
    expect(() => extractPlaywrightMetadata(root, input)).toThrow('Missing Playwright project');
  });
  test('rejects repeated execution', () => {
    expect(() => extractPlaywrightMetadata(root, { ...fixture(), repeatEachIndex: 1 })).toThrow('Repeated executions');
  });
  for (const path of ['tests/framework/probe.spec.ts', '../outside.spec.ts']) {
    test(`rejects unsupported path ${path}`, () => {
      const input = fixture();
      input.location.file = resolve(root, path);
      expect(() => extractPlaywrightMetadata(root, input)).toThrow('Unsupported application specification');
    });
  }
  for (const [label, path] of [
    ['short hierarchy', ['', 'combined-chromium']],
    ['incorrect root', ['root', 'combined-chromium', 'combined/customer/profile.spec.ts', title]],
    ['incorrect project', ['', 'other', 'combined/customer/profile.spec.ts', title]],
    ['incorrect file', ['', 'combined-chromium', 'other.spec.ts', title]],
    ['incorrect title', ['', 'combined-chromium', 'combined/customer/profile.spec.ts', 'other']],
  ] as const) {
    test(`rejects ${label}`, () => {
      const input = fixture();
      input.titlePath = () => [...path];
      expect(() => extractPlaywrightMetadata(root, input)).toThrow('Unexpected Playwright title hierarchy');
    });
  }
});
