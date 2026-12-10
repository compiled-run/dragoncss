// PNT1 box-shadow (css-backgrounds-3 §7.1): parsing with Chrome 145's rules beyond the grammar, computed values (lengths to px,
// currentcolor to the element's color, Chrome's serialization order), the refusals, the lowering to one write with typed facts,
// the emitted writer lines and the expected applied shadows.
import { describe, expect, it } from 'vitest';
import type { Diagnostic } from '../src/index.ts';
import { createProjectWith, NO_FAULTS, nativePrograms } from '../src/internal.ts';
import type { Declaration } from '../src/css/stylesheet.ts';
import { parseStylesheet } from '../src/css/stylesheet.ts';
import { SHADOW_EMITTER } from '../src/emit/paint/shadow.ts';
import type { Targets } from '../src/types.ts';
import { div, expectCatalogued, explainOne, inputFor, spanTextOf } from './helpers.ts';

const SOURCE = { uri: 'dragon-source://test/shadow.css', revision: 'r1', hash: 'sha256:0' };

function declare(value: string): { declaration: Declaration | null; diagnostics: Diagnostic[]; css: string } {
  const css = `.a { box-shadow: ${value}; }`;
  const diagnostics: Diagnostic[] = [];
  const rules = parseStylesheet(css, { source: SOURCE, start: 0, end: css.length }, { id: 's', owner: 'doc', scope: 'document' }, 0, diagnostics);
  return { declaration: rules[0]?.declarations[0] ?? null, diagnostics, css };
}

const spanOf = (css: string, d: Diagnostic): string => (d.origin.kind === 'authored' ? css.slice(d.origin.span.start, d.origin.span.end) : '<unlocated>');

function compile(css: string, targets: Targets = { ios: { minimum: '15.0' }, web: {} }) {
  const input = inputFor(`body { margin: 0; font-size: 20px; color: rgb(10, 20, 30); } ${css}`, (r) => [div(r, 'a', ['a'], [div(r, 'b', ['b'])])]);
  return createProjectWith({ projectId: 'test', targets }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(input);
}

describe('box-shadow: parse and computed values (Chrome 145 getComputedStyle)', () => {
  // [value, Chrome 145's computed string] (probed with the pinned Chrome; body color rgb(10, 20, 30), font-size 20px)
  const cases: [string, string][] = [
    ['inset 1px 2px', 'rgb(10, 20, 30) 1px 2px 0px 0px inset'],
    ['1px 2px inset red', 'rgb(255, 0, 0) 1px 2px 0px 0px inset'],
    ['red inset 1px 2px 3px', 'rgb(255, 0, 0) 1px 2px 3px 0px inset'],
    ['1px 2px 3px 4px rgba(1,2,3,.5)', 'rgba(1, 2, 3, 0.5) 1px 2px 3px 4px'],
    ['0 0 1em 0.5rem #abc', 'rgb(170, 187, 204) 0px 0px 20px 8px'],
    ['1px 1px currentcolor', 'rgb(10, 20, 30) 1px 1px 0px 0px'],
    ['1px 1px 0 0 transparent', 'rgba(0, 0, 0, 0) 1px 1px 0px 0px'],
    ['none', 'none'],
    ['NONE', 'none'],
    ['0.1px 0.25px 1.5px -2.25px blue', 'rgb(0, 0, 255) 0.1px 0.25px 1.5px -2.25px'],
    ['0 0 0 0.35rem rgba(255, 255, 255, 0.05)', 'rgba(255, 255, 255, 0.05) 0px 0px 0px 5.6px'],
    ['1px 2px red, 3px 4px 5px 6px blue inset', 'rgb(255, 0, 0) 1px 2px 0px 0px, rgb(0, 0, 255) 3px 4px 5px 6px inset'],
    ['1px 1px hsl(120 50% 50% / 0.5)', 'rgba(64, 191, 64, 0.5) 1px 1px 0px 0px'],
    ['inset 0 0 0 calc(1px + 0px) red', 'rgb(255, 0, 0) 0px 0px 0px 1px inset'],
    ['0 0 0 calc(2px * 1.5) red', 'rgb(255, 0, 0) 0px 0px 0px 3px'],
    ['calc(1px / 3) 0 red', 'rgb(255, 0, 0) 0.333333px 0px 0px 0px'],
    ['0 0 calc(-2px) red', 'rgb(255, 0, 0) 0px 0px 0px 0px'],
    ['0 0 max(1px, 2pt) red', 'rgb(255, 0, 0) 0px 0px 2.66667px 0px'],
    ['0 0 0 clamp(1px, 3px, 2px) red', 'rgb(255, 0, 0) 0px 0px 0px 2px'],
  ];
  for (const [value, want] of cases) {
    it(`box-shadow: ${value} computes to ${want}`, () => {
      const c = compile(`.a { width: 60px; height: 30px; box-shadow: ${value}; }`);
      expect(c.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      expect(explainOne(c, 'ios', 'a', 'box-shadow').value).toBe(want);
    });
  }

  it('one length, five lengths, a negative blur, two insets, two colours and none in a list are invalid, as in Chrome', () => {
    for (const v of ['1px', '1px 2px 3px 4px 5px', '1px 2px -3px', 'inset inset 1px 1px', '1px 1px red blue', '1px 1px, none', '1px red 2px', '0 0 0 calc(1px + 5%) red']) {
      const { declaration, diagnostics } = declare(v);
      expect(declaration, v).toBeNull();
      expect(diagnostics.map((d) => d.code), v).toEqual(['DRAGON_CSS_INVALID_VALUE']);
      expectCatalogued(diagnostics);
    }
  });

  it("Tailwind's ring, a calc() over a custom property, computes to the folded px length", () => {
    const c = compile('.a { --tw-ring-offset-width: 0px; --tw-ring-color: red; box-shadow: inset 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color); }');
    expect(c.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(explainOne(c, 'ios', 'a', 'box-shadow').value).toBe('rgb(255, 0, 0) 0px 0px 0px 1px inset');
  });

  it('CSS-wide keywords set box-shadow; inherit takes the parent computed shadows', () => {
    const c = compile('.a { box-shadow: 1px 2px 3px red; } .b { box-shadow: inherit; }');
    expect(explainOne(c, 'ios', 'b', 'box-shadow').value).toBe('rgb(255, 0, 0) 1px 2px 3px 0px');
  });
});

describe('box-shadow: refusals', () => {
  it('a calculation with em, rem or a viewport unit, a viewport unit, a font-metric unit and a colour outside the subset are DRAGON_UNSUPPORTED_VALUE on the token', () => {
    for (const [v, span] of [['calc(1em + 1px) 2px', 'calc(1em + 1px)'], ['1px min(1vw, 2px)', 'min(1vw, 2px)'], ['1vw 2px', '1vw'], ['1px 1ex', '1ex'], ['1px 1px oklch(62.3% 0.214 259.815 / 0.5)', 'oklch(62.3% 0.214 259.815 / 0.5)']]) {
      const { declaration, diagnostics, css } = declare(v as string);
      expect(declaration, v).toBeNull();
      expect(diagnostics.map((d) => d.code), v).toEqual(['DRAGON_UNSUPPORTED_VALUE']);
      expect(spanOf(css, diagnostics[0] as Diagnostic)).toBe(span);
      expectCatalogued(diagnostics);
    }
  });
});

describe('box-shadow: native refusals of what the companion view and the backdrop do not cover', () => {
  const ALL: Targets = { ios: { minimum: '15.0' }, android: { minSdk: 31 }, web: {} };
  const SHADOW = '2px 3px 4px red';
  const compileTree = (css: string, tag: string | null = null) => {
    const input = inputFor(`body { margin: 0; } ${css}`, (r) => [div(r, 'a', ['a'], [tag === null ? div(r, 'b', ['b']) : ({ ...div(r, 'b', ['b']), tag, attributes: [] } as never)])]);
    return { input, c: createProjectWith({ projectId: 'test', targets: ALL }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(input) };
  };
  const shadowRefusals = (c: { diagnostics: readonly Diagnostic[] }) => c.diagnostics.filter((d) => d.code === 'DRAGON_UNSUPPORTED_VALUE' && d.message.includes('box-shadow'));

  it('refuses on ios and android, never on web, at the box-shadow value: html, body, a replaced element, an inline box, a fixed, sticky or negative z-index box, a transform and a compositing will-change', () => {
    const cases: [string, string | null, string][] = [
      [`html { box-shadow: ${SHADOW}; }`, null, 'paints the canvas'],
      [`body { box-shadow: ${SHADOW}; }`, null, 'paints the canvas'],
      [`.b { width: 20px; height: 20px; box-shadow: ${SHADOW}; }`, 'img', 'shadows of replaced elements'],
      [`.b { display: inline; box-shadow: ${SHADOW}; }`, 'span', 'until INL1b'],
      [`.b { position: fixed; box-shadow: ${SHADOW}; }`, null, 'position: fixed'],
      [`.b { position: sticky; top: 0; box-shadow: ${SHADOW}; }`, null, 'position: sticky'],
      [`.b { position: absolute; z-index: -1; box-shadow: ${SHADOW}; } .a { position: relative; z-index: 0; }`, null, 'a negative z-index'],
      [`.b { transform: rotate(10deg); box-shadow: ${SHADOW}; }`, null, 'and the transform function rotate(10deg)'],
      [`.b { transform: scale(0.98) rotate(1deg); box-shadow: ${SHADOW}; }`, null, 'and the transform function rotate(1deg)'],
      [`.b { rotate: 5deg; box-shadow: ${SHADOW}; }`, null, 'and the transform function'],
      [`.b { transform: matrix(1, 0, 0, 1, 2, 3); box-shadow: ${SHADOW}; }`, null, 'and the transform function matrix'],
      [`.b { transform: scale(-1, 1); box-shadow: ${SHADOW}; }`, null, 'a scale that flips or collapses'],
      [`.b { perspective: 100px; box-shadow: ${SHADOW}; }`, null, 'and a perspective'],
      [`.b { will-change: transform; box-shadow: ${SHADOW}; }`, null, 'and will-change: transform'],
      [`.b { will-change: opacity; box-shadow: ${SHADOW}; }`, null, 'and will-change: opacity'],
    ];
    for (const [css, tag, says] of cases) {
      const { c, input } = compileTree(css, tag);
      const refused = shadowRefusals(c);
      expect(refused.map((d) => d.target).sort(), css).toEqual(['android', 'ios']);
      for (const d of refused) {
        expect(spanTextOf(input, d), css).toBe(SHADOW);
        expect(d.message, css).toContain(says);
        expect(d.message, css).toContain(d.target as string);
      }
      expectCatalogued(refused);
    }
  });

  it('compiles a relatively or absolutely positioned shadowed box, at any z-index of 0 or more, as a layer item over its backdrop', () => {
    for (const css of [`.b { position: relative; box-shadow: ${SHADOW}; }`, `.b { position: absolute; z-index: 5; left: 0; right: 0; box-shadow: ${SHADOW}; } .a { position: relative; }`, `.b { position: relative; z-index: 0; box-shadow: ${SHADOW}; }`]) {
      expect(shadowRefusals(compileTree(css, null).c), css).toEqual([]);
    }
  });

  it('refuses a positioned shadowed box over an earlier box of its stacking context that its backdrop cannot hold, naming the position', () => {
    const input = inputFor(`body { margin: 0; } .o { opacity: 0.5; height: 10px; } .b { position: absolute; box-shadow: ${SHADOW}; }`, (r) => [div(r, 'o', ['o']), div(r, 'b', ['b'])]);
    const refused = shadowRefusals(createProjectWith({ projectId: 'test', targets: ALL }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(input));
    expect(refused.map((d) => d.target).sort()).toEqual(['android', 'ios']);
    for (const d of refused) expect(d.message).toContain('b has a box-shadow and position: absolute, so Chrome paints it after o, whose opacity 0.5');
    expectCatalogued(refused);
  });

  it('judges a later box by paint order: a later layer item paints over the shadow, later flow content under it', () => {
    const compile = (o: string) => shadowRefusals(createProjectWith({ projectId: 'test', targets: ALL }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(inputFor(`body { margin: 0; } .b { position: relative; box-shadow: ${SHADOW}; } .o { height: 10px; ${o} } .i { height: 4px; background-color: #c33; }`, (r) => [div(r, 'b', ['b']), div(r, 'o', ['o'], [div(r, 'i', ['i'])])])));
    expect(compile('opacity: 0.5;')).toEqual([]);
    expect(compile('position: relative; z-index: 1; opacity: 0.5;')).toEqual([]);
    const under = compile('overflow: hidden;');
    expect(under.map((d) => d.target).sort()).toEqual(['android', 'ios']);
    for (const d of under) expect(d.message).toContain('b has a box-shadow and position: relative, so Chrome paints it after o, whose overflow hidden');
  });

  it('holds an earlier box whose only stacking context is a clip-path when nothing in it paints a background (a visually hidden label)', () => {
    const compile = (o: string, i: string) => shadowRefusals(createProjectWith({ projectId: 'test', targets: ALL }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(inputFor(`body { margin: 0; } .b { position: relative; height: 10px; box-shadow: ${SHADOW}; } .o { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); ${o} } .i { height: 4px; ${i} }`, (r) => [div(r, 'o', ['o'], [div(r, 'i', ['i'])]), div(r, 'b', ['b'])])));
    expect(compile('', '')).toEqual([]);
    expect(compile('overflow: hidden; white-space: nowrap;', '')).toEqual([]);
    for (const [o, i] of [['background-color: #c33;', ''], ['', 'background-color: #c33;'], ['isolation: isolate;', ''], ['background-image: linear-gradient(#c33, #33c);', ''], ['', 'background-image: linear-gradient(#c33, #33c);']] as const) {
      const refused = compile(o, i);
      expect(refused.map((d) => d.target).sort(), o + i).toEqual(['android', 'ios']);
      for (const d of refused) expect(d.message, o + i).toContain('b has a box-shadow and position: relative, so Chrome paints it after o, whose clip-path: inset(50%)');
    }
  });

  it('refuses a shadow inside a transformed or compositing ancestor on ios and android, once per shadow, naming the ancestor', () => {
    for (const [group, says] of [['transform: translate(1px, 2px)', 'a transform'], ['perspective: 100px', 'a perspective'], ['will-change: opacity', 'will-change: opacity'], ['will-change: transform', 'will-change: transform']]) {
      const { c, input } = compileTree(`.a { ${group}; } .b { box-shadow: ${SHADOW}; }`);
      const refused = shadowRefusals(c);
      expect(refused.map((d) => d.target).sort(), group).toEqual(['android', 'ios']);
      for (const d of refused) {
        expect(spanTextOf(input, d), group).toBe(SHADOW);
        expect(d.message, group).toContain(`inside a, whose ${says} makes it a compositing group`);
      }
      expectCatalogued(refused);
    }
  });

  it('refuses an inset shadow on a scaled box, and a shadow on a scaled box that is also an opacity group, on ios and android', () => {
    for (const [css, says] of [[`.b { transform: scale(0.98); box-shadow: inset ${SHADOW}, ${SHADOW}; }`, 'an inset box-shadow and a transform'], [`.b { transform: scale(0.98); opacity: 0.5; box-shadow: ${SHADOW}; }`, 'b has a box-shadow']] as const) {
      const { c } = compileTree(css);
      const refused = c.diagnostics.filter((d) => d.severity === 'error' && d.message.includes(says));
      expect(refused.map((d) => d.target).sort(), css).toEqual(['android', 'ios']);
    }
  });

  it('compiles an outer shadow on a box with a scale and translate on every target, the companion drawing it at the mapped geometry', () => {
    for (const t of ['transform: scale(0.98)', 'transform: scale(0.9, 0.95) translate(4px, -2%)', 'translate: 6px 4px', 'scale: 0.9', 'transform: translateX(3px) scaleY(1.1); transform-origin: 0 0']) {
      const { c } = compileTree(`.b { width: 40px; height: 20px; border-radius: 6px; background-color: white; ${t}; box-shadow: 0 1px 2px rgb(0 0 0 / 0.06), 0 4px 14px rgb(0 0 0 / 0.05); }`);
      expect(c.diagnostics.filter((d) => d.severity === 'error'), t).toEqual([]);
    }
  });

  it('compiles a shadow on a scaled box with paint after it in its stacking context: its shadow view sorts with the box, painted last', () => {
    const SCALED = `.b { transform: scale(0.98); box-shadow: ${SHADOW}; }`;
    const tree = (css: string, wrap: boolean) => {
      const input = inputFor(`body { margin: 0; } ${css}`, (r) => [div(r, 'a', ['a'], [wrap ? div(r, 'w', ['w'], [div(r, 'b', ['b'])]) : div(r, 'b', ['b']), div(r, 'c', ['c'])])]);
      return createProjectWith({ projectId: 'test', targets: ALL }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(input);
    };
    for (const wrap of [false, true]) expect(shadowRefusals(tree(SCALED, wrap)), String(wrap)).toEqual([]);
  });

  it('refuses a shadow on a scaled box painted over an earlier box its backdrop cannot hold: transformed, see-through, or clipping a filled box', () => {
    const SCALED = `.b { transform: scale(0.98); box-shadow: ${SHADOW}; }`;
    const tree = (css: string) => {
      const input = inputFor(`body { margin: 0; } ${css}`, (r) => [div(r, 'a', ['a'], [div(r, 'p', ['p'], [div(r, 'k', ['k'])]), div(r, 'b', ['b'])])]);
      return createProjectWith({ projectId: 'test', targets: ALL }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(input);
    };
    for (const [css, says] of [
      ['.p { transform: translateX(20px); }', 'whose a transform'],
      ['.p { opacity: 0.3; }', 'whose opacity 0.3'],
      ['.p { overflow: hidden; height: 10px; } .k { height: 20px; background-color: rgb(0, 90, 200); }', 'whose overflow hidden'],
    ] as const) {
      const got = shadowRefusals(tree(`${SCALED} ${css}`));
      expect(got.map((d) => d.target).sort(), css).toEqual(['android', 'ios']);
      for (const d of got) expect(d.message, css).toContain(`so Chrome paints it after p, ${says}`);
    }
    expect(shadowRefusals(tree(`${SCALED} .p { overflow: hidden; height: 10px; } .k { height: 20px; }`))).toEqual([]);
  });

  it('refuses nothing for a static block shadow, none, a shadow beside a transformed sibling, or a group with no shadow below it', () => {
    for (const css of [`.b { box-shadow: ${SHADOW}; }`, '.b { box-shadow: none; position: relative; transform: rotate(1deg); }', `.a { box-shadow: ${SHADOW}; } .b { transform: rotate(1deg); }`, '.a { will-change: opacity; } .b { background-color: red; }']) {
      const { c } = compileTree(css);
      expect(shadowRefusals(c), css).toEqual([]);
    }
  });
});

describe('box-shadow: lowering and emission', () => {
  const programs = (css: string) => {
    const c = compile(css, { ios: { minimum: '15.0' }, android: { minSdk: 31 } });
    const p = nativePrograms(c, []);
    if (p.kind !== 'ready') throw new Error(p.reason);
    return p.programs;
  };

  it('a box with shadows gets one box-shadow write with the computed shadows in list order and shadow facts; none gets no write', () => {
    const p = programs('.a { box-shadow: 0 0.25rem 0.5em rgba(0, 0, 0, 0.48), inset 1px 2px currentcolor; } .b { box-shadow: none; }');
    const a = p.uikit.nodes.find((n) => n.id === 'a');
    const shadows = [
      { inset: false, x: 0, y: 4, blur: 10, spread: 0, color: { r: 0, g: 0, b: 0, alpha: 122 }, wide: false },
      { inset: true, x: 1, y: 2, blur: 0, spread: 0, color: { r: 10, g: 20, b: 30, alpha: 255 }, wide: false },
    ];
    expect(a?.writes.filter((w) => w.kind === 'box-shadow')).toEqual([expect.objectContaining({ kind: 'box-shadow', key: 'dragonShadow.shadows', technique: 'dragon-owned-paint', shadows })]);
    // PNT1 stacking publishes its facts on every box too (rt-hit reads them); the shadow facts are a's own.
    expect(Object.keys(a?.facts ?? {}).sort()).toEqual(['shadow', 'stacking']);
    expect(a?.facts['shadow']).toEqual({ shadows });
    const b = p['android-views'].nodes.find((n) => n.id === 'b');
    expect(b?.writes.some((w) => w.kind === 'box-shadow')).toBe(false);
  });

  it('an inherited currentcolor shadow takes each inheriting element\'s own color (css-color-4 §4.4), through two levels of inherit', () => {
    const css = 'body { margin: 0; } .a { width: 60px; height: 40px; color: rgb(255, 0, 0); box-shadow: 0 0 0 4px currentcolor, 1px 1px 0.5em green; font-size: 20px; } .b { width: 30px; height: 20px; color: rgb(0, 0, 255); font-size: 10px; box-shadow: inherit; } .c { width: 10px; height: 10px; box-shadow: inherit; }';
    const input = inputFor(css, (r) => [div(r, 'a', ['a'], [div(r, 'b', ['b'], [div(r, 'c', ['c'])])])]);
    const c = createProjectWith({ projectId: 'test', targets: { ios: { minimum: '15.0' }, android: { minSdk: 31 }, web: {} } }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(input);
    expect(c.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    // c inherits b's color as well as its shadow list, so both paint blue; the em blur computed at a (20px font) stays 10px.
    const want = { a: 'rgb(255, 0, 0)', b: 'rgb(0, 0, 255)', c: 'rgb(0, 0, 255)' };
    for (const [id, colour] of Object.entries(want)) expect(explainOne(c, 'ios', id, 'box-shadow').value, id).toBe(`${colour} 0px 0px 0px 4px, rgb(0, 128, 0) 1px 1px 10px 0px`);
    const p = nativePrograms(c, []);
    if (p.kind !== 'ready') throw new Error(p.reason);
    for (const b of ['uikit', 'android-views'] as const) {
      for (const [id, rgb] of [['a', { r: 255, g: 0, b: 0 }], ['b', { r: 0, g: 0, b: 255 }], ['c', { r: 0, g: 0, b: 255 }]] as const) {
        const w = p.programs[b].nodes.find((n) => n.id === id)?.writes.find((x) => x.kind === 'box-shadow');
        expect(w, `${b} ${id}`).toEqual(expect.objectContaining({ shadows: [
          { inset: false, x: 0, y: 0, blur: 0, spread: 4, color: { ...rgb, alpha: 255 }, wide: false },
          { inset: false, x: 1, y: 1, blur: 10, spread: 0, color: { r: 0, g: 128, b: 0, alpha: 255 }, wide: false },
        ] }));
      }
    }
  });

  it('a currentcolor shadow takes color: transparent as rgba(0, 0, 0, 0), declared there or reached through box-shadow: inherit', () => {
    const cases: [string, string, string, { r: number; g: number; b: number; alpha: number }][] = [
      ['.a { color: rgb(255, 0, 0); box-shadow: 0 0 0 4px currentcolor; } .b { color: transparent; box-shadow: inherit; }', 'b', 'rgba(0, 0, 0, 0) 0px 0px 0px 4px', { r: 0, g: 0, b: 0, alpha: 0 }],
      ['.a { color: transparent; box-shadow: 0 0 0 4px currentcolor; }', 'a', 'rgba(0, 0, 0, 0) 0px 0px 0px 4px', { r: 0, g: 0, b: 0, alpha: 0 }],
    ];
    for (const [rules, id, want, color] of cases) {
      const css = `body { margin: 0; } .a { width: 60px; height: 40px; } .b { width: 20px; height: 20px; } ${rules}`;
      const input = inputFor(css, (r) => [div(r, 'a', ['a'], [div(r, 'b', ['b'])])]);
      const c = createProjectWith({ projectId: 'test', targets: { ios: { minimum: '15.0' }, android: { minSdk: 31 }, web: {} } }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(input);
      expect(c.diagnostics.filter((d) => d.severity === 'error'), rules).toEqual([]);
      expect(explainOne(c, 'ios', id, 'box-shadow').value, rules).toBe(want);
      const p = nativePrograms(c, []);
      if (p.kind !== 'ready') throw new Error(`${rules}: ${p.reason}`);
      for (const b of ['uikit', 'android-views'] as const) {
        const w = p.programs[b].nodes.find((n) => n.id === id)?.writes.find((x) => x.kind === 'box-shadow');
        expect(w, `${rules} ${b}`).toEqual(expect.objectContaining({ shadows: [{ inset: false, x: 0, y: 0, blur: 0, spread: 4, color, wide: false }] }));
      }
    }
  });

  it('a hidden or collapsed box, own or inherited, gets no box-shadow write or facts on either backend; a visible descendant keeps its own', () => {
    for (const v of ['hidden', 'collapse']) {
      const p = programs(`.a { box-shadow: 0 0 0 4px red, inset 1px 1px blue; visibility: ${v}; } .b { box-shadow: 1px 1px green; visibility: visible; }`);
      for (const b of ['uikit', 'android-views'] as const) {
        const a = p[b].nodes.find((n) => n.id === 'a');
        expect(a?.writes.some((w) => w.kind === 'box-shadow'), `${v} ${b}`).toBe(false);
        expect(a?.facts['shadow'], `${v} ${b}`).toBeUndefined();
        expect(p[b].nodes.find((n) => n.id === 'b')?.writes.some((w) => w.kind === 'box-shadow'), `${v} ${b}`).toBe(true);
      }
    }
    const inherited = programs('.a { visibility: hidden; } .b { box-shadow: 1px 1px green; }');
    for (const b of ['uikit', 'android-views'] as const) expect(inherited[b].nodes.find((n) => n.id === 'b')?.writes.some((w) => w.kind === 'box-shadow'), b).toBe(false);
  });

  it('emits the runtime writer with the tree on both backends and expects the shadows as [inset, x, y, blur, spread, r, g, b, a, wide]', () => {
    const p = programs('.a { box-shadow: 1px 2px 3px 4px rgba(1, 2, 3, 0.5), inset 0 0 5px red; }');
    const a = p.uikit.nodes.find((n) => n.id === 'a');
    const w = a?.writes.find((x) => x.kind === 'box-shadow');
    if (w === undefined || w.kind !== 'box-shadow') throw new Error('no shadow write');
    expect(SHADOW_EMITTER.lines.uikit('v0', a as never, w)).toEqual(['  dragonSetShadows(t, v0, [ShadowInput(false, 1.0, 2.0, 3.0, 4.0, 1.0, 2.0, 3.0, 128.0, false), ShadowInput(true, 0.0, 0.0, 5.0, 0.0, 255.0, 0.0, 0.0, 255.0, false)])']);
    expect(SHADOW_EMITTER.lines['android-views']('v0', a as never, w)).toEqual(['  dragonSetShadows(t, v0, arrayOf(ShadowInput(false, 1.0, 2.0, 3.0, 4.0, 1.0, 2.0, 3.0, 128.0, false), ShadowInput(true, 0.0, 0.0, 5.0, 0.0, 255.0, 0.0, 0.0, 255.0, false)))']);
    expect(SHADOW_EMITTER.applied({} as never, 'uikit', w, 2, { border: [0, 0, 0, 0], box: {} as never, size: [0, 0], fontSize: null, replaced: null, scroll: null, selectArrow: null })).toEqual([[0, 1, 2, 3, 4, 1, 2, 3, 128], [1, 0, 0, 5, 0, 255, 0, 0, 255]]);
  });
});
