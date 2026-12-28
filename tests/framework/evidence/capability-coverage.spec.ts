import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from '@playwright/test';

import { PERFORMANCE_SCENARIO_DEFINITIONS } from '../../../performance/config/scenario-definitions';

const directory = resolve('docs/capabilities');
const readPage = (id: string) => readFileSync(resolve(directory, id + '.html'), 'utf8');
const portfolioCss = readFileSync(resolve('docs/assets/css/portfolio.css'), 'utf8');

function coverage(page: string): string {
  const sections = [...page.matchAll(/<section class="capability-coverage">/g)];
  expect(sections).toHaveLength(1);
  const start = sections[0].index!;
  const end = page.indexOf('\n      </section>', start);
  expect(end).toBeGreaterThan(start);
  return page.slice(start, end);
}

function descriptions(page: string): { title: string; description: string }[] {
  return [...coverage(page).matchAll(/<div class="execution-item">\s*<h3>([^<]+)<\/h3>\s*<p>([^<]+)<\/p>/g)]
    .map(([, title, description]) => ({ title, description: description.replace(/\s+/g, ' ').trim() }));
}

test.describe('Capability coverage presentation', () => {
  test('provides a native coverage section independent of execution results across all six capabilities', () => {
    const pages = readdirSync(directory).filter(file => file.endsWith('.html'));
    expect(pages).toHaveLength(6);
    for (const file of pages) {
      const html = readFileSync(resolve(directory, file), 'utf8');
      const section = coverage(html);
      expect(section, file).toContain('<h2>Test coverage</h2>');
      expect(html.indexOf(section), file).toBeGreaterThan(html.indexOf('id="evidence-heading"'));
      expect(section, file).not.toContain('data-evidence-capability');
      expect(section, file).not.toContain('evidence-content');
    }
  });

  test('describes both configured performance workloads and their correctness checks without presenting results', () => {
    const page = readPage('api-performance');
    const items = descriptions(page);
    expect(Object.keys(PERFORMANCE_SCENARIO_DEFINITIONS)).toEqual(['catalogue-browsing', 'product-details']);
    expect(items.map(item => item.title)).toEqual(['Catalogue browsing', 'Product details']);

    expect(items[0].description).toContain('successful, valid JSON responses');
    expect(items[0].description).toContain('first catalogue page contains products');
    expect(items[0].description).toContain('every product has a valid identifier, name and price');

    expect(items[1].description).toContain('successful, valid JSON responses');
    expect(items[1].description).toContain('product identifier matches the request');
    expect(items[1].description).toContain('essential attributes, category, brand and any returned specifications are valid');

    const section = coverage(page);
    expect(section).not.toMatch(/\b(?:passed|failed|thresholds)\b/i);
    expect(page.indexOf(section)).toBeLessThan(page.indexOf('<h2>Engineering approach</h2>'));
    expect(page).toContain('<dt>Workload scenarios</dt><dd>2</dd>');
  });

  test('describes all five standalone database checks without implementation-specific constraints or broader claims', () => {
    const page = readPage('standalone-database');
    const items = descriptions(page);
    expect(items.map(item => item.title)).toEqual(['Catalogue and product information', 'Product flags and images']);
    expect(items[0].description).toContain('catalogue contains products');
    expect(items[0].description).toContain('names are not blank and meet the length limit');
    expect(items[0].description).toContain('descriptions do not exceed their allowed length');
    expect(items[1].description).toContain('rental and location offer settings contain valid values');
    expect(items[1].description).toContain('every product has an image reference assigned');
    expect(coverage(page)).not.toMatch(/&gt;|≤|1,250|120 chars|Not null|0 or 1|foreign key/i);
    expect(page).toMatch(/<dt>Standalone scenarios<\/dt>\s*<dd>5<\/dd>/);
    expect(page).toMatch(/<dt>SQL write queries<\/dt>\s*<dd>0<\/dd>/);
    expect(page.indexOf(coverage(page))).toBeLessThan(page.indexOf('<h2>Engineering approach</h2>'));
  });

  test('reuses the existing stone coverage band and responsive two-column descriptive layout', () => {
    for (const id of ['api-performance', 'standalone-database']) {
      expect(coverage(readPage(id))).toContain('<div class="coverage-group-grid">');
      expect(descriptions(readPage(id))).toHaveLength(2);
    }
    expect(portfolioCss).toMatch(/\.capability-coverage\s*\{[^}]*background:\s*var\(--colour-stone\);/);
    expect(portfolioCss).toMatch(/\.coverage-group-grid,\s*\.safeguard-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
    expect(portfolioCss).toMatch(/@media \(max-width: 768px\) \{\s*\.results-grid-two,\s*\.coverage-group-grid,\s*\.safeguard-grid\s*\{[^}]*grid-template-columns:\s*1fr;/);
  });
});
