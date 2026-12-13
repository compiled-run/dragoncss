// T065 ANIM-b1: the animation tables of one program, plain data the runtime reads (spec §3: the device never parses CSS). One
// transition slot per (element, property) a reachable state pair can transition (R8), with its endpoint and listing in every
// assignment; each element's animation list per assignment (R11); each used @keyframes once, resolved (ANIM-v makes one
// resolution per name); and the closure of writes an animated colour reaches each frame (R9: inheriting descendants and
// currentcolor users). Records are per animation and slot, never per assignment pair (R20).
import type { AnimationAnalysis, AnimationEntry, AnimValue, Listing } from '../analysis/animations.ts';
import { endpointOf, fontPx, keyframeEndpointOf, MAX_CLOSURE_WRITES, MAX_TRANSITION_SLOTS, isIndividualTransform, ridingTransforms } from '../analysis/animations.ts';
import { elementTransformOrigin } from '../analysis/paint-values/transform.ts';
import type { ResolvedValue } from '../analysis/computed.ts';
import type { ResolvedElement } from '../analysis/resolve.ts';
import type { LengthRange } from '../css/animation-kinds.ts';
import { admitted, animationKind } from '../css/animation-kinds.ts';
import type { AnimItem, AnimLonghand, EasingValue } from '../css/properties/animation.ts';
import { ANIM_LIST_PROPERTIES } from '../css/properties/animation.ts';
import type { CssValue } from '../css/stylesheet.ts';
import type { WebAnimations } from '../emit/web-css.ts';
import type { Longhand } from '../css/properties.ts';
import type { AnimTables, EasingCode, EntryCode, TransformLength, TransformOrigin, ValueCode } from '@dragon/layout';
import type { TransformLengthDecl } from '../css/properties/transform.ts';
import { engineOps } from './paint/transform.ts';

export const ANIM_PROGRAM_VERSION = 'dragon.anim-program/1';

export class AnimProgramError extends Error {}

/** A slot's listing in one assignment; mode 'unlisted' or 'initial' carries a zero timing. */
export type SlotListing = { readonly mode: Listing['mode']; readonly delay: number; readonly duration: number; readonly easing: EasingValue };

export type TransitionSlot = {
  readonly node: string;
  readonly property: Longhand;
  readonly kind: 'length' | 'color' | 'transform';
  readonly range: LengthRange;
  /** Per assignment, in the program's assignment order: the base value (null where the node is absent) and the listing. */
  readonly values: readonly (AnimValue | null)[];
  readonly listings: readonly (SlotListing | null)[];
  /** The property the page transitions when it is not property: a translate, rotate or scale riding the transform writer (ANIM-b2). */
  readonly authored?: 'translate' | 'rotate' | 'scale';
};

export type KeyframeTable = {
  readonly name: string;
  readonly blocks: readonly { readonly offsets: readonly number[]; readonly easing: EasingValue | null; readonly values: readonly { readonly property: Longhand; readonly value: AnimValue }[] }[];
};

export type ClosureWrite = { readonly node: string; readonly property: Longhand };

export type AnimProgram = {
  readonly version: string;
  readonly assignments: readonly string[];
  readonly slots: readonly TransitionSlot[];
  /** Per node with an animation in some assignment: its animation list per assignment (null where the node is absent). */
  readonly animations: readonly { readonly node: string; readonly lists: readonly (readonly AnimationEntry[] | null)[] }[];
  readonly keyframes: readonly KeyframeTable[];
  /** Per node, per assignment: whether it generates a box (present, with no display: none on it or an ancestor; R7). */
  readonly rendered: readonly { readonly node: string; readonly values: readonly boolean[] }[];
  /** The base value of every (node, property) a keyframe of the node's animations sets, per assignment (null where absent). */
  readonly bases: readonly { readonly node: string; readonly property: Longhand; readonly values: readonly (AnimValue | null)[] }[];
  /** Per animated colour (node and property), the other writes its value reaches in any assignment. */
  readonly closure: readonly { readonly source: ClosureWrite; readonly writes: readonly ClosureWrite[] }[];
  /** ANIM-b2: per node whose transform animates (a slot or a base), its transform-origin per assignment (null where absent). */
  readonly origins: readonly { readonly node: string; readonly values: readonly (TransformOrigin | null)[] }[];
};

const BORDER_COLORS: readonly Longhand[] = ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'];

function index(root: ResolvedElement): Map<string, { el: ResolvedElement; parent: ResolvedElement | null }> {
  const out = new Map<string, { el: ResolvedElement; parent: ResolvedElement | null }>();
  const walk = (el: ResolvedElement, parent: ResolvedElement | null): void => {
    out.set(el.element.address, { el, parent });
    for (const c of el.children) if (c.kind === 'element') walk(c, el);
  };
  walk(root, null);
  return out;
}

const same = (a: AnimValue | null, b: AnimValue | null): boolean => JSON.stringify(a) === JSON.stringify(b);
const keywordIs = (v: ResolvedValue, k: string): boolean => v.value.kind === 'keyword' && v.value.value === k;

/**
 * Lowers the analysis of one program's cases (their resolved trees, in the program's assignment order). A case of an @media band
 * carries its band's analysis, whose case keys repeat the other bands'.
 */
type ProgramCase = { readonly key: string; readonly resolved: ResolvedElement; readonly analysis?: AnimationAnalysis };

/** Each case's animation analysis, from its band's analysis when it has one. */
function caseAnimations(analysis: AnimationAnalysis, cases: readonly ProgramCase[]): AnimationAnalysis['cases'][number][] {
  const byKey = new Map<AnimationAnalysis, Map<string, AnimationAnalysis['cases'][number]>>();
  const keyed = (a: AnimationAnalysis): Map<string, AnimationAnalysis['cases'][number]> => {
    const known = byKey.get(a);
    if (known !== undefined) return known;
    const made = new Map(a.cases.map((c) => [c.key, c]));
    byKey.set(a, made);
    return made;
  };
  return cases.map((c) => {
    const a = keyed(c.analysis ?? analysis).get(c.key);
    if (a === undefined) throw new AnimProgramError(`case ${c.key} has no animation analysis`);
    return a;
  });
}

/**
 * Every (node, property) some case lists a transition for, with its listing per case: the listing, the mode its element gives an
 * unlisted property ('unlisted' or 'initial'), or null where the node is absent.
 */
export function listingRows(analysis: AnimationAnalysis, cases: readonly ProgramCase[]): { readonly node: string; readonly property: Longhand; readonly listings: readonly (Listing | Listing['mode'] | null)[] }[] {
  const anims = caseAnimations(analysis, cases);
  const nodes = [...new Set(anims.flatMap((a) => [...a.elements.keys()]))];
  return nodes.flatMap((node) => [...new Set(anims.flatMap((a) => [...(a.elements.get(node)?.listings.keys() ?? [])]))].map((property) => ({
    node,
    property,
    listings: anims.map((a) => {
      const ea = a.elements.get(node);
      return ea === undefined ? null : (ea.listings.get(property) ?? ea.otherwise);
    }),
  })));
}

export function lowerAnimProgram(analysis: AnimationAnalysis, cases: readonly ProgramCase[]): AnimProgram {
  const trees = cases.map((c) => index(c.resolved));
  const anims = caseAnimations(analysis, cases);
  const nodes = [...new Set(trees.flatMap((t) => [...t.keys()]))];

  const slots: TransitionSlot[] = [];
  for (const node of nodes) {
    const listed = new Set(anims.flatMap((a) => [...(a.elements.get(node)?.listings.keys() ?? [])]));
    for (const property of listed) {
      // ANIM-b2: a translate, rotate or scale that is the one moving function of its element's transform transitions as that transform.
      const riders = ridingTransforms(property, trees.map((t) => t.get(node)?.el));
      const riding = riders !== null && isIndividualTransform(property);
      const kind = riding ? animationKind('transform') : animationKind(property);
      if (!admitted(kind) || (kind.kind !== 'length' && kind.kind !== 'color' && kind.kind !== 'transform')) continue;
      const values = riders ?? trees.map((t) => {
        const at = t.get(node);
        return at === undefined ? null : endpointOf(property, (at.el.props.get(property) as ResolvedValue).value);
      });
      const present = values.filter((v) => v !== null);
      if (present.every((v) => same(v, present[0] ?? null))) continue;
      const listings = anims.map((a) => {
        const ea = a.elements.get(node);
        if (ea === undefined) return null;
        const l = ea.listings.get(property);
        return l === undefined ? { mode: ea.otherwise, delay: 0, duration: 0, easing: { kind: 'linear', x1: 0, y1: 0, x2: 0, y2: 0, steps: 0, position: 'end', text: 'linear' } as EasingValue } : l;
      });
      slots.push({ node, property: riding ? 'transform' : property, kind: kind.kind, range: kind.kind === 'length' ? kind.range : 'all', values, listings, ...(riding ? { authored: property } : {}) });
    }
  }
  if (slots.length > MAX_TRANSITION_SLOTS) throw new AnimProgramError(`${slots.length} transition slots exceed the ${MAX_TRANSITION_SLOTS} a program holds`);

  const animations = nodes.flatMap((node) => {
    const lists = anims.map((a) => a.elements.get(node)?.animations.filter((e) => e.hasKeyframes) ?? null);
    return lists.some((l) => l !== null && l.length > 0) ? [{ node, lists }] : [];
  });

  // Each used @keyframes once, resolved on the first element that uses it (ANIM-v refuses a second resolution).
  const used = new Map<string, { el: ResolvedElement; root: ResolvedElement }>();
  anims.forEach((a, i) => {
    for (const ea of a.elements.values()) for (const e of ea.animations) {
      const at = (trees[i] as Map<string, { el: ResolvedElement }>).get(ea.address);
      if (e.hasKeyframes && at !== undefined && !used.has(e.name)) used.set(e.name, { el: at.el, root: (cases[i] as { resolved: ResolvedElement }).resolved });
    }
  });
  const keyframes: KeyframeTable[] = [...used].map(([name, { el, root }]) => {
    const rule = analysis.keyframes.get(name);
    if (rule === undefined) throw new AnimProgramError(`@keyframes ${name} is used and not defined`);
    const fontSize = fontPx((el.props.get('font-size') as ResolvedValue).value);
    const rootSize = fontPx((root.props.get('font-size') as ResolvedValue).value);
    return {
      name,
      blocks: rule.blocks.map((b) => ({
        offsets: b.offsets,
        easing: b.easing,
        values: b.values.filter((v) => admitted(animationKind(v.property))).map((v) => ({ property: v.property, value: keyframeEndpointOf(v.property, v.value, fontSize, rootSize) })),
      })),
    };
  });

  // R9: an animated colour reaches inheriting descendants' colour, and currentcolor border colours on the element and them.
  const animatedColors = new Map<string, ClosureWrite>();
  for (const s of slots) if (s.property === 'color') animatedColors.set(`${s.node}|color`, { node: s.node, property: 'color' });
  for (const a of animations) for (const list of a.lists) for (const e of list ?? []) {
    const table = keyframes.find((k) => k.name === e.name);
    if (table?.blocks.some((b) => b.values.some((v) => v.property === 'color')) === true) animatedColors.set(`${a.node}|color`, { node: a.node, property: 'color' });
  }
  let total = 0;
  const closure = [...animatedColors.values()].map((source) => {
    const writes = new Map<string, ClosureWrite>();
    for (const t of trees) {
      const at = t.get(source.node);
      if (at === undefined) continue;
      const walk = (el: ResolvedElement, self: boolean): void => {
        if (!self && (el.props.get('color') as ResolvedValue).origin !== 'inherited') return;
        if (!self) writes.set(`${el.element.address}|color`, { node: el.element.address, property: 'color' });
        for (const p of BORDER_COLORS) if (keywordIs(el.props.get(p) as ResolvedValue, 'currentcolor')) writes.set(`${el.element.address}|${p}`, { node: el.element.address, property: p });
        for (const c of el.children) if (c.kind === 'element') walk(c, false);
      };
      walk(at.el, true);
    }
    total += writes.size;
    return { source, writes: [...writes.values()] };
  });
  if (total > MAX_CLOSURE_WRITES) throw new AnimProgramError(`${total} closure writes per frame exceed the ${MAX_CLOSURE_WRITES} a program holds`);
  const displayed = trees.map((t) => {
    const out = new Set<string>();
    const walk = (el: ResolvedElement): void => {
      if (keywordIs(el.props.get('display') as ResolvedValue, 'none')) return;
      out.add(el.element.address);
      for (const c of el.children) if (c.kind === 'element') walk(c);
    };
    for (const at of t.values()) if (at.parent === null) walk(at.el);
    return out;
  });
  const rendered = nodes.map((node) => ({ node, values: displayed.map((d) => d.has(node)) }));
  const bases = animations.flatMap((a) => {
    const names = new Set(a.lists.flatMap((l) => (l ?? []).map((e) => e.name)));
    const props = new Set(keyframes.filter((k) => names.has(k.name)).flatMap((k) => k.blocks.flatMap((b) => b.values.map((v) => v.property))));
    return [...props].map((property) => ({
      node: a.node,
      property,
      values: trees.map((t) => {
        const at = t.get(a.node);
        return at === undefined ? null : endpointOf(property, (at.el.props.get(property) as ResolvedValue).value);
      }),
    }));
  });
  // ANIM-b2: the views' transform writer takes the origin with the functions, so every node whose transform animates carries it.
  const transformed = [...new Set([...slots, ...bases].filter((x) => x.property === 'transform').map((x) => x.node))];
  const origins = transformed.map((node) => ({
    node,
    values: trees.map((t) => {
      const at = t.get(node);
      if (at === undefined) return null;
      const o = elementTransformOrigin(at.el);
      return { x: originLength(o.x, node), y: originLength(o.y, node) };
    }),
  }));
  return { version: ANIM_PROGRAM_VERSION, assignments: cases.map((c) => c.key), slots, animations, keyframes, rendered, bases, closure, origins };
}

/** A computed transform-origin length as the views' writer takes it (px or % of the border box). */
function originLength(l: TransformLengthDecl, node: string): TransformLength {
  if (l.unit === '%') return { kind: 'percent', px: 0, percent: l.value + 0 };
  if (l.unit === 'px') return { kind: 'px', px: l.value + 0, percent: 0 };
  throw new AnimProgramError(`${node}: a transform-origin length in ${l.unit} did not compute to px`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Web output (R15): the animation longhands as resolved lists per element and state, and each used @keyframes once under its
// authored name, so the compiled rendering computes the same longhands and runs the same animations as the authored one.


const IDENT = /^-?[A-Za-z_][A-Za-z0-9_-]*$/;
const nameText = (n: string): string => (IDENT.test(n) && !['none', 'initial', 'inherit', 'unset', 'default'].includes(n.toLowerCase()) ? n : JSON.stringify(n));

function itemText(p: AnimLonghand, i: AnimItem): string {
  if (i.kind === 'time') return `${i.seconds}s`;
  if (i.kind === 'easing') return i.easing.text;
  if (i.kind === 'name') return p === 'animation-name' ? nameText(i.value) : i.value;
  if (i.kind === 'number') return String(i.value);
  if (i.kind === 'keyword') return i.value;
  return i.text;
}

/** The web form of the analysis; valueText writes a keyframe value as web-css.ts writes every resolved longhand. */
export function webAnimationsOf(analysis: AnimationAnalysis, valueText: (v: CssValue) => string): WebAnimations {
  const byKey = new Map(analysis.cases.map((c) => [c.key, c]));
  const used = new Set<string>();
  for (const c of analysis.cases) for (const ea of c.elements.values()) for (const e of ea.animations) if (e.hasKeyframes) used.add(e.name);
  const rules = [...analysis.keyframes.values()].filter((r) => used.has(r.name)).map((r) => {
    const blocks = r.blocks.map((b) => {
      const decls = [...b.values.map((v) => `${v.property}: ${valueText(v.value)};`), ...(b.easing === null ? [] : [`animation-timing-function: ${b.easing.text};`])];
      return `  ${b.labels.join(', ')} { ${decls.join(' ')} }`;
    });
    return `@keyframes ${nameText(r.name)} {\n${blocks.join('\n')}\n}`;
  });
  return {
    lines: (caseKey, address) => {
      const ea = byKey.get(caseKey)?.elements.get(address);
      if (ea === undefined || ea.declarations.length === 0) return [];
      return ANIM_LIST_PROPERTIES.map((p) => `  ${p}: ${(ea.lists.get(p) ?? []).map((i) => itemText(p, i)).join(', ')};`);
    },
    sources: (caseKey) => {
      const c = byKey.get(caseKey);
      return new Set(c === undefined ? [] : [...c.elements.values()].filter((ea) => ea.declarations.length > 0).map((ea) => ea.address));
    },
    keyframes: rules.join('\n'),
  };
}

// ---------------------------------------------------------------- the runtime tables (T065 R16, 3b)

const NO_EASING: EasingCode = { kind: 'linear', x1: 0, y1: 0, x2: 0, y2: 0, steps: 1, position: 'end' };
const NO_VALUE: ValueCode = { kind: 'none', r: 0, g: 0, b: 0, alpha: 0, oklab: false, okL: 0, okA: 0, okB: 0, css: '', px: 0, percent: 0, calc: false, ops: [] };
const ORIGIN_CENTRE: TransformOrigin = { x: { kind: 'percent', px: 0, percent: 50 }, y: { kind: 'percent', px: 0, percent: 50 } };
const DIRECTIONS: readonly string[] = ['normal', 'reverse', 'alternate', 'alternate-reverse'];
const FILLS: readonly string[] = ['none', 'forwards', 'backwards', 'both', 'auto'];

/** A compiled easing as the runtime tables hold it; linear() never reaches the runtime (ANIM-L refuses it). */
export function easingCode(e: EasingValue): EasingCode {
  if (e.kind === 'linear') return NO_EASING;
  if (e.kind === 'cubic-bezier') return { ...NO_EASING, kind: 'cubic-bezier', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2 };
  if (e.kind === 'steps') return { ...NO_EASING, kind: 'steps', steps: e.steps, position: e.position };
  throw new AnimProgramError(`easing ${e.text} reached the runtime tables`);
}

/** An endpoint as the runtime tables hold it: transparent is a colour; any other keyword, an env() and an absent node are none. */
export function valueCode(v: AnimValue | null): ValueCode {
  if (v === null) return NO_VALUE;
  if (v.kind === 'color') return { ...NO_VALUE, kind: 'color', r: v.r, g: v.g, b: v.b, alpha: v.alpha, oklab: v.oklab, okL: v.okL, okA: v.okA, okB: v.okB, css: v.css };
  if (v.kind === 'length') return { ...NO_VALUE, kind: 'length', px: v.px, percent: v.percent, calc: v.calc };
  // ANIM-b2: the functions as the static writer lowers them (lower/paint/transform.ts); matrix() pairs are refused (ANIM-m).
  if (v.kind === 'transform') return { ...NO_VALUE, kind: 'transform', ops: v.fns.flatMap((f) => engineOps(f, 'an animated transform')) };
  if (v.kind === 'keyword' && v.value === 'transparent') return { ...NO_VALUE, kind: 'color' };
  return NO_VALUE;
}

function trackKind(property: Longhand): { readonly kind: 'length' | 'color' | 'transform'; readonly range: LengthRange } {
  const k = animationKind(property);
  if (k.kind === 'length') return { kind: 'length', range: k.range };
  if (k.kind === 'color') return { kind: 'color', range: 'all' };
  if (k.kind === 'transform') return { kind: 'transform', range: 'all' };
  throw new AnimProgramError(`${property} has no animation writer (${k.kind})`);
}

function entryCode(e: AnimationEntry): EntryCode {
  if (!DIRECTIONS.includes(e.direction)) throw new AnimProgramError(`animation-direction ${e.direction}`);
  if (!FILLS.includes(e.fill)) throw new AnimProgramError(`animation-fill-mode ${e.fill}`);
  return { name: e.name, hasKeyframes: e.hasKeyframes, paused: e.paused, delay: e.delay, duration: e.duration, iterations: e.iterations, direction: e.direction as EntryCode['direction'], fill: e.fill as EntryCode['fill'], easing: easingCode(e.easing) };
}

/** The tables the runtime animator (packages/layout/src/rt-animator.ts) runs, from a program's animation tables. */
export function animTablesOf(ap: AnimProgram): AnimTables {
  return {
    assignments: ap.assignments.length,
    slots: ap.slots.map((s) => ({
      node: s.node,
      property: s.property,
      kind: s.kind,
      range: s.range,
      values: s.values.map(valueCode),
      listings: s.listings.map((l) => (l === null ? { present: false, mode: 'unlisted', delay: 0, duration: 0, easing: NO_EASING } : { present: true, mode: l.mode, delay: l.delay, duration: l.duration, easing: easingCode(l.easing) })),
    })),
    animations: ap.animations.map((a) => ({ node: a.node, lists: a.lists.map((l) => (l === null ? [] : l.map(entryCode))) })),
    keyframes: ap.keyframes.map((k) => ({
      name: k.name,
      blocks: k.blocks.map((b) => ({ offsets: b.offsets, hasEasing: b.easing !== null, easing: b.easing === null ? NO_EASING : easingCode(b.easing), values: b.values.map((v) => ({ property: v.property, value: valueCode(v.value) })) })),
    })),
    rendered: ap.rendered,
    bases: ap.bases.map((b) => ({ node: b.node, property: b.property, ...trackKind(b.property), values: b.values.map(valueCode) })),
    closure: ap.closure,
    // An absent node's origin is never read (frameTransforms skips a node that is not rendered).
    origins: ap.origins.map((o) => ({ node: o.node, values: o.values.map((v) => v ?? ORIGIN_CENTRE) })),
  };
}
