// outline-color takes every <color> Chrome 145 computes, color-mix() and oklch() included (COL4), directly and through var():
// Tailwind's focus ring, outline-color: color-mix(in oklab, var(--ring) 50%, transparent). Values from getComputedStyle in Chrome 145.
import { describe, expect, it } from 'vitest';
import { substituteDeclaration } from '../src/analysis/variables.ts';
import { parseStylesheet } from '../src/css/stylesheet.ts';
import type { Diagnostic } from '../src/types.ts';

const SRC = { uri: 's.css', revision: 'r', hash: 'h' };

function outline(css: string, customs: ReadonlyMap<string, string> = new Map()): (string | undefined)[] {
  const diagnostics: Diagnostic[] = [];
  const rules = parseStylesheet(css, { source: SRC, start: 0, end: css.length }, { id: 'sheet', owner: 'o', scope: 'document' }, 0, diagnostics);
  expect(diagnostics.map((d) => d.message)).toEqual([]);
  const d = rules[0]?.declarations[0];
  if (d === undefined) throw new Error('no declaration');
  const longhands = d.pending === undefined ? d.longhands : substituteDeclaration(d, customs).declaration.longhands;
  return longhands.filter((l) => l.property === 'outline-color').map((l) => (l.value.kind === 'color' ? l.value.css : l.value.kind));
}

describe('outline-color in the COL4 colour model', () => {
  it('computes color-mix() and oklch() as Chrome does', () => {
    expect(outline('.a { outline-color: oklch(62.3% 0.214 259.815); }')).toEqual(['oklch(0.623 0.214 259.815)']);
    expect(outline('.a { outline: 3px solid color-mix(in oklab, #336699 50%, transparent); }')).toEqual(['oklab(0.499305 -0.0330228 -0.0929556 / 0.5)']);
    expect(outline('.a { outline: 2px solid color-mix(in srgb, #336699 40%, white); }')).toEqual(['color(srgb 0.68 0.76 0.84)']);
  });

  it("computes Tailwind's focus ring through var()", () => {
    expect(outline('.a { outline: 2px solid color-mix(in oklab, var(--ring) 50%, transparent); }', new Map([['--ring', 'oklch(70.8% 0 0)']]))).toEqual(['oklab(0.708 0 0 / 0.5)']);
  });

  it('still refuses auto and invert, which Chrome 145 drops', () => {
    for (const v of ['auto', 'invert']) {
      const diagnostics: Diagnostic[] = [];
      const css = `.a { outline-color: ${v}; }`;
      parseStylesheet(css, { source: SRC, start: 0, end: css.length }, { id: 'sheet', owner: 'o', scope: 'document' }, 0, diagnostics);
      expect(diagnostics.length, v).toBeGreaterThan(0);
    }
  });
});
