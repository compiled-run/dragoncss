// pseudo-hosts.ts accepts preflight's ::-webkit-search-decoration { -webkit-appearance: none } beside an <input type=search>: Chrome 145 draws no box for the part.
import { describe, expect, it } from 'vitest';
import { CHROME_VERSION, launchChrome } from '../src/chrome.ts';
import { DPRS } from '../src/dpr.ts';

const FIELDS = '<input type="search"><input id="v" type="search" value="abc"><input class="w" type="search" placeholder="Search"><input class="w r" type="search" value="abc">';
const page = (rule: string): string =>
  `<!DOCTYPE html><html><head><style>body { margin: 0; } input { font: 16px sans-serif; } .w { width: 200px; padding: 4px 8px; } .r { -webkit-appearance: none; } ${rule}</style></head><body>${FIELDS}</body></html>`;

describe('::-webkit-search-decoration { -webkit-appearance: none } in Chrome 145', () => {
  for (const dpr of [1, ...DPRS]) {
    it(`changes no pixel of a search input at DPR ${dpr}, unfocused and focused with a value`, async () => {
      const browser = await launchChrome(dpr);
      try {
        expect(browser.version()).toBe(CHROME_VERSION);
        const p = await browser.newPage();
        const shot = async (rule: string, focus: boolean): Promise<string> => {
          await p.setContent(page(rule));
          if (focus) await p.focus('#v');
          // A shot taken before the focus has painted caught the focus ring's outer edge unpainted in about 1 of 15 shots at DPR 2.625 and 3.
          await p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
          return (await p.screenshot()).toString('base64');
        };
        for (const focus of [false, true]) {
          const without = await shot('', focus);
          expect(await shot('::-webkit-search-decoration { -webkit-appearance: none; }', focus), `focus ${focus}`).toBe(without);
          // Chrome draws no box for the part here: even a sized, painted decoration changes nothing.
          expect(await shot('::-webkit-search-decoration { display: block; width: 10px; height: 10px; background: #ff0000; }', focus), `focus ${focus}`).toBe(without);
          // PLANTED: a rule on the field itself is seen by the same comparison.
          expect(await shot('input { padding-left: 3px; }', focus), `focus ${focus}`).not.toBe(without);
        }
      } finally {
        await browser.close();
      }
    }, 120_000);
  }
});
