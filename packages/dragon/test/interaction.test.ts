// SELD-R2 (notes/T064-seld-r2-spec.md R3, R4, R5, R7, R13): :hover, :active, :focus and :focus-visible as interaction states.
// - Completeness: every state a pointer, a press or focus can reach (every hover chain × every active chain × every focus value)
//   and every element forced alone into each pseudo-class resolves, directly, exactly as the partition state it maps to; the
//   plants interactionRuleDropped and comboStateDropped are caught.
// - Collapse and cap: states that resolve alike are stored once (R5); more than 256 reachable states are refused (R7).
// - Web: the generated conditions are mutually exclusive under each media gate, name only dg classes, and every :hover
//   condition holds only under (hover: hover) (R3; the plant webHoverUngated is caught).
// - Hit model: on native, an interaction rule in a case with an unmodelled paint fact is refused (R13; hitUnmodelledNotRefused).
// - Identity: a document without interaction rules, or with one that matches nothing, compiles as it did.
import { describe, expect, it } from 'vitest';
import type { CompilerFaults, Diagnostic, FrontEndResult, InteractionPartition, InteractionState } from '../src/internal.ts';
import { anyFocusable, interactionContext, interactionInputs, interactionPartition, interactionRowFeature, isFocusable, provesPointerRow, rulesMayScroll } from '../src/analysis/interaction.ts';
import type { ProfileRow } from '../src/profiles/types.ts';
import type { SupportProfiles } from '../src/project.ts';
import type { ElementNode } from '../src/types.ts';
import type { LinkedElement } from '../src/analysis/link.ts';
import { comboIndex, COMMITTED_PROFILES, conditionsExclusive, createProjectWith, gatedConditions, HIT_MODELLED, hitUnmodelledBox, hitUnmodelledFact, interactionCondition, laneOnlyNative, LONGHANDS, NO_FAULTS, stateMembers } from '../src/internal.ts';
import type { ResolvedElement } from '../src/analysis/resolve.ts';
import { resolveTree, valueToString } from '../src/analysis/resolve.ts';
import { parseStylesheet } from '../src/css/stylesheet.ts';
import { internalRecord } from '../src/project.ts';
import { elementOps } from '../src/lower/paint/transform.ts';
import { hitTransformRefusal } from '@dragon/layout';
import { referenceDataset } from '../src/ua/datasets.ts';
import { always, DOC, div, eq, inputFor, text } from './helpers.ts';

const CSS = [
  'body { font-family: Ahem; font-size: 10px; }',
  '.a { width: 100px; height: 20px; background-color: #ccc; } .a:hover { background-color: #0c0; } .a:active { width: 90px; }',
  '.b { width: 50px; height: 10px; } .a:hover + .b { margin-left: 10px; } .a:active .z { height: 1px; }',
  '.card { width: 120px; padding: 4px; } .card:hover .title { width: 60px; } .title { width: 30px; height: 10px; }',
  '.title:hover:focus { height: 30px; } .song:hover { background-color: #555; } .song.selected { background-color: #090; }',
  '.f:focus { width: 80px; } .f:focus-visible { height: 7px; } .g:focus-visible { background-color: #c00; } .x:hover .y:hover { height: 5px; }',
  ':not(.n:hover) > .m { height: 3px; } .open:hover { width: 7px; } .card:hover .f:focus { margin-top: 2px; }',
].join('\n');

const tree = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [
  div(r, 'a', ['a'], [div(r, 'z', ['z'])]),
  div(r, 'b', ['b']),
  div(r, 'card', ['card'], [div(r, 'title', ['title']), text(r, 't', 'XX'), div(r, 'f', ['f'])]),
  div(r, 's1', ['song']),
  div(r, 's2', ['song', 'selected']),
  div(r, 'g', ['g']),
  div(r, 'x', ['x'], [div(r, 'y', ['y'])]),
  div(r, 'n', ['n'], [div(r, 'm', ['m'])]),
];

type Component = NonNullable<FrontEndResult['tree']>['components'][number];

/** inputFor's document with its one component given the states built from it. */
function withStates(base: FrontEndResult, states: (c0: Component) => Component['states']): FrontEndResult {
  const c0 = base.tree?.components[0];
  if (base.tree === null || c0 === undefined) throw new Error('inputFor gives a tree with one component');
  return { ...base, tree: { ...base.tree, components: [{ ...c0, states: states(c0) }] } };
}

/** The document above with one free state: o carries class open only when open is true. */
function input(css = CSS, body = tree): FrontEndResult {
  const base = inputFor(css, (r) => {
    const origin = { kind: 'authored' as const, span: { source: r, start: 0, end: 0 } };
    const o = { ...div(r, 'o', []), classes: [{ value: [{ when: eq('open', true), value: { owner: DOC, sheet: 's', name: 'open' } }, { when: { kind: 'not' as const, value: eq('open', true) }, value: { owner: DOC, sheet: 's', name: 'shut' } }], origin }] };
    return [...body(r), o];
  });
  return withStates(base, (c0) => [{ id: 'open', domain: [false, true], initial: false, origin: c0.origin }]);
}

const TARGETS = { web: {}, ios: { minimum: '15.0' }, android: { minSdk: 31 } };
/** lanes: compile as the parity lanes do (interactionLanes), which keep the interaction states on native; the default here. */
const compile = (faults: Partial<CompilerFaults> = {}, css = CSS, body = tree, targets: { readonly web: object } = TARGETS, profiles: 'enforce' | 'derive' = 'enforce', lanes = true) =>
  createProjectWith({ projectId: 'test', targets }, { faults: { ...NO_FAULTS, ...faults }, profiles, direction: 'ltr', ...(lanes ? { interactionLanes: true } : {}) }).compile(input(css, body));

/** The body font every small document below sets, so the native targets have a layout font. */
const BODY = 'body { font-family: Ahem; font-size: 10px; } ';
const errors = (ds: readonly Diagnostic[]) => ds.filter((d) => d.severity === 'error').map((d) => `${d.code}${d.target === null ? '' : ` [${d.target}]`} ${d.message}`);
const otherErrors = errors;

/**
 * A linked case tree with tabindex on the given elements: every focusable tag and tabindex are refused until FORM-a and SELD-R2's
 * focusability package, so the focus dimension is exercised on the linked tree directly. No selector here tests tabindex.
 */
function withFocusable(root: LinkedElement, focusable: readonly string[]): LinkedElement {
  const children = root.children.map((c) => (c.kind === 'element' ? withFocusable(c, focusable) : c));
  return { ...root, children, attributes: focusable.includes(root.address) ? new Map([...root.attributes, ['tabindex', '0']]) : root.attributes };
}

const ENV = { direction: 'ltr' as const, rootFont: 'ua-default' as const, ua: referenceDataset() };

/** The rules and linked case trees of the document, f focusable, with each case's partition built as project.ts builds it. */
function partitions(faults: Partial<CompilerFaults> = {}, css = CSS, focusable: readonly string[] = ['f'], body = tree) {
  const record = internalRecord(compile({}, css, body));
  if (record === undefined || record.linked === null) throw new Error('no record');
  const src = input(css, body).snapshot.sources[0];
  if (src === undefined) throw new Error('no source');
  const rules = parseStylesheet(css, { source: src.ref, start: 0, end: css.length }, { id: 's', owner: DOC, scope: 'document' }, 0, []);
  return record.linked.cases.map((lc) => {
    const root = withFocusable(lc.root, focusable);
    const built = interactionPartition(root, (ix) => resolveTree(root, rules, { ...NO_FAULTS, ...faults }, ENV, ix), { ...NO_FAULTS, ...faults });
    return { key: lc.key, root, rules, base: resolveTree(root, rules, NO_FAULTS, ENV), ...built };
  });
}

function serialize(root: ResolvedElement): string {
  const out: string[] = [];
  const walk = (el: ResolvedElement): void => {
    out.push(`${el.element.address} ${LONGHANDS.map((p) => valueToString((el.props.get(p) as { value: Parameters<typeof valueToString>[0] }).value)).join(';')}`);
    for (const c of el.children) if (c.kind === 'element') walk(c);
  };
  walk(root);
  return out.join('\n');
}

/**
 * The fault-free resolution of each case under each state, serialized: the reference completenessFailures compares against. It
 * does not depend on the faults, so the completeness test and the plants share it rather than resolve every state three times.
 */
const DIRECT = new Map<string, string>();

/** Every reachable or forced state that resolves differently from the partition state it maps to. */
function completenessFailures(faults: Partial<CompilerFaults>): string[] {
  const failures: string[] = [];
  const none = new Set<string>();
  for (const c of partitions(faults)) {
    const p = c.partition;
    const mapped = (k: number): string => serialize(k < 0 ? c.base : (c.resolved[k] as ResolvedElement));
    const direct = (ix: InteractionState): string => {
      const key = [c.key, ...[ix.hover, ix.active, ix.focus, ix.focusVisible].map((set) => [...set].sort().join(','))].join('|');
      let out = DIRECT.get(key);
      if (out === undefined) DIRECT.set(key, (out = serialize(resolveTree(c.root, c.rules, NO_FAULTS, ENV, ix))));
      return out;
    };
    const chain = (address: string | null): Set<string> => {
      const out = new Set<string>();
      for (let a = address; a !== null;) {
        out.add(a);
        a = (p.elements.find((x) => x.address === a) as { parent: string | null }).parent;
      }
      return out;
    };
    // The focus a real pointer or keyboard gives: none, each element's tap target, and keyboard focus (with focus-visible).
    const focusable = p.elements.filter((e) => e.focusable).map((e) => e.address);
    const focusStates: [string, Set<string>, Set<string>, number][] = [['none', none, none, 0]];
    p.elements.forEach((e, j) => {
      const target = [...chain(e.address)].find((x) => focusable.includes(x)) ?? null;
      focusStates.push([`tap(${e.address})`, target === null ? none : new Set([target]), none, p.pointerFocusOf[j] as number]);
      if (e.focusable) focusStates.push([`key(${e.address})`, new Set([e.address]), new Set([e.address]), p.keyboardFocusOf[j] as number]);
    });
    const pointers: [string, number][] = [['none', -1], ...p.elements.map((e, j) => [e.address, j] as [string, number])];
    for (const [hn, hj] of pointers) {
      for (const [an, aj] of pointers) {
        for (const [fn, focus, visible, fk] of focusStates) {
          const h = hj < 0 ? 0 : (p.chainOf[hj] as number);
          const a = aj < 0 ? 0 : (p.activeChainOf[aj] as number);
          const ix = { hover: hj < 0 ? none : chain(hn), active: aj < 0 ? none : chain(an), focus, focusVisible: visible };
          if (direct(ix) !== mapped(p.combos[comboIndex(p, h, a, fk)] as number)) failures.push(`${c.key} hover(${hn}) active(${an}) ${fn}`);
        }
      }
    }
    p.elements.forEach((e, j) => {
      const one = new Set([e.address]);
      const forced: [string, InteractionState, readonly number[]][] = [
        ['hover', { hover: one, active: none, focus: none, focusVisible: none }, p.forcedHoverOf],
        ['active', { hover: none, active: one, focus: none, focusVisible: none }, p.forcedActiveOf],
        ['focus', { hover: none, active: none, focus: one, focusVisible: none }, p.forcedFocusOf],
        ['focus-visible', { hover: none, active: none, focus: none, focusVisible: one }, p.forcedFocusVisibleOf],
      ];
      for (const [name, ix, table] of forced) if (direct(ix) !== mapped(table[j] as number)) failures.push(`${c.key} forced ${name}(${e.address})`);
    });
  }
  return failures;
}

describe('interaction states: compile', () => {
  it('compiles every interaction rule on every target, with case keys and counts unchanged', () => {
    const c = compile();
    expect(otherErrors(c.diagnostics)).toEqual([]);
    const record = internalRecord(c);
    expect(record?.cases.map((x) => x.key)).toEqual(record?.linked?.cases.map((x) => x.key));
    expect(record?.cases.length).toBe(2);
    expect(record?.cases[0]?.partition?.candidates).toEqual({ hover: ['a', 'card', 'title', 's1', 's2', 'x', 'y', 'n'], active: ['a'], focus: ['title', 'f'], focusVisible: ['f', 'g'] });
    // Nothing is focusable in the compiled document (every focusable tag and tabindex are refused today): focus is none only.
    expect(record?.cases[0]?.partition?.dimensions.focus.length).toBe(1);
    const p = (partitions()[0] as { partition: InteractionPartition }).partition;
    // R4: hover values are the distinct chains, none first; the active dimension is none and a's chain; focus is none, a tap on
    // f (focus without focus-visible) and keyboard focus on f (with it).
    expect(p.dimensions.active.map((v) => v.set)).toEqual([[], ['a']]);
    expect(p.dimensions.focus.map((v) => [v.focus, v.focusVisible])).toEqual([[null, null], ['f', null], ['f', 'f']]);
    expect(p.combos.length).toBe(p.dimensions.hover.length * 2 * 3);
    // .x:hover .y:hover tests x only once y is hovered: the candidates grow to a fixed point.
    expect(p.dimensions.hover.map((v) => v.set)).toContainEqual(['x', 'y']);
    // A forced hover on y alone matches nothing (.x:hover .y:hover needs x): it is the none state. g's focus-visible is
    // reachable only forced (g is not focusable), so it is a forced state of its own.
    expect(p.forcedHoverOf[p.elements.findIndex((e) => e.address === 'y')]).toBe(-1);
    // f's alone (without :focus) differs from keyboard focus on f, which sets both.
    expect(p.states.filter((s) => s.kind === 'forced-focus-visible').map((s) => s.focusVisible)).toEqual(['f', 'g']);
    expect(record?.cases[1]?.partition?.candidates.hover).toContain('o');
    expect(record?.cases[0]?.partition?.candidates.hover).not.toContain('o');
  });

  it('resolves every reachable and forced state as the partition state it maps to (completeness)', () => {
    expect(completenessFailures({})).toEqual([]);
  });

  it('catches the plants interactionRuleDropped and comboStateDropped', () => {
    expect(completenessFailures({ interactionRuleDropped: true }).length).toBeGreaterThan(0);
    const combo = completenessFailures({ comboStateDropped: true });
    expect(combo.length).toBeGreaterThan(0);
    // Only combinations of two or more dimensions resolve wrongly under the plant.
    expect(combo.every((f) => !/hover\(none\) active\(none\)/.test(f))).toBe(true);
  });

  it('catches the plant interactionKeyLastDropped: a state that differs from its case in one element is not taken for the case', () => {
    const merged = completenessFailures({ interactionKeyLastDropped: true });
    expect(merged.length).toBeGreaterThan(0);
    // A plain hover on the card is lost.
    expect(merged).toContain('[["doc","open","false"]] hover(card) active(none) none');
  });

  it('forces what a real pointer and focus give for a reachable state, and one element for a forced state', () => {
    const p = (partitions()[0] as { partition: InteractionPartition }).partition;
    const card = p.states.find((s) => s.kind === 'reachable' && s.hover.join() === 'card' && s.active.length === 0 && s.focus === null);
    expect(card?.force).toEqual(['html', 'body', 'card'].map((address) => ({ address, pseudo: 'hover' })));
    const pressed = p.states.find((s) => s.kind === 'reachable' && s.hover.length === 0 && s.active.join() === 'a' && s.focus === 'f');
    expect(pressed?.force).toEqual([...['html', 'body', 'a'].map((address) => ({ address, pseudo: 'active' })), { address: 'f', pseudo: 'focus' }]);
    const g = p.states.find((s) => s.kind === 'forced-focus-visible' && s.focusVisible === 'g');
    expect(g?.force).toEqual([{ address: 'g', pseudo: 'focus-visible' }]);
  });

  it('checks every state as it checks the case: a refusal only a hover state reaches is reported', () => {
    expect(otherErrors(compile({}, `${CSS}\nhtml { width: 300px; }`).diagnostics)).toEqual([]);
    const bad = compile({}, `${CSS}\nhtml:active { position: absolute; }`);
    expect(errors(bad.diagnostics).some((m) => m.includes('position: absolute on the root element html'))).toBe(true);
  });

  it('checks in a state every box whose own checks read what the state changes: its ancestors, its descendants, and the fields and absolute boxes that read beyond them', () => {
    type Body = Parameters<Parameters<typeof inputFor>[1]>[0];
    const refused = (faults: Partial<CompilerFaults>, css: string, body: (r: Body) => ElementNode[], what: string): boolean => errors(compile(faults, `${BODY}${css}`, body).diagnostics).some((m) => m.includes(what));
    // The parent reads whether it holds inline content; only the child's hover makes it inline.
    const parent = (r: Body): ElementNode[] => [div(r, 'p', ['p'], [div(r, 'c', ['c'], [text(r, 'ct', 'XX')])])];
    const parentCss = '.p { text-align-last: right; } .c:hover { display: inline; }';
    expect(refused({}, parentCss, parent, 'text-align-last: right on p,')).toBe(true);
    expect(refused({ stateRegionAncestorsDropped: true }, parentCss, parent, 'text-align-last: right on p,')).toBe(false);
    // The child inherits what the parent's hover sets.
    expect(refused({}, '.p:hover { text-align-last: right; }', parent, 'text-align-last: right on c,')).toBe(true);
    // An absolute box reads its fieldset's legend, beside it; only the legend's hover renders it.
    const fieldset = (r: Body): ElementNode[] => [{ ...div(r, 'fs', ['fs'], [{ ...div(r, 'l', ['l'], [text(r, 'lt', 'XX')]), tag: 'legend' } as ElementNode, div(r, 'ab', ['ab'])]), tag: 'fieldset' } as ElementNode];
    const fieldsetCss = '.fs { position: relative; } .ab { position: absolute; top: 5px; width: 10px; height: 10px; } .l { float: left; } .l:hover { float: none; }';
    expect(refused({}, fieldsetCss, fieldset, 'top on the absolutely positioned ab')).toBe(true);
    expect(refused({ stateRegionReadsIgnored: true }, fieldsetCss, fieldset, 'top on the absolutely positioned ab')).toBe(false);
    // The same absolute box inside a box the legend's hover leaves alone: the walk still enters that box to reach it.
    const wrapped = (r: Body): ElementNode[] => [{ ...div(r, 'fs', ['fs'], [{ ...div(r, 'l', ['l'], [text(r, 'lt', 'XX')]), tag: 'legend' } as ElementNode, div(r, 'w', ['w'], [div(r, 'ab', ['ab'])])]), tag: 'fieldset' } as ElementNode];
    expect(refused({}, fieldsetCss, wrapped, 'top on the absolutely positioned ab')).toBe(true);
    expect(refused({ stateWalkReadersSkipped: true }, fieldsetCss, wrapped, 'top on the absolutely positioned ab')).toBe(false);
    // An img keeps its refused ::after beside the tree, so a sibling's hover changes that and leaves the img's own props the case's.
    const img = (r: Body): ElementNode[] => [div(r, 'a', ['a']), { ...div(r, 'i', ['i']), tag: 'img' } as ElementNode];
    const imgCss = '.a:hover { padding-left: 1px; } .a:hover + .i::after { content: "x"; }';
    expect(refused({}, imgCss, img, 'content: "x" on i::after')).toBe(true);
    expect(refused({ stateRegionSideTablesIgnored: true }, imgCss, img, 'content: "x" on i::after')).toBe(false);
  });

  it("resolves an element in a state from its case's cascade only where no interactive rule matches it differently and its parent is the case's", () => {
    type Body = Parameters<Parameters<typeof inputFor>[1]>[0];
    const refused = (faults: Partial<CompilerFaults>, css: string, body: (r: Body) => ElementNode[], what: string): boolean => errors(compile(faults, `${BODY}${css}`, body).diagnostics).some((m) => m.includes(what));
    const parent = (r: Body): ElementNode[] => [div(r, 'p', ['p'], [div(r, 'c', ['c'], [text(r, 'ct', 'XX')])])];
    // A rule testing the parent's hover reaches the child, whose own props and parent stay the case's.
    const reached = '.p:hover .c { text-align-last: right; }';
    expect(refused({}, reached, parent, 'text-align-last: right on c,')).toBe(true);
    expect(refused({ stateCascadeInteractiveIgnored: true }, reached, parent, 'text-align-last: right on c,')).toBe(false);
    // The child inherits what the parent's hover sets: its own rules match as in the case.
    const inherited = '.p:hover { text-align-last: right; }';
    expect(refused({}, inherited, parent, 'text-align-last: right on c,')).toBe(true);
    expect(refused({ stateCascadeParentIgnored: true }, inherited, parent, 'text-align-last: right on c,')).toBe(false);
  });

  it('refuses direction in an interaction rule; :active and :focus-within compile, and :target stays refused', () => {
    expect(errors(compile({}, `${BODY}.a:hover { direction: rtl; }`).diagnostics)).toEqual(['DRAGON_UNSUPPORTED_SELECTOR direction in a rule that tests :hover, :active, :focus or :focus-visible is not supported: direction is resolved before the interaction states']);
    expect(errors(compile({}, `${BODY}.a:active { width: 1px; }`).diagnostics)).toEqual([]);
    // Decided by which element has :focus, it is gated as :focus is.
    expect(errors(compile({}, `${BODY}.a:focus-within { width: 1px; }`).diagnostics)).toEqual(errors(compile({}, `${BODY}.a:focus { width: 1px; }`).diagnostics));
    expect(errors(compile({}, `${BODY}.a:focus-within { direction: rtl; }`).diagnostics)[0]).toMatch(/^DRAGON_UNSUPPORTED_SELECTOR direction in a rule that tests/);
    for (const [within, focus] of [['.a:focus-within .b', '.a:focus .b'], [':is(.a):has(:focus-within)', ':is(.a):has(:focus)'], ['.a:not(:focus-within)', '.a:not(:focus)'], ['.a:nth-child(1 of :focus-within)', '.a:nth-child(1 of :focus)']]) {
      expect(errors(compile({}, `${BODY}${within} { width: 1px; }`).diagnostics), within).toEqual(errors(compile({}, `${BODY}${focus} { width: 1px; }`).diagnostics));
    }
    expect(errors(compile({}, `${BODY}.a:target { width: 1px; }`).diagnostics)[0]).toMatch(/^DRAGON_UNSUPPORTED_SELECTOR :target depends on user interaction/);
  });
});

describe('interaction states: the native profile gate (SELD-R2 PR 5, gateInteractionFeatures)', () => {
  const NATIVE_TARGETS = { web: {}, ios: { minimum: '15.0' }, android: { minSdk: 31 } };
  const row = (p: 'hover' | 'active' | 'focus' | 'focus-visible', i: 'forced-only' | 'keyboard' | 'mouse' | 'touch'): ProfileRow => ({ feature: interactionRowFeature(p), context: interactionContext(i), status: 'exact', proofs: [] });
  const FOCUS_ROWS = [row('focus', 'forced-only'), row('focus-visible', 'forced-only')];
  const withRows = (rows: readonly ProfileRow[]): Required<SupportProfiles> => ({
    web: COMMITTED_PROFILES.web,
    ios: { ...COMMITTED_PROFILES.ios, rows: [...COMMITTED_PROFILES.ios.rows, ...rows] },
    android: { ...COMMITTED_PROFILES.android, rows: [...COMMITTED_PROFILES.android.rows, ...rows] },
  });
  const attr = (name: string, value: string) => ({ name, value: [{ when: always, value }], origin: { kind: 'unlocated', reason: 'test' } as const });
  /** One element f, its tag and attributes given, under the focus rules. */
  const doc = (tag: string, attrs: readonly (readonly [string, string])[], css: string): FrontEndResult =>
    inputFor(`${BODY}.f { display: block; width: 10px; height: 10px; } ${css}`, (r) => [{ ...div(r, 'f', ['f']), tag, attributes: attrs.map(([n, v]) => attr(n, v)) } as ElementNode]);
  const gated = (input: FrontEndResult, supportProfiles: Required<SupportProfiles>, opts: { faults?: Partial<CompilerFaults>; profiles?: 'enforce' | 'derive'; lanes?: boolean } = {}) =>
    createProjectWith({ projectId: 'test', targets: NATIVE_TARGETS }, { faults: { ...NO_FAULTS, ...opts.faults }, profiles: opts.profiles ?? 'enforce', direction: 'ltr', supportProfiles, ...(opts.lanes === true ? { interactionLanes: true } : {}) }).compile(input);
  const gateErrors = (ds: readonly Diagnostic[]) => errors(ds).filter((m) => m.includes('no passing device proof of'));
  const FOCUS_CSS = '.f:focus { width: 80px; } .f:focus-visible { height: 7px; }';

  it('accepts forced-only :focus and :focus-visible on native where the profile has their forced-only rows', () => {
    const c = gated(doc('div', [], FOCUS_CSS), withRows(FOCUS_ROWS));
    expect(errors(c.diagnostics)).toEqual([]);
    const states = c.targets as Record<string, string>;
    expect([states.ios, states.android]).not.toContain('blocked');
    const record = internalRecord(c);
    if (record === undefined || record.linked === null) throw new Error('no linked cases');
    expect(anyFocusable(record.linked.cases)).toBe(false);
  });

  it('refuses them where a forced-only row is missing, naming each missing row and the profile revision', () => {
    const rev = (t: 'ios' | 'android') => COMMITTED_PROFILES[t].revision;
    expect(gateErrors(gated(doc('div', [], FOCUS_CSS), COMMITTED_PROFILES).diagnostics)).toEqual((['ios', 'android'] as const).flatMap((t) => [
      `DRAGON_UNSUPPORTED_SELECTOR [${t}] :focus is not supported on ${t}: no passing device proof of selector:pseudo-class(:focus) in interaction/forced-only (support profile ${rev(t)})`,
      `DRAGON_UNSUPPORTED_SELECTOR [${t}] :focus-visible is not supported on ${t}: no passing device proof of selector:pseudo-class(:focus-visible) in interaction/forced-only (support profile ${rev(t)})`,
    ]));
    // Each pseudo-class of a rule needs its own row: with :focus proven alone, :focus-visible is still refused, and so is a rule with both.
    const c = gated(doc('div', [], `${FOCUS_CSS} .f:focus:focus-visible { margin-top: 1px; }`), withRows([row('focus', 'forced-only')]));
    expect(gateErrors(c.diagnostics).filter((m) => m.includes('[ios]'))).toEqual([
      `DRAGON_UNSUPPORTED_SELECTOR [ios] :focus-visible is not supported on ios: no passing device proof of selector:pseudo-class(:focus-visible) in interaction/forced-only (support profile ${rev('ios')})`,
      `DRAGON_UNSUPPORTED_SELECTOR [ios] :focus, :focus-visible is not supported on ios: no passing device proof of selector:pseudo-class(:focus-visible) in interaction/forced-only (support profile ${rev('ios')})`,
    ]);
    const d = gated(doc('div', [], FOCUS_CSS), COMMITTED_PROFILES).diagnostics.find((x) => x.target === 'ios' && x.code === 'DRAGON_UNSUPPORTED_SELECTOR');
    expect(d?.profile).toEqual({ target: 'ios', profileRevision: rev('ios'), feature: 'selector:pseudo-class(:focus)', context: 'interaction/forced-only', status: 'unsupported' });
  });

  /** The gate's refusal of :focus where an input can focus an element: the keyboard, mouse and touch rows are missing. */
  const reachableFocus = (t: string) => `DRAGON_UNSUPPORTED_SELECTOR [${t}] :focus is not supported on ${t}: no passing device proof of selector:pseudo-class(:focus) in interaction/keyboard, selector:pseudo-class(:focus) in interaction/mouse, selector:pseudo-class(:focus) in interaction/touch (support profile ${COMMITTED_PROFILES[t as 'ios'].revision})`;

  it('refuses :focus where an element of the case is focusable (a with href, a valid tabindex), since a key, tap or click reaches it', () => {
    for (const [tag, attrs] of [['a', [['href', '#']]], ['div', [['tabindex', '0']]], ['span', [['tabindex', '-1']]]] as const) {
      const input = doc(tag, attrs, '.f:focus { width: 80px; }');
      const c = gated(input, withRows(FOCUS_ROWS));
      expect(gateErrors(c.diagnostics), tag).toEqual(['ios', 'android'].map(reachableFocus));
      // The refusal comes from the linked case's focusability, not from a missing case list.
      const record = internalRecord(c);
      if (record === undefined || record.linked === null) throw new Error(`${tag}: no linked cases`);
      expect(anyFocusable(record.linked.cases), tag).toBe(true);
    }
    // A tabindex that is not a valid integer makes nothing focusable.
    const record = internalRecord(gated(doc('div', [['tabindex', 'x']], FOCUS_CSS), withRows(FOCUS_ROWS)));
    expect(record?.linked === null || record === undefined ? null : anyFocusable(record.linked.cases)).toBe(false);
    expect(anyFocusable(null)).toBe(true);
  });

  it('still refuses :hover and :active natively, even with every forced-only row: any element can be hovered or pressed', () => {
    const all = withRows((['hover', 'active', 'focus', 'focus-visible'] as const).map((p) => row(p, 'forced-only')));
    for (const p of ['hover', 'active'] as const) {
      expect(gateErrors(gated(doc('div', [], `.f:${p} { width: 80px; }`), all).diagnostics), p).toEqual(['ios', 'android'].map((t) => `DRAGON_UNSUPPORTED_SELECTOR [${t}] :${p} is not supported on ${t}: no passing device proof of selector:pseudo-class(:${p}) in interaction/mouse, selector:pseudo-class(:${p}) in interaction/touch (support profile ${COMMITTED_PROFILES[t as 'ios'].revision})`));
    }
    expect(interactionInputs('hover', false)).toEqual(['mouse', 'touch']);
    expect(interactionInputs('active', false)).toEqual(['mouse', 'touch']);
    expect(interactionInputs('focus', false)).toEqual(['forced-only']);
    expect(interactionInputs('focus-visible', true)).toEqual(['keyboard', 'mouse', 'touch']);
  });

  it('counts every element Chrome 145 may focus as focusable, failing closed: an iframe, contenteditable, any unlisted tag', () => {
    // An iframe is focused by a click into it, so :focus on one is refused with the forced-only rows present. (A rule with no
    // declaration changes no state's output, so no gate refuses it, as the literal refusal before the gate did not.)
    for (const css of ['.f:focus { width: 80px; }', '.f:focus { } .f:focus-visible { height: 7px; }']) {
      const want = css.includes('focus-visible') ? ['ios', 'android'].map((t) => reachableFocus(t).replaceAll(':focus', ':focus-visible')) : ['ios', 'android'].map(reachableFocus);
      expect(gateErrors(gated(doc('iframe', [], css), withRows(FOCUS_ROWS)).diagnostics), css).toEqual(want);
    }
    expect(gateErrors(gated(doc('div', [['contenteditable', '']], '.f:focus { width: 80px; }'), withRows(FOCUS_ROWS)).diagnostics)).toEqual(['ios', 'android'].map(reachableFocus));
    const el = (tag: string, attrs: readonly (readonly [string, string])[] = []): LinkedElement => ({ tag, attributes: new Map(attrs) }) as unknown as LinkedElement;
    for (const tag of ['iframe', 'button', 'input', 'select', 'textarea', 'summary', 'audio', 'video', 'area', 'details', 'object', 'embed', 'no-such-tag']) expect(isFocusable(el(tag)), tag).toBe(true);
    for (const v of ['', 'true', 'plaintext-only']) expect(isFocusable(el('div', [['contenteditable', v]])), v).toBe(true);
    expect(isFocusable(el('div', [['contenteditable', 'false']]))).toBe(false);
    expect(isFocusable(el('input', [['type', 'hidden'], ['tabindex', '0']]))).toBe(false);
    for (const tag of ['div', 'span', 'p', 'img', 'svg', 'label', 'a']) expect(isFocusable(el(tag)), tag).toBe(false);
  });

  it('counts a rule that may make a scroller as focus reachable: Chrome 145 keyboard-focuses a scroller with no focusable child', () => {
    const scroller = (css: string): FrontEndResult => inputFor(`${BODY}${css}`, (r) => [div(r, 's', ['s'], [div(r, 'tall', ['tall'])])]);
    const tall = '.tall { height: 100px; } ';
    for (const css of ['.s { overflow: auto; height: 20px; }', '.s { overflow-y: scroll; height: 20px; }', '.s { overflow-x: hidden; height: 20px; }', '.s { --o: auto; overflow: var(--o); height: 20px; }']) {
      const c = gated(scroller(`${tall}${css} .s:focus { width: 80px; }`), withRows(FOCUS_ROWS));
      expect(gateErrors(c.diagnostics), css).toEqual(['ios', 'android'].map(reachableFocus));
      const record = internalRecord(c);
      if (record === undefined || record.linked === null) throw new Error(`${css}: no linked cases`);
      // No element is focusable on its own; the rules alone make focus reachable.
      expect(anyFocusable(record.linked.cases), css).toBe(false);
    }
    // overflow visible or clip never scrolls, so forced-only focus is still accepted there.
    for (const css of ['.s { overflow: visible; height: 20px; }', '.s { overflow: clip; height: 20px; }']) {
      expect(gateErrors(gated(scroller(`${tall}${css} .s:focus { width: 80px; }`), withRows(FOCUS_ROWS)).diagnostics), css).toEqual([]);
    }
    const rulesOf = (css: string) => {
      const src = input(css, tree).snapshot.sources[0];
      if (src === undefined) throw new Error('no source');
      return parseStylesheet(css, { source: src.ref, start: 0, end: css.length }, { id: 's', owner: DOC, scope: 'document' }, 0, []);
    };
    expect(rulesMayScroll(rulesOf('.s { width: 1px; overflow: visible; }'))).toBe(false);
    expect(rulesMayScroll(rulesOf('.s { overflow: hidden; }'))).toBe(true);
  });

  it('requires the keyboard row for :focus with a focusable element, which no device lane proves yet', () => {
    const pointer = (['focus', 'focus-visible'] as const).flatMap((p) => [row(p, 'mouse'), row(p, 'touch')]);
    expect(gateErrors(gated(doc('div', [['tabindex', '0']], '.f:focus { width: 80px; }'), withRows(pointer)).diagnostics)).toEqual(['ios', 'android'].map((t) =>
      `DRAGON_UNSUPPORTED_SELECTOR [${t}] :focus is not supported on ${t}: no passing device proof of selector:pseudo-class(:focus) in interaction/keyboard (support profile ${COMMITTED_PROFILES[t as 'ios'].revision})`));
    // The committed profiles prove no keyboard, mouse or touch row.
    for (const t of ['ios', 'android'] as const) {
      expect(COMMITTED_PROFILES[t].rows.filter((r) => /^interaction\/(keyboard|mouse|touch)$/.test(r.context)), t).toEqual([]);
      expect(provesPointerRow(COMMITTED_PROFILES[t]), t).toBe(false);
    }
  });

  it('runs the hit model (R13) outside the lanes once a profile proves a pointer row, so an accepted :hover is still refused beside a float', () => {
    const hover = withRows([row('hover', 'mouse'), row('hover', 'touch')]);
    expect(provesPointerRow(hover.ios)).toBe(true);
    const floated = inputFor(`${BODY}.g { width: 100px; } .f { float: left; width: 20px; height: 10px; } .k:hover { background-color: #0c0; }`, (r) => [div(r, 'k', ['k']), div(r, 'g', ['g'], [div(r, 'f', ['f'])])]);
    const found = errors(gated(floated, hover).diagnostics);
    expect(found.filter((m) => m.includes('no passing device proof of'))).toEqual([]);
    expect(found).toEqual(['ios', 'android'].map((t) => `DRAGON_UNSUPPORTED_SELECTOR [${t}] :hover needs Dragon hit testing through the float f, which is not built yet (package FLT hit model)`));
    expect(errors(gated(floated, hover, { faults: { hitUnmodelledNotRefused: true } }).diagnostics)).toEqual([]);
  });

  it('a derive compile reads no profile, so it refuses forced-only focus too; a lanes compile records the gate as lane-only', () => {
    expect(gateErrors(gated(doc('div', [], '.f:focus { width: 80px; }'), withRows(FOCUS_ROWS), { profiles: 'derive' }).diagnostics)).toEqual(['ios', 'android'].map((t) => `DRAGON_UNSUPPORTED_SELECTOR [${t}] :focus is not supported on ${t}: no passing device proof of selector:pseudo-class(:focus) in interaction/forced-only (a derive compile reads no support profile)`));
    const lanes = (profiles: Required<SupportProfiles>) => gated(doc('div', [], FOCUS_CSS), profiles, { lanes: true });
    expect([laneOnlyNative(lanes(withRows(FOCUS_ROWS)), 'ios'), laneOnlyNative(lanes(withRows(FOCUS_ROWS)), 'android')]).toEqual([false, false]);
    expect([laneOnlyNative(lanes(COMMITTED_PROFILES), 'ios'), laneOnlyNative(lanes(COMMITTED_PROFILES), 'android')]).toEqual([true, true]);
    expect(errors(lanes(COMMITTED_PROFILES).diagnostics)).toEqual([]);
  });

  it('keeps the refusals where the old literal refusal stood: before the value checks', () => {
    // An ios profile without the width rows: the value check refuses width there, and splices its refusal in after the gate's.
    const noWidth: Required<SupportProfiles> = { ...COMMITTED_PROFILES, ios: { ...COMMITTED_PROFILES.ios, rows: COMMITTED_PROFILES.ios.rows.filter((r) => !r.feature.startsWith('width:')) } };
    const codes = gated(doc('div', [], '.f:hover { height: 8px; }'), noWidth).diagnostics.filter((d) => d.target === 'ios' && d.severity === 'error').map((d) => d.code);
    expect(codes).toEqual(['DRAGON_UNSUPPORTED_SELECTOR', 'DRAGON_UNSUPPORTED_VALUE']);
  });

  it('catches the plant interactionRowIgnored', () => {
    const input = doc('div', [], '.f:hover { width: 80px; } .f:focus { height: 7px; }');
    expect(gateErrors(gated(input, COMMITTED_PROFILES).diagnostics).length).toBe(4);
    expect(gateErrors(gated(input, COMMITTED_PROFILES, { faults: { interactionRowIgnored: true } }).diagnostics)).toEqual([]);
  });
});

describe('interaction states: what no target can carry yet', () => {
  it('refuses every interaction rule on native outside the lanes, naming the missing profile rows, and compiles it on web', () => {
    const css = `${BODY}.a:active { background-color: #0c0; } .card:hover .title { width: 60px; }`;
    const c = compile({}, css, tree, TARGETS, 'enforce', false);
    expect(errors(c.diagnostics)).toEqual([
      `DRAGON_UNSUPPORTED_SELECTOR [ios] :active is not supported on ios: no passing device proof of selector:pseudo-class(:active) in interaction/mouse, selector:pseudo-class(:active) in interaction/touch (support profile ${COMMITTED_PROFILES.ios.revision})`,
      `DRAGON_UNSUPPORTED_SELECTOR [ios] :hover is not supported on ios: no passing device proof of selector:pseudo-class(:hover) in interaction/mouse, selector:pseudo-class(:hover) in interaction/touch (support profile ${COMMITTED_PROFILES.ios.revision})`,
      `DRAGON_UNSUPPORTED_SELECTOR [android] :active is not supported on android: no passing device proof of selector:pseudo-class(:active) in interaction/mouse, selector:pseudo-class(:active) in interaction/touch (support profile ${COMMITTED_PROFILES.android.revision})`,
      `DRAGON_UNSUPPORTED_SELECTOR [android] :hover is not supported on android: no passing device proof of selector:pseudo-class(:hover) in interaction/mouse, selector:pseudo-class(:hover) in interaction/touch (support profile ${COMMITTED_PROFILES.android.revision})`,
    ]);
    const states = c.targets as Record<string, string>;
    expect([states.ios, states.android]).toEqual(['blocked', 'blocked']);
    expect(c.outputs.web.kind).toBe('ready');
    expect(errors(compile({}, css, tree, { web: {} }, 'enforce', false).diagnostics)).toEqual([]);
    // The lanes compile the states on native; a document without interaction rules is not refused anywhere.
    expect(errors(compile({}, css).diagnostics)).toEqual([]);
    expect(errors(compile({}, `${BODY}.a { width: 1px; }`, tree, TARGETS, 'enforce', false).diagnostics)).toEqual([]);
    // A lanes compile records the targets a user's compile refuses, so its cases prove no native profile row (profile-rows.ts).
    expect(laneOnlyNative(compile({}, css), 'ios')).toBe(true);
    expect(laneOnlyNative(compile({}, css), 'android')).toBe(true);
    expect(laneOnlyNative(compile({}, `${BODY}.a { width: 1px; }`), 'ios')).toBe(false);
    expect(laneOnlyNative(compile({}, css, tree, { web: {}, ios: { minimum: '15.0' } } as { readonly web: object }), 'android')).toBe(false);
  });

  it('refuses transition and animation declarations in an interaction rule on every target, as before SELD-R2', () => {
    const refused = (property: string): string => `DRAGON_UNSUPPORTED_SELECTOR ${property} in a rule that tests :hover, :active, :focus or :focus-visible is not supported: transitions and animations are resolved without the interaction states (a later SELD-R2 package)`;
    const keyframes = '@keyframes k { from { width: 10px; } to { width: 20px; } } ';
    expect(errors(compile({}, `${BODY}.a:hover { width: 60px; transition: width 1s linear; }`, tree, { web: {} }).diagnostics)).toEqual([refused('transition')]);
    expect(errors(compile({}, `${BODY}${keyframes}.a { animation: k 1s; } .a:hover { animation-play-state: paused; }`, tree, { web: {} }).diagnostics)).toEqual([refused('animation-play-state')]);
    expect(errors(compile({}, `${BODY}${keyframes}:is(.a:focus) { animation: k 1s; }`, tree, { web: {} }).diagnostics)).toEqual([refused('animation')]);
    expect(errors(compile({}, `${BODY}.a:active { transition-duration: 1s; }`, tree, { web: {} }).diagnostics)).toEqual([refused('transition-duration')]);
    // A transition set outside the interaction rule compiles: the browser runs it when a state rule changes the property.
    expect(errors(compile({}, `${BODY}.a { transition: width 1s linear; } .a:hover { width: 60px; }`, tree, { web: {} }).diagnostics)).toEqual([]);
  });
});

describe('interaction states: collapse and cap (R5, R7)', () => {
  const flat = (n: number) => (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => Array.from({ length: n }, (_, i) => div(r, `e${i}`, ['e']));

  it('stores states that resolve alike once, and keeps every combination they stand for', () => {
    // Hovering p or p2 gives q the same style: one state, two hover values. A :focus that changes nothing collapses to none.
    const css = '.q { width: 10px; } .p:hover .q, .p2:hover .q { width: 20px; } .z { width: 60px; } .z:focus { width: 60px; }';
    const body = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [div(r, 'p', ['p'], [div(r, 'q1', ['q'])]), div(r, 'p2', ['p2'], [div(r, 'q2', ['q'])]), div(r, 'z', ['z'])];
    const p = (partitions({}, css, ['z'], body)[0] as { partition: InteractionPartition }).partition;
    expect(p.dimensions.hover.length).toBe(3);
    expect(p.dimensions.focus.map((v) => v.focus)).toEqual([null, 'z']);
    // q1 and q2 differ, so p and p2 are two states; every focus value of each collapses into it (6 combinations, 2 states).
    expect(p.states.filter((s) => s.kind === 'reachable').length).toBe(2);
    expect(p.combos).toEqual([-1, -1, 0, 0, 1, 1]);
    expect(stateMembers(p).map((m) => m.length)).toEqual([2, 2]);
    const same = '.q { width: 10px; } .p:hover .q1, .p2:hover .q1 { width: 20px; }';
    const one = internalRecord(compile({}, same, (r) => [div(r, 'p', ['p'], [div(r, 'q1', ['q1'])]), div(r, 'p2', ['p2'])]))?.cases[0]?.partition as InteractionPartition;
    expect(one.states.map((s) => s.kind)).toEqual(['reachable']);
    expect(stateMembers(one)[0]?.map((m) => m.hover)).toEqual([['p']]);
  });

  it('refuses more than 256 reachable states in one app assignment, and compiles 255', () => {
    const css = (n: number) => BODY + Array.from({ length: n }, (_, i) => `.e:nth-child(${i + 1}):hover { width: ${i + 1}px; } .e:nth-child(${i + 1}):active { height: ${i + 1}px; }`).join('\n');
    // n siblings, each with its own hover and active style: (n + 1)^2 - 1 combinations, all distinct.
    expect(otherErrors(compile({}, css(15), flat(15), { web: {} }).diagnostics)).toEqual([]);
    expect(internalRecord(compile({}, css(15), flat(15), { web: {} }))?.cases[0]?.interaction.filter((i) => i.value.kind === 'reachable').length).toBe(255);
    const over = compile({}, css(16), flat(16), { web: {} });
    expect(otherErrors(over.diagnostics)).toEqual(['DRAGON_UNSUPPORTED_SELECTOR more than 256 interaction states in the case open=false; at most 256 are compiled (package SELD-R2s)', 'DRAGON_UNSUPPORTED_SELECTOR more than 256 interaction states in the case open=true; at most 256 are compiled (package SELD-R2s)']);
    expect(over.outputs.web.kind).toBe('blocked');
  });

  it('refuses more than 4096 combinations without resolving them', () => {
    // 65 siblings with their own hover and active styles: 66 × 66 = 4356 combinations.
    const css = (n: number) => BODY + Array.from({ length: n }, (_, i) => `.e:nth-child(${i + 1}):hover { width: ${i + 2}px; } .e:nth-child(${i + 1}):active { height: ${i + 2}px; }`).join('\n');
    const started = Date.now();
    expect(otherErrors(compile({}, css(65), flat(65), { web: {} }).diagnostics)[0]).toBe('DRAGON_UNSUPPORTED_SELECTOR 4356 interaction combinations, above the 4096 Dragon resolves, in the case open=false; at most 256 are compiled (package SELD-R2s)');
    expect(Date.now() - started).toBeLessThan(20_000);
  });
});

const elementAt = (el: ResolvedElement, address: string): ResolvedElement | undefined => {
  if (el.element.address === address) return el;
  for (const c of el.children) {
    const found = c.kind === 'element' ? elementAt(c, address) : undefined;
    if (found !== undefined) return found;
  }
  return undefined;
};

describe('interaction states: hit model (R13)', () => {
  const css = BODY + '.h { width: 10px; height: 10px; transform: rotate(5deg); } .k:hover { background-color: #0c0; }';
  const body = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [div(r, 'h', ['h']), div(r, 'k', ['k'])];

  // hit-report.test.ts proves these against Chrome over transform-hit-scale and the opacity cases.
  it('compiles an interaction rule on native through a scale or translate transform, opacity and box-shadow', () => {
    const pressed = `${BODY}.card { height: 20px; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3); } .k { height: 20px; } .k:active { transform: scale(0.97); opacity: 0.85; } .k:focus-visible { outline: 2px solid #0969da; }`;
    const two = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [div(r, 'card', ['card']), div(r, 'k', ['k'])];
    expect(errors(compile({}, pressed, two, TARGETS, 'derive').diagnostics).filter((m) => m.includes('needs Dragon hit testing'))).toEqual([]);
    for (const t of ['translate(10px, 5%)', 'translateY(-4px) scale(1.5)', 'matrix(2, 0, 0, 0.5, 3, 4)', 'rotate(0deg) scale(0.5)']) {
      const found = errors(compile({}, css.replace('rotate(5deg)', t), body, TARGETS, 'derive').diagnostics);
      expect(found.filter((m) => m.includes('needs Dragon hit testing')), t).toEqual([]);
    }
    for (const extra of ['.h { opacity: 0; }', '.h { opacity: 0.5; }', '.h { box-shadow: 0 0 0 30px #000; }']) {
      expect(errors(compile({}, css.replace('transform: rotate(5deg);', '') + extra, body, TARGETS, 'derive').diagnostics), extra).toEqual([]);
    }
  });

  it('still refuses a rotation, a matrix that rotates and an individual transform by name', () => {
    for (const t of ['scale(0.97) rotate(1deg)', 'matrix(0, 1, -1, 0, 0, 0)', 'rotate(180deg)']) {
      expect(errors(compile({}, css.replace('rotate(5deg)', t), body, TARGETS, 'derive').diagnostics), t).toEqual([
        'DRAGON_UNSUPPORTED_SELECTOR [ios] :hover needs Dragon hit testing through transform on h, which is not built yet (package SELD-R2b)',
        'DRAGON_UNSUPPORTED_SELECTOR [android] :hover needs Dragon hit testing through transform on h, which is not built yet (package SELD-R2b)',
      ]);
    }
    expect(errors(compile({}, css.replace('transform: rotate(5deg);', 'scale: 0.5;'), body, TARGETS, 'derive').diagnostics)).toEqual([
      'DRAGON_UNSUPPORTED_SELECTOR [ios] :hover needs Dragon hit testing through scale on h, which is not built yet (package SELD-R2b)',
      'DRAGON_UNSUPPORTED_SELECTOR [android] :hover needs Dragon hit testing through scale on h, which is not built yet (package SELD-R2b)',
    ]);
  });

  it('refuses a flip and a translate after a scale by name, and models a translate before a scale', () => {
    const ops = (fn: 'scale' | 'translate', a: number, b: number) => ({ fn, x: { kind: 'px', px: fn === 'translate' ? a : 0, percent: 0 }, y: { kind: 'px', px: fn === 'translate' ? b : 0, percent: 0 }, angle: 0, sx: fn === 'scale' ? a : 1, sy: fn === 'scale' ? b : 1 }) as never;
    expect(hitTransformRefusal('h', [ops('scale', 1, -1)])).toBe('h flips, and the hit table models scales by positive factors only (SELD-R2b)');
    expect(hitTransformRefusal('h', [ops('scale', 1.25, 1.25), ops('translate', 4, 2)])).toBe('h translates after it scales, and the hit table models a translate before a scale only (SELD-R2b)');
    expect(hitTransformRefusal('h', [ops('translate', 4, 2), ops('scale', 1.25, 1.25)])).toBeNull();
  });

  it('models a transform exactly when rt-hit.ts does, over the functions the lowering writes', () => {
    for (const t of ['none', 'translate(10px, 5%)', 'scale(0.97)', 'scaleY(-1) translateX(3px)', 'matrix(2, 0, 0, 0.5, 3, 4)', 'matrix(-1, 0, 0, 1, 0, 0)', 'rotate(0deg)', 'rotate(90deg)', 'rotate(360deg)', 'scale(2) rotate(-30deg)', 'matrix(0, 1, -1, 0, 0, 0)', 'scale(-1, 1)', 'scale(0.5) translate(2px, 1px)', 'translate(2px, 1px) scale(0.5)', 'scale(1) translate(2px)', 'scale(0)']) {
      const root = internalRecord(compile({}, css.replace('rotate(5deg)', t), body, TARGETS, 'derive'))?.cases[0]?.resolved as ResolvedElement;
      const h = elementAt(root, 'h');
      const v = h?.props.get('transform')?.value;
      if (h === undefined || v === undefined) throw new Error(`${t}: no transform on h`);
      const ops = elementOps(h);
      expect([t, HIT_MODELLED.get('transform')?.(v)], t).toEqual([t, hitTransformRefusal('h', ops) === null]);
    }
  });

  // The enforced profiles compile rotate(), so R13 refuses it in both modes.
  it('refuses an interaction rule on native in a case with an unmodelled paint fact, and not on web', () => {
    expect(otherErrors(compile({}, css, body, TARGETS, 'derive').diagnostics)).toEqual([
      'DRAGON_UNSUPPORTED_SELECTOR [ios] :hover needs Dragon hit testing through transform on h, which is not built yet (package SELD-R2b)',
      'DRAGON_UNSUPPORTED_SELECTOR [android] :hover needs Dragon hit testing through transform on h, which is not built yet (package SELD-R2b)',
    ]);
    const web = compile({}, css, body, { web: {} }, 'derive');
    expect(otherErrors(web.diagnostics)).toEqual([]);
    expect(errors(compile({}, css, body).diagnostics).filter((m) => m.startsWith('DRAGON_UNSUPPORTED_SELECTOR'))).toEqual([
      'DRAGON_UNSUPPORTED_SELECTOR [ios] :hover needs Dragon hit testing through transform on h, which is not built yet (package SELD-R2b)',
      'DRAGON_UNSUPPORTED_SELECTOR [android] :hover needs Dragon hit testing through transform on h, which is not built yet (package SELD-R2b)',
    ]);
    expect(otherErrors(compile({}, css.replace('transform: rotate(5deg);', ''), body, TARGETS, 'derive').diagnostics)).toEqual([]);
  });

  it('models border-radius in the hit test (SELD-R2b): a rounded box no longer refuses an interaction rule on native', () => {
    for (const radius of ['border-radius: 4px;', 'border-radius: 50%;', 'border-top-left-radius: 3px 6px;', 'border-radius: 2px; overflow: hidden;']) {
      const rounded = `${BODY}.h { width: 10px; height: 10px; ${radius} } .k:hover { background-color: #0c0; }`;
      expect(otherErrors(compile({}, rounded, body, TARGETS, 'derive').diagnostics), radius).toEqual([]);
    }
  });

  it('counts an overflow value computed from a refused partner as refused, and leaves R13 to the lanes', () => {
    // overflow-x: clip beside visible is refused (OVFL-c); its refusal stands alone, with no hit-model refusal beside it.
    const clip = `${BODY}.h { overflow-x: clip; } .k:hover { background-color: #0c0; }`;
    const found = errors(compile({}, clip, body).diagnostics);
    expect(found.some((m) => m.includes('OVFL-c'))).toBe(true);
    expect(found.filter((m) => m.includes('needs Dragon hit testing'))).toEqual([]);
    // OVFL: rt-hit clips hidden and clip at the padding box, and html's propagated overflow-x: hidden leaves html and body
    // visible, so those are modelled facts. auto and scroll (overflow-x: hidden alone computes overflow-y: auto) are native scroll
    // views the user scrolls (OVFL-B), whose offsets the hit test does not read yet: unmodelled, so R13 refuses the hover on native.
    for (const extra of ['html { overflow-x: hidden; }', '.h { overflow: clip; }', '.h { overflow: hidden; }']) {
      expect(errors(compile({}, `${BODY}${extra} .k:hover { background-color: #0c0; }`, body).diagnostics), extra).toEqual([]);
    }
    for (const extra of ['.h { overflow: auto; }', '.h { overflow: scroll; }', '.h { overflow-x: hidden; }']) {
      const found = errors(compile({}, `${BODY}${extra} .k:hover { background-color: #0c0; }`, body).diagnostics);
      expect(found.filter((m) => m.includes('needs Dragon hit testing')).length, extra).toBe(2);
      expect(found.every((m) => m.includes('needs Dragon hit testing')), extra).toBe(true);
    }
    // Outside the lanes the interaction rules are refused on native already, so R13 adds nothing.
    expect(otherErrors(compile({}, css, body, TARGETS, 'derive', false).diagnostics)).toEqual([
      'DRAGON_UNSUPPORTED_SELECTOR [ios] :hover is not supported on ios: no passing device proof of selector:pseudo-class(:hover) in interaction/mouse, selector:pseudo-class(:hover) in interaction/touch (a derive compile reads no support profile)',
      'DRAGON_UNSUPPORTED_SELECTOR [android] :hover is not supported on android: no passing device proof of selector:pseudo-class(:hover) in interaction/mouse, selector:pseudo-class(:hover) in interaction/touch (a derive compile reads no support profile)',
    ]);
  });

  // GRID G-HIT: rt-hit.ts hit-tests grid items in order-modified document order, which the host hit lane proves against Chrome.
  it('compiles an interaction rule on native in a case with a block grid container, as on web, and refuses one with an inline-grid', () => {
    const grid = BODY + '.g { display: grid; grid-template-columns: 50px 50px; } .i { height: 10px; } .k:hover { background-color: #0c0; }';
    const gbody = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [div(r, 'g', ['g'], [div(r, 'i1', ['i']), div(r, 'i2', ['i'])]), div(r, 'k', ['k'])];
    expect(otherErrors(compile({}, grid, gbody, TARGETS, 'derive').diagnostics)).toEqual([]);
    expect(otherErrors(compile({}, grid, gbody, { web: {} }, 'derive').diagnostics)).toEqual([]);
    const root = internalRecord(compile({}, grid, gbody, TARGETS, 'derive'))?.cases[0]?.resolved as ResolvedElement;
    expect(hitUnmodelledFact(root, referenceDataset())).toBeNull();
    // An inline-grid is still an atomic inline the hit table refuses (rt-hit.ts atomicRefusal), so it stays refused here.
    expect(otherErrors(compile({}, grid.replace('display: grid;', 'display: inline-grid;'), gbody, TARGETS, 'derive').diagnostics)).toEqual(['ios', 'android'].map((t) => `DRAGON_UNSUPPORTED_SELECTOR [${t}] :hover needs Dragon hit testing through the inline-grid box g, which is not built yet (package G-INL hit model)`));
  });

  // HIT-atomic-inline: rt-hit.ts hit-tests an atomic inline on its line, but places the lines of a block whose padding is a
  // percentage over a content box it does not resolve, and refuses that block by name.
  it('compiles interaction rules beside atomic inlines, and refuses them on native beside a block of atomic inlines with percentage padding', () => {
    const css = BODY + '.w { width: 100px; } .ib { display: inline-block; width: 20px; height: 8px; } .if { display: inline-flex; width: 20px; height: 8px; } .k:hover { background-color: #0c0; }';
    const wbody = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [div(r, 'w', ['w'], [text(r, 'wt', 'aa'), div(r, 'ib', ['ib']), div(r, 'if', ['if'])]), div(r, 'k', ['k'])];
    expect(otherErrors(compile({}, css, wbody, TARGETS, 'derive').diagnostics)).toEqual([]);
    const padded = css.replace('.w { width: 100px; }', '.w { width: 100px; padding-left: 10%; }');
    expect(otherErrors(compile({}, padded, wbody, TARGETS, 'derive').diagnostics)).toEqual([
      'DRAGON_UNSUPPORTED_SELECTOR [ios] :hover needs Dragon hit testing through the block with percentage padding around atomic inlines w, which is not built yet (package INL2a hit model)',
      'DRAGON_UNSUPPORTED_SELECTOR [android] :hover needs Dragon hit testing through the block with percentage padding around atomic inlines w, which is not built yet (package INL2a hit model)',
    ]);
    expect(otherErrors(compile({}, padded, wbody, { web: {} }, 'derive').diagnostics)).toEqual([]);
    // Beside a block child the atomics' line belongs to an anonymous box, which has no padding.
    const mixed = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [div(r, 'w', ['w'], [div(r, 'blk', []), text(r, 'wt', 'aa'), div(r, 'ib', ['ib'])]), div(r, 'k', ['k'])];
    expect(otherErrors(compile({}, padded, mixed, TARGETS, 'derive').diagnostics)).toEqual([]);
  });

  // HIT-atomic-inline INL2d: only an inline <img> has a Chrome hit capture on a line (inline-replaced-img, hit-atomic-inline), so an
  // inline <iframe> or <video> beside text refuses the rules by its name.
  it('refuses interaction rules on native beside an inline replaced element other than an image', () => {
    const css = BODY + '.w { width: 200px; } .fr { display: inline; width: 40px; height: 20px; } .k:hover { background-color: #0c0; }';
    const wbody = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [div(r, 'w', ['w'], [text(r, 'wt', 'aa'), { ...div(r, 'fr', ['fr']), tag: 'iframe' }]), div(r, 'k', ['k'])];
    const got = otherErrors(compile({}, css, wbody, TARGETS, 'derive').diagnostics);
    for (const t of ['ios', 'android']) expect(got).toContain(`DRAGON_UNSUPPORTED_SELECTOR [${t}] :hover needs Dragon hit testing through the inline replaced element fr, which is not built yet (package INL2d hit model)`);
  });

  // An atomic inline its hit facts make a stacking context hits as its own layer in rt-hit.ts, so R13 leaves it out; a rotate stays refused.
  it('compiles interaction rules beside an atomic inline that forms a stacking context, which hits as its own layer (HIT-INL2c)', () => {
    const css = BODY + '.w { width: 100px; } .ib { display: inline-block; width: 20px; height: 8px; opacity: 0.5; } .k:hover { background-color: #0c0; }';
    const wbody = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [div(r, 'w', ['w'], [text(r, 'wt', 'aa'), div(r, 'ib', ['ib'])]), div(r, 'k', ['k'])];
    expect(otherErrors(compile({}, css, wbody, TARGETS, 'derive').diagnostics)).toEqual([]);
    // Beside a block child the atomic's line sits in an anonymous box, which the table builds the same way.
    const mixed = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [div(r, 'w', ['w'], [div(r, 'blk', []), text(r, 'wt', 'aa'), div(r, 'ib', ['ib'])]), div(r, 'k', ['k'])];
    expect(otherErrors(compile({}, css, mixed, TARGETS, 'derive').diagnostics)).toEqual([]);
    expect(otherErrors(compile({}, css.replace('opacity: 0.5;', 'transform: translateX(2px) scale(0.97);'), mixed, TARGETS, 'derive').diagnostics)).toEqual([]);
    // A rotate stays refused, by the paint-fact check every box shares.
    const rotated = otherErrors(compile({}, css.replace('opacity: 0.5;', 'transform: rotate(5deg);'), mixed, TARGETS, 'derive').diagnostics);
    expect(rotated.length).toBeGreaterThan(0);
    expect(rotated.every((m) => m.includes('transform'))).toBe(true);
    // A context that containment makes, with or without opacity beside it, no Chrome capture orders on its line: the paint-fact
    // check refuses the rules for contain first, and the box check names the atomic by the shared definition (hitFactOtherContext).
    for (const decl of ['contain: paint;', 'contain: paint; opacity: 0.5;']) {
      const compiled = compile({}, css.replace('opacity: 0.5;', decl), mixed, TARGETS, 'derive');
      for (const t of ['ios', 'android']) expect(otherErrors(compiled.diagnostics), decl).toContain(`DRAGON_UNSUPPORTED_SELECTOR [${t}] :hover needs Dragon hit testing through contain on ib, which is not built yet (package SELD-R2b)`);
      const root = internalRecord(compiled)?.cases[0]?.resolved as ResolvedElement;
      expect(hitUnmodelledBox(root), decl).toEqual({ address: 'ib', kind: 'atomic inline forming a stacking context', pkg: 'INL2c', reason: 'containment' });
    }
    const plain = internalRecord(compile({}, css, mixed, TARGETS, 'derive'))?.cases[0]?.resolved as ResolvedElement;
    expect(hitUnmodelledBox(plain)).toBeNull();
  });

  it('compiles interaction rules beside a box whose visibility is hidden or collapse', () => {
    const css = BODY + '.fx { display: flex; height: 30px; } .s { width: 60px; height: 30px; visibility: hidden; } .k:active { background-color: #0c0; }';
    const fbody = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [div(r, 'fx', ['fx', 'k'], [div(r, 's', ['s']), div(r, 'k2', ['k'])])];
    for (const v of ['hidden', 'collapse']) expect(otherErrors(compile({}, css.replace('visibility: hidden', `visibility: ${v}`), fbody, TARGETS, 'derive').diagnostics), v).toEqual([]);
  });

  // rt-hit.ts orders z-index 0 and positive stacking contexts (hit-z-index-positive); a negative z-index is refused by name.
  it('compiles interaction rules beside a z-index 0 or positive flex item, and refuses them beside a negative one', () => {
    const css = BODY + '.fx { display: flex; height: 30px; } .s { width: 60px; height: 30px; z-index: 10; } .k:active { background-color: #0c0; }';
    const fbody = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [div(r, 'fx', ['fx'], [div(r, 's', ['s']), div(r, 'k', ['k'])])];
    for (const z of ['10', '0', 'auto']) expect(otherErrors(compile({}, css.replace('z-index: 10', `z-index: ${z}`), fbody, TARGETS, 'derive').diagnostics), z).toEqual([]);
    const negative = otherErrors(compile({}, css.replace('z-index: 10', 'z-index: -1'), fbody, TARGETS, 'derive').diagnostics);
    for (const t of ['ios', 'android']) expect(negative).toContain(`DRAGON_UNSUPPORTED_SELECTOR [${t}] :active needs Dragon hit testing through the negative z-index on s, which is not built yet (package SELD-R2b)`);
  });

  it('catches the plant hitUnmodelledNotRefused', () => {
    expect(otherErrors(compile({ hitUnmodelledNotRefused: true }, css, body, TARGETS, 'derive').diagnostics)).toEqual([]);
  });

  it('is fail closed: every paint longhand but the listed ones is unmodelled at any value but its initial one', () => {
    const record = internalRecord(compile({}, css, body, TARGETS, 'derive'));
    const root = record?.cases[0]?.resolved as ResolvedElement;
    expect(hitUnmodelledFact(root, referenceDataset())).toEqual({ property: 'transform', address: 'h' });
    const h = elementAt(root, 'h');
    const rotated = h?.props.get('transform')?.value;
    if (rotated === undefined) throw new Error('no transform on h');
    expect(HIT_MODELLED.get('transform')?.(rotated)).toBe(false);
    const plain = internalRecord(compile({}, css.replace('transform: rotate(5deg);', 'overflow: hidden; transform-origin: 0 0;'), body, TARGETS, 'derive'))?.cases[0]?.resolved as ResolvedElement;
    expect(hitUnmodelledFact(plain, referenceDataset())).toBeNull();
  });

  it('models the individual translate, the first op of the transform the hit facts carry (transform-hit-translate); rotate and scale stay unmodelled', () => {
    const factOf = (decl: string): ReturnType<typeof hitUnmodelledFact> => hitUnmodelledFact(internalRecord(compile({}, css.replace('transform: rotate(5deg);', decl), body, TARGETS, 'derive'))?.cases[0]?.resolved as ResolvedElement, referenceDataset());
    expect(factOf('translate: 20px 0;')).toBeNull();
    expect(factOf('translate: -25% 50%;')).toBeNull();
    expect(factOf('translate: 10px 0; transform: scale(0.8);')).toBeNull();
    expect(factOf('rotate: 5deg;')).toEqual({ property: 'rotate', address: 'h' });
    expect(factOf('scale: 0.5;')).toEqual({ property: 'scale', address: 'h' });
  });
});

describe('interaction states: focusability (R9)', () => {
  const el = (tag: string, attributes: Record<string, string> = {}): LinkedElement => ({ tag, attributes: new Map(Object.entries(attributes)) }) as unknown as LinkedElement;
  it('follows HTML: a valid tabindex, a with href, and form controls but input type=hidden', () => {
    expect(isFocusable(el('div', { tabindex: '0' }))).toBe(true);
    expect(isFocusable(el('div', { tabindex: ' -1' }))).toBe(true);
    expect(isFocusable(el('div', { tabindex: '+2' }))).toBe(true);
    expect(isFocusable(el('div', { tabindex: 'x' }))).toBe(false);
    expect(isFocusable(el('div', { tabindex: '' }))).toBe(false);
    expect(isFocusable(el('div', { tabindex: '-' }))).toBe(false);
    expect(isFocusable(el('div'))).toBe(false);
    expect(isFocusable(el('a'))).toBe(false);
    expect(isFocusable(el('a', { href: '' }))).toBe(true);
    expect(isFocusable(el('input'))).toBe(true);
    expect(isFocusable(el('input', { type: 'HIDDEN' }))).toBe(false);
    expect(isFocusable(el('input', { type: 'hidden', tabindex: '0' }))).toBe(false);
    expect(isFocusable(el('button'))).toBe(true);
  });
});

describe('interaction states: web conditions', () => {
  const web = (css = CSS, faults: Partial<CompilerFaults> = {}): string => {
    const out = compile(faults, css, tree, { web: {} }).outputs.web;
    if (out.kind !== 'ready') throw new Error('web not ready');
    return (out.files[0] as { text: string }).text;
  };

  it('are mutually exclusive within every partition, under each media gate', () => {
    const record = internalRecord(compile());
    for (const c of record?.cases ?? []) {
      const p = c.partition as InteractionPartition;
      const none = { hover: [], active: [], focus: null, focusVisible: null };
      const conds = [[none], ...stateMembers(p)].map((ms, k) => ms.flatMap((m) => gatedConditions(interactionCondition(m, p.candidates), true).map((g) => ({ k, ...g }))));
      const all = conds.flat();
      all.forEach((a, i) => all.forEach((b, j) => {
        if (i < j && a.k !== b.k && a.media === b.media) expect(conditionsExclusive(a.condition, b.condition), `${c.key} ${a.k} ${b.k} ${a.media}`).toBe(true);
      }));
    }
  });

  it('name only dg classes and the pseudo-classes: no author selector is copied', () => {
    const css = web();
    const selectors = css.split('\n').filter((l) => l.startsWith(':root'));
    expect(selectors.length).toBeGreaterThan(0);
    const test = String.raw`(?::(?:hover|active|focus|focus-visible)|:has\((?:\.dg\d+|:is\(\.dg\d+(?:, \.dg\d+)*\)):(?:hover|active|focus|focus-visible)\))`;
    const shape = new RegExp(String.raw`^:root(?:${test}|:not\(${test}\))*(?:\.dg\d+| \.dg\d+)(?: \{|,)$`);
    for (const s of selectors) expect(s).toMatch(shape);
    expect(css).not.toMatch(/\.(?:a|card|title|song|selected|open)\b/);
  });

  it('hold a :hover condition only under (hover: hover), so a tap leaves no hover style (R3)', () => {
    const css = web();
    /** The text of the top-level block that starts with header, braces matched. */
    const block = (header: string): string => {
      const at = css.indexOf(`\n${header} {\n`);
      if (at < 0) return '';
      let depth = 0;
      for (let i = css.indexOf('{', at); i < css.length; i++) {
        if (css[i] === '{') depth++;
        else if (css[i] === '}' && --depth === 0) return css.slice(at + 1, i + 1);
      }
      throw new Error(`${header} is not closed`);
    };
    const gate = block('@media (hover: hover)');
    const elsewhere = block('@media not all and (hover: hover)');
    expect(gate).not.toBe('');
    expect(elsewhere).not.toBe('');
    // Outside the hover gate, no condition requires a :hover candidate, and the no-hover block tests no :hover at all.
    const requiresHover = (line: string): boolean => line.replace(/:not\(:has\([^()]*(?:\([^()]*\))?[^()]*\)\)|:not\(:hover\)/g, '').includes(':hover');
    const outside = css.replace(gate, '').split('\n').filter((l) => l.startsWith(':root'));
    expect(outside.length).toBeGreaterThan(0);
    expect(outside.filter(requiresHover)).toEqual([]);
    expect(gate.split('\n').filter((l) => l.startsWith(':root')).some(requiresHover)).toBe(true);
    expect(elsewhere).not.toMatch(/:hover/);
    // A document without :hover rules is not gated.
    expect(web('.a:active { width: 1px; } .f:focus { width: 2px; }')).not.toMatch(/@media/);
  });

  it('catches the plant webHoverUngated', () => {
    expect(web(CSS, { webHoverUngated: true })).not.toMatch(/@media \(hover: hover\)/);
  });

  it('keep an inherited colour inherit under an animated colour in every state (T065 R9)', () => {
    const css = `${BODY}@keyframes k { from { color: red; } to { color: blue; } } .a { color: black; animation: k 1s infinite; } .a:hover { color: green; }`;
    const body = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [div(r, 'a', ['a'], [div(r, 'z', ['z'])])];
    const out = compile({}, css, body, { web: {} });
    if (out.outputs.web.kind !== 'ready') throw new Error(errors(out.diagnostics).join('\n'));
    const text = (out.outputs.web.files[0] as { text: string }).text;
    const record = internalRecord(out);
    const cls = (address: string): string => record?.cases[0]?.webClassOf?.get(address) as string;
    expect(text).toContain(`.${cls('z')} {\n`);
    // z's base rule keeps color: inherit, and no state rule replaces it with a's static hover colour.
    const rules = text.split('}\n').filter((r) => r.includes(`.${cls('z')} {`) || r.includes(`.${cls('z')},`));
    expect(rules.some((r) => r.includes('color: inherit;'))).toBe(true);
    expect(rules.filter((r) => r.includes(':root')).join('')).not.toContain('color: rgb(0, 128, 0)');
    // a's own hover colour is still emitted (Chrome lets the animation outrank it, which the browser does here too).
    expect(text).toContain(` .${cls('a')} {\n  color: rgb(0, 128, 0);\n}`);
    // A colour z declares in a state is its own, not inherited, and is emitted.
    const own = compile({}, `${css} .a:hover .z { color: green; }`, body, { web: {} }).outputs.web;
    expect(own.kind === 'ready' && own.files[0]?.text.includes(' .' + cls('z') + ' {\n  color: rgb(0, 128, 0);')).toBe(true);
  });

  it('resolve a range part per state and emit its state rule on the input class with the pseudo-element (FORM-a A4)', () => {
    const css = `${BODY}.r { display: block; appearance: none; width: 100px; } .r::-webkit-slider-thumb { appearance: none; width: 10px; height: 10px; background-color: red; } .r:hover::-webkit-slider-thumb { background-color: green; }`;
    const attr = (name: string, value: string) => ({ name, value: [{ when: { kind: 'true' as const }, value }], origin: { kind: 'unlocated' as const, reason: 'test' } });
    const body = (r: Parameters<Parameters<typeof inputFor>[1]>[0]) => [{ ...div(r, 'r', ['r']), tag: 'input', attributes: [attr('type', 'range')] }];
    const out = compile({}, css, body, { web: {} });
    if (out.outputs.web.kind !== 'ready') throw new Error(errors(out.diagnostics).join('\n'));
    const text = (out.outputs.web.files[0] as { text: string }).text;
    const cls = internalRecord(out)?.cases[0]?.webClassOf?.get('r') as string;
    expect(text).toContain(`.${cls}::-webkit-slider-thumb {\n`);
    expect(text).toMatch(new RegExp(`:root:has\\(\\.${cls}:hover\\) \\.${cls}::-webkit-slider-thumb \\{\\n  background-color: rgb\\(0, 128, 0\\);`));
  });

  it('leave a document without interaction rules, or with one that matches nothing, as it was', () => {
    const body = (t: string): string => t.split('\n').slice(1).join('\n');
    const plain = '.a { width: 100px; height: 20px; } .b { width: 50px; height: 10px; }';
    expect(body(web(plain))).toEqual(body(web(`${plain} .nothing:hover { width: 1px; } .nothing:active { width: 2px; }`)));
    expect(internalRecord(compile({}, plain))?.cases[0]?.partition?.states).toEqual([]);
  });
});
