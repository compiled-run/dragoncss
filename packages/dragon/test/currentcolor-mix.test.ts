// css-color-5 §2: a colour function holding currentcolor resolves on each element against its color (its parent's in color itself),
// as Chrome 145 computes it (values probed with getComputedStyle; Tailwind's preflight ::placeholder rule is the first case).
import { describe, expect, it } from 'vitest';
import type { LinkedElement } from '../src/analysis/link.ts';
import type { ResolvedElement } from '../src/analysis/resolve.ts';
import { resolveTree, valueToString } from '../src/analysis/resolve.ts';
import type { Longhand } from '../src/css/properties.ts';
import { parseStylesheet } from '../src/css/stylesheet.ts';
import { NO_FAULTS } from '../src/faults.ts';
import type { Diagnostic } from '../src/types.ts';
import { referenceDataset } from '../src/ua/datasets.ts';

const SRC = { uri: 's.css', revision: 'r', hash: 'h' };
const origin = { kind: 'unlocated', reason: 'test' } as const;
const el = (id: string, classes: string[], children: LinkedElement[] = [], tag = 'div'): LinkedElement => ({
  kind: 'element', address: id, instance: 'doc', owner: 'App', tag, classes: classes.map((name) => ({ owner: 'o', sheet: 'sheet', name })), attributes: new Map(), children,
  node: { kind: 'element', id, tag, classes: [], attributes: [], children: [], origin },
});

function resolve(css: string, tree: LinkedElement[]): (id: string, p: Longhand) => string {
  const diagnostics: Diagnostic[] = [];
  const rules = parseStylesheet(css, { source: SRC, start: 0, end: css.length }, { id: 'sheet', owner: 'o', scope: 'document' }, 0, diagnostics);
  expect(diagnostics.map((d) => d.message)).toEqual([]);
  const root = resolveTree(el('html', [], [el('body', [], tree, 'body')], 'html'), rules, NO_FAULTS, { direction: 'ltr', rootFont: 'ahem', ua: referenceDataset() });
  const find = (e: ResolvedElement, id: string): ResolvedElement | null => {
    if (e.element.address === id) return e;
    for (const c of e.children) if (c.kind === 'element') {
      const hit = find(c, id);
      if (hit !== null) return hit;
    }
    return null;
  };
  return (id, p) => valueToString(((find(root, id) as ResolvedElement).props.get(p) as { value: Parameters<typeof valueToString>[0] }).value);
}

describe('currentcolor inside a colour function, resolved on each element', () => {
  const css = '.p { color: #336699; } .u { color: color-mix(in oklab, currentcolor 50%, transparent); border-top: 2px solid color-mix(in srgb, currentcolor 50%, white); background-color: color-mix(in srgb, currentcolor 25%, black); }';
  const get = resolve(css, [el('p', ['p'], [el('u', ['u'])])]);

  it("in color it is the parent's color", () => {
    expect(get('u', 'color')).toBe('oklab(0.499305 -0.0330228 -0.0929556 / 0.5)');
  });

  it("elsewhere it is the element's own color, a border colour before color in the cascade order included", () => {
    expect(get('u', 'border-top-color')).toBe('color(srgb 0.733333 0.8 0.866667 / 0.75)');
    expect(get('u', 'background-color')).toBe('color(srgb 0.0285714 0.0571429 0.0857143 / 0.875)');
  });

  it('a relative colour from currentcolor and a two-colour mix resolve the same way', () => {
    const at = resolve('.p { color: #336699; } .r { color: rgb(from currentcolor r g b); } .m { color: color-mix(in srgb, currentcolor, blue); }', [el('p', ['p'], [el('r', ['r']), el('m', ['m'])])]);
    expect([at('r', 'color'), at('m', 'color')]).toEqual(['color(srgb 0.2 0.4 0.6)', 'color(srgb 0.1 0.2 0.8)']);
  });
});

describe('currentcolor inside a colour function, inherited', () => {
  const css = '.p { color: #336699; caret-color: color-mix(in srgb, currentcolor 50%, white); } .c { color: red; } .i { color: red; caret-color: inherit; }';
  const get = resolve(css, [el('p', ['p'], [el('c', ['c']), el('i', ['i'])])]);

  it('an inheriting element resolves it against its own color', () => {
    expect([get('p', 'caret-color'), get('c', 'caret-color')]).toEqual(['color(srgb 0.6 0.7 0.8)', 'color(srgb 1 0.5 0.5)']);
  });

  it('so does the inherit keyword', () => {
    expect(get('i', 'caret-color')).toBe('color(srgb 1 0.5 0.5)');
  });

  it('a shorthand gives the source to its colour only: a width inherits computed', () => {
    const at = resolve('.q { color: #336699; font-size: 10px; -webkit-text-stroke: 0.1em color-mix(in srgb, currentcolor 50%, white); } .c { color: red; font-size: 40px; }', [el('q', ['q'], [el('c', ['c'])])]);
    expect(['q', 'c'].flatMap((id) => [at(id, '-webkit-text-stroke-width'), at(id, '-webkit-text-stroke-color')])).toEqual(['1px', 'color(srgb 0.6 0.7 0.8)', '1px', 'color(srgb 1 0.5 0.5)']);
  });

  it("a link's own UA colour is the color it reads", () => {
    const link: LinkedElement = { ...el('l', ['l'], [], 'a'), attributes: new Map([['href', '#']]) };
    const at = resolve('.q { color: #336699; } .l { border-bottom: 1px solid color-mix(in srgb, currentcolor 50%, transparent); }', [el('q', ['q'], [link])]);
    expect([at('l', 'color'), at('l', 'border-bottom-color')]).toEqual(['rgb(0, 0, 238)', 'color(srgb 0 0 0.933333 / 0.5)']);
  });
});
