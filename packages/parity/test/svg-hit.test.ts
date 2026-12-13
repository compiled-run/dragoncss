// analysis/interaction.ts svgHitFact: what Chrome 145 hits over an inline <svg> icon in a button. While the <svg> clips (the UA
// sheet's overflow: hidden), a point in its border box hits the <svg> or a shape in it and a point outside hits what is under it,
// so a state on the <svg> or around it needs no shape geometry. Painting past the box and pointer-events that differ inside it do.
import { describe, expect, it } from 'vitest';
import { CHROME_VERSION, launchChrome } from '../src/chrome.ts';

// The button's padding box spans (10,10)-(54,54); svg s sits at (20,20)-(44,44) with path p over (24,24)-(32,32) and path q
// from (40,40) past the box. svg v (overflow visible) sits at (100,10)-(124,34) with path w over (120,30)-(140,50).
const page = (svg: string, path: string): string =>
  `<!DOCTYPE html><html><body style="margin:0">
<button id="b" style="all:unset;display:block;position:absolute;left:10px;top:10px;padding:10px;background:#eee">
<svg id="s" style="display:block;${svg}" width="24" height="24" viewBox="0 0 24 24"><path id="p" style="${path}" d="M4 4h8v8H4z"/><path id="q" d="M20 20h10v10H20z" fill="red"/></svg>
</button>
<svg id="v" style="position:absolute;left:100px;top:10px;overflow:visible" width="24" height="24"><path id="w" d="M20 20h20v20H20z" fill="blue"/></svg>
</body></html>`;

describe('hit testing over an inline <svg> in Chrome 145', () => {
  it('hits a clipping <svg> or a shape in it inside its border box and nothing of it outside; a shape it does not clip is hit past the box', async () => {
    const browser = await launchChrome(1);
    try {
      expect(browser.version()).toBe(CHROME_VERSION);
      const p = await browser.newPage();
      const hits = async (svg: string, path: string): Promise<Record<string, string | null>> => {
        await p.setContent(page(svg, path));
        const at = (x: number, y: number) => p.evaluate(([x, y]) => document.elementFromPoint(x as number, y as number)?.id ?? null, [x, y]);
        return { empty: await at(42, 22), path: await at(28, 28), spillInside: await at(42, 42), spillOutside: await at(50, 50), padding: await at(15, 15), visibleSpill: await at(130, 40), visibleEmpty: await at(101, 11) };
      };
      expect(await hits('', '')).toEqual({ empty: 's', path: 'p', spillInside: 'q', spillOutside: 'b', padding: 'b', visibleSpill: 'w', visibleEmpty: 'v' });
      // pointer-events none on the <svg> and inherited inside: nothing of it is hit, so the button is, as Dragon's hit table has it.
      expect(await hits('pointer-events:none', '')).toMatchObject({ empty: 'b', path: 'b', spillInside: 'b' });
      // A shape that takes pointer-events back inside an <svg> with none is hit where the <svg>'s box is not: refused by name.
      expect(await hits('pointer-events:none', 'pointer-events:auto')).toMatchObject({ empty: 'b', path: 'p' });
      // A shape with none inside an <svg> with auto lets the point fall to the <svg>.
      expect(await hits('', 'pointer-events:none')).toMatchObject({ path: 's' });
      // A shape visible inside a hidden <svg> is hit where the <svg>'s box is not: refused by name. A hidden shape lets the point fall to the <svg>.
      expect(await hits('visibility:hidden', 'visibility:visible')).toMatchObject({ empty: 'b', path: 'p' });
      expect(await hits('', 'visibility:hidden')).toMatchObject({ path: 's' });
      // A rounded <svg> is hit inside its rounded border box only, as rt-hit.ts clips any box: its corner falls to the button.
      await p.setContent(page('border-radius:12px', ''));
      expect(await p.evaluate(() => [document.elementFromPoint(36, 36)?.id, document.elementFromPoint(21, 21)?.id])).toEqual(['s', 'b']);
    } finally {
      await browser.close();
    }
  }, 120_000);
});
