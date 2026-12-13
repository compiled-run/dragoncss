// FORM-a: what the compiler refuses around a button or range, and what web writes for them (#496 landing review).
import { describe, expect, it } from 'vitest';
import type { Diagnostic, FrontEndResult } from '../src/internal.ts';
import { createProjectWith, iosLayoutProjection, NO_FAULTS } from '../src/internal.ts';
import { ahemMeasurer, layout } from '@dragon/layout';
import type { SourceRef } from '../src/types.ts';
import { div, inputFor, text } from './helpers.ts';

type Body = (r: SourceRef) => ReturnType<typeof div>[];
type Kids = NonNullable<Parameters<typeof div>[3]>;

const BODY = 'body { font-family: Ahem; font-size: 10px; } ';
const BUTTON = '.b { display: block; appearance: none; font-family: Ahem; font-size: 10px; border: 2px solid #036; padding: 1px 6px; } ';
const RANGE = '.r { display: block; appearance: none; width: 100px; } .r::-webkit-slider-thumb { appearance: none; width: 10px; height: 10px; } ';
const attr = (name: string, value: string) => ({ name, value: [{ when: { kind: 'true' as const }, value }], origin: { kind: 'unlocated' as const, reason: 'test' } });
const button = (r: SourceRef) => ({ ...div(r, 'b', ['b'], [text(r, 'bt', 'XX')]), tag: 'button' });
const range = (r: SourceRef) => ({ ...div(r, 'r', ['r']), tag: 'input', attributes: [attr('type', 'range')] });
const inParent = (kid: (r: SourceRef) => ReturnType<typeof div>): Body => (r) => [div(r, 'p', ['p'], [kid(r)])];

const NATIVE = { web: {}, ios: { minimum: '15.0' }, android: { minSdk: 31 } };
const compile = (css: string, body: Body, targets: { readonly web: object } = { web: {} }, lanes = false) =>
  createProjectWith({ projectId: 'test', targets }, { faults: NO_FAULTS, profiles: 'enforce', direction: 'ltr', ...(lanes ? { interactionLanes: true } : {}) }).compile(inputFor(css, body) as FrontEndResult);
const errors = (ds: readonly Diagnostic[]): string[] => ds.filter((d) => d.severity === 'error').map((d) => `${d.code} ${d.message}`);
const webText = (css: string, body: Body): string => {
  const out = compile(css, body);
  if (out.outputs.web.kind !== 'ready') throw new Error(errors(out.diagnostics).join('\n'));
  return out.outputs.web.files.map((f) => f.text).join('\n');
};

describe('FORM-a controls', () => {
  it('writes appearance: none on a button, a range and its thumb, which Chrome\'s UA sets to auto', () => {
    expect(webText(`${BODY}${BUTTON}`, (r) => [button(r)])).toMatch(/appearance: none;/);
    const range0 = webText(`${BODY}${RANGE}`, (r) => [range(r)]);
    expect(range0).toMatch(/::-webkit-slider-thumb \{[^}]*appearance: none;/);
    expect(range0.match(/appearance: none;/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('refuses a range as a grid item, and takes a block or flex button as one', () => {
    const out = compile(`${BODY}${BUTTON}${RANGE}.p { display: grid; }`, inParent(range));
    expect(errors(out.diagnostics)).toContainEqual(expect.stringMatching(/<input> r is a grid item, and a form control as a grid item is not supported yet/));
    const gridItem = /is a grid item/;
    for (const display of ['block', 'flex', 'inline-block', 'inline-flex']) {
      const ds = errors(compile(`${BODY}${BUTTON}.p { display: grid; } .b { display: ${display}; }`, inParent(button)).diagnostics);
      expect(ds.filter((d) => gridItem.test(d)), display).toEqual([]);
    }
    // A grid button that blockifies to neither block nor flex keeps its display refusal.
    expect(errors(compile(`${BODY}${BUTTON}.p { display: grid; } .b { display: grid; }`, inParent(button)).diagnostics)).toContainEqual(expect.stringMatching(/display: grid on <button> b is not supported on a button/));
    expect(errors(compile(`${BODY}${BUTTON}`, inParent(button)).diagnostics)).toEqual([]);
  });

  it('refuses a button inheriting a text value Chrome\'s UA button rule resets, and accepts the reset value or an author one', () => {
    const refused = (parent: string): string[] => errors(compile(`${BODY}${BUTTON}.p { ${parent} }`, inParent(button)).diagnostics);
    expect(refused('line-height: 30px;')).toContainEqual(expect.stringMatching(/inherits line-height: 30px, which Chrome's user-agent button rule resets/));
    expect(refused('color: red;')).toContainEqual(expect.stringMatching(/inherits color: .*which Chrome's user-agent button rule resets/));
    expect(refused('text-transform: uppercase; letter-spacing: 2px;')).toEqual(expect.arrayContaining([expect.stringMatching(/inherits text-transform/), expect.stringMatching(/inherits letter-spacing/)]));
    expect(refused('color: black; line-height: normal;')).toEqual([]);
    expect(errors(compile(`${BODY}${BUTTON}.p { line-height: 30px; } .b { line-height: inherit; }`, inParent(button)).diagnostics)).toEqual([]);
  });

  it('refuses the font longhands and text-shadow Chrome resets when inherited, and revert of a reset longhand', () => {
    const refused = (css: string): string[] => errors(compile(`${BODY}${BUTTON}${css}`, inParent(button)).diagnostics);
    expect(refused('.p { font-variant-caps: small-caps; }')).toContainEqual(expect.stringMatching(/inherits font-variant-caps: small-caps/));
    expect(refused('.p { font-style: italic; }')).toContainEqual(expect.stringMatching(/inherits font-style: italic/));
    expect(refused('.p { color: red; } .b { color: revert; }')).toContainEqual(expect.stringMatching(/resolves color: revert to .*which Chrome's user-agent button rule resets/));
    expect(refused('.p { color: red; } .b { color: revert-layer; }')).toContainEqual(expect.stringMatching(/resolves color: revert-layer/));
    expect(refused('.p { font-style: normal; font-variant-caps: normal; } .b { color: revert; }')).toEqual([]);
  });

  it('refuses an inline-flex button with no flex item, looking through display: contents and past display: none (RF-INL)', () => {
    const flexButton = (kids: (r: SourceRef) => Kids) => (r: SourceRef) => [div(r, 'p', ['p'], [text(r, 'pt', 'XX '), { ...div(r, 'b', ['b', 'f'], kids(r)), tag: 'button' }])];
    const css = `${BODY}${BUTTON}.f { display: inline-flex; width: 20px; height: 20px; } .c { display: contents; } .n { display: none; } .a { position: absolute; width: 5px; height: 5px; } .w { white-space: pre; } `;
    const refused = (kids: (r: SourceRef) => Kids): boolean =>
      errors(compile(css, flexButton(kids), NATIVE).diagnostics).some((e) => e.includes('display: inline-flex on the empty <button>'));
    expect(refused(() => [])).toBe(true);
    expect(refused((r) => [{ ...div(r, 's', ['c']), tag: 'span' }])).toBe(true);
    expect(refused((r) => [{ ...div(r, 's', ['c'], [{ ...div(r, 'n', ['n'], [text(r, 'nt', 'YY')]), tag: 'span' }]), tag: 'span' }])).toBe(true);
    expect(refused((r) => [{ ...div(r, 's', ['c'], [text(r, 'st', 'YY')]), tag: 'span' }])).toBe(false);
    expect(refused((r) => [text(r, 'bt', 'YY')])).toBe(false);
    // An absolutely positioned child is no flex item, and white space alone makes none, whatever its white-space (css-flexbox-1 §4).
    expect(refused((r) => [{ ...div(r, 'a', ['a']), tag: 'span' }])).toBe(true);
    expect(refused((r) => [{ ...div(r, 's', ['c', 'w'], [text(r, 'wt', '  ')]), tag: 'span' }])).toBe(true);
  });

  // Without the refusal each refused shape compiles and the engine returns flex-baseline, so the phone would stop at run time.
  it('refuses an inline-block button exactly where the engine would take its last baseline from a flex or grid container (RF-INL)', () => {
    const css = `${BODY}${BUTTON}.ib { display: inline-block; } .f { display: flex; } .g { display: grid; } .h { overflow: hidden; } `;
    const kid = (r: SourceRef, id: string, cls: string[], kids: Kids = [text(r, `${id}t`, 'YY')]) => div(r, id, cls, kids);
    const shapes: readonly [string, (r: SourceRef) => Kids, string[]][] = [
      ['flex child', (r) => [kid(r, 'f', ['f'])], []],
      ['grid child', (r) => [kid(r, 'g', ['g'])], []],
      ['flex inside a block child', (r) => [div(r, 'w', [], [kid(r, 'f', ['f'])])], []],
      ['text then a flex child', (r) => [text(r, 'lead', 'YY'), kid(r, 'f', ['f'])], []],
      ['a clipped button over a flex child', (r) => [kid(r, 'f', ['f'])], ['h']],
      ['a flex child then text', (r) => [kid(r, 'f', ['f']), text(r, 'tail', 'YY')], []],
      ['a flex child then a clipped block', (r) => [kid(r, 'f', ['f']), kid(r, 'k', ['h'])], []],
      ['text only', (r) => [text(r, 'only', 'YY')], []],
    ];
    const outcome = ([, kids, extra]: (typeof shapes)[number]): [boolean, string] => {
      const body: Body = (r) => [div(r, 'p', ['p'], [text(r, 'pt', 'XX '), { ...div(r, 'b', ['b', 'ib', ...extra], kids(r)), tag: 'button' }])];
      const c = createProjectWith({ projectId: 'test', targets: NATIVE }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(inputFor(css, body) as FrontEndResult);
      const refused = errors(c.diagnostics).some((e) => e.includes('whose last baseline would come from a flex or grid container'));
      const p = iosLayoutProjection(c, { viewport: { width: 400, height: 300 }, devicePixelRatio: 1, direction: 'ltr', rootFont: 'ua-default' }, []);
      if (p.kind !== 'ready') return [refused, 'blocked'];
      const r = layout(p.input, ahemMeasurer);
      return [refused, r.kind === 'unsupported' ? r.unsupported.code : r.kind];
    };
    expect(shapes.map((sh) => [sh[0], ...outcome(sh)])).toEqual([
      ['flex child', true, 'blocked'],
      ['grid child', true, 'blocked'],
      ['flex inside a block child', true, 'blocked'],
      ['text then a flex child', true, 'blocked'],
      ['a clipped button over a flex child', true, 'blocked'],
      ['a flex child then text', false, 'ok'],
      ['a flex child then a clipped block', false, 'ok'],
      ['text only', false, 'ok'],
    ]);
  });

  it('refuses on native a control that scrolls, or a scrolling box inside one, and keeps them on web', () => {
    const scrollKid = (r: SourceRef) => ({ ...div(r, 'b', ['b'], [div(r, 'k', ['k'], [text(r, 'kt', 'XX')])]), tag: 'button' });
    const cases: readonly [string, Body, RegExp][] = [
      [`${BUTTON}.k { height: 10px; width: 30px; overflow: auto; }`, (r) => [scrollKid(r)], /overflow-x: auto on <div> k inside <button> b is not supported on native/],
      [`${RANGE}.r::-webkit-slider-runnable-track { height: 6px; overflow: auto; }`, (r) => [range(r)], /overflow-x: auto on <div> r::track inside <input> r is not supported on native/],
      [`${BUTTON}.b { height: 10px; overflow: scroll; }`, (r) => [button(r)], /overflow-x: scroll on <button> b is not supported on native/],
    ];
    for (const [css, body, message] of cases) {
      const native = compile(`${BODY}${css}`, body, NATIVE).diagnostics.filter((d) => d.severity === 'error' && message.test(d.message));
      expect(native.map((d) => d.target).sort(), String(message)).toEqual(['android', 'ios']);
      expect(errors(compile(`${BODY}${css}`, body).diagnostics), String(message)).toEqual([]);
    }
  });

  it('refuses a track that is not a block, and a thumb that floats or is not a block', () => {
    const range1 = (extra: string): string[] => errors(compile(`${BODY}${RANGE}${extra}`, (r) => [range(r)]).diagnostics);
    expect(range1('.r::-webkit-slider-runnable-track { display: flex; }')).toContainEqual(expect.stringMatching(/display: flex on the track of <input> r is not supported/));
    expect(range1('.r::-webkit-slider-runnable-track { display: grid; }')).toContainEqual(expect.stringMatching(/display: grid on the track of <input> r is not supported/));
    expect(range1('.r::-webkit-slider-thumb { display: inline-block; }')).toContainEqual(expect.stringMatching(/display: inline-block on the thumb of <input> r is not supported/));
    expect(range1('.r::-webkit-slider-thumb { float: left; }')).toContainEqual(expect.stringMatching(/float: left on the thumb of <input> r is not supported/));
    expect(range1('')).toEqual([]);
  });

  it('devolves a button to CSS painting on any author background, border radius or border image declaration, initial included', () => {
    const theme = (decl: string): boolean => errors(compile(`${BODY}.b { display: block; font-family: Ahem; ${decl} }`, (r) => [button(r)]).diagnostics).some((e) => e.includes('painted by the platform theme'));
    expect(theme('')).toBe(true);
    for (const d of ['border-radius: 2px;', 'background-clip: content-box;', 'background-position: 1px 1px;', 'background-size: 10px;', 'border-image-source: none;', 'background-color: initial;', 'background-color: inherit;']) expect(theme(d), d).toBe(false);
  });

  it("reads appearance: button on a button as auto, as Tailwind's preflight writes it: devolved by an author background, theme-painted without", () => {
    const theme = (decl: string): boolean => errors(compile(`${BODY}.b { display: block; font-family: Ahem; appearance: button; ${decl} }`, (r) => [button(r)]).diagnostics).some((e) => e.includes('painted by the platform theme'));
    expect(theme('background-color: transparent; border: 0 solid;')).toBe(false);
    expect(theme('')).toBe(true);
    // Another element's compat keyword on a button stays refused: Chrome is not shown to draw it as auto.
    expect(errors(compile(`${BODY}.b { display: block; font-family: Ahem; appearance: checkbox; background-color: transparent; }`, (r) => [button(r)]).diagnostics).some((e) => e.includes('painted by the platform theme'))).toBe(true);
  });

  it('warns on native that a button or range is drawn without control behaviour or accessibility role, and compiles it', () => {
    for (const [kid, css] of [[button, BUTTON], [range, RANGE]] as const) {
      const out = compile(`${BODY}${css}`, (r) => [kid(r)], NATIVE);
      expect(errors(out.diagnostics)).toEqual([]);
      const warned = out.diagnostics.filter((d) => d.code === 'DRAGON_CONTROL_STATIC_NATIVE');
      expect(warned.map((d) => [d.severity, d.target]).sort()).toEqual([['warning', 'android'], ['warning', 'ios']]);
    }
    expect(compile(`${BODY}${BUTTON}`, (r) => [button(r)]).diagnostics.some((d) => d.code === 'DRAGON_CONTROL_STATIC_NATIVE')).toBe(false);
  });

  it('refuses :hover in a document with a range on native, which the hit table does not model, and not beside a button, which it does', () => {
    const css = `${BODY}${BUTTON}${RANGE}.a { width: 10px; height: 10px; } .a:hover { width: 20px; }`;
    expect(errors(compile(css, (r) => [range(r), div(r, 'a', ['a'])], NATIVE, true).diagnostics)).toContainEqual(expect.stringMatching(/:hover needs Dragon hit testing through the form control /));
    expect(errors(compile(css, (r) => [button(r), div(r, 'a', ['a'])], NATIVE, true).diagnostics).filter((m) => m.includes('hit testing through the form control'))).toEqual([]);
  });

  it('reads no overflow of a textarea for the hit model, which holds it as one box, and still refuses a scrolling div', () => {
    const area = (r: SourceRef) => ({ ...div(r, 't', ['t'], [text(r, 'tt', 'XX')]), tag: 'textarea', attributes: [attr('readonly', '')] });
    const hover = '.a { width: 10px; height: 10px; } .a:hover { width: 20px; }';
    const through = (css: string, kid: (r: SourceRef) => ReturnType<typeof div>): string[] => errors(compile(`${BODY}${css}${hover}`, (r) => [kid(r), div(r, 'a', ['a'])], NATIVE, true).diagnostics).filter((m) => m.includes('hit testing through overflow'));
    expect(through('.t { display: block; font-family: Ahem; appearance: none; resize: none; scrollbar-width: none; }', area)).toEqual([]);
    expect(through('.s { overflow: auto; width: 10px; height: 10px; }', (r) => div(r, 's', ['s']))).toContainEqual(expect.stringMatching(/:hover needs Dragon hit testing through overflow-[xy] on s/));
  });

  it('reads no paint fact of a text field\'s UA shadow parts for the hit model, as Chrome retargets them to the field', () => {
    const field = (r: SourceRef) => ({ ...div(r, 't', ['t']), tag: 'input', attributes: [attr('type', 'search'), attr('readonly', '')] });
    const out = compile(`${BODY}input { display: block; font-family: Ahem; appearance: none; } .a { width: 10px; height: 10px; } .a:hover { width: 20px; }`, (r) => [field(r), div(r, 'a', ['a'])], NATIVE, true);
    expect(errors(out.diagnostics).filter((e) => e.includes('t::'))).toEqual([]);
  });
});
