// CASC: @supports decisions against Chrome 145 itself. Every condition Dragon decides (css/at-rules/supports.ts) must equal
// CSS.supports in the pinned Chrome, and the legacy values Chrome keeps but the grammar lacks must stay undecided (refused).
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LONGHANDS } from 'dragon';
import { evaluateSupports, parseSupportsCondition } from '../../dragon/src/css/at-rules/supports.ts';
import { grammarKeywords } from '../../dragon/src/css/stylesheet.ts';
import { CHROME_VERSION, launchChrome } from '../src/chrome.ts';
import { hostPlatform, requireReferencePlatform } from '../src/platform.ts';

let browser: Browser;

beforeAll(async () => {
  requireReferencePlatform(hostPlatform());
  browser = await launchChrome();
  expect(browser.version()).toBe(CHROME_VERSION);
});

afterAll(async () => {
  await browser.close();
});

/** Conditions Dragon decides: proven kept and dropped values, grammar-only invalid forms, operators, custom properties and var(). */
const DECIDED = [
  '(display: flex)', '(display: block)', '(display: none)', '(display: grid flex)', '(width: 10px)', '(width: 50%)', '(height: auto)',
  '(position: relative)', '(overflow: hidden)', '(text-align: center)', '(width: 1px 2px)', '(color: 12px)', '(margin-left: auto auto)',
  '(overflow: hidden hidden hidden)', '(color: red !important)', '(--x: 1)', '(--x:)', '(width: var(--w))', '(grid-template-columns: 1fr)',
  '(aspect-ratio: 16 / 9)', '(inset: 1px)', '(margin-inline-start: 4px)', '(DISPLAY: Flex)', '((display: block))', '(not (display: block))',
  'not (color: 12px)', '(display: flex) and (width: 10px)', '(display: flex) and (color: 12px)', '(width: 1px 2px) or (margin-left: 3px)',
  '(margin-left: auto auto) or (color: 12px)', '(grid-template-columns: 1fr) and (not (width: 1px 2px))',
  // Tailwind 4.3.3's preflight, as it writes them; the first is settled by its decided operand.
  '(not (-webkit-appearance: -apple-pay-button)) or (contain-intrinsic-size: 1px)',
  '((-webkit-hyphens: none) and (not (margin-trim: inline))) or ((-moz-orient: inline) and (not (color:rgb(from red r g b))))',
  '(color: color-mix(in lab, red, red))',
  // Tailwind 4.3.3's guard for its oklab gradient positions, and the other interpolation methods a gradient parses.
  '(background-image: linear-gradient(in lab, red, red))', '(background-image: linear-gradient(to right in oklab, red, red))',
  '(background-image: linear-gradient(in oklch longer hue, red, red))', '(background-image: radial-gradient(circle in srgb, red, red))',
  '(background-image: linear-gradient(45deg in xyz-d50, red, red))', '(background-image: linear-gradient(in hsl decreasing hue, red, red))',
  '(background-image: linear-gradient(in display-p3-linear, red, red))',
  // A decided operand settles an "and" (false) or an "or" (true) whatever an undecided one is.
  '(width: 1px 2px) and (foo: bar)', '(display: flex) or (foo: bar)', '(-webkit-appearance: -apple-pay-button) and (width: 1px 2px)',
  // A property Chrome 145 does not know (css/chrome-dropped.ts) is not supported.
  '(-webkit-hyphens: none)', 'not (-webkit-hyphens: auto)',
];

/** Gradient interpolation forms Chrome 145 rejects: Dragon must never decide one true. */
const REJECTED_GRADIENTS = ['in srgb longer hue', 'in oklch longer', 'in rec2100-linear', 'in foo'].map((m) => `(background-image: linear-gradient(${m}, red, blue))`).concat(['(background-image: linear-gradient(red in lab, blue))', '(background-image: radial-gradient(circle in oklab at center, red, blue))']);

/** Legacy values the grammar rejects; Chrome 145 keeps most of them, so Dragon must not decide any. */
const LEGACY = ['overflow: overlay', 'height: -webkit-fill-available', 'width: -webkit-fit-content', 'width: -webkit-min-content', 'text-align: -webkit-center', 'text-align: -webkit-left', 'color: -webkit-link', 'position: -webkit-sticky'];

/** Grammar-valid values Chrome 145 has not shipped (CSS.supports false). */
const UNSHIPPED = ['text-align: match-parent', 'text-align: justify-all'];

const decide = (c: string): boolean | 'undecided' => {
  const p = parseSupportsCondition(c);
  if (typeof p === 'string') return 'undecided';
  const v = evaluateSupports(p);
  return typeof v === 'string' ? 'undecided' : v;
};

describe('@supports against Chrome 145', () => {
  it('a gradient interpolation form Chrome rejects is never decided true', async () => {
    const page = await browser.newPage();
    const chrome = await page.evaluate((cs) => cs.map((c) => CSS.supports(c)), REJECTED_GRADIENTS);
    await page.close();
    expect(chrome).toEqual(REJECTED_GRADIENTS.map(() => false));
    expect(REJECTED_GRADIENTS.filter((c) => decide(c) === true)).toEqual([]);
  });

  it('every condition Dragon decides equals CSS.supports in the pinned Chrome', async () => {
    const page = await browser.newPage();
    const chrome = await page.evaluate((cs) => cs.map((c) => CSS.supports(c)), DECIDED);
    await page.close();
    const dragon = DECIDED.map(decide);
    expect(dragon.filter((d) => d === 'undecided')).toEqual([]);
    expect(Object.fromEntries(DECIDED.map((c, i) => [c, dragon[i]]))).toEqual(Object.fromEntries(DECIDED.map((c, i) => [c, chrome[i]])));
    // Both outcomes are exercised.
    expect(chrome).toContain(true);
    expect(chrome).toContain(false);
  });

  it('grammar-valid values Chrome 145 has not shipped stay undecided, and Chrome rejects them', async () => {
    const page = await browser.newPage();
    const chrome = await page.evaluate((ds) => ds.map((d) => CSS.supports(`(${d})`)), UNSHIPPED);
    await page.close();
    for (const d of UNSHIPPED) expect(decide(`(${d})`), d).toBe('undecided');
    expect(chrome).toEqual(UNSHIPPED.map(() => false));
  });

  it('a value whose grammar names an undefined type (calc-size) is undecided, and Chrome keeps it', async () => {
    const page = await browser.newPage();
    const chrome = await page.evaluate(() => CSS.supports('(width: calc-size(auto, size))'));
    await page.close();
    expect(decide('(width: calc-size(auto, size))')).toBe('undecided');
    expect(chrome).toBe(true);
  });

  it('every grammar keyword of every longhand that Dragon decides, decides as Chrome does', async () => {
    const conds = LONGHANDS.flatMap((p) => [...(grammarKeywords(p) ?? [])].map((k) => `(${p}: ${k})`));
    const decided = conds.map((c) => [c, decide(c)] as const).filter(([, d]) => d !== 'undecided');
    const page = await browser.newPage();
    const chrome = await page.evaluate((cs) => cs.map((c) => CSS.supports(c)), decided.map(([c]) => c));
    await page.close();
    expect(Object.fromEntries(decided)).toEqual(Object.fromEntries(decided.map(([c], i) => [c, chrome[i]])));
    expect(decided.length).toBeGreaterThan(50);
  });

  it('the legacy values stay undecided, and Chrome keeps at least one of them (so deciding them false would be wrong)', async () => {
    const page = await browser.newPage();
    const chrome = await page.evaluate((ds) => ds.map((d) => CSS.supports(`(${d})`)), LEGACY);
    await page.close();
    for (const d of LEGACY) expect(decide(`(${d})`), d).toBe('undecided');
    expect(chrome.filter((k) => k).length).toBeGreaterThan(0);
  });
});
