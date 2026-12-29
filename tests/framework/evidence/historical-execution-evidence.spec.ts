import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from '@playwright/test';

// The digests pin the six complete, unmodified recorded-evidence blocks from
// the merged #90 revision (0619bdc), excluding their former disclosure wrapper.
// Only the displayed heading and visibility of the original GMT labels change.
// Do not regenerate these from a new execution: this is a historical record.
const records = [
  ['standalone-ui', 'Standalone UI', '7b310f97e31948771058414a71d883f1e6c518cc86df81766080a22360060546'],
  ['standalone-api', 'Standalone API', 'c0499ed88cb0746ea968db3e5b65cc123eaa65fbed3d258666511fca627a5e2a'],
  ['standalone-database', 'Standalone database', 'f297d3d9df7fa72db7a4f2147d4ad62191c61ee14eabef723ac1f9ae3f57b37e'],
  ['combined-ui-api', 'Combined UI/API', '6a068b8147c185ae55ec6e34accdcc4663f23eb884b69cae7e1e0ef4238c3ee4'],
  ['combined-ui-api-database', 'Combined UI/API/database', 'f3a34e5dee2215299dcfc0974ff0ba62deddb08dd8e72ba9acd9893bcffab4d5'],
  ['api-performance', 'API performance', 'ecc5ec1fac4984abe32df032921a6f60eef25fa0733fe0da087d5d2a81edfc4c'],
] as const;
const archive = readFileSync(resolve('docs/historical-execution-evidence.html'), 'utf8');
const css = readFileSync(resolve('docs/assets/css/execution-evidence.css'), 'utf8');
const portfolio = readFileSync(resolve('docs/assets/css/portfolio.css'), 'utf8');
const capabilityPage = (id: string) => readFileSync(resolve('docs/capabilities', id + '.html'), 'utf8');

test.describe('Retired static execution evidence', () => {
  for (const [id, title, digest] of records) {
    test(`keeps ${title} dynamic results independent and provides a native archive link`, () => {
      const page = capabilityPage(id);
      expect(page).toContain(`data-evidence-capability="${id}"`);
      expect(page).toContain('<p class="evidence-status" role="status">Standardised execution evidence is unavailable.</p>');
      expect(page).toContain('<div class="evidence-content"></div>');
      expect(page).toContain(`<a href="../historical-execution-evidence.html#${id}">View historical recorded evidence</a>`);
      expect(page).not.toContain('evidence-archive');
      expect(page).not.toContain('Recorded execution results</h2>');
      expect(page).not.toContain('class="result-card');
      expect(page).not.toContain('data-performance-animate');
      expect(page).not.toContain('Historical records are available below.');
      expect(archive.match(new RegExp(`id="${id}"`, 'g'))).toHaveLength(1);
      expect(archive).toContain(`href="capabilities/${id}.html"`);
    });

    test(`preserves the original ${title} observations and provenance exactly`, () => {
      const start = archive.indexOf(`id="${id}" class="historical-capability`);
      expect(start).toBeGreaterThan(-1);
      const bodyStart = archive.indexOf('\n', start) + 1;
      const bodyEnd = archive.indexOf('        <div class="container historical-capability-return">', bodyStart);
      expect(bodyEnd).toBeGreaterThan(bodyStart);
      const original = archive.slice(bodyStart, bodyEnd).replace(
        `<h2>${title}</h2>`,
        '<h2>Recorded execution results</h2>',
      ).replaceAll('<span class="visually-hidden"> GMT</span>', ' GMT');
      expect(createHash('sha256').update(original.replace(/\r\n/g, '\n')).digest('hex')).toBe(digest);
    });
  }

  test('identifies legacy evidence independently of standardised results and does not load a projection', () => {
    expect(archive).toContain('Manually recorded results from 14 and 18 December 2026');
    expect(archive).toContain('separately from current results and dynamic execution history.');
    expect(archive).not.toContain('data-evidence-capability');
    expect(archive).not.toContain('data-full-regression');
    expect(archive).not.toContain('assets/js/execution-evidence.js');
    expect(archive.match(/<article class="result-card\b/g)).toHaveLength(14);
    expect(archive).toContain('aria-label="Historical capabilities"');
    for (const [id, title] of records) {
      expect(archive).toContain(`<a href="#${id}">${title}</a>`);
    }
  });

  test('keeps capability headings concise and original timezone context available without visible GMT labels', () => {
    for (const [, title] of records) expect(archive).toContain(`<h2>${title}</h2>`);
    expect(archive).not.toContain('— recorded execution results');
    const labels = '<span class="visually-hidden"> GMT</span>';
    expect(archive.split(labels)).toHaveLength(11);
    expect(archive.replaceAll(labels, '')).not.toContain(' GMT');
  });

  test('alternates full capability backgrounds and keeps internal links unadorned at rest', () => {
    const sections = [...archive.matchAll(/<div id="([^"]+)" class="historical-capability([^"]*)">/g)];
    expect(sections.map(section => section[1])).toEqual(records.map(([id]) => id));
    expect(sections.map(section => section[2].includes('historical-capability-stone')))
      .toEqual([false, true, false, true, false, true]);
    expect(css).toMatch(/\.historical-capability \{[^}]*background: var\(--colour-white\);[^}]*\}/);
    expect(css).toMatch(/\.historical-capability-stone \{[^}]*background: var\(--colour-stone\);[^}]*\}/);
    expect(css).not.toMatch(/\.historical-capability \{[^}]*border-bottom/);
    expect(portfolio).toMatch(/\na \{[^}]*text-decoration: none;/);
    expect(portfolio).toMatch(/a\[href\]:not\(:where\([^)]*\)\):hover \{[^}]*text-decoration: underline;/);
    expect(css).toMatch(/\.historical-evidence-link a,\s*\.historical-evidence-navigation a,\s*\.historical-capability-return a \{[^}]*font-weight: 500;/);
  });

  test('provides one labelled, ordered contents list with native links to all six archived capabilities', () => {
    const navigation = archive.match(/<nav class="historical-evidence-navigation" aria-label="Historical capabilities">([\s\S]*?)<\/nav>/)?.[1];
    expect(navigation).toBeDefined();
    expect(navigation).toContain('<h2>Contents</h2>');
    expect(navigation).toContain('<ul>');
    expect(navigation).toContain('</ul>');
    const links = [...navigation!.matchAll(/<li><a href="#([^"]+)">([^<]+)<\/a><\/li>/g)];
    expect(links.map(link => [link[1], link[2]])).toEqual(records.map(([id, title]) => [id, title]));
    expect(archive).toMatch(/<div class="historical-layout">\s*<nav class="historical-evidence-navigation"[\s\S]*?<\/nav>\s*<div class="historical-results">\s*<div id="standalone-ui"/);
  });

  test('uses a static touch-friendly contents panel on smaller screens and a sticky desktop column without narrowing the full-width backgrounds', () => {
    const panel = css.match(/\.historical-evidence-navigation \{([^}]+)\}/)?.[1];
    expect(panel).toContain('border: 1px solid var(--colour-divider)');
    expect(panel).toContain('border-radius: var(--radius-medium)');
    expect(panel).not.toContain('position: sticky');
    expect(css).toMatch(/\.historical-evidence-navigation ul \{[^}]*display: grid;[^}]*list-style: none;/);
    expect(css).toMatch(/\.historical-evidence-navigation a \{[^}]*min-height: 44px;[^}]*overflow-wrap: anywhere;/);
    expect(portfolio).toMatch(/a:focus-visible,[^}]*outline: 2px solid var\(--colour-charcoal\);/);
    expect(css).toMatch(/\.historical-evidence-navigation a:focus-visible \{[^}]*color: var\(--colour-charcoal\);/);
    const desktop = css.split('@media (min-width: 1280px) {')[1]?.split('@media (max-width: 600px) {')[0];
    expect(desktop).toBeDefined();
    expect(desktop).toMatch(/\.historical-layout \{[^}]*grid-template-columns: var\(--historical-columns\);/);
    expect(desktop).toMatch(/\.historical-evidence-navigation \{[^}]*position: sticky;[^}]*top: 24px;[^}]*overflow-y: auto;/);
    expect(desktop).toMatch(/\.historical-results \{[^}]*grid-column: 1 \/ -1;/);
    expect(desktop).toMatch(/\.historical-capability \{[^}]*grid-template-columns: var\(--historical-columns\);/);
    expect(desktop).toMatch(/\.historical-capability > section,\s*\.historical-capability > \.historical-capability-return \{[^}]*grid-column: 4;/);
  });

  test('uses the same coral dashed latency markers without changing the original threshold positions or throughput presentation', () => {
    const performanceCss = readFileSync(resolve('docs/assets/css/performance.css'), 'utf8');
    const evidenceCss = readFileSync(resolve('docs/assets/css/execution-evidence.css'), 'utf8');
    // Both markers span 16px, despite the different track heights.
    expect(performanceCss).toMatch(/\.performance-page \.performance-track \{[^}]*height: 8px;/);
    expect(evidenceCss).toMatch(/\.evidence-metric-track \{[^}]*height: 10px;/);
    for (const [css, selector, inset] of [
      [performanceCss, '.performance-page .performance-limit', '-4px'],
      [evidenceCss, '.evidence-metric-limit', '-3px'],
    ]) {
      const marker = css.split(`${selector} {`)[1]?.split('}')[0];
      expect(marker).toBeDefined();
      expect(marker).toContain(`inset-block: ${inset};`);
      expect(marker).toContain('left: var(--limit-position);');
      expect(marker).toContain('border-left: 2px dashed var(--colour-api);');
      expect(marker).toContain('transform: translateX(-50%);');
      expect(marker).toContain('pointer-events: none;');
    }
    const latency = archive.split('<h2>Latency percentiles</h2>')[1].split('<h2>Throughput and reliability</h2>')[0];
    const markers = [...latency.matchAll(/class="performance-limit" style="--limit-position: ([\d.]+%)"/g)];
    expect(markers.map(marker => marker[1])).toEqual([
      '50.000000%', '50.000000%', '100.000000%', '100.000000%',
      '50.000000%', '50.000000%', '75.000000%', '75.000000%',
    ]);
    const throughput = archive.split('<h2>Throughput and reliability</h2>')[1];
    expect(throughput).not.toContain('class="performance-limit"');
    expect(throughput).toContain('≥ 500 required');
  });

  test('aligns the archived response-time reveal duration while retaining reduced-motion handling', () => {
    const performanceCss = readFileSync(resolve('docs/assets/css/performance.css'), 'utf8');
    expect(performanceCss).toMatch(/\.performance-page \.performance-reveal \.performance-series \{[^}]*animation: performance-draw 2\.5s /);
    expect(performanceCss).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.performance-page \.performance-pending \.performance-series,\s*\.performance-page \.performance-reveal \.performance-series \{\s*clip-path: none;\s*animation: none;/);
  });

  test('retains the original performance graphs, interval disclosures and animation assets in the archive', () => {
    expect(archive).toContain('id="api-performance" class="historical-capability historical-capability-stone performance-page"');
    expect(archive).toContain('href="assets/css/performance.css"');
    expect(archive).toContain('src="assets/js/performance.js" defer');
    expect(archive).toContain('src="assets/js/portfolio.js" defer');
    expect(archive.match(/<details class="performance-data">/g)).toHaveLength(2);
    expect(archive).toContain('<h2>Response times</h2>');
    expect(archive).toContain('<h2>Latency percentiles</h2>');
    expect(archive).toContain('<h2>Throughput and reliability</h2>');
    expect(capabilityPage('api-performance')).not.toContain('src="../assets/js/performance.js"');
  });
});
