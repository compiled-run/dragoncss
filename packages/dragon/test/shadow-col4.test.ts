// box-shadow colours in the COL4 colour model (color-mix(), oklch(), lab()), as Chrome 145 computes them (getComputedStyle), with
// each colour also kept exactly (nine digits) for the web output and for the paint, which reads the list back.
import { describe, expect, it } from 'vitest';
import type { LinkedElement } from '../src/analysis/link.ts';
import type { ResolvedElement } from '../src/analysis/resolve.ts';
import { resolveTree } from '../src/analysis/resolve.ts';
import type { CssValue } from '../src/css/values.ts';
import { shadowsOf } from '../src/css/properties/shadow.ts';
import { parseStylesheet } from '../src/css/stylesheet.ts';
import { NO_FAULTS } from '../src/faults.ts';
import type { Diagnostic } from '../src/types.ts';
import { referenceDataset } from '../src/ua/datasets.ts';

const SRC = { uri: 's.css', revision: 'r', hash: 'h' };
const origin = { kind: 'unlocated', reason: 'test' } as const;
const el = (id: string, classes: string[], children: LinkedElement[] = []): LinkedElement => ({
  kind: 'element', address: id, instance: 'doc', owner: 'App', tag: 'div', classes: classes.map((name) => ({ owner: 'o', sheet: 'sheet', name })), attributes: new Map(), children,
  node: { kind: 'element', id, tag: 'div', classes: [], attributes: [], children: [], origin },
});

function declared(css: string): CssValue {
  const diagnostics: Diagnostic[] = [];
  const rules = parseStylesheet(css, { source: SRC, start: 0, end: css.length }, { id: 'sheet', owner: 'o', scope: 'document' }, 0, diagnostics);
  expect(diagnostics.map((d) => d.message)).toEqual([]);
  return rules[0]?.declarations[0]?.longhands[0]?.value as CssValue;
}

describe('box-shadow colours in the COL4 colour model', () => {
  it('computes color-mix(), oklch() and lab() shadows as Chrome does, and leaves a legacy list as it was', () => {
    const text = (v: CssValue): string => (v.kind === 'other' ? v.text : v.kind);
    expect(text(declared('.a { box-shadow: 0 0 0 2px color-mix(in oklab, oklch(70.8% 0 0) 50%, transparent); }'))).toBe('oklab(0.708 0 0 / 0.5) 0px 0px 0px 2px');
    expect(text(declared('.a { box-shadow: 0 0 0 3px oklch(62.3% 0.214 259.815); }'))).toBe('oklch(0.623 0.214 259.815) 0px 0px 0px 3px');
    expect(text(declared('.a { box-shadow: inset 0 2px 4px lab(50% 40 -20); }'))).toBe('lab(50 40 -20) 0px 2px 4px 0px inset');
    const legacy = declared('.a { box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1); }');
    expect(text(legacy)).toBe('rgba(0, 0, 0, 0.1) 0px 1px 3px 0px, rgba(0, 0, 0, 0.1) 0px 1px 2px -1px');
    expect(legacy.kind === 'other' ? legacy.web : 'not a list').toBeUndefined();
  });

  it('keeps each COL4 colour exactly, so the list reads back to the bytes Chrome paints', () => {
    const v = declared('.a { box-shadow: 0 0 0 3px oklch(62.3% 0.214 259.815); }');
    expect(v.kind === 'other' ? v.web : '').toBe('oklch(0.623000026 0.214000002 259.815002) 0px 0px 0px 3px');
    expect(shadowsOf(v)?.[0]).toMatchObject({ color: { r: 43, g: 127, b: 255, alpha: 255 }, css: 'oklch(0.623 0.214 259.815)', wide: true });
  });

  it('marks a colour outside sRGB wide (Skia blits it through its raster pipeline) and one inside not', () => {
    expect(shadowsOf(declared('.a { box-shadow: 0 0 0 2px oklch(79.5% 0.184 86.047); }'))?.[0]?.wide).toBe(true);
    for (const c of ['oklch(20% 0.05 260 / 0.6)', 'lab(50% 40 -20)', 'color-mix(in oklab, oklch(70.8% 0 0) 50%, transparent)', 'rgb(0 0 0 / 0.1)']) {
      expect(shadowsOf(declared(`.a { box-shadow: 0 0 0 2px ${c}; }`))?.[0]?.wide, c).toBeUndefined();
    }
  });

  it('resolves currentcolor against an oklch() color with its own text', () => {
    const css = '.d { color: oklch(62.3% 0.214 259.815); box-shadow: 0 1px 2px currentcolor; }';
    const diagnostics: Diagnostic[] = [];
    const rules = parseStylesheet(css, { source: SRC, start: 0, end: css.length }, { id: 'sheet', owner: 'o', scope: 'document' }, 0, diagnostics);
    const root = resolveTree(el('html', [], [el('d', ['d'])]), rules, NO_FAULTS, { direction: 'ltr', rootFont: 'ahem', ua: referenceDataset() });
    const d = root.children.find((c) => c.kind === 'element' && c.element.address === 'd') as ResolvedElement;
    const v = (d.props.get('box-shadow') as { value: CssValue }).value;
    expect(v.kind === 'other' ? v.text : v.kind).toBe('oklch(0.623 0.214 259.815) 0px 1px 2px 0px');
    expect(shadowsOf(v)?.[0]?.wide).toBe(true);
  });
});
