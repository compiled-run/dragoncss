// T065 ANIM-b1: the transitions and CSS animations of every reachable case. The transition and animation longhands cascade
// apart from the milestone LONGHANDS (they are not inherited, and no fixture captures them per element), each element's
// transition list expands to longhands (`all` and shorthands, R8), its animation list resolves against the @keyframes rules
// (the last rule of a name wins, M13), and every refusal of the spec's §1 table that needs the reachable states is decided here:
// ANIM-p (R13), ANIM-o (R12), ANIM-cc, ANIM-t (R11) and ANIM-v. The support gate keys every used value as a feature in the
// `animation` context: a feature with no passing frame-lane row is refused per target, as every unproven value is.
import { BlinkColor } from '../css/color-space.ts';
import { isBlockInInline } from './block-in-inline.ts';
import { authored, diagnostic } from '../diagnostics/catalogue.ts';
import type { KeyframesRule } from '../css/at-rules/keyframes.ts';
import type { Registrations } from '../css/at-rules/property.ts';
import type { AnimationKind } from '../css/animation-kinds.ts';
import { resolveAlias } from '../css/aliases.ts';
import { admitted, animationKind } from '../css/animation-kinds.ts';
import type { Longhand } from '../css/properties.ts';
import { isLonghand, isShorthand, LONGHANDS } from '../css/properties.ts';
import type { TransformFnDecl, TransformLengthDecl } from '../css/properties/transform.ts';
import { individualTransformOf, INDIVIDUAL_TRANSFORM_TYPE, INDIVIDUAL_TRANSFORMS, inFloatRange, TRANSFORM_LIST_TYPE, transformFunctionsOf, willChangeFeatures } from '../css/properties/transform.ts';
import { FONT_METRIC_LAYOUT_UNITS, lengthToPx } from '../css/units.ts';
import type { AnimItem, AnimLonghand, AnimList, EasingValue, SubstitutedAnimation } from '../css/properties/animation.ts';
import { ANIM_INITIAL, ANIM_LIST_PROPERTIES, substitutedAnimationValue } from '../css/properties/animation.ts';
import { shorthandHandler } from '../css/shorthands/index.ts';
import type { CssValue, Declaration, Rule } from '../css/stylesheet.ts';
import type { CompilerFaults } from '../faults.ts';
import type { SupportProfile } from '../profiles/types.ts';
import { provenContexts } from '../profiles/types.ts';
import type { Diagnostic, Span } from '../types.ts';
import { beats } from './cascade.ts';
import type { ResolvedValue } from './computed.ts';
import type { LinkedElement } from './link.ts';
import { selectorMatches, specificityFor } from './match.ts';
import { foldedOpacity } from '../lower/paint/background.ts';
import { stackingOf } from '../lower/paint/stacking.ts';
import type { StackNode } from '../lower/paint/stacking.ts';
import { propagatedFrom } from './computed-checks.ts';
import { resolvedStackTree } from './paint-values/stacking.ts';
import type { ResolvedElement } from './resolve.ts';
import { resolvedCustoms } from './resolve.ts';
import type { CustomProperties } from './variables.ts';
import { substituteVars } from './variables.ts';
import { readsEnvironment, TITLEBAR_VALUE_TYPE } from '../css/values.ts';

/** The most transition slots, and closure writes per frame, a program holds (R8, R9): a larger one is refused, never cut. */
export const MAX_TRANSITION_SLOTS = 256;
export const MAX_CLOSURE_WRITES = 1024;

/**
 * An endpoint as the runtime interpolates it: px and % (a calc() keeps both), a legacy colour, a transform function list (ANIM-b2;
 * lengths in px or %, empty for none), a keyword, or an unresolved value.
 */
export type AnimValue =
  | { readonly kind: 'length'; readonly px: number; readonly percent: number; readonly calc: boolean }
  | { readonly kind: 'color'; readonly r: number; readonly g: number; readonly b: number; readonly alpha: number; readonly oklab: boolean; readonly okL: number; readonly okA: number; readonly okB: number; readonly css: string }
  | { readonly kind: 'transform'; readonly fns: readonly TransformFnDecl[] }
  | { readonly kind: 'keyword'; readonly value: string }
  | { readonly kind: 'env'; readonly text: string };

export type Timing = { readonly delay: number; readonly duration: number; readonly easing: EasingValue };

/** How one element's after-change style lists a property (rt-transition.ts TransitionListing). */
export type Listing = { readonly mode: 'listed' | 'unlisted' | 'initial' } & Timing;

export type AnimationEntry = {
  readonly name: string;
  readonly hasKeyframes: boolean;
  readonly paused: boolean;
  readonly delay: number;
  readonly duration: number;
  readonly iterations: number;
  readonly direction: string;
  readonly fill: string;
  readonly easing: EasingValue;
};

/** One element in one case: its transition listings per longhand (absent: the mode for every other longhand) and animations. */
export type ElementAnimation = {
  readonly address: string;
  readonly declared: boolean;
  readonly otherwise: 'unlisted' | 'initial';
  readonly listings: ReadonlyMap<Longhand, Listing>;
  /** Its transition-property entries that may name a custom property (a --name, or all), in order with their timing: the last one naming it wins. */
  readonly customEntries: readonly { readonly name: string; readonly timing: Listing }[];
  readonly animations: readonly AnimationEntry[];
  /** The computed list of every animation longhand (the web output writes them). */
  readonly lists: ReadonlyMap<AnimLonghand, readonly AnimItem[]>;
  /** The declarations that set its animation longhands, for diagnostics. */
  readonly declarations: readonly Declaration[];
  /** ANIM-v: each winning declaration that holds var(), substituted with this element's custom properties. */
  readonly substitutions: ReadonlyMap<Declaration, SubstitutedAnimation>;
};

export type AnimationCase = { readonly key: string; readonly elements: ReadonlyMap<string, ElementAnimation> };

export type AnimationAnalysis = {
  readonly cases: readonly AnimationCase[];
  /** The @keyframes rules by name, the last rule of a name (M13). */
  readonly keyframes: ReadonlyMap<string, KeyframesRule>;
  /** Every feature with each span that uses it, for the support gate. */
  readonly features: readonly { readonly feature: string; readonly span: Span }[];
  /** ANIM-v: each keyframe value's resolution (by @keyframes name, value span and property), from the first element that uses it. */
  readonly resolutions: ReadonlyMap<string, KeyframeResolution>;
};

export type KeyframeResolution = { readonly address: string; readonly text: string; readonly span: Span; readonly property: Longhand; readonly valueText: string };

type Winner = { readonly list: AnimList; readonly declaration: Declaration; readonly specificity: readonly [number, number, number] };

/** The animation longhands' cascade for one element: importance, specificity and order, as for the milestone longhands. */
function cascadeAnimations(rules: readonly Rule[], chain: readonly LinkedElement[], faults: CompilerFaults): Map<AnimLonghand, Winner> {
  const out = new Map<AnimLonghand, Winner>();
  for (const rule of rules) {
    for (const sel of rule.selectors) {
      if (!selectorMatches(rule, sel, chain, chain.length - 1, 0, faults)) continue;
      const specificity = specificityFor(sel, faults);
      for (const d of rule.declarations) {
        if (d.animation === undefined) continue;
        for (const [p, list] of d.animation.longhands) {
          const prev = out.get(p);
          const cand = { list, declaration: d, specificity };
          if (prev === undefined || beats(cand, prev)) out.set(p, cand);
        }
      }
    }
  }
  return out;
}

const UNSET: AnimList = { kind: 'wide', keyword: 'unset' };

/**
 * ANIM-v (css-variables-1 §3.1): each winner whose declaration holds var() takes the list its substitution with the element's
 * custom properties parses to. An invalid substitution, or one Dragon refuses, sets every longhand of the declaration to unset,
 * which is invalid at computed-value time in Chrome too (a refused value is also reported, so the unset only completes the case).
 */
function substituteWinners(winners: ReadonlyMap<AnimLonghand, Winner>, customs: CustomProperties): { winners: Map<AnimLonghand, Winner>; substitutions: Map<Declaration, SubstitutedAnimation> } {
  const out = new Map(winners);
  const substitutions = new Map<Declaration, SubstitutedAnimation>();
  for (const [p, w] of winners) {
    const pending = w.declaration.animation?.pending;
    if (pending === undefined) continue;
    let r = substitutions.get(w.declaration);
    if (r === undefined) {
      r = substitutedAnimationValue(w.declaration.property, substituteVars(pending.parts, customs), w.declaration.valueSpan);
      substitutions.set(w.declaration, r);
    }
    out.set(p, { ...w, list: (r.kind === 'ok' ? r.value.longhands.get(p) : undefined) ?? UNSET });
  }
  return { winners: out, substitutions };
}

/** The computed lists: a winner's items, inherit from the parent, every other CSS-wide keyword the initial item. */
function computedLists(winners: ReadonlyMap<AnimLonghand, Winner>, parent: ReadonlyMap<AnimLonghand, readonly AnimItem[]> | null): Map<AnimLonghand, readonly AnimItem[]> {
  const out = new Map<AnimLonghand, readonly AnimItem[]>();
  for (const p of ANIM_LIST_PROPERTIES) {
    const w = winners.get(p);
    if (w === undefined || w.list.kind === 'wide') {
      const inherit = w !== undefined && w.list.kind === 'wide' && w.list.keyword === 'inherit' && parent !== null;
      out.set(p, inherit ? (parent.get(p) as readonly AnimItem[]) : [ANIM_INITIAL[p]]);
    } else out.set(p, w.list.items);
  }
  return out;
}

/** CSSTimingData::GetRepeated. */
const repeated = <T>(list: readonly T[], i: number): T => list[i % list.length] as T;
const seconds = (i: AnimItem): number => (i.kind === 'time' ? i.seconds : 0);
const easingOf = (i: AnimItem): EasingValue => (i.kind === 'easing' ? i.easing : (ANIM_INITIAL['transition-timing-function'] as { easing: EasingValue }).easing);
const keywordOf = (i: AnimItem): string => (i.kind === 'keyword' ? i.value : i.kind === 'name' ? i.value : '');

/** The longhands a transition-property name stands for (R8: shorthands expand, `all` is every Dragon longhand). */
function longhandsNamed(written: string): readonly Longhand[] | null {
  if (written === 'all') return LONGHANDS;
  // css_animations.cc CalculateTransitionUpdateForStandardProperty resolves an alias name to its property.
  const name = resolveAlias(written);
  if (isLonghand(name)) return [name];
  if (isShorthand(name)) return shorthandHandler(name).longhands;
  return null;
}

/** The typed registered custom properties (css-properties-values-api-1 §2) a transition of ea covers with a positive duration or delay. */
function coveredRegistered(ea: ElementAnimation, registered: Registrations): string[] {
  if (ea.customEntries.length === 0) return [];
  return [...registered.values()].filter((r) => {
    if (r.syntax === '*') return false;
    const entry = [...ea.customEntries].reverse().find((e) => e.name === 'all' || e.name === r.name);
    return entry !== undefined && entry.timing.delay + entry.timing.duration > 0;
  }).map((r) => r.name).sort();
}

/**
 * A transition of a typed registered property: Chrome interpolates it, and neither output writes one (the web output writes resolved
 * longhands, no custom property). Refused on every target for an element whose transition covers one that takes more than one computed
 * value over every tree it is laid out in: every reachable case of every @media band, and every interaction state of each.
 */
export function refuseRegisteredTransitions(bands: readonly { readonly analysis: AnimationAnalysis; readonly trees: readonly ResolvedElement[] }[], registered: Registrations, diagnostics: Diagnostic[]): void {
  if ([...registered.values()].every((r) => r.syntax === '*')) return;
  const covered = new Map<string, { names: Set<string>; span: Span }>();
  for (const { analysis } of bands) {
    for (const c of analysis.cases) {
      for (const ea of c.elements.values()) {
        const names = coveredRegistered(ea, registered);
        if (names.length === 0) continue;
        const d = ea.declarations.find((x) => x.animation?.longhands.has('transition-property') === true) ?? ea.declarations[0];
        if (d === undefined) continue;
        const at = covered.get(ea.address) ?? { names: new Set<string>(), span: d.valueSpan };
        for (const n of names) at.names.add(n);
        covered.set(ea.address, at);
      }
    }
  }
  if (covered.size === 0) return;
  const values = new Map<string, Set<string | undefined>>();
  for (const { trees } of bands) {
    for (const root of trees) {
      const walk = (el: ResolvedElement): void => {
        const at = covered.get(el.element.address);
        if (at !== undefined) {
          const customs = resolvedCustoms(el);
          for (const n of at.names) {
            const key = `${el.element.address}|${n}`;
            const set = values.get(key) ?? new Set<string | undefined>();
            set.add(customs.get(n));
            values.set(key, set);
          }
        }
        for (const c of el.children) if (c.kind === 'element') walk(c);
      };
      walk(root);
    }
  }
  for (const [address, at] of covered) {
    const changed = [...at.names].filter((n) => (values.get(`${address}|${n}`)?.size ?? 0) > 1);
    if (changed.length === 0) continue;
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
      origin: authored(at.span),
      message: `transition-property on ${address} transitions ${changed.join(', ')}, registered with a typed syntax, whose value changes between the states or @media bands it is laid out in: Chrome interpolates it, and Dragon has no writer for it yet`,
      manual: `Keep ${changed.join(', ')} on ${address} the same in every state, or leave it out of the element's transition.`,
    }));
  }
}

/** Chrome 145's property names that Dragon does not model; a transition naming one of them does nothing here either. */
export type KnownProperty = (name: string) => boolean;

function elementAnimation(address: string, lists: ReadonlyMap<AnimLonghand, readonly AnimItem[]>, winners: ReadonlyMap<AnimLonghand, Winner>, keyframes: ReadonlyMap<string, KeyframesRule>, substitutions: ReadonlyMap<Declaration, SubstitutedAnimation>): ElementAnimation {
  const list = (p: AnimLonghand): readonly AnimItem[] => lists.get(p) as readonly AnimItem[];
  const declared = [...winners.keys()].some((p) => p.startsWith('transition-'));
  const listings = new Map<Longhand, Listing>();
  const customEntries: { name: string; timing: Listing }[] = [];
  const properties = list('transition-property');
  // The initial `all 0s` lists nothing: with no transition longhand declared, every property takes the 'initial' mode.
  if (declared) properties.forEach((item, i) => {
    const timing: Listing = { mode: 'listed', delay: seconds(repeated(list('transition-delay'), i)), duration: seconds(repeated(list('transition-duration'), i)), easing: easingOf(repeated(list('transition-timing-function'), i)) };
    const written = keywordOf(item);
    if (written === 'all' || written.startsWith('--')) customEntries.push({ name: written, timing });
    const named = item.kind === 'keyword' && item.value === 'none' ? [] : longhandsNamed(written);
    if (named === null) return;
    // T065 R5.9: of repeated entries for one property, the last wins.
    for (const p of named) listings.set(p, timing);
  });
  const names = list('animation-name');
  const animations: AnimationEntry[] = names.map((item, i) => {
    const name = keywordOf(item);
    const count = repeated(list('animation-iteration-count'), i);
    const duration = repeated(list('animation-duration'), i);
    return {
      name,
      hasKeyframes: item.kind === 'name' && keyframes.has(name),
      paused: keywordOf(repeated(list('animation-play-state'), i)) === 'paused',
      delay: seconds(repeated(list('animation-delay'), i)),
      // animation-duration: auto is 0s on the document timeline (the only one ANIM-b1 admits).
      duration: seconds(duration),
      iterations: count.kind === 'keyword' ? Infinity : count.kind === 'number' ? count.value : 1,
      direction: keywordOf(repeated(list('animation-direction'), i)),
      fill: keywordOf(repeated(list('animation-fill-mode'), i)),
      easing: easingOf(repeated(list('animation-timing-function'), i)),
    };
  });
  return { address, declared, otherwise: declared ? 'unlisted' : 'initial', listings, customEntries, animations, lists, declarations: [...new Set([...winners.values()].map((w) => w.declaration))], substitutions };
}

/** One case's element animations, walking the resolved tree with the linked chain the selectors match against. */
function caseAnimations(key: string, root: ResolvedElement, rules: readonly Rule[], keyframes: ReadonlyMap<string, KeyframesRule>, faults: CompilerFaults): AnimationCase {
  const elements = new Map<string, ElementAnimation>();
  const walk = (el: ResolvedElement, chain: readonly LinkedElement[], parent: ReadonlyMap<AnimLonghand, readonly AnimItem[]> | null): void => {
    const here = [...chain, el.element];
    const { winners, substitutions } = substituteWinners(cascadeAnimations(rules, here, faults), resolvedCustoms(el));
    const lists = computedLists(winners, parent);
    elements.set(el.element.address, elementAnimation(el.element.address, lists, winners, keyframes, substitutions));
    for (const c of el.children) if (c.kind === 'element') walk(c, here, lists);
  };
  walk(root, [], null);
  return { key, elements };
}

// ---------------------------------------------------------------------------------------------------------------------
// Endpoints.

/** A longhand's computed value as the runtime interpolates it (R14: a viewport-relative or calc() value resolves on device). */
export function animValueOf(v: CssValue): AnimValue {
  if (v.kind === 'length' && v.unit === 'px') return { kind: 'length', px: v.value, percent: 0, calc: false };
  if (v.kind === 'percentage') return { kind: 'length', px: 0, percent: v.value, calc: false };
  if (v.kind === 'color') {
    const c = v.model === undefined ? BlinkColor.rgba32(v.value.r, v.value.g, v.value.b, v.value.alpha) : BlinkColor.fromModel(v.model);
    const [okL, okA, okB] = c.interpolationOklab(v.oklab === true);
    // A legacy colour's alpha is Blink's 8-bit one; a COL4 colour keeps its float alpha.
    return { kind: 'color', r: v.value.r, g: v.value.g, b: v.value.b, alpha: v.model === undefined ? v.value.alpha / 255 : v.model.alpha, oklab: v.oklab === true, okL, okA, okB, css: v.css ?? '' };
  }
  if (v.kind === 'keyword') return { kind: 'keyword', value: v.value };
  if (v.kind === 'length') return { kind: 'env', text: `${v.value}${v.unit}` };
  return { kind: 'env', text: v.kind === 'other' ? v.text : JSON.stringify(v) };
}

/** An ex, ch or cap length (css/units.ts FONT_METRIC_LAYOUT_UNITS), which only the layout lowering resolves. */
export const fontMetric = (v: CssValue): boolean => v.kind === 'length' && FONT_METRIC_LAYOUT_UNITS.has(v.unit);
const sameValue = (a: AnimValue, b: AnimValue): boolean => JSON.stringify(a) === JSON.stringify(b);
// color.cc Color::GetColorInterpolationSpace: Chrome animates a colour outside the legacy spaces, or one with a none component, in oklab.
const oklabColor = (v: CssValue): boolean => v.kind === 'color' && v.oklab === true;
const fractionalColor = (v: CssValue): boolean => v.kind === 'color' && v.fractional === true;
const valueAt = (el: ResolvedElement, p: Longhand): ResolvedValue => el.props.get(p) as ResolvedValue;

/** A keyframe value on one element: lengths in em and rem take the element's and the root's font size. */
export function keyframeValueOf(v: CssValue, fontSize: number, rootFontSize: number): AnimValue {
  if (v.kind === 'length' && v.unit === 'em') return { kind: 'length', px: v.value * fontSize, percent: 0, calc: false };
  if (v.kind === 'length' && v.unit === 'rem') return { kind: 'length', px: v.value * rootFontSize, percent: 0, calc: false };
  if (v.kind === 'keyword' && v.value === 'transparent') return { kind: 'color', r: 0, g: 0, b: 0, alpha: 0, oklab: false, okL: 0, okA: 0, okB: 0, css: '' };
  return animValueOf(v);
}

/** A transform length in px, or null when it does not compute to px here (a viewport unit, or em and rem without font sizes). */
function transformPx(l: TransformLengthDecl, fontSize: number | null, rootFontSize: number | null): TransformLengthDecl | null {
  if (l.unit === '%' || l.unit === 'px') return l;
  if ((l.unit === 'em' && fontSize === null) || (l.unit === 'rem' && rootFontSize === null)) return null;
  const px = lengthToPx(l.value, l.unit, { em: fontSize ?? 0, rem: rootFontSize ?? 0 });
  return px === null || !inFloatRange(px) ? null : { value: px, unit: 'px' };
}

/**
 * ANIM-b2: a transform value as the runtime interpolates it, none as no functions. A keyframe value's em and rem take the
 * element's and the root's font size (a computed value is in px already); a length that does not compute to px is unresolved.
 */
export function transformValueOf(v: CssValue, fontSize: number | null, rootFontSize: number | null): AnimValue {
  if (v.kind === 'keyword' && v.value === 'none') return { kind: 'transform', fns: [] };
  if (v.kind !== 'other' || v.type !== TRANSFORM_LIST_TYPE) return animValueOf(v);
  const fns: TransformFnDecl[] = [];
  for (const f of transformFunctionsOf(v.text)) {
    if (f.kind !== 'translate') {
      fns.push(f);
      continue;
    }
    const x = transformPx(f.x, fontSize, rootFontSize);
    const y = transformPx(f.y, fontSize, rootFontSize);
    if (x === null || y === null) return { kind: 'env', text: v.text };
    fns.push({ ...f, x, y });
  }
  return { kind: 'transform', fns };
}

/** A longhand's value as the runtime interpolates it: transform through transformValueOf, every other longhand animValueOf. */
export function endpointOf(p: Longhand, v: CssValue, fontSize: number | null = null, rootFontSize: number | null = null): AnimValue {
  return animationKind(p).kind === 'transform' ? transformValueOf(v, fontSize, rootFontSize) : animValueOf(v);
}

/** A keyframe's value of longhand p on one element, as the animator's tables hold it: em and rem take its and the root's font size. */
export function keyframeEndpointOf(p: Longhand, v: CssValue, fontSize: number | null, rootFontSize: number | null): AnimValue {
  return animationKind(p).kind === 'transform' ? transformValueOf(v, fontSize, rootFontSize) : keyframeValueOf(v, fontSize ?? Number.NaN, rootFontSize ?? Number.NaN);
}

const TRANSFORM_FAMILY = (f: TransformFnDecl): string => f.kind;
const ANIM_M = 'mismatched transform functions need matrix interpolation (package ANIM-m)';

/**
 * Why two transform lists do not interpolate function by function on every target, or null. css-transforms-1 §9 (Chrome's
 * TransformOperations::Blend): the shorter list is padded with identity functions and each pair must be one primitive; any
 * other pair, and matrix() (decomposed), needs matrix interpolation (ANIM-m, M10). A rotation after a scale that is non-uniform
 * at either end skews the box between them, which Android's View transform cannot express (PNT2-m).
 */
export function transformPairProblem(a: AnimValue, b: AnimValue): string | null {
  if (a.kind !== 'transform' || b.kind !== 'transform') return null;
  if (a.fns.some((f) => f.kind === 'matrix') || b.fns.some((f) => f.kind === 'matrix')) return ANIM_M;
  const n = Math.min(a.fns.length, b.fns.length);
  for (let i = 0; i < n; i++) if (TRANSFORM_FAMILY(a.fns[i] as TransformFnDecl) !== TRANSFORM_FAMILY(b.fns[i] as TransformFnDecl)) return ANIM_M;
  const at = (i: number): TransformFnDecl[] => [a.fns[i], b.fns[i]].filter((f): f is TransformFnDecl => f !== undefined);
  let skewing = false;
  for (let i = 0; i < Math.max(a.fns.length, b.fns.length); i++) {
    const fs = at(i);
    if (skewing && fs.some((f) => f.kind === 'rotate' && f.deg !== 0)) return 'a rotation after a non-uniform scale skews the box between these values, which Android\'s View transform cannot express (package PNT2-m)';
    if (fs.some((f) => f.kind === 'scale' && f.sx !== f.sy)) skewing = true;
  }
  return null;
}

type Individual = (typeof INDIVIDUAL_TRANSFORMS)[number];
const IDENTITY: { readonly [P in Individual]: TransformFnDecl } = {
  translate: { kind: 'translate', fn: 'translate', x: { value: 0, unit: 'px' }, y: { value: 0, unit: 'px' }, text: '0px 0px' },
  rotate: { kind: 'rotate', deg: 0, text: '0deg' },
  scale: { kind: 'scale', fn: 'scale', sx: 1, sy: 1, text: '1 1' },
};
const isNone = (el: ResolvedElement, p: Longhand): boolean => {
  const v = valueAt(el, p).value;
  return v.kind === 'keyword' && v.value === 'none';
};
const individualOf = (el: ResolvedElement, p: Individual): TransformFnDecl | null => {
  const v = valueAt(el, p).value;
  return v.kind === 'other' && v.type === INDIVIDUAL_TRANSFORM_TYPE ? individualTransformOf(p, v.text) : null;
};
export const isIndividualTransform = (p: Longhand): p is Individual => (INDIVIDUAL_TRANSFORMS as readonly string[]).includes(p);

/**
 * ANIM-b2: an individual transform p rides the transform writer on an element whose transform is none in every tree and whose other
 * two individual transforms keep one value in every tree. There the transform write is translate, rotate and scale in that order
 * (css-transforms-2 §4) and only p moves, so Chrome's interpolation of p is that function's. Each tree's endpoint (null where the
 * element is absent) lists the individual transforms some tree sets, p as its identity where it is none beside another, so the
 * endpoints pair function by function; null where p does not ride.
 */
export function ridingTransforms(p: Longhand, els: readonly (ResolvedElement | undefined)[]): readonly (AnimValue | null)[] | null {
  if (!isIndividualTransform(p)) return null;
  const present = els.filter((e): e is ResolvedElement => e !== undefined);
  if (present.some((e) => !isNone(e, 'transform'))) return null;
  const others = INDIVIDUAL_TRANSFORMS.filter((q) => q !== p);
  const first = present[0];
  if (first !== undefined && present.some((e) => others.some((q) => JSON.stringify(valueAt(e, q).value) !== JSON.stringify(valueAt(first, q).value)))) return null;
  const used = INDIVIDUAL_TRANSFORMS.filter((q) => present.some((e) => !isNone(e, q)));
  return els.map((e) => {
    if (e === undefined) return null;
    const alone = used.every((q) => q === p || isNone(e, q));
    return { kind: 'transform', fns: used.flatMap((q) => { const f = individualOf(e, q); return f !== null ? [f] : q === p && !alone ? [IDENTITY[p]] : []; }) };
  });
}

/** A computed font size: computeLengths makes every font-size px, so anything else is a compiler error, not a default. */
export function fontPx(v: CssValue): number {
  if (v.kind === 'length' && v.unit === 'px') return v.value;
  throw new Error(`a computed font-size is ${JSON.stringify(v)}, not px`);
}

// ---------------------------------------------------------------------------------------------------------------------
// The analysis.

export type AnimationInput = {
  readonly cases: readonly { readonly key: string; readonly resolved: ResolvedElement | null }[];
  /** The rules the cases were resolved with (the native band's). */
  readonly rules: readonly Rule[];
  /** Every rule of every band: the support gate checks each declaration, as checkValues does, wherever it applies. */
  readonly allRules: readonly Rule[];
  readonly keyframes: readonly KeyframesRule[];
  readonly faults: CompilerFaults;
  readonly knownProperty: KnownProperty;
  /** The build's ios and android targets: a colour only the native animation writer cannot mix is refused there, not on web. */
  readonly nativeTargets: readonly string[];
};

const KIND_LABEL = (k: AnimationKind): string => (k.kind === 'length' ? `length (${k.range})` : k.kind);
// The spec's ANIM-p row: opacity, transform and the individual transforms (translate, rotate, scale) are admitted by ANIM-b2, so
// their refusals name that package.
const ANIM_B2: ReadonlySet<string> = new Set(['opacity', 'transform', 'translate', 'rotate', 'scale']);
const PACKAGE_OF = (p: string): string => (ANIM_B2.has(p) ? 'ANIM-b2' : 'ANIM-p');

/**
 * CSS2 §9.2.2: an element other than the root whose display is inline after blockification is an inline box (INL1a). The runtimes
 * patch no inline box's style per frame (rt-animator.ts patchChild), so an animation or transition on one is refused until a frame
 * fixture proves it.
 */
function inlineBoxAt(el: ResolvedElement, root: ResolvedElement): boolean {
  const v = valueAt(el, 'display').value;
  // BII: a block-in-inline box is an inline box laid out as a block, which the runtime would animate as the block.
  return el !== root && ((v.kind === 'keyword' && v.value === 'inline') || isBlockInInline(el));
}

/**
 * ANIM-b2: while its transform animates, an element is a containing block and stacking context even where its own transform is
 * none (css-transforms-1 §3, css-animations-1 §3, Chrome's running-animation compositing reasons); Dragon lowers both from the static
 * transform only. So an element whose transform is none (and not will-change: transform) is refused when either can change what it
 * paints: a positioned descendant (the containing block), or a paint order (stacking.ts stackingOf) that differs with the element
 * made a stacking context. Returns what it has, or null.
 */
function untransformedStacking(el: ResolvedElement, root: ResolvedElement): string | null {
  const own = valueAt(el, 'transform').value;
  if (!(own.kind === 'keyword' && own.value === 'none') || willChangeFeatures(valueAt(el, 'will-change').value).includes('transform')) return null;
  const isStatic = (e: ResolvedElement): boolean => {
    const v = valueAt(e, 'position').value;
    return v.kind === 'keyword' && v.value === 'static';
  };
  const positioned = (e: ResolvedElement): boolean => e.children.some((c) => c.kind === 'element' && (!isStatic(c) || positioned(c)));
  if (positioned(el)) return 'a positioned descendant, whose containing block it becomes';
  // The paint order with the element a stacking context (as a transformed box is) against the static one (Appendix E).
  const tree = resolvedStackTree(root, propagatedFrom(root));
  const marked = (n: StackNode): StackNode => ({ ...n, transformed: n.transformed || n.id === el.element.address, children: n.children.map(marked) });
  return stackingOf(marked(tree)).order.join() === stackingOf(tree).order.join() ? null : 'content its stacking context would paint in another order';
}

const INLINE_ANIM_MANUAL = 'Animate a block-level element instead (display: block or inline-block on a wrapper), or remove the declaration.';

/** Walks a resolved tree by address. */
function byAddress(root: ResolvedElement): Map<string, ResolvedElement> {
  const out = new Map<string, ResolvedElement>();
  const walk = (el: ResolvedElement): void => {
    out.set(el.element.address, el);
    for (const c of el.children) if (c.kind === 'element') walk(c);
  };
  walk(root);
  return out;
}

/**
 * Which of two same-named @keyframes rules applies, as Chrome's ScopedStyleResolver::AddKeyframeStyle decides: an unprefixed rule
 * beats an @-webkit-keyframes one in either order, and otherwise the later rule wins (Dragon refuses @keyframes inside @layer, so all share a layer).
 */
export function keyframesOverride(next: KeyframesRule, existing: KeyframesRule | undefined): boolean {
  return existing === undefined || (next.prefixed === existing.prefixed ? true : existing.prefixed);
}

/** The analysis of every case, with its refusals and warnings appended to diagnostics. */
export function analyzeAnimations(input: AnimationInput, diagnostics: Diagnostic[]): AnimationAnalysis {
  const keyframes = new Map<string, KeyframesRule>();
  for (const r of input.keyframes) if (keyframesOverride(r, keyframes.get(r.name))) keyframes.set(r.name, r);
  const cases = input.cases.flatMap((c) => (c.resolved === null ? [] : [caseAnimations(c.key, c.resolved, input.rules, keyframes, input.faults)]));
  const trees = input.cases.flatMap((c) => (c.resolved === null ? [] : [byAddress(c.resolved)]));
  // The native animator mixes in oklab from the parameters the compiler gives each endpoint (a legacy one's through Blink's cube
  // root, whose limit #642 measured), so a property is admitted there when every reachable value is an oklab colour with no none
  // component or one legacy colour: two legacy values could mix in sRGB, and a transition interrupted there would start from a
  // colour the runtime would have to convert itself.
  const oklabParts = (v: CssValue): boolean => v.kind === 'color' && v.oklab === true && v.model !== undefined && !v.model.none.some((n) => n) && !v.model.alphaNone;
  const legacyKey = (v: CssValue): string | null => {
    if (v.kind === 'keyword' && v.value === 'transparent') return '0,0,0,0';
    if (v.kind !== 'color' || v.oklab === true || v.model !== undefined || v.fractional === true) return null;
    return v.value.alpha === 0 ? '0,0,0,0' : `${v.value.r},${v.value.g},${v.value.b},${v.value.alpha}`;
  };
  const nativeOklab = (address: string, p: Longhand, extra: readonly CssValue[]): boolean => {
    const values = [...trees.flatMap((t) => { const e = t.get(address); return e === undefined ? [] : [(e.props.get(p) as ResolvedValue).value]; }), ...extra];
    if (!values.every((v) => oklabParts(v) || legacyKey(v) !== null)) return false;
    return new Set(values.flatMap((v) => { const k = legacyKey(v); return k === null ? [] : [k]; })).size <= 1;
  };
  const reported = new Set<string>();
  const once = (id: string, d: Diagnostic): void => {
    if (reported.has(id)) return;
    reported.add(id);
    diagnostics.push(d);
  };
  // The web output writes the transition and animation lists, and Chrome mixes the colours; only the native writer mixes 8-bit sRGB.
  // A legacy rgb() or hsl() with a none or a fractional channel has no float serialization: web writes its 8-bit colour, so it stays
  // refused there too.
  const onceNative = (id: string, d: Diagnostic, values: readonly CssValue[]): void => {
    if (values.some((v) => v.kind === 'color' && (v.oklab === true || v.fractional === true) && v.web === undefined)) once(id, d);
    else for (const target of input.nativeTargets) once(`${id}|${target}`, { ...d, target });
  };
  const features: { feature: string; span: Span }[] = [];
  const featureKeys = new Set<string>();
  const feature = (key: string, span: Span): void => {
    const id = `${key}|${span.source.uri}|${span.start}|${span.end}`;
    if (featureKeys.has(id)) return;
    featureKeys.add(id);
    features.push({ feature: key, span });
  };
  const spanFor = (ea: ElementAnimation, p: AnimLonghand): Span => {
    const d = ea.declarations.find((x) => x.animation?.longhands.has(p) === true) ?? ea.declarations[0];
    return (d as Declaration).valueSpan;
  };

  // Context-free, as checkValues is for the milestone longhands: every animation declaration of every rule, and every
  // @keyframes rule, keys its features; a keyframe property without a writer is refused wherever a keyframe sets it (R13).
  for (const rule of input.allRules) {
    if (rule.selectors.every((sel) => sel.dropped)) continue;
    for (const d of rule.declarations) {
      // ANIM-v: a value holding var() keys var() on every longhand it sets here, and its substituted items per element below.
      const pending = d.animation?.pending;
      if (pending !== undefined) for (const p of pending.targets) feature(`${p}:var()`, d.valueSpan);
      else for (const [p, list] of d.animation?.longhands ?? []) {
        // all's CSS-wide keyword yields an initial list (no animation or transition runs: animation-name none, transition-duration
        // 0s) or a list copied from a declaration keyed where it is written (inherit, revert-layer; revert reaches no UA animation),
        // so it keys no frame-lane feature of its own.
        if (list.kind === 'wide' && d.property === 'all') continue;
        if (list.kind === 'wide') feature(`${p}:${list.keyword}`, d.valueSpan);
        else for (const item of list.items) feature(`${p}:${featureType(item)}`, d.valueSpan);
      }
      const props = d.animation?.longhands.get('transition-property');
      for (const item of props !== undefined && props.kind === 'list' ? props.items : []) {
        if (item.kind !== 'name' || item.value.startsWith('--') || longhandsNamed(item.value) !== null || input.knownProperty(item.value)) continue;
        once(`noprop|${item.value}|${d.valueSpan.start}`, diagnostic('DRAGON_ANIMATION_NO_EFFECT', { origin: authored(d.valueSpan), message: `transition-property ${item.value} is not a CSS property, so the transition does nothing (as in Chrome)` }));
      }
    }
  }
  for (const rule of input.keyframes) {
    feature(rule.prefixed ? 'at-rule:@-webkit-keyframes' : 'at-rule:@keyframes', rule.preludeSpan);
    for (const b of rule.blocks) {
      for (const o of b.offsets) feature(`keyframe-selector:${o === 0 ? 'from' : o === 1 ? 'to' : '<percentage>'}`, rule.preludeSpan);
      for (const v of b.values) {
        const kind = animationKind(v.property);
        feature(`animatable:${v.property}`, v.span);
        if (!admitted(kind)) once(`kfp|${v.property}|${v.span.start}`, refuse(v.valueSpan, `${v.property} in @keyframes ${rule.name} cannot be animated yet: Dragon has no ${KIND_LABEL(kind)} animation writer (package ${PACKAGE_OF(v.property)})`));
      }
    }
  }

  // Per element and case: names without keyframes (M14), and R12, ANIM-cc and ANIM-v for the keyframes each animation uses.
  const animated = new Set<string>();
  const resolutions = new Map<string, KeyframeResolution>();
  cases.forEach((c, ci) => {
    const tree = trees[ci] as Map<string, ResolvedElement>;
    const rootEl = [...tree.values()][0] as ResolvedElement;
    for (const ea of c.elements.values()) {
      const el = tree.get(ea.address) as ResolvedElement;
      // ANIM-v: a substituted value is refused or keyed as a value written without var() would be, at the declaration.
      for (const [d, r] of ea.substitutions) {
        if (r.kind === 'refused') once(`var|${d.valueSpan.source.uri}|${d.valueSpan.start}|${r.diagnostic.message}`, r.diagnostic);
        if (r.kind !== 'ok') continue;
        for (const [p, list] of r.value.longhands) {
          if (list.kind === 'wide') feature(`${p}:${list.keyword}`, d.valueSpan);
          else for (const item of list.items) feature(`${p}:${featureType(item)}`, d.valueSpan);
        }
      }
      // Whether an earlier animation of this element animates transform: it composes under the later ones (rt-animations.ts).
      let transformBelow = false;
      for (const a of ea.animations) {
        if (a.name === 'none') continue;
        if (!a.hasKeyframes) {
          once(`noname|${a.name}|${ea.address}`, diagnostic('DRAGON_ANIMATION_NO_EFFECT', { origin: authored(spanFor(ea, 'animation-name')), message: `animation-name ${a.name} on ${ea.address} names no @keyframes rule, so it does nothing (as in Chrome)` }));
          continue;
        }
        if (inlineBoxAt(el, rootEl)) {
          once(`inl-anim|${ea.address}|${a.name}`, diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(spanFor(ea, 'animation-name')), message: `animation ${a.name} on <${el.element.tag}> ${ea.address} animates an inline box, which Dragon does not animate yet: no frame fixture proves it (INL1a)`, manual: INLINE_ANIM_MANUAL }));
        }
        const rule = keyframes.get(a.name) as KeyframesRule;
        // CALC-2: a font size that follows the viewport has no px here; its em keyframes are refused below.
        const ownSize = valueAt(el, 'font-size').value;
        const fontSize = ownSize.kind === 'length' && ownSize.unit === 'px' ? ownSize.value : null;
        const rootSize = fontPx(valueAt(rootEl, 'font-size').value);
        const transforms: { offset: number; value: AnimValue; span: Span }[] = [];
        for (const b of rule.blocks) {
          for (const v of b.values) {
            const kind = animationKind(v.property);
            animated.add(`${ea.address}|${v.property}`);
            if (!admitted(kind)) continue;
            if (fontMetric(v.value)) {
              once(`kffm|${v.span.start}`, refuse(v.valueSpan, `${v.property}: ${v.text} in @keyframes ${a.name} is unsupported: Dragon's animation writer holds px and percentage endpoints, and an ex, ch or cap keyframe is not resolved to one yet`));
              continue;
            }
            // CALC-2: an element's font size may follow the viewport, so an em keyframe there has no px yet (refused below).
            const fs = valueAt(el, 'font-size').value;
            const followsViewport = !(fs.kind === 'length' && fs.unit === 'px');
            if (followsViewport && v.value.kind === 'length' && v.value.unit === 'em') {
              once(`kfem|${ea.address}|${v.span.start}`, refuse(v.valueSpan, `${v.property}: ${v.text} in @keyframes ${a.name} on ${ea.address} is unsupported: an em keyframe under a font-size that follows the viewport is not resolved on the device yet (CALC-2)`));
              continue;
            }
            const value = kind.kind === 'transform' ? transformValueOf(v.value, fontSize, rootSize) : keyframeValueOf(v.value, fontSize ?? Number.NaN, rootSize);
            if (kind.kind === 'transform') {
              if (value.kind === 'env') once(`kfenv|${v.span.start}`, refuse(v.valueSpan, `${v.property}: ${v.text} in @keyframes ${a.name} is unsupported: a transform length that does not compute to px is not built yet (package ANIM-b2)`));
              else for (const offset of b.offsets) transforms.push({ offset, value, span: v.valueSpan });
            }
            if (v.property === 'background-color' && foldedOpacity(el) !== null) once(`kffold|${ea.address}|${a.name}`, refuse(v.valueSpan, FOLD_ANIMATED(ea.address)));
            if (kind.kind === 'color' && value.kind === 'keyword' && value.value === 'currentcolor') once(`kfcc|${v.span.start}`, refuse(v.valueSpan, `${v.property}: currentcolor in @keyframes ${a.name} is unsupported: a keyframe pair between currentcolor and a colour is not built yet (package ANIM-cc)`));
            const frames = rule.blocks.flatMap((x) => x.values.filter((y) => y.property === v.property).map((y) => y.value));
            if (kind.kind === 'color' && (oklabColor(v.value) || oklabColor(valueAt(el, v.property).value)) && !nativeOklab(ea.address, v.property, frames)) onceNative(`kfok|${v.span.start}|${ea.address}`, refuse(v.valueSpan, `${v.property}: @keyframes ${a.name} on ${ea.address} interpolates a colour that Chrome mixes in oklab beside one the native animator cannot convert there (a second legacy colour, or a none component) (COL4)`), [v.value, valueAt(el, v.property).value]);
            if (kind.kind === 'color' && (fractionalColor(v.value) || fractionalColor(valueAt(el, v.property).value))) onceNative(`kffr|${v.span.start}|${ea.address}`, refuse(v.valueSpan, `${v.property}: @keyframes ${a.name} on ${ea.address} interpolates an hsl() or hwb() colour whose sRGB channels fall between 8-bit steps, which Chrome mixes in float; Dragon's animation writer mixes 8-bit sRGB (COL4)`), [v.value, valueAt(el, v.property).value]);
            const id = `${a.name}|${v.span.start}|${v.property}`;
            const text = JSON.stringify(value);
            const prev = resolutions.get(id);
            if (prev === undefined) resolutions.set(id, { address: ea.address, text, span: v.valueSpan, property: v.property, valueText: v.text });
            else if (prev.text !== text) once(`kfv|${id}`, refuse(v.valueSpan, `${v.property}: ${v.text} is unsupported: one @keyframes resolves to different values on ${prev.address} and ${ea.address} (package ANIM-v)`));
          }
        }
        const stacking = transforms.length > 0 ? untransformedStacking(el, rootEl) : null;
        if (stacking !== null) once(`kfcb|${ea.address}`, refuse(spanFor(ea, 'animation-name'), `animation ${a.name} on ${ea.address} animates transform on an element whose transform is none, with ${stacking}: the containing block and stacking context it makes while it animates are not built yet (package ANIM-b2)`));
        // ANIM-m: each pair of neighbouring transform keyframes, a missing 0% or 100% being the element's own value (neutral).
        if (transforms.length > 0) {
          const sorted = transforms.map((t, i) => ({ ...t, i })).sort((x, y) => x.offset - y.offset || x.i - y.i);
          const base = { value: endpointOf('transform', valueAt(el, 'transform').value), span: spanFor(ea, 'animation-name') };
          const chain = [...((sorted[0] as { offset: number }).offset === 0 ? [] : [base]), ...sorted, ...((sorted[sorted.length - 1] as { offset: number }).offset === 1 ? [] : [base])];
          // A missing 0% or 100% takes the underlying value, which is the lower animation's frame when one animates transform too,
          // not the static value the pairs below are checked against.
          if (transformBelow && chain.includes(base)) once(`kfnb|${a.name}|${ea.address}`, refuse(spanFor(ea, 'animation-name'), `animation ${a.name} on ${ea.address} leaves out its 0% or 100% transform keyframe over another animation of transform, whose frames that keyframe would take: not built yet (package ANIM-b2)`));
          for (let k = 1; k < chain.length; k++) {
            const x = chain[k - 1] as { value: AnimValue; span: Span };
            const y = chain[k] as { value: AnimValue; span: Span };
            const problem = transformPairProblem(x.value, y.value);
            const span = y === base ? x.span : y.span;
            if (problem !== null) once(`kfm|${a.name}|${span.start}|${ea.address}`, refuse(span, `transform in @keyframes ${a.name} on ${ea.address}: ${problem}`));
          }
          transformBelow = true;
        }
      }
    }
  });

  // R13 (transitions), R12, ANIM-cc and R11 over every ordered pair of cases: a lane step may set several states at once (R4).
  for (let i = 0; i < cases.length; i++) {
    for (let j = 0; j < cases.length; j++) {
      if (i === j) continue;
      const a = cases[i] as AnimationCase;
      const b = cases[j] as AnimationCase;
      const ta = trees[i] as Map<string, ResolvedElement>;
      const tb = trees[j] as Map<string, ResolvedElement>;
      for (const [address, after] of b.elements) {
        const before = a.elements.get(address);
        const ea = ta.get(address);
        const eb = tb.get(address) as ResolvedElement;
        if (before === undefined || ea === undefined) continue;
        for (const [p, listing] of after.listings) {
          if (listing.delay + listing.duration <= 0) continue;
          const from = endpointOf(p, valueAt(ea, p).value);
          const to = endpointOf(p, valueAt(eb, p).value);
          // An ex, ch or cap length that reads the same in both states still moves when the font size changes between them.
          const metricMoves = (fontMetric(valueAt(ea, p).value) || fontMetric(valueAt(eb, p).value)) && JSON.stringify(valueAt(ea, 'font-size').value) !== JSON.stringify(valueAt(eb, 'font-size').value);
          if (sameValue(from, to) && !metricMoves) continue;
          const kind = animationKind(p);
          if (kind.kind === 'discrete') continue;
          const span = spanFor(after, 'transition-property');
          animated.add(`${address}|${p}|transition`);
          feature(`animatable:${p}`, span);
          if (inlineBoxAt(eb, [...tb.values()][0] as ResolvedElement) || inlineBoxAt(ea, [...ta.values()][0] as ResolvedElement)) {
            once(`inl-tr|${address}|${p}`, diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(span), message: `a transition of ${p} on <${eb.element.tag}> ${address} animates an inline box, which Dragon does not animate yet: no frame fixture proves it (INL1a)`, manual: INLINE_ANIM_MANUAL }));
          }
          const riders = ridingTransforms(p, trees.map((t) => t.get(address)));
          const riding = riders !== null;
          if (!admitted(kind) && !riding) {
            const message = isIndividualTransform(p)
              ? `${p} cannot be animated yet on ${address}: its transform is not none, or another of translate, rotate and scale changes, in a reachable state, and Dragon animates ${p} only as the one function of its element's transform that moves (package ANIM-b2)`
              : `${p} cannot be animated yet: a transition on ${address} would start between two reachable states, and Dragon has no ${KIND_LABEL(kind)} animation writer (package ${PACKAGE_OF(p)})`;
            once(`tp|${p}|${span.start}`, refuse(span, message));
            continue;
          }
          if (riding && ['transform', 'translate', 'rotate', 'scale'].some((q) => animated.has(`${address}|${q}`))) once(`tra|${address}`, refuse(span, `${p} on ${address} is transitioned while an animation of its transform runs: both write its one transform, which is not built yet (package ANIM-b2)`));
          if (fontMetric(valueAt(ea, p).value) || fontMetric(valueAt(eb, p).value)) {
            once(`tfm|${p}|${address}|${span.start}`, refuse(span, `${p} on ${address}: a transition from or to an ex, ch or cap length is unsupported: Dragon's animation writer holds px and percentage endpoints, and does not resolve a font-metric length to one yet`));
            continue;
          }
          if (p === 'background-color' && (foldedOpacity(ea) !== null || foldedOpacity(eb) !== null)) once(`tfold|${address}|${span.start}`, refuse(span, FOLD_ANIMATED(address)));
          const stacking = p === 'transform' || riding ? (untransformedStacking(ea, [...ta.values()][0] as ResolvedElement) ?? untransformedStacking(eb, [...tb.values()][0] as ResolvedElement)) : null;
          if (stacking !== null) once(`tcb|${address}`, refuse(span, `a transition of ${p} on ${address} starts on an element whose transform is none, with ${stacking}: the containing block and stacking context it makes while it animates are not built yet (package ANIM-b2)`));
          const problem = riding ? transformPairProblem(riders[i] as AnimValue, riders[j] as AnimValue) : transformPairProblem(from, to);
          if (problem !== null) once(`tm|${p}|${address}|${span.start}`, refuse(span, `${p} on ${address}: a transition between two reachable states: ${problem}`));
          const cc = (v: AnimValue): boolean => v.kind === 'keyword' && v.value === 'currentcolor';
          if ((oklabColor(valueAt(ea, p).value) || oklabColor(valueAt(eb, p).value)) && !nativeOklab(address, p, [])) onceNative(`tok|${p}|${span.start}`, refuse(span, `${p} on ${address}: a transition from or to a colour that Chrome mixes in oklab, where a reachable value is one the native animator cannot convert there (a second legacy colour, or a none component) (COL4)`), [valueAt(ea, p).value, valueAt(eb, p).value]);
          if (fractionalColor(valueAt(ea, p).value) || fractionalColor(valueAt(eb, p).value)) onceNative(`tfr|${p}|${span.start}`, refuse(span, `${p} on ${address}: a transition from or to an hsl() or hwb() colour whose sRGB channels fall between 8-bit steps is unsupported: Chrome mixes them in float, and Dragon's animation writer mixes 8-bit sRGB (COL4)`), [valueAt(ea, p).value, valueAt(eb, p).value]);
          if (cc(from) !== cc(to)) once(`tcc|${p}|${span.start}`, refuse(span, `${p} on ${address}: a transition between currentcolor and a colour is unsupported (package ANIM-cc)`));
          if (animated.has(`${address}|${p}`)) once(`to|${p}|${span.start}`, refuse(span, `${p} on ${address} is both transitioned and animated: Chrome blocks transitions on animated properties (package ANIM-o)`));
        }
        // R11: a kept finite animation whose timing changes between the two states.
        const occurrences = (list: readonly AnimationEntry[], k: number): number => list.slice(0, k).filter((x) => x.name === (list[k] as AnimationEntry).name).length;
        after.animations.forEach((n, k) => {
          if (!n.hasKeyframes) return;
          const nth = occurrences(after.animations, k);
          const o = before.animations.find((x, m) => x.name === n.name && x.hasKeyframes && occurrences(before.animations, m) === nth);
          if (o === undefined || (o.iterations === Infinity && n.iterations === Infinity)) return;
          if (o.duration === n.duration && o.delay === n.delay && o.iterations === n.iterations && o.direction === n.direction) return;
          const span = spanFor(after, 'animation-name');
          once(`t|${address}|${n.name}|${nth}`, refuse(span, `animation ${n.name} on ${address} changes its duration, delay, iteration count or direction between reachable states with a finite iteration count, whose finished state Chrome holds differently when seeking (package ANIM-t)`));
        });
      }
    }
  }
  // R8: the slot table per program.
  const slots = new Set([...animated].filter((k) => k.endsWith('|transition')));
  if (slots.size > MAX_TRANSITION_SLOTS) diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored((features[0] as { span: Span }).span), message: `the transitions of this document need ${slots.size} (element, property) slots, more than the ${MAX_TRANSITION_SLOTS} a program holds` }));
  return { cases, keyframes, features, resolutions };
}

/**
 * The web output writes one transition and animation list per element and case, in its base class; the @media blocks carry the
 * milestone longhands only (emit/web-css.ts). So a transition or animation declaration in a rule that is not in every @media
 * band, whose lists could differ between bands, is refused on web (package ANIM-mq). A native output resolves one band, the
 * one its own analysis reads, so it is unaffected.
 */
export function refuseBandedAnimations(allRules: readonly Rule[], inEveryBand: (r: Rule) => boolean, diagnostics: Diagnostic[]): void {
  for (const rule of allRules) {
    if (inEveryBand(rule) || rule.selectors.every((sel) => sel.dropped)) continue;
    for (const d of rule.declarations) {
      if (d.animation === undefined) continue;
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin: authored(d.valueSpan),
        target: 'web',
        message: `${d.property} inside @media is unsupported on web: transition and animation lists that differ between @media bands are not built yet (package ANIM-mq)`,
        manual: 'Declare the transition or animation outside @media, the same at every viewport width.',
      }));
    }
  }
}

/** ENV-SAFE: a value that reads a safe-area inset or a titlebar-area value, env() alone or inside a math function (css/values.ts). */
const readsEnv = (v: CssValue | undefined): boolean => v !== undefined && readsEnvironment(v);
const readsTitlebar = (v: CssValue | undefined): boolean => v !== undefined && v.kind === 'other' && v.type === TITLEBAR_VALUE_TYPE;

/**
 * ENV-SAFE: on native, a transition or animation of a property whose value reads a safe-area inset or a titlebar-area value is
 * refused. The mount measures the insets, and the host sets the titlebar area, at run time; they change without a style change
 * event (rotation, status bar, full screen), while the animator holds absolute endpoints: Chrome would transition the change, or
 * move a running transition's endpoint, and native would snap or jump. Web keeps them, since Chrome animates the value itself.
 */
export function refuseAnimatedSafeAreaInsets(analysis: AnimationAnalysis, roots: readonly ResolvedElement[], nativeTargets: readonly string[], diagnostics: Diagnostic[], reported: Set<string> = new Set()): void {
  if (nativeTargets.length === 0) return;
  const trees = roots.map((r) => byAddress(r));
  const readsEnvAnywhere = (address: string, p: Longhand): boolean => trees.some((t) => readsEnv(t.get(address)?.props.get(p)?.value));
  const readsTitlebarAnywhere = (address: string, p: Longhand): boolean => trees.some((t) => readsTitlebar(t.get(address)?.props.get(p)?.value));
  for (const c of analysis.cases) {
    for (const ea of c.elements.values()) {
      const found: [Longhand, 'an animation' | 'a transition', AnimLonghand][] = [];
      for (const a of ea.animations) {
        if (a.name === 'none' || !a.hasKeyframes) continue;
        for (const b of analysis.keyframes.get(a.name)?.blocks ?? []) {
          for (const v of b.values) if (readsEnv(v.value) || readsEnvAnywhere(ea.address, v.property)) found.push([v.property, 'an animation', 'animation-name']);
        }
      }
      for (const [p, l] of ea.listings) if (l.mode === 'listed' && l.delay + l.duration > 0 && readsEnvAnywhere(ea.address, p)) found.push([p, 'a transition', 'transition-property']);
      for (const [p, what, longhand] of found) {
        const d = ea.declarations.find((x) => x.animation?.longhands.has(longhand) === true) ?? ea.declarations[0];
        if (d === undefined) continue;
        for (const t of nativeTargets) {
          const id = `${t}|${ea.address}|${p}|${longhand}`;
          if (reported.has(id)) continue;
          reported.add(id);
          diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(d.valueSpan), target: t, message: readsTitlebarAnywhere(ea.address, p) ? `${what} of ${p} on ${ea.address}, whose value reads env(titlebar-area-*): the native animator holds absolute endpoints, so a change of the host's titlebar area (full screen) would snap or jump where Chrome animates it (ENV-SAFE)` : `${what} of ${p} on ${ea.address}, whose value reads env(safe-area-inset-*): the native animator holds absolute endpoints, so a change of the measured insets (rotation, status bar) would snap or jump where Chrome animates it (ENV-SAFE)`, manual: `Remove the ${longhand === 'animation-name' ? 'animation' : 'transition'} of ${p}, or give ${p} a value without env().` }));
        }
      }
    }
  }
}

/**
 * Native runs every @media band from one set of animator tables (lower/anim-program.ts), so what holds within one band's analysis must
 * hold across them. bands are each band's analysis with the resolved roots of its cases, in the analysis's order. Refused on native:
 * ANIM-v, one keyframe value resolving differently in two bands (the tables hold one resolution); and R9, an animated colour that a
 * descendant inherits in some reachable states or bands and not in others (the closure is one set of writes for every assignment,
 * so it would paint over the descendant's own colour).
 */
const CLOSURE_BORDERS: readonly Longhand[] = ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'];

export function refuseCrossAssignmentAnimations(bands: readonly { readonly analysis: AnimationAnalysis; readonly roots: readonly ResolvedElement[] }[], nativeTargets: readonly string[], diagnostics: Diagnostic[]): void {
  if (nativeTargets.length === 0) return;
  const push = (span: Span, message: string, manual: string): void => {
    for (const target of nativeTargets) diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(span), target, message, manual }));
  };
  const first = new Map<string, KeyframeResolution>();
  for (const { analysis } of bands) {
    for (const [id, r] of analysis.resolutions) {
      const prev = first.get(id);
      if (prev === undefined) first.set(id, r);
      else if (prev.text !== r.text) {
        push(r.span, `${r.property}: ${r.valueText} is unsupported: one @keyframes resolves to different values on ${prev.address} and ${r.address} in different @media bands, and the native animator holds one resolution (package ANIM-v)`, 'Write the keyframe in px, or give the element the same font size in every band.');
        first.set(id, r);
      }
    }
  }
  const trees = bands.flatMap((b) => b.roots.map(byAddress));
  // The writes the closure of an animated colour on address holds in one tree (lowerAnimProgram's walk), or null where it is absent.
  type Write = { readonly node: string; readonly property: Longhand };
  const reach = (t: ReadonlyMap<string, ResolvedElement>, address: string): Map<string, Write> | null => {
    const at = t.get(address);
    if (at === undefined) return null;
    const out = new Map<string, Write>();
    const add = (node: string, property: Longhand): void => void out.set(`${node}|${property}`, { node, property });
    const walk = (el: ResolvedElement, self: boolean): void => {
      if (!self && (el.props.get('color') as ResolvedValue).origin !== 'inherited') return;
      if (!self) add(el.element.address, 'color');
      for (const p of CLOSURE_BORDERS) {
        const v = (el.props.get(p) as ResolvedValue).value;
        if (v.kind === 'keyword' && v.value === 'currentcolor') add(el.element.address, p);
      }
      for (const c of el.children) if (c.kind === 'element') walk(c, false);
    };
    walk(at, true);
    return out;
  };
  const resting = (address: string): Set<string> => new Set(trees.flatMap((t) => { const el = t.get(address); return el === undefined ? [] : [JSON.stringify((el.props.get('color') as ResolvedValue).value)]; }));
  const reported = new Set<string>();
  for (const { analysis } of bands) {
    for (const c of analysis.cases) {
      for (const ea of c.elements.values()) {
        if (reported.has(ea.address)) continue;
        const keyframed = ea.animations.some((a) => a.hasKeyframes && (analysis.keyframes.get(a.name)?.blocks ?? []).some((b) => b.values.some((v) => v.property === 'color')));
        const l = ea.listings.get('color');
        const transitioned = l !== undefined && l.mode === 'listed' && l.delay + l.duration > 0 && resting(ea.address).size > 1;
        if (!keyframed && !transitioned) continue;
        const sets = trees.flatMap((t) => { const s = reach(t, ea.address); return s === null ? [] : [s]; });
        const varies = sets.flatMap((s) => [...s]).find(([k]) => sets.some((s) => !s.has(k)))?.[1];
        if (varies === undefined) continue;
        const longhand: AnimLonghand = keyframed ? 'animation-name' : 'transition-property';
        const d = ea.declarations.find((x) => x.animation?.longhands.has(longhand) === true) ?? ea.declarations[0];
        if (d === undefined) continue;
        reported.add(ea.address);
        const what = keyframed ? 'an animation' : 'a transition';
        push(d.valueSpan, `${what} of color on ${ea.address}: ${varies.property} on ${varies.node} follows it in some reachable states or @media bands and not in others, and the native animator's colour closure holds one set of writes for every assignment, so it would paint over that ${varies.property} mid-flight (R9)`, `Give ${varies.property} on ${varies.node} the same source in every state and band, or remove the ${keyframed ? 'animation' : 'transition'}.`);
      }
    }
  }
}

// PNT1-opacity-b: a fractional opacity folded into its box's fill (lower/paint/background.ts) puts the alpha on the fill, which the
// animator's background-color writes replace with the animated colour's own alpha; refused until the animator carries the fold.
const FOLD_ANIMATED = (address: string): string => `background-color on ${address} animates the fill a fractional opacity is folded into, and the animated colour would drop the opacity: not built yet (package PNT1-opacity-b)`;

function refuse(span: Span, message: string): Diagnostic {
  return diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(span), message, manual: 'Remove the declaration, or animate a colour or length property between values of one kind.' });
}

/** The value type of one item, the support-profile feature it keys (T065 §4 support-profile rows). */
export function featureType(i: AnimItem): string {
  switch (i.kind) {
    case 'time':
      return '<time>';
    case 'easing':
      return i.easing.kind === 'cubic-bezier' && ['ease', 'ease-in', 'ease-out', 'ease-in-out'].includes(i.easing.text) ? i.easing.text : i.easing.kind === 'steps' ? 'steps()' : i.easing.kind === 'cubic-bezier' ? 'cubic-bezier()' : i.easing.kind;
    case 'keyword':
      return i.value;
    case 'name':
      return '<custom-ident>';
    case 'number':
      return '<number>';
    case 'other':
      return '<other>';
  }
}

/**
 * The support gate: every used feature needs a supported row in the `animation` context on each target. Missing data means
 * unsupported, so until the frame lanes prove a feature (ANIM-b1 PR 3) every animation declaration is refused per target.
 */
export function gateAnimationFeatures(analysis: AnimationAnalysis, targets: readonly string[], profileOf: (t: string) => SupportProfile, diagnostics: Diagnostic[]): void {
  const bySpan = new Map<string, { span: Span; features: string[] }>();
  for (const { feature: f, span } of analysis.features) {
    const id = `${span.source.uri}|${span.start}|${span.end}`;
    const e = bySpan.get(id) ?? { span, features: [] };
    e.features.push(f);
    bySpan.set(id, e);
  }
  for (const t of targets) {
    const profile = profileOf(t);
    for (const { span, features } of bySpan.values()) {
      const missing = features.filter((f) => !provenContexts(profile, f).includes('animation'));
      if (missing.length === 0) continue;
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin: authored(span),
        target: t,
        message: `${missing.join(', ')} has no passing frame-lane proof in the animation context (support profile ${profile.revision})`,
        manual: 'Remove the transition or animation until its frame lane proves it on this target.',
        profile: { target: t, profileRevision: profile.revision, feature: missing[0] as string, context: 'animation', status: 'unsupported' },
      }));
    }
  }
}
