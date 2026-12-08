// css/chrome-dropped.ts against Chrome 145: each property Dragon drops is one Chrome does not know. CSS.supports is false for the
// values Tailwind writes, a style declaration keeps nothing, and an element with the declaration has the same box and the same
// computed value for every standard property as one without it.
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME_DROPPED_PROPERTIES } from '../../dragon/src/css/chrome-dropped.ts';
import { CHROME_VERSION, launchChrome } from '../src/chrome.ts';
import { hostPlatform, requireReferencePlatform } from '../src/platform.ts';

/** Each dropped property with the values Tailwind 4.3.3 writes for it (preflight, utilities, @supports probes). */
const WRITTEN: Readonly<Record<string, readonly string[]>> = {
  '-webkit-hyphens': ['none', 'manual', 'auto'],
  '-webkit-text-decoration': ['underline dotted', 'inherit'],
  '-webkit-backdrop-filter': ['blur(4px)', 'blur(8px) saturate(1.5)'],
  '-moz-osx-font-smoothing': ['grayscale', 'auto'],
  '-moz-orient': ['inline'],
};

let browser: Browser;

beforeAll(async () => {
  requireReferencePlatform(hostPlatform());
  browser = await launchChrome();
  expect(browser.version()).toBe(CHROME_VERSION);
});

afterAll(async () => {
  await browser.close();
});

describe('properties Chrome 145 does not know', () => {
  it('every dropped property has the values Tailwind writes listed here', () => {
    expect([...CHROME_DROPPED_PROPERTIES].sort()).toEqual(Object.keys(WRITTEN).sort());
  });

  it('CSS.supports is false, a style keeps nothing, and the element is the same as without it', async () => {
    const page = await browser.newPage();
    await page.setContent('<!DOCTYPE html><html><body style="margin: 0"><div id="with">text</div><div id="without">text</div></body></html>');
    const results = await page.evaluate((written) => {
      const snapshot = (el: Element): string => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return JSON.stringify([r.width, r.height, Array.from(cs).filter((p) => !p.startsWith('--')).map((p) => [p, cs.getPropertyValue(p)])]);
      };
      const out: [string, string, boolean, string, boolean][] = [];
      const withEl = document.getElementById('with') as HTMLElement;
      const without = document.getElementById('without') as HTMLElement;
      for (const [property, values] of Object.entries(written)) {
        for (const value of values) {
          withEl.setAttribute('style', `${property}: ${value}`);
          out.push([property, value, CSS.supports(property, value), withEl.style.cssText, snapshot(withEl) === snapshot(without)]);
        }
      }
      return out;
    }, WRITTEN);
    await page.close();
    for (const [property, value, supported, kept, same] of results) {
      expect({ property, value, supported, kept, same }).toEqual({ property, value, supported: false, kept: '', same: true });
    }
  });
});
