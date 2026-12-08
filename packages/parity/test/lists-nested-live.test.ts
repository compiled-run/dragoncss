// lists-nested-markers (fixture-groups/list-items.ts) against live Chrome 145: html.css's nested-list rules with the markers drawn, a
// ul two lists deep with square markers and a dl inside a dl with no block margins, pass chrome-dual and linux-dragon-layout in both
// directions, and the engine equals Chrome at every DPR. Chrome is captured live and the support profiles are derived from the run,
// as the regen does, since the fixture is new: the committed captures and profiles come with its first regen.
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NO_ENGINE_FAULTS } from '@dragon/layout';
import { NO_FAULTS } from 'dragon';
import { CHROME_VERSION, launchChrome } from '../src/chrome.ts';
import { captureFixture } from '../src/capture.ts';
import { atDpr, DPRS, layoutCases, runDprCase, zoomGuard } from '../src/dpr.ts';
import { FIXTURES } from '../src/fixtures.ts';
import { compileFixture, liveAuthored, runFixture } from '../src/pipeline.ts';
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

const specOf = (id: string) => {
  const f = FIXTURES.find((x) => x.id === id);
  if (f === undefined) throw new Error(`no fixture ${id}`);
  return f;
};
// lists-nested and ua-nested-list have committed captures since batch 76; the regen's lanes compare them.
const IDS = ['lists-nested-markers'];
const live = () => ({ authored: liveAuthored(browser), faults: NO_FAULTS, engineFaults: NO_ENGINE_FAULTS, profiles: 'derive' as const });

describe('lists inside lists against live Chrome', () => {
  for (const id of IDS) {
    it(`${id} passes chrome-dual and linux-dragon-layout in ltr and rtl`, async () => {
      const out = await runFixture(specOf(id), browser, live());
      expect(out.reason).toBeNull();
      expect(out.cases.map((c) => [c.direction, c.lanes['chrome-dual'], c.lanes['linux-dragon-layout']])).toEqual([['ltr', 'pass', 'pass'], ['rtl', 'pass', 'pass']]);
    }, 300_000);
  }
});

describe('lists inside lists equal live Chrome at every DPR', () => {
  const cases = layoutCases().filter((f) => IDS.includes(f.spec.id)).flatMap((f) => f.cases);
  const compiled = new Map(IDS.flatMap((id) => (['ltr', 'rtl'] as const).map((d) => [`${id}|${d}`, compileFixture(specOf(id), NO_FAULTS, 'derive', d).compiled] as const)));
  for (const dpr of DPRS) {
    it(`at DPR ${dpr}`, async () => {
      expect(cases.length).toBe(IDS.length * 2);
      const b = await launchChrome(dpr);
      try {
        await zoomGuard(b, dpr);
        const failed: string[] = [];
        for (const c of cases) {
          const capture = await captureFixture(b, c.id, c.authoredHtml, atDpr(c.environment, dpr), [], c.authoredPrepare ?? undefined);
          expect(capture.devicePixelRatio).toBe(dpr);
          const spec = IDS.find((id) => c.id.startsWith(id)) as string;
          const o = runDprCase(c, compiled.get(`${spec}|${c.environment.direction}`) as Parameters<typeof runDprCase>[1], dpr, capture, NO_ENGINE_FAULTS);
          if (o.status === 'fail') failed.push(`${o.id}@${o.dpr}: ${o.reason}`);
        }
        expect(failed).toEqual([]);
      } finally {
        await b.close();
      }
    }, 300_000);
  }
});
