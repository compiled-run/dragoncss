// computed-checks.ts OPTION_UNDRAWN accepts an option's margin, padding, border and outline (Tailwind's preflight sets them on every element):
// Chrome 145 draws only the option's label in a closed select, sized from the label's font, so they change no pixel.
import { describe, expect, it } from 'vitest';
import { CHROME_VERSION, launchChrome } from '../src/chrome.ts';
import { DPRS } from '../src/dpr.ts';

const SELECTS =
  '<select><option>One</option><option>A longer second option</option></select>' +
  '<select class="n"><option>Two</option><option selected>Short</option></select>' +
  '<select class="n w"><option>Three</option></select>';
const page = (rule: string): string =>
  `<!DOCTYPE html><html><head><style>body { margin: 0; } select { font: 16px sans-serif; display: block; margin: 4px; } .n { appearance: none; border: 1px solid #000; padding: 2px 6px; } .w { width: 200px; } ${rule}</style></head><body>${SELECTS}</body></html>`;

describe('margin, padding, border and outline on <option> in a closed select, in Chrome 145', () => {
  for (const dpr of [1, ...DPRS]) {
    it(`change no pixel at DPR ${dpr}, with appearance auto and none`, async () => {
      const browser = await launchChrome(dpr);
      try {
        expect(browser.version()).toBe(CHROME_VERSION);
        const p = await browser.newPage();
        const shot = async (rule: string): Promise<string> => {
          await p.setContent(page(rule));
          return (await p.screenshot()).toString('base64');
        };
        const without = await shot('');
        // Tailwind's preflight rule on every element.
        expect(await shot('option { margin: 0; padding: 0; border: 0 solid; }')).toBe(without);
        // Large, painted boxes change nothing either: the closed select reads none of them.
        expect(await shot('option { margin: 10px 20px; padding: 12px 30px; border: 4px solid #ff0000; }')).toBe(without);
        // Preflight's outline colour on every element, and a painted outline past the option's box.
        expect(await shot('option { outline-color: color-mix(in oklab, oklch(0.488 0.217 264) 50%, transparent); }')).toBe(without);
        expect(await shot('option { outline: 4px solid #ff0000; outline-offset: 2px; }')).toBe(without);
        // PLANTED: a rule on the select itself is seen by the same comparison.
        expect(await shot('select { padding-left: 3px; }')).not.toBe(without);
      } finally {
        await browser.close();
      }
    }, 120_000);
  }
});
