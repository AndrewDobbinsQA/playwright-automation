import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from '@playwright/test';

const docs = resolve('docs');
const architecture = resolve(docs, 'architecture');
const standards = resolve(docs, 'standards');
const portfolio = 'https://andrewdobbinsqa.github.io/playwright-automation/';
const adrSources = readdirSync(architecture)
  .filter(filename => /^adr-\d{3}-[a-z0-9-]+\.md$/.test(filename));
const read = (path: string) => readFileSync(path, 'utf8');

function expectPublishedTarget(target: URL, context: string): void {
  const relative = target.href.slice(portfolio.length).split(/[?#]/)[0];
  const filename = relative.endsWith('/') ? relative + 'index.html' : relative;
  const path = resolve(docs, filename);
  expect(existsSync(path), context).toBe(true);
  if (target.hash) {
    expect(read(path), context).toContain(`id="${decodeURIComponent(target.hash.slice(1))}"`);
  }
}

test.describe('Documentation cross-references', () => {
  test('all ADRs consolidate related decisions into one ordered list of unique links', () => {
    for (const filename of adrSources) {
      const markdown = read(resolve(architecture, filename));
      const html = read(resolve(architecture, filename.replace(/\.md$/, '.html')));
      const sections = markdown.split('\n## Related architecture decisions\n');
      expect(sections, filename).toHaveLength(2);
      const supporting = sections[0].split('\n## Supporting references\n');
      expect(supporting, filename).toHaveLength(2);
      expect(supporting[1], filename).not.toMatch(/\]\(adr-\d{3}-[a-z0-9-]+\.md/);
      expect(html, filename).toContain('<h2 id="related-architecture-decisions">Related architecture decisions</h2>');
      expect(html, filename).not.toContain('<h3 id="related-architecture-decisions">');

      const related = sections[1].trim();
      // A future record may have no meaningful related decisions yet.
      if (related === 'None recorded.' && Number(filename.slice(4, 7)) > 15) continue;
      const links = related.split('\n');
      expect(links.length, filename).toBeGreaterThan(0);
      const references = links.map(line => {
        const link = line.match(/^- \[ADR-(\d{3}) — [^\]]+\]\(adr-(\d{3})-[a-z0-9-]+\.md\)$/);
        expect(link, `${filename}: ${line}`).not.toBeNull();
        expect(link![1], filename).toBe(link![2]);
        return link![1];
      });
      expect(references, filename).toEqual([...new Set(references)].sort());
    }

    const console = read(resolve(architecture, 'adr-014-controlled-self-service-execution.md'));
    expect(console).toContain('or release readiness assessment.');
    expect(console.split('## Related architecture decisions')[1]).toContain(
      '(adr-015-evidence-backed-release-readiness.md)',
    );
  });

  test('article heroes use breadcrumb identifiers without duplicate edition labels', () => {
    const hub = read(resolve(docs, 'documentation.html'));
    const records = [
      ...adrSources.map(filename => resolve(architecture, filename)),
      ...readdirSync(standards).filter(name => name.endsWith('.md'))
        .map(filename => resolve(standards, filename)),
    ];
    for (const source of records) {
      const markdown = read(source);
      const html = read(source.replace(/\.md$/, '.html'));
      const reference = markdown.match(/\| (?:Document|Decision) reference \| ((?:ADR|ENG)-\d{3}) \|/)?.[1];
      expect(reference, source).toBeDefined();
      const hero = html.match(/<section class="capability-hero doc-hero doc-article-hero">[\s\S]*?<\/section>/);
      expect(hero, source).not.toBeNull();
      expect(hero![0], source).toContain(`<span aria-current="page">${reference}</span>`);
      expect(hero![0], source).toMatch(/<\/nav>\s*<h1>/);
      expect(hero![0], source).not.toContain('doc-edition');
      expect(hero![0], source).toContain('<dl class="doc-metadata">');
      if (reference?.startsWith('ENG-')) {
        const version = markdown.match(/\| Version \| ([\d.]+) \|/)?.[1];
        expect(version, source).toBeDefined();
        const card = [...hub.matchAll(/<a class="doc-card"[^>]*>[\s\S]*?<\/a>/g)]
          .find(match => match[0].includes(`class="doc-reference">${reference}</span>`));
        expect(card, source).toBeDefined();
        expect(card![0], source).toContain(`<span class="doc-version">Version ${version}</span>`);
      }
    }
  });

  test('relative ADR source links resolve to generated HTML decision pages', () => {
    for (const filename of adrSources) {
      const markdown = read(resolve(architecture, filename));
      const html = read(resolve(architecture, filename.replace(/\.md$/, '.html')));
      for (const [, link] of markdown.matchAll(/\]\((adr-\d{3}-[a-z0-9-]+\.md(?:#[^\s)]+)?)\)/g)) {
        const [source] = link.split('#');
        expect(source, filename).not.toBe(filename);
        expect(adrSources, `${filename}: ${link}`).toContain(source);
        const published = link.replace(/\.md(?=#|$)/, '.html');
        expect(html, filename).toContain(`href="${published}"`);
        expectPublishedTarget(new URL(published, portfolio + 'architecture/'), `${filename}: ${link}`);
      }
    }
  });

  test('engineering documentation links retain published destinations and section anchors', () => {
    for (const filename of readdirSync(standards).filter(name => name.endsWith('.md'))) {
      const markdown = read(resolve(standards, filename));
      const html = read(resolve(standards, filename.replace(/\.md$/, '.html')));
      const links = [...markdown.matchAll(/\]\((https:\/\/[^\s)]+)\)/g)]
        .map(match => match[1])
        .filter(link => link.startsWith(portfolio + 'architecture/') ||
          link.startsWith(portfolio + 'standards/'));
      expect(links.some(link => link.includes('/architecture/adr-')), filename).toBe(true);

      for (const link of links) {
        expect(html, filename).toContain(`href="${link}"`);
        expectPublishedTarget(new URL(link), `${filename}: ${link}`);
      }
    }
  });
});
