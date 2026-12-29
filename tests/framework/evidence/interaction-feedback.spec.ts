import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from '@playwright/test';

const read = (path: string) => readFileSync(resolve('docs', path), 'utf8');
const portfolio = read('assets/css/portfolio.css');
const documentation = read('assets/css/documentation.css');
const evidence = read('assets/css/execution-evidence.css');
const performance = read('assets/css/performance.css');
const hoverQuery = '@media (hover: hover) and (pointer: fine)';
const plainLink = 'a[href]:not(:where(.capability-card, .doc-card, .adr-row, .button-primary, .button-secondary))';

function hoverRules(css: string): string {
  const block = css.match(/@media \(hover: hover\) and \(pointer: fine\) \{([\s\S]*?)\n\}/);
  expect(block).not.toBeNull();
  return block![1];
}

// Read leaf style rules, ignoring comments and media-query wrappers. Grouped
// selectors in the shared stylesheets are separated by comma/newline;
// commas inside functional selectors are not group separators.
function rules(css: string) {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(([, selectors, declarations]) => ({
      selectors: selectors.trim().split(/,\s*\n\s*/),
      declarations,
    }));
}

function style(css: string, selector: string): string {
  const matches = rules(css).filter(rule => rule.selectors.includes(selector));
  expect(matches.length, selector).toBeGreaterThan(0);
  return matches.map(rule => rule.declarations).join('\n');
}

test.describe('Portfolio interaction feedback', () => {
  test('suppresses the native blue tap flash on actionable controls shared by all evidence pages', () => {
    for (const selector of ['a[href]', 'button', 'summary', 'select', 'input[type="search"]']) {
      expect(style(portfolio, selector)).toContain('-webkit-tap-highlight-color: transparent;');
    }
    for (const rule of rules(portfolio + evidence + performance)) {
      if (rule.declarations.includes('-webkit-tap-highlight-color')) {
        expect(rule.selectors).toEqual(['a[href]', 'button', 'summary', 'select', 'input[type="search"]']);
      }
    }
    for (const page of [
      'index.html', 'full-regression.html', 'historical-execution-evidence.html',
      ...['standalone-ui', 'standalone-api', 'standalone-database', 'combined-ui-api',
        'combined-ui-api-database', 'api-performance'].map(id => `capabilities/${id}.html`),
    ]) {
      expect(read(page), page).toMatch(/<link rel="stylesheet" href="(?:\.\.\/)?assets\/css\/portfolio\.css"\s*\/>/);
    }
  });

  test('only applies hover rules when the primary pointer is fine and supports hover', () => {
    for (const css of [portfolio, evidence, documentation]) {
      expect(css.split(hoverQuery)).toHaveLength(2);
      const block = hoverRules(css);
      expect(block).toContain(':hover');
      expect(css.replace(block, '')).not.toContain(':hover');
      expect(block).not.toContain(':active');
      expect(block).not.toContain(':focus-visible');
      expect(block).not.toContain('[aria-current="page"]');
    }
    expect(performance).not.toContain(':hover');
    expect(style(portfolio, '.site-nav a[aria-current="page"]')).toContain('text-decoration: underline;');
  });

  test('preserves the overview card, menu and button feedback with independent touch states', () => {
    for (const [selector, property] of [
      ['.capability-card', 'border-color: var(--colour-charcoal);'],
      ['.site-nav-toggle:enabled', 'border-color: var(--colour-charcoal);'],
      ['.button-primary', 'background: var(--colour-muted);'],
      ['.button-secondary', 'background: var(--colour-stone);'],
    ]) {
      expect(style(hoverRules(portfolio), selector + ':hover')).toContain(property);
      expect(style(portfolio, selector + ':active')).toContain(property);
    }
    expect(style(portfolio, '.capability-card:active')).toContain('background-color: var(--colour-interaction-tint);');
    expect(style(portfolio, '.site-nav-toggle:enabled:active')).toContain('background-color: var(--colour-interaction-tint);');
  });

  test('provides matching border feedback for actual execution selectors without replacing selected states', () => {
    for (const selector of [
      'button.evidence-source-card:enabled:not([aria-pressed="true"])',
      'button.evidence-scope-choice:enabled:not([aria-pressed="true"])',
      'button.evidence-show-more:enabled',
    ]) {
      expect(style(hoverRules(evidence), selector + ':hover')).toContain('border-color: var(--colour-charcoal);');
      expect(style(evidence, selector + ':active')).toContain('border-color: var(--colour-charcoal);');
      expect(style(evidence, selector + ':active')).toContain('background-color: var(--colour-interaction-tint);');
    }
    expect(style(evidence, '.evidence-source-card[aria-pressed="true"]')).toContain('box-shadow: inset 0 0 0 1px var(--colour-charcoal);');
    expect(style(evidence, '.evidence-scope-choice[aria-pressed="true"]')).toContain('background: var(--colour-charcoal);');
  });

  test('gives disclosures and small action buttons subtle colour feedback without filled highlights', () => {
    for (const selector of [
      'button.evidence-copy-button:enabled',
      'button.evidence-search-clear:enabled',
      'button.evidence-revision-toggle:enabled',
    ]) {
      for (const [css, state] of [[hoverRules(evidence), 'hover'], [evidence, 'active']]) {
        const declarations = style(css, selector + ':' + state);
        expect(declarations).toContain('color: var(--colour-muted);');
        expect(declarations).not.toMatch(/background/);
      }
    }
    for (const [css, state] of [[hoverRules(portfolio), 'hover'], [portfolio, 'active']]) {
      const declarations = style(css, 'summary:' + state);
      expect(declarations).toContain('color: var(--colour-muted);');
      expect(declarations).not.toMatch(/background|text-decoration/);
    }
    expect(style(hoverRules(evidence), '.evidence-outcome-filter:enabled:hover')).toContain('border-color: var(--colour-charcoal);');
    expect(style(evidence, '.evidence-outcome-filter:enabled:active')).toContain('border-color: var(--colour-charcoal);');
    expect(style(hoverRules(evidence), '.evidence-search-field:hover')).toContain('border-color: var(--colour-charcoal);');
  });

  test('gives text links desktop underline feedback and independent touch feedback without reducing footer contrast', () => {
    expect(style(portfolio, 'a')).toContain('text-decoration: none;');
    expect(style(hoverRules(portfolio), plainLink + ':hover')).toContain('text-decoration: underline;');
    expect(style(hoverRules(portfolio), plainLink + ':hover')).toContain('color: var(--colour-muted);');
    expect(style(portfolio, plainLink + ':active')).not.toContain('text-decoration');
    expect(style(portfolio, plainLink + ':active')).toContain('background-color: var(--colour-interaction-tint);');
    for (const state of ['hover', 'active']) {
      const stylesheet = state === 'hover' ? hoverRules(portfolio) : portfolio;
      expect(style(stylesheet, `.site-footer a[href]:${state}`)).toContain('color: var(--colour-white);');
      expect(style(stylesheet, `.site-footer a[href]:${state}`)).toContain('text-decoration: underline;');
    }
    // Archive and trend links inherit the shared site-wide treatment.
    expect(evidence).not.toMatch(/\.historical-(?:evidence-link|capability-return) a:hover/);
    expect(evidence).not.toMatch(/\.regression-capability-link\s*\{[^}]*text-decoration/);
    expect(read('assets/css/execution-trends.css')).not.toMatch(/\.trend-record-link\s*\{[^}]*text-decoration/);
  });

  test('distinguishes external text links from relative, fragment and published portfolio links centrally', () => {
    const external = portfolio.match(/a\[href\]:where\([\s\S]*?\)\)\s*\{([^}]+)\}/)?.[0];
    expect(external).toBeDefined();
    for (const selector of ['[href^="https:" i]', '[href^="http:" i]', '[href^="//"]',
      '[href^="https://andrewdobbinsqa.github.io/playwright-automation/"]',
      '.site-header a', '.site-footer a', '.capability-card', '.doc-card', '.adr-row', '.button-primary', '.button-secondary']) {
      expect(external).toContain(selector);
    }
    expect(external).toContain(':not(:where(');
    expect(external).toContain('text-decoration: underline;');
    const guide = read('standards/contributor-onboarding-guide.html');
    expect(guide).toContain('href="https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html"');
    expect(guide).toContain('href="https://github.com/AndrewDobbinsQA/playwright-automation');
    expect(guide).toContain('assets/css/portfolio.css');
    const generated = read('architecture/adr-013-historical-execution-trend-analysis.html');
    expect(generated).toContain('assets/css/portfolio.css');
    // Generated evidence links use actual destination URLs, not a separate
    // presentation path for runtime-created anchors.
    const runtime = read('assets/js/execution-evidence.js');
    expect(runtime).toContain('link.href = url.href');
    expect(runtime).toContain('link.href = `https://github.com/');
    expect(runtime).toContain('link.href = `capabilities/');
  });

  test('gives documentation cards border-only hover and ADR rows stone-only hover with independent keyboard and touch feedback', () => {
    expect(read('documentation.html')).toContain('class="doc-card doc-card-wide"');
    expect(read('architecture/index.html')).toContain('class="adr-row"');
    const hover = hoverRules(documentation);
    expect(style(hover, '.doc-card:hover').trim()).toBe('border-color: var(--colour-charcoal);');
    expect(style(hover, '.adr-row:hover').trim()).toBe('background: #f8f5f2;');
    for (const selector of ['.doc-card', '.adr-row']) {
      expect(plainLink).toContain(selector);
      expect(style(documentation, selector)).toContain('text-decoration: none;');
      expect(style(documentation, selector + ':active')).not.toMatch(/color: var\(--colour-muted\)|text-decoration/);
    }
    expect(style(documentation, '.doc-card:active')).toContain('border-color: var(--colour-charcoal);');
    expect(style(documentation, '.adr-row:active')).toContain('background: #f8f5f2;');
    expect(style(documentation, '.doc-card:focus-visible')).toContain('border-color: var(--colour-charcoal);');
    expect(style(documentation, '.adr-row:focus-visible')).toContain('background: #f8f5f2;');
    expect(style(portfolio, 'a:focus-visible')).toContain('outline: 2px solid var(--colour-charcoal);');
  });

  test('applies the link convention in the independently downloadable technical report', () => {
    const report = read('technical-report.html');
    const linkStyles = report.match(/\/\* This report remains self-contained, including when downloaded\. \*\/([\s\S]*?)\n      \.contents/)?.[1];
    expect(linkStyles).toBeDefined();
    expect(style(linkStyles!, 'a')).toContain('text-decoration: none;');
    expect(style(linkStyles!, 'a')).toContain('-webkit-tap-highlight-color: transparent;');
    expect(linkStyles).toMatch(/a\[href\]:where\([\s\S]*?\)\)\s*\{[^}]*text-decoration: underline;/);
    expect(style(linkStyles!, 'a:focus-visible')).toContain('outline: 2px solid #10191d;');
    expect(linkStyles).toMatch(/@media \(hover: hover\) and \(pointer: fine\)\s*\{\s*a\[href\]:hover\s*\{[^}]*text-decoration: underline;/);
    expect(report).not.toContain('style="color: inherit; text-decoration: none"');
    expect(report).toContain('href="#executive-summary"');
    expect(report).toContain('href="https://github.com/AndrewDobbinsQA/playwright-automation');
    expect(report).not.toMatch(/<link[^>]*rel="stylesheet"/);
  });

  test('emphasises the targeted execution card border only when its native toggle is hovered or pressed', () => {
    for (const [css, state] of [[hoverRules(evidence), 'hover'], [evidence, 'active']]) {
      const selector = `.evidence-group-row:has(> button.evidence-group-toggle:enabled:${state})`;
      const declarations = style(css, selector);
      expect(declarations).toContain('border-color: var(--colour-charcoal);');
      expect(declarations).not.toMatch(/background|cursor/);
    }

    // The result panel and the containing row are not clickable in their
    // own right. The only permitted row hover/active depends on its toggle.
    for (const rule of rules(portfolio + evidence + performance)) {
      for (const selector of rule.selectors) {
        const staticCard = /\.(?:result-card|evidence-card|evidence-group-row|regression-card|regression-component|regression-feature|regression-capability)(?![\w-])/.test(selector);
        if (staticCard && !selector.includes(' a') && !selector.includes(' summary')) {
          if (/^\.evidence-group-row:has\(> button\.evidence-group-toggle:enabled:(hover|active)\)$/.test(selector)) {
            expect(rule.declarations).not.toMatch(/background|cursor/);
            continue;
          }
          expect(selector).not.toMatch(/:hover|:active/);
          expect(rule.declarations).not.toContain('cursor: pointer');
        }
        if (/button\.evidence-group-toggle.*:(hover|active)/.test(selector)) {
          expect(rule.declarations).not.toMatch(/background/);
        }
      }
    }
  });

  test('preserves keyboard focus independently of hover and retains focus on native filter controls', () => {
    for (const selector of ['a:focus-visible', 'button:focus-visible', 'summary:focus-visible']) {
      expect(style(portfolio, selector)).toContain('outline: 2px solid var(--colour-charcoal);');
    }
    expect(style(portfolio, '.site-footer a:focus-visible')).toContain('outline-color: var(--colour-white);');
    for (const selector of [
      '.evidence-source-card:focus-visible', '.evidence-scope-choice:focus-visible',
      '.evidence-group-toggle:focus-visible', '.evidence-copy-button:focus-visible',
      '.evidence-search-clear:focus-visible', '.evidence-history summary:focus-visible',
      '.evidence-response-data > summary:focus-visible', '.regression-history summary:focus-visible',
    ]) {
      expect(style(evidence, selector)).toContain('outline: 2px solid var(--colour-charcoal);');
    }
    expect(style(evidence, '.evidence-search-field:focus-within')).toContain('box-shadow: inset 0 0 0 1px var(--colour-charcoal);');
    expect(style(evidence, '.evidence-outcome-filter:focus')).toContain('box-shadow: inset 0 0 0 1px var(--colour-charcoal);');
    expect(style(performance, '.performance-page .performance-data summary:focus-visible')).toContain('outline: 2px solid var(--colour-charcoal);');
  });
});
