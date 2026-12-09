// interaction-focus-within (fixture-groups/interaction.ts) against live Chrome 145: :focus-within on an ancestor and a nested
// ancestor of two elements forced into :focus passes chrome-dual and linux-dragon-layout in both directions, its forced cases
// included (Chrome's forced :focus on a descendant makes the ancestors match :focus-within), and the engine equals Chrome at every
// DPR. Chrome is captured live and the support profiles are derived from the run, as the regen does, since the fixture is new.
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NO_ENGINE_FAULTS } from '@dragon/layout';
import { NO_FAULTS } from 'dragon';
import { CHROME_VERSION, launchChrome } from '../src/chrome.ts';
import { captureFixture } from '../src/capture.ts';
import { atDpr, DPRS, layoutCases, runDprCase, zoomGuard } from '../src/dpr.ts';
import { FIXTURES } from '../src/fixtures.ts';
import { compileFixture, forcedCases, liveAuthored, runFixture } from '../src/pipeline.ts';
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

const ID = 'interaction-focus-within';
const spec = FIXTURES.find((f) => f.id === ID);
if (spec === undefined) throw new Error(`no fixture ${ID}`);
const live = () => ({ authored: liveAuthored(browser), faults: NO_FAULTS, engineFaults: NO_ENGINE_FAULTS, profiles: 'derive' as const });

describe(':focus-within against live Chrome', () => {
  it('gives each element that can hold focus its own state, forcing :focus on it alone', () => {
    const forced = forcedCases(spec, (d) => compileFixture(spec, NO_FAULTS, 'derive', d).compiled).filter((c) => !c.id.endsWith('-rtl'));
    expect(forced.map((c) => c.forced)).toEqual(['card', 'first', 'row', 'deep', 'other'].map((address) => [{ address, pseudo: 'focus' }]));
  });

  it(`${ID} passes chrome-dual and linux-dragon-layout in ltr and rtl, its forced cases included`, async () => {
    const out = await runFixture(spec, browser, live());
    expect(out.reason).toBeNull();
    expect(out.cases.length).toBe(12);
    expect(out.cases.map((c) => [c.id, c.lanes['chrome-dual'], c.lanes['linux-dragon-layout']]).filter(([, a, b]) => a !== 'pass' || b !== 'pass')).toEqual([]);
  }, 300_000);
});

describe(`${ID} equals live Chrome at every DPR`, () => {
  const cases = layoutCases().filter((f) => f.spec.id === ID).flatMap((f) => f.cases);
  const compiled = { ltr: compileFixture(spec, NO_FAULTS, 'derive', 'ltr').compiled, rtl: compileFixture(spec, NO_FAULTS, 'derive', 'rtl').compiled };
  for (const dpr of DPRS) {
    it(`at DPR ${dpr}`, async () => {
      expect(cases.length).toBe(2);
      const b = await launchChrome(dpr);
      try {
        await zoomGuard(b, dpr);
        const failed: string[] = [];
        for (const c of cases) {
          const capture = await captureFixture(b, c.id, c.authoredHtml, atDpr(c.environment, dpr), [], c.authoredPrepare ?? undefined);
          const o = runDprCase(c, compiled[c.environment.direction], dpr, capture, NO_ENGINE_FAULTS);
          if (o.status === 'fail') failed.push(`${o.id}@${o.dpr}: ${o.reason}`);
        }
        expect(failed).toEqual([]);
      } finally {
        await b.close();
      }
    }, 300_000);
  }
});
