// controls.ts devolvableAppearance reads appearance: button on a button as auto (css-ui-4 §7.2 compat-auto: it behaves as auto), as
// Tailwind's preflight writes it: Chrome 145 draws the same pixels for either, devolved to CSS boxes or painted by the theme.
import { describe, expect, it } from 'vitest';
import { CHROME_VERSION, launchChrome } from '../src/chrome.ts';
import { DPRS } from '../src/dpr.ts';

const BUTTONS = '<button>Send</button><input type="submit" value="Go"><input type="button" value="Open"><input type="reset" value="Clear">';
const page = (appearance: string, styled: boolean): string =>
  `<!DOCTYPE html><html><head><style>body { margin: 0; } button, input { font: 16px sans-serif; margin: 4px; display: block; appearance: ${appearance}; }` +
  (styled ? ' button, input { background-color: transparent; border: 0 solid; padding: 4px 8px; color: #123; }' : '') +
  '</style></head><body>' + BUTTONS + '</body></html>';

describe('appearance: button on a button, in Chrome 145', () => {
  for (const dpr of [1, ...DPRS]) {
    it(`draws what appearance: auto draws at DPR ${dpr}, with preflight's author background and border and without`, async () => {
      const browser = await launchChrome(dpr);
      try {
        expect(browser.version()).toBe(CHROME_VERSION);
        const p = await browser.newPage();
        const shot = async (appearance: string, styled: boolean): Promise<string> => {
          await p.setContent(page(appearance, styled));
          return (await p.screenshot()).toString('base64');
        };
        for (const styled of [true, false]) expect(await shot('button', styled), `styled ${styled}`).toBe(await shot('auto', styled));
        // PLANTED: appearance: none on an unstyled button draws CSS boxes, not the theme, and the comparison sees it.
        expect(await shot('none', false)).not.toBe(await shot('auto', false));
      } finally {
        await browser.close();
      }
    }, 120_000);
  }
});
