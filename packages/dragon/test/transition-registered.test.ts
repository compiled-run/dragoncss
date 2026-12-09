// A transition that covers a typed registered custom property (@property, css-properties-values-api-1) is refused only for an
// element where that property's computed value changes: between reachable states, @media bands or interaction states. Chrome
// interpolates it, and neither output writes one. Tailwind's transition-all beside its registered --tw-gradient-* colours, on an
// element with no gradient, compiles.
import { describe, expect, it } from 'vitest';
import type { Diagnostic, DraftTree, FrontEndResult, SourceRef } from '../src/index.ts';
import { createProjectWith, NO_FAULTS } from '../src/internal.ts';
import { div, DOC, eq, inputFor, not } from './helpers.ts';

/** One element `a` in a `p`, whose class `on` follows the free boolean state open (initially false). */
function stated(css: string): FrontEndResult {
  const input = inputFor(css, (r: SourceRef) => {
    const d = div(r, 'a', ['a']);
    const on = { value: [{ when: eq('open', true), value: { owner: DOC, sheet: 's', name: 'on' } }, { when: not(eq('open', true)), value: null }], origin: d.origin };
    return [div(r, 'p', ['p'], [{ ...d, classes: [...d.classes, on] }])];
  });
  const tree = input.tree as DraftTree;
  const root = tree.components[0] as DraftTree['components'][number];
  return { ...input, tree: { ...tree, components: [{ ...root, states: [{ id: 'open', domain: [false, true], initial: false, origin: root.origin }] }] } };
}

type Targets = 'all' | 'web';
const compile = (css: string, targets: Targets = 'all'): readonly Diagnostic[] =>
  createProjectWith({ projectId: 'test', targets: targets === 'web' ? { web: {} } : { ios: { minimum: '15.0' }, android: { minSdk: 31 }, web: {} } }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(stated(css)).diagnostics;
const registered = (css: string, targets: Targets = 'all'): string[] => compile(css, targets).filter((d) => d.message.includes('registered with a typed syntax')).map((d) => `${String(d.target)} ${d.message}`);

const GRADIENT = '@property --g { syntax: "<color>"; inherits: false; initial-value: #0000; } body { font-family: Ahem; } .a { width: 10px; height: 10px; }';
const REFUSED = 'null transition-property on a transitions --g, registered with a typed syntax, whose value changes between the states or @media bands it is laid out in: Chrome interpolates it, and Dragon has no writer for it yet';

describe('a transition over a typed registered property', () => {
  it('compiles where the property never changes: Tailwind\'s transition-all on an element with no gradient', () => {
    expect(registered(`${GRADIENT} .a { transition-property: all; transition-duration: 150ms; } .a.on { width: 20px; }`)).toEqual([]);
    expect(registered(`${GRADIENT} .a { --g: #ff0000; transition: --g 1s; } .a.on { width: 20px; }`)).toEqual([]);
  });

  it('is refused on every target where a reachable state changes the property, whether all or its name covers it', () => {
    for (const list of ['all 1s', '--g 1s', 'width 1s, --g 1s']) expect(registered(`${GRADIENT} .a { --g: #ff0000; transition: ${list}; } .a.on { --g: #0000ff; }`), list).toEqual([REFUSED]);
  });

  it('compiles when the entry that covers it has no duration or delay, or a later entry takes it out', () => {
    expect(registered(`${GRADIENT} .a { --g: #ff0000; transition: --g 0s; } .a.on { --g: #0000ff; }`)).toEqual([]);
    expect(registered(`${GRADIENT} .a { --g: #ff0000; transition: all 1s, --g 0s; } .a.on { --g: #0000ff; }`)).toEqual([]);
    expect(registered(`${GRADIENT} .a { --g: #ff0000; transition: --g 0s, all 1s; } .a.on { --g: #0000ff; }`)).toEqual([REFUSED]);
  });

  it('ignores an unregistered or "*" custom property, which changes discretely as Chrome does', () => {
    expect(registered(`body { font-family: Ahem; } .a { --u: 1; transition: all 1s; } .a.on { --u: 2; }`)).toEqual([]);
    expect(registered(`@property --s { syntax: "*"; inherits: false; } body { font-family: Ahem; } .a { --s: 1; transition: all 1s; } .a.on { --s: 2; }`)).toEqual([]);
  });

  it('is refused, the web target alone included, where an interaction state changes it, and compiles where none does', () => {
    // An interaction state that changes nothing drawn collapses into none, so --g is drawn here, as a gradient's stops are.
    const hover = `${GRADIENT} .a { --g: #ff0000; background-color: var(--g); transition: all 1s; } .a:hover { --g: #0000ff; }`;
    expect(registered(hover)).toEqual([REFUSED]);
    expect(registered(hover, 'web')).toEqual([REFUSED]);
    expect(registered(`${GRADIENT} .a { --g: #ff0000; background-color: var(--g); transition: all 1s; } .a:hover { width: 20px; }`)).toEqual([]);
  });

  it('is refused where an inherited registered property changes on an ancestor', () => {
    const inherited = '@property --g { syntax: "<color>"; inherits: true; initial-value: #0000; } body { font-family: Ahem; } .a { width: 10px; height: 10px; }';
    expect(registered(`${inherited} .p { --g: #ff0000; } .a { transition: all 1s; } .a.on { width: 20px; } .p:hover { --g: #0000ff; } .a { background-color: var(--g); }`)).toEqual([REFUSED]);
  });

  it('is refused where the property differs between @media bands', () => {
    expect(registered(`${GRADIENT} .a { --g: #ff0000; transition: all 1s; } @media (min-width: 600px) { .a { --g: #0000ff; } }`)).toEqual([REFUSED]);
  });
});
