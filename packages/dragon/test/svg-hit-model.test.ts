// SELD-R2b: an <svg> in a document with interaction rules. Chrome hits a clipping <svg> anywhere in its border box and nowhere
// outside it (parity svg-hit.test.ts), so the hit model takes a state around the <svg>; what needs the shapes' geometry is refused by name, and
// so is any drawn <svg> under native states, whose state runtime does not draw svg shapes yet.
import { describe, expect, it } from 'vitest';
import { createProjectWith, NO_FAULTS } from '../src/internal.ts';
import type { ElementNode, Origin, TreeNode } from '../src/types.ts';
import { div, inputFor, staticClass, text, DOC } from './helpers.ts';

const shape = (o: Origin, id: string, tag: string, attrs: [string, string][], children: TreeNode[] = []): ElementNode => ({ kind: 'element', id, tag, classes: [], attributes: attrs.map(([name, value]) => ({ name, value: [{ when: { kind: 'true' }, value }], origin: o })), children, origin: o });

/** A 24px icon (a path inside its box) in a button-like box `.k`, optionally after a word of text on the same line. */
const iconIn = (css: string, opts: { readonly word?: boolean } = {}) =>
  inputFor(`body { margin: 0 } .k { width: 60px; padding: 8px; } ${css}`, (r) => {
    const o: Origin = { kind: 'authored', span: { source: r, start: 0, end: 0 } };
    const path = shape(o, 'p', 'path', [['d', 'M4 4 H12 V12 Z']]);
    const svg: ElementNode = { kind: 'element', id: 's', tag: 'svg', classes: [staticClass({ owner: DOC, sheet: 's', name: 's' }, o)], attributes: [['width', '24'], ['height', '24'], ['viewBox', '0 0 24 24']].map(([name, value]) => ({ name: name as string, value: [{ when: { kind: 'true' }, value: value as string }], origin: o })), children: [path], origin: o };
    return [div(r, 'k', ['k'], opts.word === true ? [text(r, 't', 'Go '), svg] : [svg])];
  });

const compile = (input: ReturnType<typeof iconIn>) =>
  createProjectWith({ projectId: 'test', targets: { ios: { minimum: '15.0' }, android: { minSdk: 31 }, web: {} } }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr', interactionLanes: true }).compile(input);
const hitErrors = (css: string, opts: { readonly word?: boolean } = {}): string[] =>
  compile(iconIn(css, opts)).diagnostics.filter((d) => d.severity === 'error' && d.message.includes('hit testing')).map((d) => `${d.target} ${d.message}`).sort();
const stateErrors = (css: string): string[] =>
  compile(iconIn(css)).diagnostics.filter((d) => d.severity === 'error' && d.message.includes('native state program')).map((d) => `${d.target} ${d.message}`).sort();
/** The refusal of both rules, :active and :hover, on both native targets. */
const both = (why: string): string[] => ['android', 'ios'].flatMap((t) => ['active', 'hover'].map((p) => `${t} :${p} needs Dragon hit testing through ${why}`));

describe('the hit model around an <svg> (SELD-R2b)', () => {
  const states = '.k:hover { background-color: #0c0; } .k:active { background-color: #060; } .s { display: block; }';

  it('hit-tests :hover and :active on a box holding a block <svg> that clips, as the UA sheet makes it, and refuses them on native for the state runtime', () => {
    expect(hitErrors(states)).toEqual([]);
    expect(stateErrors(states)).toEqual(['android', 'ios'].flatMap((t) => ['active', 'hover'].map((p) => `${t} :${p} puts the <svg> s in a native state program, whose runtime does not draw svg shapes yet (package SVG-a2)`)));
  });

  it('compiles them when the <svg> is not drawn', () => {
    expect(hitErrors(`${states} .s { display: none; }`)).toEqual([]);
    expect(stateErrors(`${states} .s { display: none; }`)).toEqual([]);
  });

  it('compiles them when the <svg> and everything in it take pointer-events none, or a shape takes none inside an <svg> that is hit', () => {
    expect(hitErrors(`${states} .s { pointer-events: none; }`)).toEqual([]);
    expect(hitErrors(`${states} path { pointer-events: none; }`)).toEqual([]);
  });

  it('refuses them when the <svg> paints past its box', () => {
    expect(hitErrors(`${states} .s { overflow: visible; }`)).toEqual(both('the shapes of an <svg> that paints past its box (overflow-x: visible on s), which is not built yet (package SELD-R2b)'));
  });

  it('refuses them for a state on a shape inside the <svg>', () => {
    expect(hitErrors(`${states} path:hover { fill: red; }`)).toContain(`ios :hover needs Dragon hit testing through the shapes of an <svg> for a state on p inside it, which is not built yet (package SELD-R2b)`);
  });

  it('refuses them when a shape takes hits back inside an <svg> with pointer-events none', () => {
    expect(hitErrors(`${states} .s { pointer-events: none; } path { pointer-events: auto; }`)).toEqual(both('the shapes of an <svg> whose pointer-events differs inside it, on p, which is not built yet (package SELD-R2b)'));
  });

  it('refuses them when a shape is visible inside a hidden <svg>, which Chrome hits where the table passes through; a hidden shape in a visible <svg> compiles', () => {
    expect(hitErrors(`${states} .s { visibility: hidden; } path { visibility: visible; }`)).toEqual(both('the shapes of an <svg> that is hidden while p inside it is visible, which is not built yet (package SELD-R2b)'));
    expect(hitErrors(`${states} path { visibility: hidden; }`)).toEqual([]);
  });

  it('refuses them for an inline <svg>, alone or on a line of text, which no Chrome hit capture places yet', () => {
    expect(hitErrors(states.replace('.s { display: block; }', ''))).toEqual(both('the inline replaced element s, which is not built yet (package INL2d hit model)'));
    expect(hitErrors(states.replace('.s { display: block; }', ''), { word: true })).toEqual(both('the inline replaced element s, which is not built yet (package INL2d hit model)'));
  });
});
