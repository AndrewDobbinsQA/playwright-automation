import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

import { expect, test } from '@playwright/test';

const docs = resolve('docs');
const pages = [
  'index.html', 'full-regression.html', 'documentation.html', 'historical-execution-evidence.html', 'execution-trends.html',
  ...['capabilities', 'architecture', 'standards'].flatMap(directory =>
    readdirSync(resolve(docs, directory))
      .filter(filename => filename.endsWith('.html'))
      .map(filename => `${directory}/${filename}`)),
];
const readPage = (page: string) => readFileSync(resolve(docs, page), 'utf8');
const sharedScript = readFileSync(resolve(docs, 'assets/js/site-navigation.js'), 'utf8');

function mainNav(page: string): string {
  const html = readPage(page);
  const nav = html.match(/<nav class="site-nav" id="site-navigation" aria-label="Main navigation">([\s\S]*?)<\/nav>/);
  expect(nav, page).not.toBeNull();
  return nav![1];
}

test.describe('Self-service portfolio entry point', () => {
  test('places the protected execution console first without changing the evidence destinations', () => {
    const html = readPage('index.html');
    const feature = html.match(/<article class="self-service-feature">[\s\S]*?<\/article>/);
    expect(feature).not.toBeNull();
    expect(feature![0]).toContain('<h2>Self-service execution</h2>');
    expect(feature![0]).toContain('Restricted to authorised users.');
    expect(html.indexOf(feature![0])).toBeLessThan(html.indexOf('class="regression-feature'));
    expect(html.indexOf('class="regression-feature')).toBeLessThan(html.indexOf('class="trends-feature'));
    expect(html.indexOf('class="trends-feature')).toBeLessThan(html.indexOf('class="capability-grid"'));
    expect(html.match(/class="capability-card accent-/g)).toHaveLength(6);
  });

  test('uses only a native same-tab link to the separate protected origin and shared responsive styling', () => {
    const html = readPage('index.html');
    const feature = html.match(/<article class="self-service-feature">[\s\S]*?<\/article>/)![0];
    const origin = 'https://playwright-automation-execution.andrewdobbinsqa.workers.dev/';
    expect(feature.match(/<a\b[^>]*>[\s\S]*?<\/a>/g)).toEqual([
      `<a class="button-primary" href="${origin}">Open execution console</a>`,
    ]);
    expect(feature).not.toMatch(/<(?:form|script|iframe|input|button)\b|\bon\w+\s*=/i);
    expect(html.match(/playwright-automation-execution\.andrewdobbinsqa\.workers\.dev/g)).toHaveLength(1);
    expect(mainNav('index.html')).not.toContain(origin);
    const css = readFileSync(resolve(docs, 'assets/css/portfolio.css'), 'utf8');
    expect(css).toMatch(/\.self-service-feature,\s*\.regression-feature,\s*\.trends-feature\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\) auto/);
    expect(css).toMatch(/@media \(max-width: 768px\)\s*\{\s*\.self-service-feature,\s*\.regression-feature,\s*\.trends-feature\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
    expect(css).toMatch(/\.self-service-feature::before,\s*\.regression-feature::before,\s*\.trends-feature::before\s*\{[^}]*background: var\(--card-accent\)/);
  });
});

test.describe('Shared navigation markup', () => {
  test('the portfolio brand is static while Overview remains a native navigation link', () => {
    for (const page of pages) {
      const brand = readPage(page).match(/<div class="site-brand">([\s\S]*?)<\/div>/);
      expect(brand, page).not.toBeNull();
      expect(brand![1], page).toContain('<span>Andrew Dobbins</span>');
      expect(brand![1], page).not.toMatch(/<a\b|tabindex|role="button"/);
    }
  });

  test('favicon uses the four brand colours clockwise in equal quadrants', () => {
    const favicon = readFileSync(resolve(docs, 'assets/brand/favicon.svg'), 'utf8');
    expect(favicon).toContain('<rect width="64" height="64" rx="12"/>');
    expect([...favicon.matchAll(/<path fill="([^"]+)" d="([^"]+)"/g)].map(match => match.slice(1))).toEqual([
      ['#0864f5', 'M0 0h32v32H0z'], ['#ffc524', 'M32 0h32v32H32z'],
      ['#ff435e', 'M32 32h32v32H32z'], ['#009b78', 'M0 32h32v32H0z'],
    ]);
  });

  test('exposes six native navigation links in a consistent order on every shared page', () => {
    expect(pages.filter(page => page.startsWith('capabilities/'))).toHaveLength(6);
    for (const page of pages) {
      const prefix = page === 'documentation.html' ? './' : dirname(page) === '.' ? '' : '../';
      const links = [...mainNav(page).matchAll(/<a\b([^>]*)>\s*([^<]+?)\s*<\/a\s*>/g)];
      expect(links.map(link => link[2].trim()), page).toEqual([
        'Overview', 'Full regression results', 'Technical report', 'Documentation', 'GitHub', 'LinkedIn',
      ]);
      expect(links.map(link => link[1].match(/href="([^"]+)"/)?.[1]), page).toEqual([
        prefix || './',
        `${prefix}full-regression.html`,
        `${prefix}technical-report.html`,
        `${prefix}documentation.html`,
        'https://github.com/AndrewDobbinsQA/playwright-automation',
        'https://www.linkedin.com/in/andrewdobbinsqa/',
      ]);
    }
  });

  test('identifies the overview, full regression and documentation destinations without a false current capability', () => {
    for (const page of pages) {
      const nav = mainNav(page);
      const current = [...nav.matchAll(/<a href="([^"]+)" aria-current="([^"]+)">/g)];
      const prefix = page === 'documentation.html' ? './' : dirname(page) === '.' ? '' : '../';
      const expected = page === 'index.html' ? ['./', 'page'] :
        page === 'full-regression.html' ? ['full-regression.html', 'page'] :
        page === 'documentation.html' ? ['./documentation.html', 'page'] :
        /^(architecture|standards)\//.test(page) ? [`${prefix}documentation.html`, 'location'] : null;
      expect(current.map(match => match.slice(1, 3)), page).toEqual(expected ? [expected] : []);
    }
  });

  test('leaves the native links visible if enhancement fails and gives the toggle a unique controlled destination', () => {
    for (const page of pages) {
      const html = readPage(page);
      const prefix = page === 'documentation.html' ? './' : dirname(page) === '.' ? '' : '../';
      expect(html, page).toContain(`<script src="${prefix}assets/js/site-navigation.js" defer></script>`);
      expect(html, page).toContain('<button class="site-nav-toggle" type="button" aria-controls="site-navigation" aria-expanded="false" hidden>');
      expect(html.match(/id="site-navigation"/g), page).toHaveLength(1);
      expect(html.match(/<nav class="site-nav"[^>]*>/)?.[0], page).not.toContain('hidden');
      expect(mainNav(page), page).toContain('Full regression results</a>');
    }
  });
});

// Execute the production script without downloading browser binaries in the
// independent framework suite. The fake DOM models focus and native events,
// whilst the actual HTML/CSS and touch geometry are checked in browser review.
interface MenuEvent {
  target?: MenuNode;
  key?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  prevented: boolean;
  preventDefault(): void;
}

function eventFor(target?: MenuNode, options: Partial<MenuEvent> = {}): MenuEvent {
  return {
    target, prevented: false,
    preventDefault() { this.prevented = true; },
    ...options,
  };
}

class EventStub {
  private listeners = new Map<string, ((event: MenuEvent) => void)[]>();
  addEventListener(type: string, listener: (event: MenuEvent) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  dispatch(type: string, event: MenuEvent): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

class MenuNode extends EventStub {
  hidden = false;
  parent: MenuNode | null = null;
  children: MenuNode[] = [];
  attributes = new Map<string, string>();

  constructor(readonly selector: string, private readonly onFocus: (node: MenuNode) => void) {
    super();
  }

  append(...children: MenuNode[]): void {
    this.children.push(...children);
    for (const child of children) child.parent = this;
  }

  contains(node: MenuNode | null | undefined): boolean {
    return node === this || this.children.some(child => child.contains(node));
  }

  private matches(selector: string): boolean {
    return selector === this.selector || (selector === '[aria-current]' && this.attributes.has('aria-current'));
  }

  querySelector(selector: string): MenuNode | null {
    for (const child of this.children) {
      if (child.matches(selector)) return child;
      const match = child.querySelector(selector);
      if (match) return match;
    }
    return null;
  }

  closest(selector: string): MenuNode | null {
    return this.matches(selector) ? this : this.parent?.closest(selector) ?? null;
  }

  setAttribute(name: string, value: string): void { this.attributes.set(name, value); }
  getAttribute(name: string): string | undefined { return this.attributes.get(name); }
  focus(): void { this.onFocus(this); }
}

function navigationView(options: {
  compact?: boolean;
  noMatcher?: boolean;
  noChangeEvents?: boolean;
  noCurrent?: boolean;
  noHeader?: boolean;
} = {}) {
  let activeElement: MenuNode | null = null;
  const node = (selector: string) => new MenuNode(selector, focused => { activeElement = focused; });
  const header = node('.site-header');
  const brand = node('.site-brand');
  const toggle = node('.site-nav-toggle');
  toggle.hidden = true;
  toggle.setAttribute('aria-expanded', 'false');
  const navigation = node('.site-nav');
  const overview = node('a');
  const current = node('a');
  if (!options.noCurrent) current.setAttribute('aria-current', 'page');
  const label = node('span');
  current.append(label);
  const other = node('a');
  const outside = node('main');
  navigation.append(overview, current, other);
  header.append(brand, toggle, navigation);

  const document = Object.assign(new EventStub(), {
    querySelector: (selector: string) => selector === '.site-header' && !options.noHeader ? header : null,
  });
  Object.defineProperty(document, 'activeElement', { get: () => activeElement });
  const compact = Object.assign(new EventStub(), { matches: options.compact ?? false });
  const queries: string[] = [];
  runInNewContext(sharedScript, {
    document,
    window: {
      matchMedia: options.noMatcher ? undefined : (query: string) => {
        queries.push(query);
        return options.noChangeEvents ? { matches: compact.matches } : compact;
      },
    },
  });

  function resize(matches: boolean): void {
    compact.matches = matches;
    compact.dispatch('change', eventFor());
  }

  function click(target: MenuNode, options: Partial<MenuEvent> = {}): MenuEvent {
    const event = eventFor(target, options);
    for (let element: MenuNode | null = target; element; element = element.parent) {
      element.dispatch('click', event);
    }
    document.dispatch('click', event);
    return event;
  }

  function press(key: string): MenuEvent {
    const event = eventFor(activeElement ?? undefined, { key });
    document.dispatch('keydown', event);
    return event;
  }

  return {
    header, brand, toggle, navigation, overview, current, label, other, outside,
    queries, resize, click, press, focused: () => activeElement,
  };
}

test.describe('Responsive navigation interaction', () => {
  test('retains the complete desktop navigation without a visible menu button', () => {
    const view = navigationView();
    expect(view.queries).toEqual(['(max-width: 1024px)']);
    expect(readFileSync(resolve(docs, 'assets/css/portfolio.css'), 'utf8'))
      .toContain('@media (max-width: 1024px)');
    expect(view.toggle.hidden).toBe(true);
    expect(view.navigation.hidden).toBe(false);
    expect(view.toggle.getAttribute('aria-expanded')).toBe('false');
  });

  test('opens and closes the compact disclosure and synchronises expanded state', () => {
    const view = navigationView({ compact: true });
    expect(view.toggle.hidden).toBe(false);
    expect(view.navigation.hidden).toBe(true);
    view.toggle.focus();
    view.click(view.toggle);
    expect(view.navigation.hidden).toBe(false);
    expect(view.toggle.getAttribute('aria-expanded')).toBe('true');
    expect(view.focused()).toBe(view.toggle);
    view.click(view.toggle);
    expect(view.navigation.hidden).toBe(true);
    expect(view.toggle.getAttribute('aria-expanded')).toBe('false');
  });

  test('closes on Escape and returns focus from a navigation link to the menu button', () => {
    const view = navigationView({ compact: true });
    view.click(view.toggle);
    view.current.focus();
    expect(view.press('Escape').prevented).toBe(true);
    expect(view.navigation.hidden).toBe(true);
    expect(view.focused()).toBe(view.toggle);
    expect(view.toggle.getAttribute('aria-expanded')).toBe('false');
    expect(view.press('Escape').prevented).toBe(false);
  });

  test('does not dismiss the disclosure for a click inside its header', () => {
    const view = navigationView({ compact: true });
    view.click(view.toggle);
    view.click(view.brand);
    expect(view.navigation.hidden).toBe(false);
  });

  test('dismisses on an outside click without stealing focus from the clicked content', () => {
    const view = navigationView({ compact: true });
    view.click(view.toggle);
    view.outside.focus();
    view.click(view.outside);
    expect(view.navigation.hidden).toBe(true);
    expect(view.focused()).toBe(view.outside);
  });

  test('prevents focus remaining on a hidden navigation link after an outside click', () => {
    const view = navigationView({ compact: true });
    view.click(view.toggle);
    view.current.focus();
    view.click(view.outside);
    expect(view.navigation.hidden).toBe(true);
    expect(view.focused()).toBe(view.toggle);
  });

  test('closes when a native link is activated without preventing the destination', () => {
    const view = navigationView({ compact: true });
    view.click(view.toggle);
    view.current.focus();
    expect(view.click(view.label).prevented).toBe(false);
    expect(view.navigation.hidden).toBe(true);
    expect(view.toggle.getAttribute('aria-expanded')).toBe('false');
    expect(view.focused()).toBe(view.toggle);
  });

  test('preserves modifier-clicks for native navigation', () => {
    const view = navigationView({ compact: true });
    view.click(view.toggle);
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }]) {
      expect(view.click(view.current, modifier).prevented).toBe(false);
      expect(view.navigation.hidden).toBe(false);
    }
  });

  test('keeps focused links visible when a desktop viewport becomes compact', () => {
    const view = navigationView();
    view.current.focus();
    view.resize(true);
    expect(view.toggle.hidden).toBe(false);
    expect(view.navigation.hidden).toBe(false);
    expect(view.toggle.getAttribute('aria-expanded')).toBe('true');
    expect(view.focused()).toBe(view.current);
  });

  test('collapses the menu on a compact resize when focus is outside navigation', () => {
    const view = navigationView();
    view.outside.focus();
    view.resize(true);
    expect(view.toggle.hidden).toBe(false);
    expect(view.navigation.hidden).toBe(true);
    expect(view.focused()).toBe(view.outside);
  });

  test('returns to desktop and moves focus from the disappearing toggle to the current destination', () => {
    const view = navigationView({ compact: true });
    view.toggle.focus();
    view.resize(false);
    expect(view.toggle.hidden).toBe(true);
    expect(view.navigation.hidden).toBe(false);
    expect(view.toggle.getAttribute('aria-expanded')).toBe('false');
    expect(view.focused()).toBe(view.current);
    expect(view.press('Escape').prevented).toBe(false);
  });

  test('falls back to the first link on desktop when no top-level destination is current', () => {
    const view = navigationView({ compact: true, noCurrent: true });
    view.toggle.focus();
    view.resize(false);
    expect(view.focused()).toBe(view.overview);
  });

  test('keeps navigation usable through repeated compact and desktop transitions', () => {
    const view = navigationView();
    view.resize(true);
    view.click(view.toggle);
    expect(view.navigation.hidden).toBe(false);
    view.resize(false);
    expect(view.navigation.hidden).toBe(false);
    expect(view.toggle.hidden).toBe(true);
    view.resize(true);
    expect(view.navigation.hidden).toBe(true);
    view.click(view.toggle);
    expect(view.navigation.hidden).toBe(false);
  });

  for (const options of [{ noMatcher: true }, { noChangeEvents: true }, { noHeader: true }]) {
    test(`keeps native navigation available without enhancement when ${Object.keys(options)[0]}`, () => {
      const view = navigationView({ compact: true, ...options });
      expect(view.toggle.hidden).toBe(true);
      expect(view.navigation.hidden).toBe(false);
    });
  }
});
