import { expect, test } from '@playwright/test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { join } from 'node:path';

const docs = join(process.cwd(), 'docs');
const html = readFileSync(join(docs, 'index.html'), 'utf8');
const script = readFileSync(join(docs, 'assets/js/portfolio-demonstration.js'), 'utf8');

test.describe('Portfolio demonstration', () => {
  test('places the responsive poster and accessible transcript above self-service execution', () => {
    const section = html.match(/<section class="portfolio-demonstration"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(section).toContain('aria-labelledby="demonstration-heading"');
    expect(section).toContain('Portfolio demonstration');
    expect(html.indexOf(section)).toBeLessThan(html.indexOf('class="self-service-feature"'));
    expect(section).toContain('poster="assets/video/portfolio-demonstration-poster.webp"');
    expect(section).toContain('id="demonstration-transcript"');
    expect(section).toContain('aria-details="demonstration-transcript"');
    expect(section).toContain('Video transcript');
    expect(section).toContain('id="portfolio-demonstration-play"');
    expect(section).toContain('aria-label="Play portfolio demonstration (2 minutes 25 seconds)"');
    expect(section).toContain('href="assets/video/portfolio-demonstration.mp4"');
    expect(section).not.toContain('sculpture.svg');
    expect(existsSync(join(docs, 'assets/video/portfolio-demonstration-poster.webp'))).toBe(true);
    expect(statSync(join(docs, 'assets/video/portfolio-demonstration-poster.webp')).size).toBeLessThan(100_000);
    expect(existsSync(join(docs, 'assets/video/portfolio-demonstration.mp4'))).toBe(true);
  });

  test('does not assign a media source or enable autoplay on initial render', () => {
    const video = html.match(/<video\b[\s\S]*?<\/video>/)?.[0] ?? '';
    expect(video).toContain('preload="none"');
    expect(video).toContain('playsinline');
    expect(video).not.toMatch(/\b(?:src|autoplay|loop)\s*(?:=|[\s>])/i);
    expect(video).not.toContain('<source');
    expect(html).toContain('<script src="assets/js/portfolio-demonstration.js" defer></script>');
  });
});

interface Click {
  button: number;
  defaultPrevented: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  preventDefault(): void;
}

function harness({ rejectPlayback = false, missingVideo = false } = {}) {
  let click: ((event: Click) => void) | undefined;
  const actions: string[] = [];
  const video = {
    controls: false,
    src: '',
    removeAttribute(name: string) { actions.push(`remove:${name}`); },
    focus() { actions.push('focus'); },
    play() {
      actions.push('play');
      return rejectPlayback ? Promise.reject(new Error('Playback blocked')) : Promise.resolve();
    },
  };
  const link = {
    hidden: false,
    href: 'https://example.test/assets/video/portfolio-demonstration.mp4',
    addEventListener(type: string, handler: (event: Click) => void) {
      expect(type).toBe('click');
      click = handler;
    },
  };
  const document = {
    getElementById(id: string) {
      if (id === 'portfolio-demonstration-video') return missingVideo ? null : video;
      if (id === 'portfolio-demonstration-play') return link;
      return null;
    },
  };
  runInNewContext(script, { document });
  function dispatch(overrides: Partial<Click> = {}) {
    const event: Click = {
      button: 0, defaultPrevented: false, ctrlKey: false,
      metaKey: false, altKey: false, shiftKey: false,
      preventDefault() { this.defaultPrevented = true; },
      ...overrides,
    };
    click?.(event);
    return event;
  }
  return { video, link, actions, dispatch };
}

test.describe('Portfolio demonstration activation', () => {
  test('waits for explicit activation before assigning the source and reveals native controls', () => {
    const { video, link, actions, dispatch } = harness();
    expect(video.src).toBe('');
    expect(video.controls).toBe(false);
    expect(link.hidden).toBe(false);
    expect(actions).toEqual([]);
    const event = dispatch();
    expect(event.defaultPrevented).toBe(true);
    expect(video.src).toBe(link.href);
    expect(video.controls).toBe(true);
    expect(link.hidden).toBe(true);
    expect(actions).toEqual(['remove:tabindex', 'focus', 'play']);
    dispatch();
    expect(actions).toHaveLength(3);
  });

  test('preserves native navigation for modified clicks', () => {
    for (const modifiers of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      const { dispatch, video, link, actions } = harness();
      expect(dispatch(modifiers).defaultPrevented).toBe(false);
      expect(video.src).toBe('');
      expect(link.hidden).toBe(false);
      expect(actions).toEqual([]);
    }
  });

  test('leaves native controls available if playback is rejected', async () => {
    const { dispatch, video, link, actions } = harness({ rejectPlayback: true });
    dispatch();
    await Promise.resolve();
    expect(video.controls).toBe(true);
    expect(link.hidden).toBe(true);
    expect(actions).toContain('play');
  });

  test('does not break the direct MP4 link when enhancement cannot initialise', () => {
    const { dispatch, actions, link } = harness({ missingVideo: true });
    expect(dispatch().defaultPrevented).toBe(false);
    expect(actions).toEqual([]);
    expect(link.hidden).toBe(false);
  });
});
