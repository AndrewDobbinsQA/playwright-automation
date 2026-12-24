import { test, expect } from '@playwright/test';
import { createTestId } from '../../../evidence/inventory/test-identity';

const file = 'tests/ui/homepage.spec.ts';
const titles = ['homepage loads successfully'];

test.describe('Canonical test identity', () => {
  test('generates a versioned SHA-256 identifier', () => {
    expect(createTestId(file, titles)).toMatch(/^v1:[a-f0-9]{64}$/);
  });

  test('generates the same identity for repeated inputs', () => {
    expect(createTestId(file, titles)).toBe(createTestId(file, [...titles]));
  });

  test('normalises Windows path separators', () => {
    expect(createTestId('tests\\ui\\homepage.spec.ts', titles)).toBe(createTestId(file, titles));
  });

  test('distinguishes specification files', () => {
    expect(createTestId(file, titles)).not.toBe(createTestId('tests/ui/other.spec.ts', titles));
  });

  test('distinguishes parameterised titles', () => {
    expect(createTestId(file, ['search pliers'])).not.toBe(createTestId(file, ['search ham']));
  });

  test('distinguishes title hierarchy boundaries', () => {
    expect(createTestId(file, ['a b', 'c'])).not.toBe(createTestId(file, ['a', 'b c']));
  });

  test('preserves title whitespace', () => {
    expect(createTestId(file, ['title'])).not.toBe(createTestId(file, ['title ']));
  });

  for (const invalid of ['', '/tests/ui/a.spec.ts', 'C:\\tests\\a.spec.ts', 'tests/../a.spec.ts', 'tests/./a.spec.ts', 'tests//a.spec.ts', 'ui/a.spec.ts', 'tests/ui/a.ts']) {
    test(`rejects invalid specification path ${JSON.stringify(invalid)}`, () => {
      expect(() => createTestId(invalid, titles)).toThrow('Expected a repository-relative test specification path');
    });
  }

  for (const invalid of [[], [''], ['suite', '   ']]) {
    test(`rejects invalid title hierarchy ${JSON.stringify(invalid)}`, () => {
      expect(() => createTestId(file, invalid)).toThrow('Expected a non-empty test title hierarchy');
    });
  }
});
