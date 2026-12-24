import { test, expect } from '@playwright/test';
import { classifyPlaywrightCapability } from '../../../evidence/inventory/capability-classification';

test.describe('Capability classification', () => {
  for (const [project, capability] of [
    ['chromium', 'standalone-ui'],
    ['firefox', 'standalone-ui'],
    ['webkit', 'standalone-ui'],
    ['api', 'standalone-api'],
    ['database', 'standalone-database'],
  ] as const) {
    test(`classifies ${project}`, () => {
      expect(classifyPlaywrightCapability(project, [])).toBe(capability);
    });
    test(`rejects combined tags on ${project}`, () => {
      expect(() => classifyPlaywrightCapability(project, ['@combined-ui-api'])).toThrow();
    });
  }

  for (const project of ['combined-chromium', 'combined-firefox', 'combined-webkit']) {
    for (const capability of ['combined-ui-api', 'combined-ui-api-database']) {
      test(`classifies ${project} as ${capability}`, () => {
        expect(classifyPlaywrightCapability(project, [`@${capability}`])).toBe(capability);
      });
    }
  }

  for (const [name, tags] of [
    ['missing tag', []],
    ['conflicting tags', ['@combined-ui-api', '@combined-ui-api-database']],
    ['duplicate tags', ['@combined-ui-api', '@combined-ui-api']],
    ['unsupported tag', ['@combined-unknown']],
    ['supported and unsupported tags', ['@combined-ui-api', '@combined-unknown']],
    ['unrelated tag only', ['@smoke']],
  ] as const) {
    test(`rejects ${name}`, () => {
      expect(() => classifyPlaywrightCapability('combined-chromium', tags)).toThrow();
    });
  }

  test('permits unrelated tags alongside a combined capability tag', () => {
    expect(classifyPlaywrightCapability('combined-chromium', ['@smoke', '@combined-ui-api'])).toBe('combined-ui-api');
  });
  test('permits unrelated standalone tags', () => {
    expect(classifyPlaywrightCapability('api', ['@smoke'])).toBe('standalone-api');
  });
  test('rejects unknown projects', () => {
    expect(() => classifyPlaywrightCapability('unknown', [])).toThrow();
  });
  test('rejects BrowserStack projects in the standard classifier', () => {
    expect(() => classifyPlaywrightCapability('browserstack-chrome-windows', [])).toThrow();
  });
});
