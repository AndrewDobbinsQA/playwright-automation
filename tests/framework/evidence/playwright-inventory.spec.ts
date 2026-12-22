import { test, expect } from '@playwright/test';
import { buildPlaywrightInventory } from '../../../evidence/inventory/playwright-inventory';
import { createTestId } from '../../../evidence/inventory/test-identity';
import type { PlaywrightMetadata } from '../../../evidence/inventory/playwright-metadata';
import { PLAYWRIGHT_PROJECTS } from '../../../evidence/types/scope';

function fixture(): PlaywrightMetadata[] {
  return PLAYWRIGHT_PROJECTS.map(project => {
    const directory = project.startsWith('combined-') ? 'combined' : project === 'api' || project === 'database' ? project : 'ui';
    const file = `tests/${directory}/example.spec.ts`;
    const titlePath = ['example'];
    return { project, file, titlePath, testId: createTestId(file, titlePath), tags: directory === 'combined' ? ['@combined-ui-api'] : [] };
  });
}

test.describe('Playwright inventory builder', () => {
  test('builds one entry per configured execution', () => {
    const entries = buildPlaywrightInventory(fixture());
    expect(entries).toHaveLength(8);
    expect(new Set(entries.map(entry => entry.testId)).size).toBe(4);
    expect(entries.every(entry => entry.source === 'playwright')).toBe(true);
  });
  test('sorts independently of discovery order', () => {
    expect(buildPlaywrightInventory(fixture().reverse())).toEqual(buildPlaywrightInventory(fixture()));
  });
  test('preserves classification and canonical metadata', () => {
    const input = fixture();
    const entry = buildPlaywrightInventory(input).find(item => item.project === 'combined-chromium');
    expect(entry).toEqual({ source: 'playwright', project: 'combined-chromium', capabilityId: 'combined-ui-api', file: input[5].file, titlePath: input[5].titlePath, testId: input[5].testId });
  });
  test('copies title hierarchy', () => {
    const input = fixture();
    const entry = buildPlaywrightInventory(input).find(item => item.project === input[0].project)!;
    entry.titlePath.push('changed');
    expect(input[0].titlePath).toEqual(['example']);
  });
  test('rejects empty discovery', () => expect(() => buildPlaywrightInventory([])).toThrow('Empty'));
  test('rejects duplicate executions', () => {
    const input = fixture();
    expect(() => buildPlaywrightInventory([...input, input[0]])).toThrow('Duplicate');
  });
  test('rejects inconsistent capability across projects', () => {
    const input = fixture();
    input.find(item => item.project === 'combined-firefox')!.tags = ['@combined-ui-api-database'];
    expect(() => buildPlaywrightInventory(input)).toThrow('Inconsistent');
  });
  test('rejects unknown project', () => {
    const input = fixture(); input[0].project = 'unknown';
    expect(() => buildPlaywrightInventory(input)).toThrow('Unsupported');
  });
  test('rejects missing project', () => expect(() => buildPlaywrightInventory(fixture().slice(1))).toThrow('Missing'));
  test('rejects invalid identity', () => {
    const input = fixture(); input[0].testId = 'invalid';
    expect(() => buildPlaywrightInventory(input)).toThrow('Invalid canonical');
  });
  test('rejects mismatched specification directory', () => {
    const input = fixture(); input[0].file = 'tests/api/example.spec.ts';
    expect(() => buildPlaywrightInventory(input)).toThrow('directory');
  });
  test('rejects missing combined tag', () => {
    const input = fixture(); input.find(item => item.project === 'combined-chromium')!.tags = [];
    expect(() => buildPlaywrightInventory(input)).toThrow('exactly one');
  });
});
