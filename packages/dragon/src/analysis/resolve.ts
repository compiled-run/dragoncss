// Stage 1 of docs/api.md §4.1: cascade, inheritance and browser defaults per element. No native properties here. This file walks
// the tree; the tag table is elements.ts, selector matching match.ts, the cascade cascade.ts and value computation computed.ts,
// all re-exported here so existing imports keep working.
import type { VariantNumeric } from '@dragon/layout';
import { variantNumericOf } from '../css/properties/font-variant.ts';
import { perturbColor } from '../css/color.ts';
import { envAsZero } from '../css/env.ts';
import { ENV_VALUE_TYPE } from '../css/values.ts';
import type { Longhand, TextLonghand } from '../css/properties.ts';
import { INHERITED, LONGHANDS, TEXT_LONGHANDS } from '../css/properties.ts';
import type { CssValue, Declaration, Rule } from '../css/stylesheet.ts';
import type { GeneratedPseudo, ControlPart } from '../css/selectors.ts';
import { GENERATED_PSEUDOS } from '../css/selectors.ts';
import type { CompilerFaults } from '../faults.ts';
import { STRING_VALUE_TYPE } from '../css/properties/lists.ts';
import type { UaDataset, UaKey } from '../ua/datasets.ts';
import { darkDatasetFor, textFontsOf, uaRows } from '../ua/datasets.ts';
import { usedColorScheme } from '../css/properties/color-scheme.ts';
import { blockify } from './blockify.ts';
import { enterTopLayer } from './top-layer.ts';
import { adjustLineClampDisplay } from './line-clamp.ts';
import type { CascadeResult } from './cascade.ts';
import { cascadeElement } from './cascade.ts';
import { ruleIsInteractive } from './interaction.ts';
import { attachedDeclarations } from './style-attribute.ts';
import type { ResolveEnvironment, ResolvedValue } from './computed.ts';
import { valueToString } from './computed.ts';
import type { VarScope } from './variables.ts';
import { resolveCurrentColor } from './variables.ts';
import { appearanceDisplay, blockifyRoot, computeFontStyleLonghands, computeGridLengths, computeInheritedMathLengths, computeJustifyItems, computeLengths, computeLetterSpacing, computeLists, computeOverflowPair, computeWordSpacing, declaredUserAgentValue, initialValue, pxOf, parseValueText, substituteVariables, synthesizesSmallCaps, userAgentValue } from './computed.ts';
import { BACKDROP_TAG, MARKER_TAG, uaTagOf } from './elements.ts';
import { generatedElement, generatedText, generatedTextNode, hostRefusal } from './generated.ts';
import { isReplacedTag, presentationalHints } from './elements/replaced.ts';
import { isSvgShapeTag, SVG_TAG, svgHintDeclaration } from './elements/svg.ts';
import { applyAnyLink } from './text-decoration.ts';
import { inputTypeState, isRangeType, isTextFieldType, selectAppearance } from './elements/controls.ts';
import { sanitizedTextValue, shownPlaceholder, shownTextAreaPlaceholder, TEXT_AREA_UA_SHADOW, TEXT_FIELD_UA_SHADOW, textAreaValue } from '../forms/text-field.ts';
import type { SelectOption } from '../forms/select.ts';
import { labelKeepsWhiteSpace, SELECT_UA_SHADOW, shownLabel, shownOptionIndex } from '../forms/select.ts';
import { RANGE_UA_SHADOW } from '../forms/ua-shadow.generated.ts';
import type { BlockInInlineChild } from './block-in-inline.ts';
import { blockInInlineBlocker, isBlockInInline, markBlockInInline } from './block-in-inline.ts';
import type { LinkedElement, LinkedText } from './link.ts';
import { type SelectPart, selectParts } from './select-parts.ts';
export { selectPartOf } from './select-parts.ts';
export type { SelectPart, SelectPartInfo } from './select-parts.ts';
import type { TransformItem } from './text-transform.ts';
import { textTransformOf, transformRun } from './text-transform.ts';
import type { InteractionState } from './match.ts';
import { isAnyLink, isDisabled, NO_INTERACTION, partSelectorMatches, pseudoSelectorMatches, selectorMatches } from './match.ts';
import type { Direction, DirectionContext } from './logical.ts';
import type { CustomProperties } from './variables.ts';
import { computeResize } from '../css/properties/resize.ts';
import { computeFontStretch } from '../css/properties/font-stretch.ts';
import { computeTouchAction } from '../css/properties/touch-action.ts';
import { applyWebkitScrollbar, hasScrollbarRules } from './webkit-scrollbar.ts';

export { SUPPORTED_TAGS } from './elements.ts';
export { selectorMatches } from './match.ts';
export type { CascadeGroupHook, CascadeResult, Candidate } from './cascade.ts';
export { beats, cascadeElement, cascadeGroups } from './cascade.ts';
export type { Origin, ResolveEnvironment, ResolvedValue, RootFont, SubstitutionHook } from './computed.ts';
export type { CustomProperties, Substitution, VarScope } from './variables.ts';
export { declaredUserAgentValue, defaultOrigin, initialValue, isInitialByProvenance, parseValueText, substituteVariables, userAgentValue, valueToString } from './computed.ts';

export type ResolvedElement = {
  readonly kind: 'element';
  readonly element: LinkedElement;
  readonly props: ReadonlyMap<Longhand, ResolvedValue>;
  readonly children: readonly (ResolvedElement | ResolvedText)[];
};

/**
 * Literal text after white-space phase I collapsing over its inline formatting context (collapseInlineRun). Text that collapses
 * to nothing is dropped. props: every inherited text property, taken from the insertion parent with origin inherited.
 */
export type ResolvedText = {
  readonly kind: 'text';
  readonly node: LinkedText;
  readonly text: string;
  readonly props: ReadonlyMap<TextLonghand, ResolvedValue>;
  /** TXT2-e: why native targets refuse this text's transform in this resolved tree (text-transform.ts transformRun). */
  readonly transformRefusal?: string;
  /** Whether its owner synthesizes small caps over a face without smcp (computed.ts synthesizesSmallCaps). */
  readonly smallCaps: boolean;
  /** Its owner's font-variant-numeric, which the engine shapes with (css/properties/font-variant.ts variantNumericOf). */
  readonly variantNumeric: VariantNumeric;
};

const WHITE_SPACE = /[ \t\n\r\f]/;
const ZWSP = '\u200b';

/**
 * css-text-3 §4.1.1 (white-space-collapse: collapse) over the text runs of one inline formatting context, in order: each
 * sequence of white space, across run boundaries too, becomes one space kept by the run where the sequence starts; a sequence
 * with a segment break next to U+200B is removed (§4.1.3). §4.1.2 then removes the spaces at the context's start and end,
 * which always begin and end a line. Returns each run's collapsed text; "" means the run generates nothing.
 */
export function collapseInlineRun(texts: readonly string[]): string[] {
  const chars: { ch: string; run: number }[] = [];
  texts.forEach((t, run) => {
    for (const ch of t) chars.push({ ch, run });
  });
  const out: { ch: string; run: number }[] = [];
  let k = 0;
  while (k < chars.length) {
    const c = chars[k] as { ch: string; run: number };
    if (!WHITE_SPACE.test(c.ch)) {
      out.push(c);
      k++;
      continue;
    }
    let e = k;
    let segmentBreak = false;
    while (e < chars.length && WHITE_SPACE.test((chars[e] as { ch: string }).ch)) {
      const ch = (chars[e] as { ch: string }).ch;
      if (ch === '\n' || ch === '\r') segmentBreak = true;
      e++;
    }
    const before = out[out.length - 1];
    const after = chars[e];
    const nextToZwsp = (before !== undefined && before.ch === ZWSP) || (after !== undefined && after.ch === ZWSP);
    if (!(segmentBreak && nextToZwsp)) out.push({ ch: ' ', run: c.run });
    k = e;
  }
  while (out.length > 0 && (out[0] as { ch: string }).ch === ' ') out.shift();
  while (out.length > 0 && (out[out.length - 1] as { ch: string }).ch === ' ') out.pop();
  return texts.map((_, run) => out.filter((c) => c.run === run).map((c) => c.ch).join(''));
}

/**
 * collapseInlineRun over a whole inline formatting context that may hold line breaks (<br>, null in runs): a white space sequence
 * collapses across run and inline box boundaries, but not across a <br>. The spaces at the start of the context and after a <br>
 * begin a line, and the spaces at its end end one, so §4.1.2 removes them; a space before a <br> is kept, as Blink keeps it (it
 * hangs at the end of its line, INL-P f2-after-space). Without a <br> this is collapseInlineRun.
 */
export function collapseInlineContext(runs: readonly (string | null)[]): (string | null)[] {
  type C = { readonly ch: string; readonly run: number } | { readonly br: true };
  const chars: C[] = [];
  runs.forEach((t, run) => {
    if (t === null) chars.push({ br: true });
    else for (const ch of t) chars.push({ ch, run });
  });
  const out: { ch: string; run: number }[] = [];
  let lineStart = true;
  let k = 0;
  while (k < chars.length) {
    const c = chars[k] as C;
    if ('br' in c) {
      lineStart = true;
      k++;
      continue;
    }
    if (!WHITE_SPACE.test(c.ch)) {
      out.push(c);
      lineStart = false;
      k++;
      continue;
    }
    let e = k;
    let segmentBreak = false;
    while (e < chars.length) {
      const x = chars[e] as C;
      if ('br' in x || !WHITE_SPACE.test(x.ch)) break;
      if (x.ch === '\n' || x.ch === '\r') segmentBreak = true;
      e++;
    }
    const before = lineStart ? undefined : out[out.length - 1];
    const after = chars[e];
    const nextToZwsp = (before !== undefined && before.ch === ZWSP) || (after !== undefined && !('br' in after) && after.ch === ZWSP);
    if (before !== undefined && after !== undefined && !(segmentBreak && nextToZwsp)) out.push({ ch: ' ', run: c.run });
    k = e;
  }
  return runs.map((t, run) => (t === null ? null : out.filter((c) => c.run === run).map((c) => c.ch).join('')));
}

/** The computed white-space-collapse keyword of an element's props. */
function collapseModeOf(props: ReadonlyMap<Longhand, ResolvedValue>): string {
  const v = (props.get('white-space-collapse') as ResolvedValue).value;
  return v.kind === 'keyword' ? v.value : '';
}

/**
 * Phase I of one text whose white-space-collapse is not collapse (css-text-4 §4.1.1; Blink InlineItemsBuilder::AppendText): preserve
 * and break-spaces keep the text as authored (AppendPreserveWhitespace; each U+000A is a forced break the engine reads); preserve-breaks
 * (AppendPreserveNewline) keeps each U+000A, collapses every other white space sequence to one space, and removes the spaces on
 * either side of each U+000A and at the text's start and end (AppendForcedBreakCollapseWhitespace). The compiler refuses tabs and
 * other control characters in preserved text (computed-checks.ts).
 */
export function phaseOne(text: string, mode: string, faults: CompilerFaults): string {
  return phaseOneContext([text], [mode], faults)[0] as string;
}

/**
 * Phase I over one inline formatting context's texts (null for a <br>), each with its white-space-collapse. preserve-breaks runs
 * over the whole context, as Blink's InlineItemsBuilder carries its collapsing state from one text item to the next: a space at the
 * end of one text and the start of the next is one space, wherever the text nodes split (a framework expression, a display: none
 * element). A context that mixes modes, or holds <br>s beside preserved text, is refused (computed-checks.ts, the engine), so each
 * of its texts takes its own phase I.
 */
export function phaseOneContext(runs: readonly (string | null)[], modes: readonly string[], faults: CompilerFaults): (string | null)[] {
  const together = runs.every((t, i) => t !== null && modes[i] === 'preserve-breaks');
  // preserve and break-spaces keep their text as authored.
  if (!together) return runs.map((t, i) => (t === null || modes[i] !== 'preserve-breaks' ? t : (phaseOneContext([t], ['preserve-breaks'], faults)[0] as string)));
  type C = { ch: string; run: number };
  const chars: C[] = [];
  runs.forEach((t, run) => {
    for (const ch of t as string) chars.push({ ch, run });
  });
  const out: C[] = [];
  let k = 0;
  while (k < chars.length) {
    const c = chars[k] as C;
    if (c.ch !== ' ' && c.ch !== '\t') {
      out.push(c);
      k++;
      continue;
    }
    let e = k;
    while (e < chars.length && ((chars[e] as C).ch === ' ' || (chars[e] as C).ch === '\t')) e++;
    const before = out[out.length - 1];
    const after = chars[e];
    const atStart = before === undefined || before.ch === '\n';
    const atNewline = after !== undefined && after.ch === '\n';
    // Planted fault preLineKeepsSpaceBeforeNewline: the space before a preserved U+000A stays.
    if (!atStart && after !== undefined && (!atNewline || faults.preLineKeepsSpaceBeforeNewline)) out.push({ ch: ' ', run: c.run });
    k = e;
  }
  return runs.map((_, run) => out.filter((c) => c.run === run).map((c) => c.ch).join(''));
}

/**
 * CSS2 §9.2.2: an element whose box is an inline box (display: inline after blockification, css-display-3 §2.7); a replaced element
 * with display: inline is an atomic inline instead (§2.4).
 */
const isInlineBox = (el: ResolvedElement): boolean => displayOf(el) === 'inline' && !isReplacedTag(el.element.tag);

/**
 * CSS2 §9.2.4: an atomic inline, an inline-block, inline-flex or inline-grid box that stayed inline-level after blockification, or
 * an inline-level replaced element (RF-INL).
 */
const isAtomicInline = (el: ResolvedElement): boolean => {
  const d = displayOf(el);
  if (isReplacedTag(el.element.tag)) return d === 'inline' || d === 'inline-block';
  return d === 'inline-block' || d === 'inline-flex' || d === 'inline-grid';
};

/** An atomic inline's run in collapseInlineContext: U+FFFC, which is not white space (Blink inline_items_builder.cc:1245-1251). */
const ATOMIC_RUN = '\ufffc';

const displayOf = (el: ResolvedElement): string => {
  const v = (el.props.get('display') as ResolvedValue).value;
  return v.kind === 'keyword' ? v.value : '';
};

const outOfFlow = (k: ResolvedElement): boolean => {
  const position = (k.props.get('position') as ResolvedValue).value;
  const float = (k.props.get('float') as ResolvedValue).value;
  return (position.kind === 'keyword' && (position.value === 'absolute' || position.value === 'fixed')) || (float.kind === 'keyword' && float.value !== 'none');
};

/** Whether an inline box holds anything a line box is made for: text that is not white space, a <br>, or an atomic inline. */
function inlineHasContent(el: ResolvedElement): boolean {
  if (el.element.tag === 'br') return true;
  return el.children.some((k) => (k.kind === 'text' ? /[^ \t\n]/u.test(k.text) : displayOf(k) !== 'none' && !outOfFlow(k) && (!isInlineBox(k) || inlineHasContent(k))));
}

/**
 * CSS2 §8.3.1: whether a block box may be empty, so that its top and bottom margins collapse through it: a block container that
 * is no formatting context root, with no positive height or min-height, no vertical padding or border, and nothing in flow but
 * such boxes and white space. Conservative: a percentage height or a float inside counts as nothing.
 */
function mayCollapseThrough(el: ResolvedElement): boolean {
  const value = (p: Longhand): CssValue => (el.props.get(p) as ResolvedValue).value;
  const positive = (v: CssValue): boolean => (v.kind === 'length' || v.kind === 'percentage') && v.value > 0;
  const drawn = (side: 'top' | 'bottom'): boolean => {
    const st = value(`border-${side}-style` as Longhand);
    return !(st.kind === 'keyword' && (st.value === 'none' || st.value === 'hidden')) && !(value(`border-${side}-width` as Longhand).kind === 'length' && (value(`border-${side}-width` as Longhand) as { value: number }).value === 0);
  };
  const overflow = value('overflow-x');
  if (displayOf(el) !== 'block' || isReplacedTag(el.element.tag) || !(overflow.kind === 'keyword' && overflow.value === 'visible')) return false;
  const height = value('height');
  if ((height.kind === 'length' && height.value > 0) || (value('min-height').kind === 'length' && positive(value('min-height')))) return false;
  if (positive(value('padding-top')) || positive(value('padding-bottom')) || drawn('top') || drawn('bottom')) return false;
  return el.children.every((k) => (k.kind === 'text' ? !/[^ \t\n]/u.test(k.text) : displayOf(k) === 'none' || outOfFlow(k) || (isInlineBox(k) ? !inlineHasContent(k) : mayCollapseThrough(k))));
}

/** A child of an inline box as blockInInlineBlocker reads it. */
export function blockInInlineChild(k: ResolvedElement | { readonly kind: 'text'; readonly text: string }): BlockInInlineChild {
  if (k.kind === 'text') return { kind: 'text', blank: /^[ \t\n]*$/u.test(k.text) };
  if (isBlockInInline(k)) return { kind: 'nested', address: k.element.address };
  const d = displayOf(k);
  if (d === 'none') return { kind: 'none' };
  // An absolutely positioned or floated child leaves the flow: it neither splits the inline box nor makes it a block's.
  if (outOfFlow(k)) return { kind: 'out-of-flow' };
  return isInlineBox(k) || isAtomicInline(k) || d === 'contents' || d.startsWith('inline') ? { kind: 'inline-level' } : { kind: 'block', empty: mayCollapseThrough(k) };
}

/** css-variables-1 §2: every resolved element's computed custom properties (ANIM-v substitutes transition and animation values with them). */
const RESOLVED_CUSTOMS = new WeakMap<ResolvedElement, CustomProperties>();

/** Each resolved element's registered custom property values Dragon refuses to compute after substitution, by declaration. */
const RESOLVED_CUSTOM_REFUSALS = new WeakMap<ResolvedElement, ReadonlyMap<Declaration, string>>();

/** The registered custom property values an element resolveTree returned refuses to compute; none for any other element. */
export function customRefusalsOf(el: ResolvedElement): ReadonlyMap<Declaration, string> {
  return RESOLVED_CUSTOM_REFUSALS.get(el) ?? new Map();
}

/** The computed custom properties of an element resolveTree returned; a compiler error for any other element. */
export function resolvedCustoms(el: ResolvedElement): CustomProperties {
  const c = RESOLVED_CUSTOMS.get(el);
  if (c === undefined) throw new Error(`${el.element.address} was not resolved by resolveTree`);
  return c;
}

// css-cascade-5 §4-§7: the winning declaration, inheritance, then user-agent or initial values, for every longhand. interaction:
// the hovered and focused elements the selectors match against (SELD-R2a); none by default.
// Logical ancestry is the linked tree: projected children match under their insertion parent (docs/api.md §3.1).
export function resolveTree(root: LinkedElement, rules: readonly Rule[], faults: CompilerFaults, environment: ResolveEnvironment, interaction: InteractionState = NO_INTERACTION, memo: ResolveMemo | null = null): ResolvedElement {
  const tree = resolveTreeWith(root, rules, faults, environment, interaction, memo);
  if (environment.hostCanvas !== true || environment.ua.colorScheme === 'dark') return tree;
  if (usedColorScheme((tree.props.get('color-scheme') as ResolvedValue).value, environment.colorScheme ?? null) !== 'dark') return tree;
  // css-color-adjust-1 §2.1: the root's used scheme is dark, so its UA colours are the dark capture's; without one the check refuses it.
  const dark = darkDatasetFor(environment.ua.platform);
  return dark.kind === 'ok' ? resolveTreeWith(root, rules, faults, { ...environment, ua: dark.dataset }, interaction, memo) : tree;
}

/** Longhands shared by the cases and interaction states of one band that leave an element's inputs unchanged; never written. */
export type ResolveMemo = {
  readonly elements: Map<string, Map<Longhand, ResolvedValue>>;
  readonly texts: WeakMap<ReadonlyMap<Longhand, ResolvedValue>, Map<TextLonghand, ResolvedValue>>;
  /** Any other environment, container and ua aside, resolves without the memo. */
  readonly environment: ResolveEnvironment;
  /** Each element's cascade in the last case resolved (no interaction state), which its interaction states reuse (CaseCascade). */
  readonly cascades: WeakMap<LinkedElement, CaseCascade>;
};

/**
 * An element's cascade in a case and what it read: a state's cascade of the element is the same when its chain, its parent's props
 * and custom properties and each interactive rule's match are, since only those rules read the interaction state (match.ts).
 * props are the case's, which the state's memo key would find too when the root font size is also the same.
 */
type CaseCascade = {
  /** The UA dataset, rules and faults it was resolved with: a dark page resolves again with the dark dataset (resolveTree). */
  readonly ua: object;
  readonly rules: readonly Rule[];
  readonly faults: CompilerFaults;
  readonly chain: readonly LinkedElement[];
  readonly parentProps: ReadonlyMap<Longhand, ResolvedValue> | null;
  readonly parentCustoms: CustomProperties | null;
  readonly interactive: readonly boolean[];
  readonly result: CascadeResult;
  readonly rootFontSize: string;
  readonly props: Map<Longhand, ResolvedValue>;
};

export const newResolveMemo = (environment: ResolveEnvironment): ResolveMemo => ({ elements: new Map(), texts: new WeakMap(), environment, cascades: new WeakMap() });

const sameChain = (a: readonly LinkedElement[], b: readonly LinkedElement[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
const sameMatches = (a: readonly boolean[], b: readonly boolean[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

const SHARED = new WeakSet<ReadonlyMap<Longhand, ResolvedValue>>();

/** Whether props are held by a ResolveMemo: other elements may hold them, so a pass that edits them copies first. */
export const isShared = (props: ReadonlyMap<Longhand, ResolvedValue>): boolean => SHARED.has(props);

const sameEnvironment = (a: ResolveEnvironment, b: ResolveEnvironment): boolean => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if (k !== 'container' && k !== 'ua' && (a as Record<string, unknown>)[k] !== (b as Record<string, unknown>)[k]) return false;
  return true;
};

const identities = new WeakMap<object, number>();
let nextIdentity = 0;
const identity = (o: object): number => {
  const known = identities.get(o);
  if (known !== undefined) return known;
  nextIdentity += 1;
  identities.set(o, nextIdentity);
  return nextIdentity;
};

function resolveTreeWith(root: LinkedElement, rules: readonly Rule[], faults: CompilerFaults, environment: ResolveEnvironment, interaction: InteractionState, given: ResolveMemo | null): ResolvedElement {
  const memo = given !== null && sameEnvironment(given.environment, environment) ? given : null;
  // A shared map is keyed by its UA dataset and faults, so its texts' longhands follow from it alone.
  const sharedTextProps = (owner: ReadonlyMap<Longhand, ResolvedValue>): Map<TextLonghand, ResolvedValue> => {
    if (memo === null || !SHARED.has(owner)) return textProps(owner, faults, environment.ua);
    const known = memo.texts.get(owner);
    if (known !== undefined) return known;
    const made = textProps(owner, faults, environment.ua);
    memo.texts.set(owner, made);
    return made;
  };
  // GEN-a: the generated pseudo-elements some rule selects; only these are cascaded on each element.
  const selected = new Set(rules.flatMap((r) => r.selectors.flatMap((sel) => (sel.pseudoElement !== null && sel.pseudoElement.kind === 'generated' ? [sel.pseudoElement.name] : []))));
  // A generated box cascades only the rules with a selector for its pseudo-element (cascade.ts matches no other selector on it).
  const rulesOf = new Map([...GENERATED_PSEUDOS, 'marker' as const, 'backdrop' as const].map((p) => [p, rules.filter((r) => r.selectors.some((sel) => sel.pseudoElement !== null && (sel.pseudoElement.kind === 'static-empty') === (p === 'backdrop') && sel.pseudoElement.name === p))] as const));
  const markerRules = rulesOf.get('marker') as readonly Rule[];
  const scrollbarRules = hasScrollbarRules(rules);
  // CQ: a @container rule takes part only where environment.container says its query container matches. Its query is decided only
  // for an element one of its selectors matches, so a container Dragon cannot read refuses only the rules that reach inside it.
  const contained = rules.some((r) => r.container !== undefined);
  const applying = (rs: readonly Rule[], ancestors: readonly LinkedElement[], self: LinkedElement | null, selects: (r: Rule) => boolean): readonly Rule[] => {
    if (!contained) return rs;
    const holds = environment.container;
    return rs.filter((r) => r.container === undefined || (selects(r) && holds !== undefined && holds(r, ancestors, self)));
  };
  // A case records each element's cascade, and its states reuse it (CaseCascade); a @container rule's match reads the pass's
  // containers, so a page with one does neither.
  const caseCascades = memo === null || contained ? null : memo.cascades;
  const recording = interaction === NO_INTERACTION;
  const interactiveRules = caseCascades === null ? [] : rules.filter(ruleIsInteractive);
  let resolvedRoot: ResolvedElement | null = null;
  // The memo key's root font size (below), once the root is resolved.
  let rootFontSize = '';
  // css-variables-1 §2: custom properties inherit; each element's are computed from its parent's.
  const customsOf = RESOLVED_CUSTOMS;
  // The children of each inline box, waiting for its block container's inline formatting context to collapse their text.
  const pendingInline = new Map<ResolvedElement, readonly (ResolvedElement | LinkedText)[]>();
  // GEN-a (R2): pseudo is set for a host's ::before, ::after or ::marker box, el is its element (generated.ts generatedElement,
  // markerElement) and chain ends with the host; the box cascades its pseudo-element's rules on the host's chain and inherits from
  // parent, the host.
  // FORM-a A4: part is set for a part of a range input's UA shadow tree, which likewise cascades its pseudo-element's rules on
  // the input's chain (chain ends with the input); it has no chain of its own. FORM-b: so is a part of a text field's (placeholder,
  // editor).
  const visit = (el: LinkedElement, chain: LinkedElement[], parent: ResolvedElement | null, pseudo: GeneratedPseudo | 'marker' | 'backdrop' | null = null, part: ShadowPart | null = null): ResolvedElement => {
    const here = pseudo === null && part === null ? [...chain, el] : chain;
    const partName = part === null ? null : PART_PSEUDO[part];
    const selects = (r: Rule): boolean => r.selectors.some((sel) => (pseudo !== null ? pseudoSelectorMatches(r, sel, here, pseudo, faults, interaction) : part !== null ? partName !== null && partSelectorMatches(r, sel, here, partName, faults, interaction) : selectorMatches(r, sel, here, here.length - 1, 0, faults, interaction)));
    const cascadePseudo = pseudo === null ? null : { name: pseudo, direction: keywordDirection((parent as ResolvedElement).props.get('direction') as ResolvedValue) };
    const cascadePart = part === null ? null : { name: PART_PSEUDO[part], direction: keywordDirection((parent as ResolvedElement).props.get('direction') as ResolvedValue) };
    const parentCustoms = parent === null ? null : (customsOf.get(parent) as CustomProperties);
    const shareable = caseCascades !== null && pseudo === null && part === null;
    const interactive = shareable ? interactiveRules.map(selects) : [];
    const before = shareable && !recording ? caseCascades.get(el) : undefined;
    const reused =
      before !== undefined &&
      before.ua === environment.ua &&
      before.rules === rules &&
      before.faults === faults &&
      sameChain(before.chain, here) &&
      (faults.stateCascadeParentIgnored || (before.parentProps === (parent === null ? null : parent.props) && before.parentCustoms === parentCustoms)) &&
      (faults.stateCascadeInteractiveIgnored || sameMatches(before.interactive, interactive));
    const cascaded = reused ? before.result : cascadeElement(applying(pseudo === null ? rules : (rulesOf.get(pseudo) as readonly Rule[]), chain, pseudo === null && part === null ? el : null, selects), here, faults, directionContext(parent, faults, environment), parentCustoms === null ? new Map() : parentCustoms, interaction, environment.registered, cascadePseudo, cascadePart, pseudo === null && part === null ? attachedDeclarations(el) : undefined);
    const { winners, matched, scope, customRefusals } = cascaded;
    // The case's props are what the memo key below finds when the root font size is the same too.
    const reusedProps = reused && before.rootFontSize === rootFontSize && SHARED.has(before.props) ? before.props : undefined;
    // Every input of the longhands below; generated boxes and pages with ::-webkit-scrollbar rules are not shared.
    const partHost = chain[chain.length - 1];
    // html.css's nested-list rules read every ancestor, not only the parent the key below names.
    const listContext = pseudo === null && part === null ? nestedListContext(el.tag, chain) : '';
    const key = reusedProps !== undefined || memo === null || pseudo !== null || scrollbarRules ? null : [
      part ?? '', el.address, identity(el.node), el.tag, listContext, JSON.stringify([...el.attributes]), JSON.stringify(el.classes),
      part === null ? String(isDisabled(here)) : `${JSON.stringify(el.children.map((c) => (c.kind === 'text' ? c.text : '')))}|${partHost === undefined ? '' : identity(partHost.node)}|${textAreaParts.has(el)}|${part === 'inner' && partHost !== undefined ? identity(shownOptions.get(partHost)?.props ?? {}) : 0}`,
      parent === null ? '' : `${identity(parent.props)}|${parent.element.tag}|${JSON.stringify([...parent.element.attributes])}`,
      resolvedRoot === null ? '' : JSON.stringify((resolvedRoot.props.get('font-size') as ResolvedValue).value),
      identity(environment.ua), identity(rules), identity(faults),
      JSON.stringify([...scope.customs]),
      [...matched].map(([p, ds]) => `${p}:${identity(winners.get(p)?.declaration ?? {})}:${ds.map((d) => identity(d)).join(',')}`).join(';'),
    ].join('|');
    const known = reusedProps ?? (key === null || memo === null ? undefined : memo.elements.get(key));
    let props = known ?? (() => {
    const props = new Map<Longhand, ResolvedValue>();
    const tag = uaTagOf(el.tag, el.attributes.get('type'), pseudo === null && part === null && isDisabled(here));
    const none = { declaration: null, declared: null, losing: [] } as const;
    const fromParent = (p: Longhand): ResolvedValue => {
      // The UA capture has no font-weight or font-style (datasets.ts TEXT_FONT_LONGHANDS); the root takes their initial value.
      const rootValue = environment.ua.computed.html[p];
      if (parent === null) return { value: rootValue === undefined ? initialValue(p, environment.ua) : parseValueText(p, rootValue), origin: 'initial', span: null, ...none };
      const pv = parent.props.get(p) as ResolvedValue;
      return { value: pv.value, origin: 'inherited', span: pv.span, ...none, ...(pv.currentColorSource === undefined || p === 'color' ? {} : { currentColorSource: pv.currentColorSource }) };
    };
    const defaultFor = (p: Longhand): ResolvedValue => {
      const ua = userAgentValue(tag, p, environment.ua);
      return ua === null ? { value: initialValue(p, environment.ua), origin: 'initial', span: null, ...none } : { value: ua, origin: 'user-agent', span: null, ...none };
    };
    // Longhands no author declaration set: their UA value depends on the element's final direction and font size (below).
    const defaulted = new Set<Longhand>();
    // Longhands whose author winner is revert or revert-layer: they keep that declaration while taking the rolled-back value.
    const revertedProps = new Set<Longhand>();
    const hints = part === null ? presentationalHints(el.tag, el.attributes) : new Map();
    // The UA values applied after the cascade to longhands no author declaration set: computeFontStyleLonghands, applyAnyLink and
    // applyShadowUserAgent below.
    const shadowRules: readonly { readonly declarations: readonly (readonly [string, ...unknown[]])[] }[] = part === null ? [] : part === 'inner' ? SELECT_UA_SHADOW.inner : isTextFieldPart(part) ? (textAreaParts.has(el) ? TEXT_AREA_UA_SHADOW : TEXT_FIELD_UA_SHADOW)[part] : RANGE_UA_SHADOW[part];
    const shadowSet = new Set<string>(shadowRules.flatMap((r) => r.declarations.map(([name]) => (name === 'min-inline-size' ? 'min-width' : name))));
    // FORM-b: applySelectShadow, the select[disabled] > option colour and the menulist line-height reset below.
    if (part === 'inner') for (const p of ['white-space-collapse', 'direction', 'unicode-bidi', 'text-align']) shadowSet.add(p);
    if (pseudo === null && part === null && el.tag === 'select') shadowSet.add('line-height');
    if (pseudo === null && part === null && el.tag === 'option' && parent !== null && parent.element.tag === 'select' && parent.element.attributes.has('disabled')) shadowSet.add('color');
    const laterUserAgent = (p: Longhand): boolean =>
      ((p === 'font-weight' || p === 'font-style') && textFontsOf(environment.ua, el.tag)[p] !== undefined) || ((p === 'color' || p === 'text-decoration-line') && isAnyLink(el)) || shadowSet.has(p);
    // css-color-5 §2: a colour function holding currentcolor reads the element's color, its parent's in color itself; the element's
    // own color is resolved first when a property before it in LONGHANDS (a border colour) needs it.
    const resolvedHere = new Set<Longhand>();
    const colorScope: VarScope = {
      ...scope,
      currentColor: (p) => {
        if (p !== 'color') resolveLonghand('color');
        return colorText((p === 'color' ? fromParent('color') : (props.get('color') as ResolvedValue)).value);
      },
    };
    function resolveLonghand(p: Longhand): void {
      if (resolvedHere.has(p)) return;
      resolvedHere.add(p);
      const raw = winners.get(p);
      const w = raw === undefined ? undefined : substituteVariables(raw, p, el, colorScope);
      const inherited = INHERITED.has(p);
      // A refused substitution already blocks every target (computed-checks.ts); it keys no profile row.
      const declared = w === undefined || (w.substitution !== undefined && w.substitution.refusal !== null) ? null : w.value;
      const author = w === undefined || raw === undefined ? none : {
        declaration: w.declaration,
        declared,
        losing: (matched.get(p) as readonly Declaration[]).filter((d) => d !== raw.declaration),
        ...(w.substitution === undefined ? {} : { substitution: w.substitution }),
      };
      // css-color-4 §4.4: currentcolor as the value of color behaves as inherit.
      const currentColorOnColor = p === 'color' && w !== undefined && w.value.kind === 'keyword' && w.value.value === 'currentcolor';
      // css-cascade-5 §7.3, §7.4: revert in the author origin rolls back to the user-agent origin (there is no user origin), and
      // revert-layer outside any layer is revert; presentational hints are author-level, so revert rolls them back too.
      const reverted = !faults.revertAsUnset && w !== undefined && w.value.kind === 'keyword' && (w.value.value === 'revert' || w.value.value === 'revert-layer');
      // revert-layer with no author layer below rolls back to the presentational hints, which sit below every layer (Chrome 145).
      const toHint = reverted && w.value.kind === 'keyword' && w.value.value === 'revert-layer' && hints.has(p);
      if (w !== undefined && !currentColorOnColor && !reverted && !(w.value.kind === 'keyword' && ['inherit', 'initial', 'unset', 'revert', 'revert-layer'].includes(w.value.value))) {
        const source = p !== 'color' && w.value.kind === 'color' && raw?.declaration.pending?.currentColor === true ? { currentColorSource: { declaration: raw.declaration, customs: scope.customs } } : {};
        props.set(p, { value: w.value, origin: 'author', span: w.declaration.span, ...author, ...source });
      } else if (w !== undefined && !reverted && w.value.kind === 'keyword') {
        const kw = w.value.value;
        const useInherit = kw === 'inherit' || currentColorOnColor || ((kw === 'unset' || kw === 'revert' || kw === 'revert-layer') && inherited);
        const r = useInherit ? inheritComputed(p, fromParent) : { value: initialValue(p, environment.ua), origin: 'initial' as const, span: null };
        // CASC: the keyword changes nothing where the element takes the same value with no author declaration of p: no hint, no UA
        // rule, and (below the root, whose inherited values come from the environment) the inherited or initial value.
        const bare = parent === null || hints.has(p) || userAgentValue(tag, p, environment.ua) !== null || laterUserAgent(p) ? null : inherited ? fromParent(p).value : initialValue(p, environment.ua);
        const unchanged = bare !== null && JSON.stringify(bare) === JSON.stringify(r.value);
        props.set(p, { ...r, span: w.declaration.span, ...author, ...(unchanged ? { unchanged: true as const } : {}) });
      } else if ((w === undefined || toHint) && hints.has(p)) {
        // A presentational hint is a declaration below author rules (css-cascade-5 §6.1), so it beats inheritance too. An SVG paint
        // attribute keeps a stand-in declaration, so its value is profile-checked as the same value in CSS is (elements/svg.ts).
        const value = hints.get(p) as CssValue;
        const stand = svgHintDeclaration(el, p, value);
        props.set(p, stand === null ? { value, origin: 'presentational-hint', span: null, ...none } : { value, origin: 'presentational-hint', span: stand.span, declaration: stand, declared: value, losing: [] });
      } else if (inherited && parent === null && p === 'direction') {
        // docs/api.md §7: the environment direction is the root's base direction; the harness gives both renderings the same one.
        props.set(p, { value: { kind: 'keyword', value: faults.ignoreEnvironmentDirection ? 'ltr' : environment.direction }, origin: 'environment', span: null, ...none });
      } else if (parent === null && p === 'font-family' && environment.rootFont === 'ahem') {
        // docs/api.md §10.1: the fixture environment sets the root font-family to Ahem, as the harness does in both renderings.
        props.set(p, { value: { kind: 'family', value: 'Ahem' }, origin: 'environment', span: null, ...none });
      } else if (inherited) {
        props.set(p, parent === null ? (userAgentValue(tag, p, environment.ua) === null ? fromParent(p) : defaultFor(p)) : fromParent(p));
        defaulted.add(p);
      } else {
        props.set(p, defaultFor(p));
        defaulted.add(p);
      }
      if (reverted && w !== undefined && !toHint) {
        // CASC: with no hint to roll back, revert takes the value the element has with no author declaration of p: it changes nothing.
        props.set(p, { ...(props.get(p) as ResolvedValue), span: w.declaration.span, ...author, ...(hints.has(p) ? {} : { unchanged: true as const }) });
        revertedProps.add(p);
      }
        }
    for (const p of LONGHANDS) resolveLonghand(p);
    const parentFontSize = parent === null ? pxOf(parseValueText('font-size', environment.ua.computed.html['font-size'] as string)) : pxOf((parent.props.get('font-size') as ResolvedValue).value);
    const rootFontSize = resolvedRoot === null ? null : pxOf((resolvedRoot.props.get('font-size') as ResolvedValue).value);
    // The UA em defaults below read the element's computed font-size, so an author em or rem font-size is made px first.
    const fontSize = new Map<Longhand, ResolvedValue>([['font-size', props.get('font-size') as ResolvedValue]]);
    computeLengths(fontSize, parentFontSize, rootFontSize, faults);
    props.set('font-size', fontSize.get('font-size') as ResolvedValue);
    applyDeclaredUserAgent(tag, props, defaulted, parent, environment.ua, fromParent, revertedProps);
    if (pseudo === null && part === null) applyNestedLists(el.tag, listContext, props, defaulted, revertedProps);
    // A replaced key's forced values (iframe overflow: clip) hold whatever the cascade says (ELB-2 userAgentForced).
    applyForcedUserAgent(tag, props, environment.ua);
    // FORM-b: html.css select[disabled] > option shares the disabled select's colour rule.
    if (el.tag === 'option' && parent !== null && parent.element.tag === 'select' && parent.element.attributes.has('disabled') && defaulted.has('color')) {
      const color = uaRows(environment.ua, 'select[disabled]').declared[keywordDirection(props.get('direction') as ResolvedValue)]['color'];
      if (color === undefined) throw new Error('the select[disabled] UA rows hold no colour');
      props.set('color', { value: parseValueText('color', color), origin: 'user-agent', span: null, declaration: null, declared: null, losing: [] });
    }
    if (part === 'inner') applySelectShadow(props, fromParent, shownOptions.get(chain[chain.length - 1] as LinkedElement) ?? null, el.children.map((c) => (c.kind === 'text' ? c.text : '')).join(''));
    else if (part !== null && isTextFieldPart(part)) applyTextFieldShadow(textAreaParts.has(el) ? TEXT_AREA_UA_SHADOW : TEXT_FIELD_UA_SHADOW, part, props, defaulted, fromParent);
    else if (part !== null) applyShadowUserAgent(part, props, defaulted, fromParent);
    computeFontStyleLonghands(el.tag, props, defaulted, parent === null ? null : parent.props, environment.ua, revertedProps);
    applyAnyLink(el, props, defaulted, environment.ua);
    // FORM-b: LayoutThemeDefault::AdjustMenuListStyle resets a themed or devolved select's line height (layout_theme_default.cc:222-227).
    if (pseudo === null && part === null && el.tag === 'select' && selectAppearance(props) === 'menulist-button') props.set('line-height', { value: parseValueText('line-height', 'normal'), origin: 'user-agent', span: null, declaration: null, declared: null, losing: [] });
    applyHidden(el, props, defaulted);
    // The element's color is final only here, after the link, option and text-field defaults above.
    const ownColor = colorText((props.get('color') as ResolvedValue).value);
    for (const p of LONGHANDS) {
      const set = props.get(p) as ResolvedValue;
      if (set.currentColorSource === undefined) continue;
      const r = resolveCurrentColor(set.currentColorSource, p, ownColor);
      if (r !== null) props.set(p, { ...set, value: r.value, ...(set.origin === 'author' ? { declaration: r.declaration, declared: r.value, substitution: r.substitution } : {}) });
    }
    for (const p of LONGHANDS) {
      const set = props.get(p) as ResolvedValue;
      if (faults.colourOnly && set.origin !== 'inherited' && set.value.kind === 'color') {
        props.set(p, { ...set, value: { ...set.value, value: perturbColor(set.value.value) } });
      }
      if (faults.envResolvedToZero && set.value.kind === 'other' && set.value.type === ENV_VALUE_TYPE) {
        props.set(p, { ...set, value: { ...set.value, text: envAsZero(set.value.text) } });
      }
    }
    computeLengths(props, parentFontSize, rootFontSize, faults);
    computeLetterSpacing(props, faults.zeroNotNormal);
    computeWordSpacing(props, faults.wordNormalNotZero);
    computeFontStretch(props);
    // Blink LayoutTheme::AdjustStyle: an appearance other than none makes an inline or table display inline-block or block.
    props.set('display', appearanceDisplay(props.get('display') as ResolvedValue, props.get('appearance') as ResolvedValue));
    if (parent === null) props.set('display', blockifyRoot(props.get('display') as ResolvedValue));
    if (pseudo === 'backdrop' || (pseudo === null && part === null && el.tag === 'dialog')) placeInTopLayer(props);
    blockify(props, parent === null ? null : parent.props, faults, pseudo === null && part === null && el.tag === 'legend');
    adjustLineClampDisplay(props);
    computeOverflowPair(props);
    // NA-NATIVE: a scroll container whose ::-webkit-scrollbar rules hide its scrollbars takes scrollbar-width: none.
    if (pseudo === null && scrollbarRules) applyWebkitScrollbar(props, here, rules, faults);
    computeResize(props);
    computeTouchAction(props);
    const ownFontSize = pxOf((props.get('font-size') as ResolvedValue).value);
    computeGridLengths(props, ownFontSize, rootFontSize ?? ownFontSize);
    computeInheritedMathLengths(props, ownFontSize, rootFontSize ?? ownFontSize);
    computeJustifyItems(props, parent === null ? null : parent.props);
    if (pseudo === null) computeLists(props, faults);
    else if (pseudo !== 'marker' && pseudo !== 'backdrop') computePseudoContent(props, faults);
    return props;
    })();
    if (key !== null && memo !== null && known === undefined) {
      memo.elements.set(key, props);
      SHARED.add(props);
    }
    if (shareable && recording) caseCascades.set(el, { ua: environment.ua, rules, faults, chain: here, parentProps: parent === null ? null : parent.props, parentCustoms, interactive, result: cascaded, rootFontSize, props });
    // R3: a generated box's one text child (none for an empty string); the element is built once its content is computed.
    const content = pseudo === null || pseudo === 'marker' || pseudo === 'backdrop' ? null : generatedText(props.get('content') as ResolvedValue, (props.get('display') as ResolvedValue).value, faults);
    const host = pseudo === null ? null : (chain[chain.length - 1] as LinkedElement);
    const own = pseudo === null || pseudo === 'marker' || pseudo === 'backdrop' || host === null || content === null || content === '' ? el : generatedElement(host, pseudo, [generatedTextNode(host, pseudo, content, props.get('content') as ResolvedValue)]);
    const self: { kind: 'element'; element: LinkedElement; props: Map<Longhand, ResolvedValue>; children: (ResolvedElement | ResolvedText)[] } = {
      kind: 'element',
      element: own,
      props,
      children: [],
    };
    if (resolvedRoot === null) {
      resolvedRoot = self;
      rootFontSize = JSON.stringify((props.get('font-size') as ResolvedValue).value);
    }
    customsOf.set(self, scope.customs);
    if (customRefusals.size > 0) RESOLVED_CUSTOM_REFUSALS.set(self, customRefusals);
    // FORM-b: a textarea's children are its value's text, which its inner editor holds; they are not boxes of their own.
    const textarea = pseudo === null && part === null && el.tag === 'textarea';
    const menulist = pseudo === null && part === null && el.tag === 'select';
    // FORM-b: a select renders none of its children; its options are resolved beside the tree for the shown option's style.
    const kids: (ResolvedElement | LinkedText)[] = textarea || menulist ? [] : own.children.map((child) => (child.kind === 'element' ? visit(child, here, self) : child));
    // css-lists-3 §3.1: a list item's ::marker rules cascade onto its marker, which inherits from the item; it is kept beside the
    // tree (markerOf), as only its color is drawn (generated.ts markerRuleRefusals refuses every other property).
    if (pseudo === null && part === null && markerRules.length > 0 && isListItem(props.get('display') as ResolvedValue)) {
      markers.set(self, visit(markerElement(el), here, self, 'marker'));
    }
    if (pseudo === null && part === null) {
      // GEN-a (R2-R4): the host's ::before box is its first child and its ::after box its last. A box on a host R4 refuses is not
      // built; it is recorded for the computed-value checks (refusedGenerationOf).
      const boxParent = faults.pseudoInheritsFromHostParent && parent !== null ? parent : self;
      // Planted fault pseudoOnReplacedGenerated: a replaced host generates its boxes.
      const refusal = faults.pseudoOnReplacedGenerated && isReplacedTag(el.tag) ? null : hostRefusal(el.tag, parent === null);
      for (const p of GENERATED_PSEUDOS) {
        // No rule selects the pseudo-element: its content computes to none from normal, so it generates no box.
        if (!selected.has(p) && !faults.pseudoContentNormalGenerates) continue;
        const box = visit(generatedElement(el, p, []), here, boxParent, p);
        const text = generatedText(box.props.get('content') as ResolvedValue, (box.props.get('display') as ResolvedValue).value, faults);
        if (text === null) continue;
        if (refusal !== null) {
          refused.set(self, [...(refused.get(self) ?? []), { pseudo: p, content: box.props.get('content') as ResolvedValue, reason: refusal }]);
          continue;
        }
        generated.set(box, { pseudo: p, host: self });
        // Planted fault pseudoAfterFirst: the ::after box goes first too.
        if (p === 'before' || faults.pseudoAfterFirst) kids.unshift(box);
        else kids.push(box);
      }
    }
    if (pseudo === null && part !== null && isTextFieldPart(part)) textFieldParts.set(self, { part, host: chain[chain.length - 1] as LinkedElement });
    if (pseudo === null && part === null && el.tag === 'input' && isTextFieldType(el.attributes.get('type'))) {
      // FORM-b: a single-line text field holds Chrome's UA shadow tree: the placeholder div while the value is empty and the input
      // has a placeholder attribute (with no text for an empty one), then the inner editor div holding the value.
      textFieldParts.set(self, { part: null, host: el });
      const value = sanitizedTextValue(inputTypeState(el.attributes.get('type')), el.attributes.get('value'));
      if (el.attributes.has('placeholder')) {
        // While the value is not empty Chrome hides the placeholder, which the web output still styles (::placeholder), so it is
        // resolved beside the tree (hiddenPlaceholderOf) for the user who clears the field.
        const placeholder = visit(textPartElement(el, 'placeholder', shownPlaceholder('', el.attributes.get('placeholder')) ?? ''), here, self, null, 'placeholder');
        if (value === '') kids.push(placeholder);
        else hiddenPlaceholders.set(self, placeholder);
      }
      kids.push(visit(textPartElement(el, 'editor', value), here, self, null, 'editor'));
    }
    if (textarea) {
      // FORM-b: a textarea holds the same UA shadow tree, its value the child text (computed-checks.ts refuses an element child).
      textFieldParts.set(self, { part: null, host: el });
      const value = textAreaValue(el.children.map((c) => (c.kind === 'text' ? c.text : '')));
      if (el.attributes.has('placeholder')) {
        const placeholder = visit(textAreaPart(el, 'placeholder', shownTextAreaPlaceholder('', el.attributes.get('placeholder')) ?? ''), here, self, null, 'placeholder');
        if (value === '') kids.push(placeholder);
        else hiddenPlaceholders.set(self, placeholder);
      }
      // A text child the producer gives, even empty, stays the editor's leaf, so a text known only at run time can fill it.
      kids.push(visit(textAreaPart(el, 'editor', value, el.children.some((c) => c.kind === 'text')), here, self, null, 'editor'));
    }
    if (part === 'inner') selectParts.set(self, { part, host: chain[chain.length - 1] as LinkedElement });
    if (menulist) {
      // FORM-b: a single select holds Chrome's UA shadow inner element, whose text is the shown option's label.
      selectParts.set(self, { part: null, host: el });
      const options = el.children.filter((c): c is LinkedElement => c.kind === 'element' && c.tag === 'option');
      const resolved = options.map((o) => visit(o, here, self));
      selectOptions.set(self, resolved);
      const shown = shownOptionIndex(options.map(selectOptionOf));
      if (shown !== null) shownOptions.set(el, resolved[shown] as ResolvedElement);
      kids.push(visit(textPartElement(el, 'inner', shown === null ? '' : shownLabel(selectOptionOf(options[shown] as LinkedElement))), here, self, null, 'inner'));
      // FORM-b S4: every option's label in the inner element's text style, beside the tree, for the select's natural width.
      selectOptionLabels.set(self, options.map((o, k) => visit(optionLabelElement(el, k, shownLabel(selectOptionOf(o))), here, self, null, 'inner')));
    }
    // css-position-4 §3.2: a <dialog> shown modal (the host presents the top layer: project.ts refuses <dialog> otherwise) has a
    // ::backdrop box, which inherits from it; it is the dialog's last child here and lowerTree moves both into the top layer.
    if (pseudo === null && part === null && el.tag === 'dialog') kids.push(visit(generatedElement(el, 'backdrop', []), here, self, 'backdrop'));
    if (pseudo === null && (part === null || (!isTextFieldPart(part) && part !== 'inner'))) {
      // FORM-a A4: input[type=range] holds Chrome's UA shadow tree, container > track > thumb, each a div (forms/ua-shadow.generated.ts).
      const host = part === null ? (el.tag === 'input' && isRangeType(el.attributes.get('type')) ? el : null) : (rangeParts.get(parent as ResolvedElement) as ControlPartInfo).host;
      const next: RangeShadowPart | null = part === null ? (host === null ? null : 'container') : part === 'container' ? 'track' : part === 'track' ? 'thumb' : null;
      if (part !== null) rangeParts.set(self, { part, host: host as LinkedElement });
      else if (host !== null) rangeParts.set(self, { part: null, host });
      if (next !== null && host !== null) kids.push(visit(partElement(host, next), here, self, null, next));
    }
    // BII: an inline box that holds only block-level boxes, with no box of its own, lays out as their block box (block-in-inline.ts).
    if (parent !== null && isInlineBox(self) && blockInInlineBlocker(props, kids.map(blockInInlineChild), environment.ua) === null) {
      // Its children decide this, which the memo key does not cover, so a shared map is copied first.
      if (SHARED.has(props)) {
        props = new Map(props);
        self.props = props;
      }
      props.set('display', { ...(props.get('display') as ResolvedValue), value: { kind: 'keyword', value: 'block' } });
      markBlockInInline(self);
    }
    // CSS2 §9.2.2: an inline box's content belongs to its block container's inline formatting context, which collapses it, and so
    // does a display: contents element's, whose children take its place in its parent's box (css-display-3 §2.5).
    if (parent !== null && (isInlineBox(self) || displayOf(self) === 'contents')) {
      pendingInline.set(self, kids);
      return self;
    }
    // An inline formatting context is a maximal sequence of text, inline boxes and <br>s; display: none elements generate no box
    // (CSS2 §9.2.4), so they do not end it, and any other element does (CSS2 §9.2.1.1, css-flexbox-1 §4).
    const collapsed = new Map<LinkedText, string>();
    const refusals = new Map<LinkedText, string>();
    // null is a <br>, and 'atomic' an atomic inline, which stays in the context as U+FFFC (INL-P f5-break-space-atomic).
    let run: (LinkedText | null | 'atomic')[] = [];
    // The white-space-collapse each text of the run takes from the element that holds it (textProps).
    let modes: string[] = [];
    // TXT2-e: each text's transform, and the boxes that end its previous character, in tree order (text-transform.ts).
    let transforms: TransformItem[] = [];
    const flush = (): void => {
      // R7: Chrome transforms the DOM text before white-space processing, so the transform comes before the collapse. A context
      // holding preserved text with inline boxes or <br>s is refused (computed-checks.ts); each text takes its own phase I.
      const transformed = transformRun(transforms, faults, refusals);
      const strings = run.map((t) => (t === null ? null : t === 'atomic' ? ATOMIC_RUN : (transformed.get(t) as string)));
      const texts = modes.every((m) => m === 'collapse') ? collapseInlineContext(strings) : phaseOneContext(strings, modes, faults);
      run.forEach((t, i) => {
        if (t !== null && t !== 'atomic') collapsed.set(t, texts[i] as string);
      });
      run = [];
      modes = [];
      transforms = [];
    };
    const gather = (items: readonly (ResolvedElement | LinkedText)[], owner: ReadonlyMap<Longhand, ResolvedValue>): void => {
      for (const kid of items) {
        if (kid.kind === 'text') {
          run.push(kid);
          modes.push(collapseModeOf(owner));
          transforms.push({ kind: 'text', node: kid, transform: textTransformOf(owner) });
        } else if (displayOf(kid) === 'none') continue;
        else if (displayOf(kid) === 'contents' && pendingInline.has(kid)) gather(pendingInline.get(kid) as readonly (ResolvedElement | LinkedText)[], kid.props);
        else if (isInlineBox(kid)) {
          if (kid.element.tag === 'br') {
            run.push(null);
            modes.push('collapse');
          }
          if (kid.element.tag === 'br' || isReplacedTag(kid.element.tag)) transforms.push({ kind: 'break' });
          // Planted fault generatedTextCollapsedAlone: a generated box's text collapses as an inline formatting context of its own.
          const alone = faults.generatedTextCollapsedAlone && generated.has(kid);
          if (alone) flush();
          gather(pendingInline.get(kid) as readonly (ResolvedElement | LinkedText)[], kid.props);
          if (alone) flush();
        } else if (isAtomicInline(kid)) {
          // Planted fault atomicCollapsesAsLineEnd: the atomic inline ends the context, so the white space around it goes.
          if (faults.atomicCollapsesAsLineEnd) flush();
          else {
            // Its U+FFFC holds no white space, so it collapses alike in every mode.
            run.push('atomic');
            modes.push('collapse');
          }
          transforms.push({ kind: 'atomic' });
        } else {
          flush();
          if (displayOf(kid).startsWith('inline-')) transforms.push({ kind: 'atomic' });
        }
      }
    };
    gather(kids, props);
    flush();
    const place = (owner: { children: (ResolvedElement | ResolvedText)[] }, ownerProps: ReadonlyMap<Longhand, ResolvedValue>, items: readonly (ResolvedElement | LinkedText)[]): void => {
      for (const kid of items) {
        if (kid.kind === 'element') {
          owner.children.push(kid);
          const pending = pendingInline.get(kid);
          if (pending !== undefined) place(kid as { children: (ResolvedElement | ResolvedText)[] } & ResolvedElement, kid.props, pending);
          continue;
        }
        const text = collapsed.get(kid);
        if (text === undefined) throw new Error(`${kid.address}: text outside any inline formatting context`);
        if (text.length === 0 && !keptEmptyTexts.has(kid)) continue;
        const refusal = refusals.get(kid);
        const resolvedText: ResolvedText = { kind: 'text', node: kid, text, props: sharedTextProps(ownerProps), smallCaps: !faults.smallCapsUnsynthesized && synthesizesSmallCaps(ownerProps), variantNumeric: variantNumericOf((ownerProps.get('font-variant-numeric') as ResolvedValue).value) };
        owner.children.push(refusal === undefined ? resolvedText : { ...resolvedText, transformRefusal: refusal });
      }
    };
    place(self, props, kids);
    return self;
  };
  const resolved = visit(root, [], null);
  liftTopLayer(resolved);
  resolvedEnvironments.set(resolved, environment);
  return resolved;
}

/** css-position-4 §3 (Blink StyleAdjuster): a rendered top-layer box is absolute or fixed, and display: contents computes to block. */
function placeInTopLayer(props: Map<Longhand, ResolvedValue>): void {
  const display = props.get('display') as ResolvedValue;
  const position = props.get('position') as ResolvedValue;
  if (display.value.kind === 'keyword' && display.value.value === 'none') return;
  if (display.value.kind === 'keyword' && display.value.value === 'contents') props.set('display', { ...display, value: { kind: 'keyword', value: 'block' } });
  if (position.value.kind === 'keyword' && ['static', 'relative', 'sticky'].includes(position.value.value)) props.set('position', { ...position, value: { kind: 'keyword', value: 'absolute' } });
}

/**
 * css-position-4 §3: a <dialog> shown modal leaves its place for the top layer, which is laid out against the initial containing
 * block and painted after the root's contents: each dialog becomes one of the root's last children, after its ::backdrop box, in
 * document order (the order a page opening them top to bottom gives). Their values were computed in place, inheriting from their
 * DOM parents, as Chrome computes them, and their effective zoom follows those parents too (topLayerAncestorsOf). A dialog that is display: none, or inside a display: none element, stays in place.
 */
function liftTopLayer(root: ResolvedElement): void {
  const lifted: ResolvedElement[] = [];
  const walk = (el: ResolvedElement, ancestors: readonly ResolvedElement[]): void => {
    const path = [...ancestors, el];
    const kids = el.children as (ResolvedElement | ResolvedText)[];
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i] as ResolvedElement | ResolvedText;
      if (k.kind !== 'element' || displayOf(k) === 'none') continue;
      if (k.element.tag === 'dialog') {
        kids.splice(i, 1);
        i--;
        const own = k.children as (ResolvedElement | ResolvedText)[];
        const at = own.findIndex((c) => c.kind === 'element' && c.element.tag === BACKDROP_TAG);
        if (at < 0) throw new Error(`${k.element.address}: a dialog without its ::backdrop box`);
        const backdrop = own.splice(at, 1)[0] as ResolvedElement;
        lifted.push(backdrop, k);
        enterTopLayer(backdrop, [...path, k]);
        enterTopLayer(k, path);
      }
      walk(k, path);
    }
  };
  walk(root, []);
  (root.children as (ResolvedElement | ResolvedText)[]).push(...lifted);
}

const resolvedEnvironments = new WeakMap<ResolvedElement, ResolveEnvironment>();

/** GEN-a: a generated box's pseudo-element and its host (R2). */
export type GeneratedInfo = { readonly pseudo: GeneratedPseudo; readonly host: ResolvedElement };
/** GEN-a: a box R4 refuses on its host, with its computed content and why. */
export type RefusedGeneration = { readonly pseudo: GeneratedPseudo; readonly content: ResolvedValue; readonly reason: string };
const generated = new WeakMap<ResolvedElement, GeneratedInfo>();
const refused = new WeakMap<ResolvedElement, readonly RefusedGeneration[]>();

const markers = new WeakMap<ResolvedElement, ResolvedElement>();
const isListItem = (v: ResolvedValue): boolean => v.value.kind === 'keyword' && v.value.value === 'list-item';

/** The element resolve.ts cascades a list item's ::marker rules on: "<item>::marker", located at the item, with no children. */
function markerElement(host: LinkedElement): LinkedElement {
  return { kind: 'element', address: `${host.address}::marker`, node: host.node, instance: host.instance, owner: host.owner, tag: MARKER_TAG, classes: [], attributes: new Map(), children: [] };
}

/**
 * The resolved ::marker of a list item when some rule selects ::marker (its color is the marker's), or undefined: then the marker
 * takes every value from the item.
 */
export function markerOf(item: ResolvedElement): ResolvedElement | undefined {
  return markers.get(item);
}

/** The element whose color a list item's marker is drawn in: its resolved ::marker, or the item itself. */
export const markerStyleOf = (item: ResolvedElement): ResolvedElement => markers.get(item) ?? item;

/** The pseudo-element and host of a ::before or ::after box resolveTree built, or undefined for every other element. */
export function generatedPseudoOf(el: ResolvedElement): GeneratedInfo | undefined {
  return generated.get(el);
}

/** The ::before and ::after boxes a host would generate but R4 refuses on it (none for most hosts). */
export function refusedGenerationOf(host: ResolvedElement): readonly RefusedGeneration[] {
  return refused.get(host) ?? [];
}

/** css-content-3 §2: content: normal computes to none on ::before and ::after (an element's none computes to normal instead). */
function computePseudoContent(props: Map<Longhand, ResolvedValue>, faults: CompilerFaults): void {
  const content = props.get('content') as ResolvedValue;
  // Planted fault pseudoContentNormalGenerates: normal computes to the empty string, which generates an empty box.
  const normal: CssValue = faults.pseudoContentNormalGenerates ? { kind: 'other', type: STRING_VALUE_TYPE, text: '""' } : { kind: 'keyword', value: 'none' };
  if (content.value.kind === 'keyword' && content.value.value === 'normal') props.set('content', { ...content, value: normal });
}

/** The parts of the UA shadow tree of input[type=range] (FORM-a A4). */
export type RangeShadowPart = 'container' | 'track' | 'thumb';
/** The parts of a single-line text field's UA shadow tree (FORM-b): the placeholder and the inner editor. */
export type TextFieldPart = 'placeholder' | 'editor';
type ShadowPart = RangeShadowPart | TextFieldPart | SelectPart;
const isTextFieldPart = (p: ShadowPart): p is TextFieldPart => p === 'placeholder' || p === 'editor';
// No author selector reaches the inner editor in Chrome 145 (::-webkit-inner-editor is not exposed to author style).
const PART_PSEUDO: Readonly<Record<ShadowPart, ControlPart | null>> = { container: null, track: 'track', thumb: 'thumb', placeholder: 'placeholder', editor: null, inner: null };


/** The resolved option a select shows, beside the tree (it has no box). */
const shownOptions = new WeakMap<LinkedElement, ResolvedElement>();
const selectOptions = new WeakMap<ResolvedElement, readonly ResolvedElement[]>();

const selectOptionLabels = new WeakMap<ResolvedElement, readonly ResolvedElement[]>();

/** FORM-b S4: each option's label as an inner element "<select address>::option<k>", resolved beside the tree; empty for any other element. */
export function selectOptionLabelsOf(el: ResolvedElement): readonly ResolvedElement[] {
  return selectOptionLabels.get(el) ?? [];
}

/** An option's label as an inner element of its select, at "<select address>::option<k>" with one text child (none for an empty label). */
function optionLabelElement(host: LinkedElement, k: number, text: string): LinkedElement {
  const address = `${host.address}::option${k}`;
  const children: LinkedText[] = text === '' ? [] : [{ kind: 'text', address: `${address}:text0`, node: { kind: 'text', id: `${host.node.id}::option${k}:text0`, text, origin: host.node.origin }, instance: host.instance, owner: host.owner, text }];
  return { kind: 'element', address, node: host.node, instance: host.instance, owner: host.owner, tag: 'div', classes: [], attributes: new Map(), children };
}

/** A select's resolved options in tree order, beside the tree; empty for every other element. */
export function selectOptionsOf(el: ResolvedElement): readonly ResolvedElement[] {
  return selectOptions.get(el) ?? [];
}


/** An option's facts for the selectedness and label rules: its attributes and its text children's text. */
function selectOptionOf(o: LinkedElement): SelectOption {
  return { selected: o.attributes.has('selected'), disabled: o.attributes.has('disabled'), label: o.attributes.get('label'), text: o.children.map((c) => (c.kind === 'text' ? c.text : '')).join('') };
}

/** The inner element's UA declarations, which no author rule reaches, then the shown option's direction, unicode-bidi and text-align (select_type.cc:1036-1047). */
function applySelectShadow(props: Map<Longhand, ResolvedValue>, fromParent: (p: Longhand) => ResolvedValue, option: ResolvedElement | null, label: string): void {
  for (const rule of SELECT_UA_SHADOW.inner) {
    for (const [name, text] of rule.declarations) {
      const p = name as Longhand;
      if (!(LONGHANDS as readonly string[]).includes(p)) throw new Error(`the select inner element's UA rule sets ${name}: ${text}, which Dragon does not model`);
      props.set(p, text === 'inherit' ? { ...fromParent(p), origin: 'user-agent' } : { value: parseValueText(p, text), origin: 'user-agent', span: null, declaration: null, declared: null, losing: [] });
    }
  }
  // A label that white-space: pre lays out as collapsed is resolved collapsed, which the engine lays out in either direction.
  if (!labelKeepsWhiteSpace(label)) props.set('white-space-collapse', { value: parseValueText('white-space-collapse', 'collapse'), origin: 'user-agent', span: null, declaration: null, declared: null, losing: [] });
  if (option === null) return;
  for (const p of ['direction', 'unicode-bidi', 'text-align'] as const) props.set(p, { ...(option.props.get(p) as ResolvedValue), origin: 'user-agent', span: null, declaration: null, declared: null, losing: [] });
}

/** A text field (part null) or one of its shadow parts, with the input element. */
export type TextFieldPartInfo = { readonly part: TextFieldPart | null; readonly host: LinkedElement };
const textFieldParts = new WeakMap<ResolvedElement, TextFieldPartInfo>();

/** A text field's placeholder part while its value is not empty: out of the tree, styled by the web output only. */
const hiddenPlaceholders = new WeakMap<ResolvedElement, ResolvedElement>();

/** The placeholder part a text field holds hidden behind its value, or undefined. */
export function hiddenPlaceholderOf(el: ResolvedElement): ResolvedElement | undefined {
  return hiddenPlaceholders.get(el);
}

/** The text field or text field part a resolved element is, or undefined for every other element. */
export function textFieldPartOf(el: ResolvedElement): TextFieldPartInfo | undefined {
  return textFieldParts.get(el);
}

/**
 * A text field part as an element: a div at "<input address>::<part>" with one text child "<input address>::<part>:text0" (none
 * for an empty value or placeholder), located at the input.
 */
/** The empty editor texts of textareas whose producer gives a text child: resolve keeps them, so a run-time text can fill them. */
const keptEmptyTexts = new WeakSet<LinkedText>();

function textPartElement(host: LinkedElement, part: TextFieldPart | SelectPart, text: string, keepEmpty = false): LinkedElement {
  const address = `${host.address}::${part}`;
  const children: LinkedText[] = text === '' && !keepEmpty ? [] : [{ kind: 'text', address: `${address}:text0`, node: { kind: 'text', id: `${host.node.id}::${part}:text0`, text, origin: host.node.origin }, instance: host.instance, owner: host.owner, text }];
  if (text === '' && keepEmpty) for (const c of children) keptEmptyTexts.add(c);
  return { kind: 'element', address, node: host.node, instance: host.instance, owner: host.owner, tag: 'div', classes: [], attributes: new Map(), children };
}

/** The parts of a textarea, whose UA shadow rules are TEXT_AREA_UA_SHADOW's. */
const textAreaParts = new WeakSet<LinkedElement>();

function textAreaPart(host: LinkedElement, part: TextFieldPart, text: string, keepEmpty = false): LinkedElement {
  const e = textPartElement(host, part, text, keepEmpty);
  textAreaParts.add(e);
  return e;
}

/** The text field shadow rules' properties that no longhand models, and why each changes nothing Dragon lays out or paints. */
// -webkit-text-security: none (no masking; a password field is refused). writing-mode and text-orientation: inherit (Dragon lays
// out horizontal-tb only, and the input's is refused otherwise).
const UNMODELLED_TEXT_FIELD = new Set(['-webkit-text-security', 'writing-mode', 'text-orientation']);

/**
 * A text field or textarea part's UA declarations (TEXT_FIELD_UA_SHADOW or TEXT_AREA_UA_SHADOW, user-agent origin, in cascade order): a normal one applies to a
 * longhand no author declaration set, an important one wins over the author's; inherit takes the input's value.
 */
function applyTextFieldShadow(shadow: typeof TEXT_FIELD_UA_SHADOW, part: TextFieldPart, props: Map<Longhand, ResolvedValue>, defaulted: ReadonlySet<Longhand>, fromParent: (p: Longhand) => ResolvedValue): void {
  for (const rule of shadow[part]) {
    for (const [name, text, important] of rule.declarations) {
      if (UNMODELLED_TEXT_FIELD.has(name)) continue;
      const p = name as Longhand;
      if (!(LONGHANDS as readonly string[]).includes(p)) throw new Error(`the text field ${part}'s UA rule sets ${name}: ${text}, which Dragon does not model`);
      if (!important && !defaulted.has(p)) continue;
      props.set(p, text === 'inherit' ? { ...fromParent(p), origin: 'user-agent' } : { value: parseValueText(p, text), origin: 'user-agent', span: null, declaration: null, declared: null, losing: [] });
    }
  }
}

// css-backgrounds-3 §4.3, css-ui-4 §3.2: a width computes to 0 where its style is none (or hidden), so an explicit inherit takes 0
// from such a parent, though the parent's resolved width is still the declared one (Chrome 145). column-rule-width stays medium:
// Dragon accepts only column-rule-style none, so no rule draws (css/properties/multicol.ts).
const STYLE_OF_WIDTH: ReadonlyMap<Longhand, Longhand> = new Map<Longhand, Longhand>([
  ...(['top', 'right', 'bottom', 'left'] as const).map((s): [Longhand, Longhand] => [`border-${s}-width` as Longhand, `border-${s}-style` as Longhand]),
  ['outline-width' as Longhand, 'outline-style' as Longhand],
]);
/** Chrome mixes from its float colour, not the six-digit computed string; nine digits carry a float32 exactly. */
function colorText(v: CssValue): string {
  return v.kind === 'color' && v.web !== undefined ? v.web : valueToString(v);
}

function inheritComputed(p: Longhand, fromParent: (p: Longhand) => ResolvedValue): ResolvedValue {
  const r = fromParent(p);
  const style = STYLE_OF_WIDTH.get(p);
  if (style === undefined || r.origin !== 'inherited') return r;
  const s = fromParent(style).value;
  return s.kind === 'keyword' && (s.value === 'none' || s.value === 'hidden') ? { ...r, value: { kind: 'length', value: 0, unit: 'px' } } : r;
}

/** A range input (part null) or one of its shadow parts, with the input element. */
export type ControlPartInfo = { readonly part: RangeShadowPart | null; readonly host: LinkedElement };
const rangeParts = new WeakMap<ResolvedElement, ControlPartInfo>();

/** The range input or shadow part a resolved element is, or undefined for every other element. */
export function rangePartOf(el: ResolvedElement): ControlPartInfo | undefined {
  return rangeParts.get(el);
}

/** A shadow part as an element: a div at "<input address>::<part>", located at the input, with no class or attribute. */
function partElement(host: LinkedElement, part: RangeShadowPart): LinkedElement {
  return { kind: 'element', address: `${host.address}::${part}`, node: host.node, instance: host.instance, owner: host.owner, tag: 'div', classes: [], attributes: new Map(), children: [] };
}

const keywordDirection = (v: ResolvedValue): Direction => (v.value.kind === 'keyword' && v.value.value === 'rtl' ? 'rtl' : 'ltr');

/** The shadow rules' properties that no longhand models, and why each changes nothing Dragon lays out or paints. */
const UNMODELLED_SHADOW = new Set(['unicode-bidi', '-webkit-user-modify']);

/**
 * A part's UA declarations after the div rules (RANGE_UA_SHADOW, user-agent origin, in cascade order) for the longhands no author
 * declaration set: min-inline-size is min-width in horizontal writing; inherit takes the parent's value. unicode-bidi: isolate
 * (the parts hold no text) and -webkit-user-modify (editing) are not modelled; any other property is an error.
 */
function applyShadowUserAgent(part: RangeShadowPart, props: Map<Longhand, ResolvedValue>, defaulted: ReadonlySet<Longhand>, fromParent: (p: Longhand) => ResolvedValue): void {
  for (const rule of RANGE_UA_SHADOW[part]) {
    for (const [name, text, important] of rule.declarations) {
      if (UNMODELLED_SHADOW.has(name)) continue;
      const p = (name === 'min-inline-size' ? 'min-width' : name) as Longhand;
      if (important || !(LONGHANDS as readonly string[]).includes(p)) throw new Error(`the range ${part}'s UA rule sets ${name}: ${text}, which Dragon does not model`);
      if (!defaulted.has(p)) continue;
      props.set(p, text === 'inherit' ? { ...fromParent(p), origin: 'user-agent' } : { value: parseValueText(p, text), origin: 'user-agent', span: null, declaration: null, declared: null, losing: [] });
    }
  }
}

/** The environment a root returned by resolveTree was resolved in; the computed-value checks read its UA dataset. */
export function environmentOf(root: ResolvedElement): ResolveEnvironment {
  const e = resolvedEnvironments.get(root);
  if (e === undefined) throw new Error(`${root.element.address} is not a root returned by resolveTree`);
  return e;
}

/**
 * css-cascade-5 §6.3: a longhand no author declaration set takes the tag's declared UA value for the element's computed direction
 * and font size (font-size first, since the others are relative to it), or else its inherited or initial value.
 */
function applyDeclaredUserAgent(tag: UaKey, props: Map<Longhand, ResolvedValue>, defaulted: ReadonlySet<Longhand>, parent: ResolvedElement | null, ua: UaDataset, fromParent: (p: Longhand) => ResolvedValue, reverted: ReadonlySet<Longhand>): void {
  const unset = { span: null, declaration: null, declared: null, losing: [] } as const;
  const dirValue = (props.get('direction') as ResolvedValue).value;
  const direction = dirValue.kind === 'keyword' && dirValue.value === 'rtl' ? 'rtl' : 'ltr';
  const parentFontSize = (parent === null ? fromParent('font-size') : (parent.props.get('font-size') as ResolvedValue)).value;
  const order = [...defaulted].sort((a, b) => Number(b === 'font-size') - Number(a === 'font-size'));
  for (const p of order) {
    const ownFontSize = (props.get('font-size') as ResolvedValue).value;
    const value = declaredUserAgentValue(tag, p, ua, direction, ownFontSize, parentFontSize);
    const was = props.get(p) as ResolvedValue;
    // A reverted longhand keeps its author declaration (its profile row and losing list); only the value is the UA's.
    const none = reverted.has(p) ? { span: was.span, declaration: was.declaration, declared: was.declared, losing: was.losing, ...(was.substitution === undefined ? {} : { substitution: was.substitution }), ...(was.unchanged === true ? { unchanged: true as const } : {}) } : unset;
    if (value !== null) props.set(p, { value, origin: 'user-agent', ...none });
    // The capture derives no declared values for the root (its UA values, as :root { view-transition-name: root }, are captured
    // computed), so the root keeps a captured UA value.
    else if (was.origin === 'user-agent' && parent !== null) props.set(p, INHERITED.has(p) && parent !== null ? { ...fromParent(p), ...none } : { value: initialValue(p, ua), origin: 'initial', ...none });
  }
}

/** The list tags html.css keys its nested-list rules on. */
const NESTING_LISTS: ReadonlySet<string> = new Set(['dir', 'dl', 'menu', 'ol', 'ul']);
const MARKED_LISTS: ReadonlySet<string> = new Set(['dir', 'menu', 'ol', 'ul']);

/**
 * Where a list sits among lists, for html.css's nested-list rules: "" for an element they do not reach, else whether a list of
 * NESTING_LISTS is among its ancestors and how many of MARKED_LISTS are (0, 1, or 2 for two and more).
 */
export function nestedListContext(tag: string, ancestors: readonly { readonly tag: string }[]): string {
  if (!NESTING_LISTS.has(tag)) return '';
  let nested = false;
  let marked = 0;
  for (const a of ancestors) {
    if (NESTING_LISTS.has(a.tag)) nested = true;
    if (MARKED_LISTS.has(a.tag)) marked = Math.min(2, marked + 1);
  }
  return nested ? `${marked}` : '';
}

/**
 * Chromium 145 html.css, for a list inside other lists at any depth (Dragon lays out horizontal-tb only, so margin-block is top and bottom):
 * `:is(dir, dl, menu, ol, ul) :is(dir, menu, ol, ul)` and `dl` in them { margin-block: 0 }; `:is(dir, menu, ol, ul) :is(dir, menu, ul)`
 * { list-style-type: circle }; and with two such lists around it, square. Each applies to a longhand no author declaration set.
 */
export function applyNestedLists(tag: string, context: string, props: Map<Longhand, ResolvedValue>, defaulted: ReadonlySet<Longhand>, reverted: ReadonlySet<Longhand>): void {
  if (context === '') return;
  const set = (p: Longhand, text: string): void => {
    if (!defaulted.has(p)) return;
    const was = props.get(p) as ResolvedValue;
    const none = reverted.has(p) ? { span: was.span, declaration: was.declaration, declared: was.declared, losing: was.losing, ...(was.substitution === undefined ? {} : { substitution: was.substitution }), ...(was.unchanged === true ? { unchanged: true as const } : {}) } : { span: null, declaration: null, declared: null, losing: [] };
    props.set(p, { value: parseValueText(p, text), origin: 'user-agent', ...none });
  };
  set('margin-top', '0px');
  set('margin-bottom', '0px');
  if (tag !== 'ol' && tag !== 'dl' && context !== '0') set('list-style-type', context === '1' ? 'circle' : 'square');
}

/**
 * HTML §15.3.1: the UA rule `[hidden]:not([hidden=until-found i]) { display: none }`. An author display declaration beats it, as
 * any author rule beats a UA rule; `hidden="until-found"` is refused before resolving (project.ts, the content-visibility it needs).
 * The rule sits in the HTML namespace's UA sheet, so an <svg> or an SVG shape with hidden is drawn as in Chrome.
 */
function applyHidden(el: LinkedElement, props: Map<Longhand, ResolvedValue>, defaulted: ReadonlySet<Longhand>): void {
  const hidden = el.attributes.get('hidden');
  if (hidden === undefined || el.tag === SVG_TAG || isSvgShapeTag(el.tag) || hidden.toLowerCase() === 'until-found' || !defaulted.has('display')) return;
  const none = { span: null, declaration: null, declared: null, losing: [] } as const;
  props.set('display', { ...none, ...props.get('display'), value: { kind: 'keyword', value: 'none' }, origin: 'user-agent' });
}

function applyForcedUserAgent(tag: UaKey, props: Map<Longhand, ResolvedValue>, ua: UaDataset): void {
  const dirValue = (props.get('direction') as ResolvedValue).value;
  const forced = uaRows(ua, tag).forced[dirValue.kind === 'keyword' && dirValue.value === 'rtl' ? 'rtl' : 'ltr'];
  for (const [p, text] of Object.entries(forced)) {
    const was = props.get(p as Longhand);
    if (was === undefined) throw new Error(`forced UA value for ${p}, which is not a longhand`);
    const value = parseValueText(p as Longhand, text);
    // The author winner lost to the forced value, not to another declaration; the declarations it beat keep their own reason.
    if (was.declaration === null) props.set(p as Longhand, { value, origin: 'user-agent', span: null, declaration: null, declared: null, losing: was.losing });
    else props.set(p as Longhand, { value, origin: 'user-agent', span: null, declaration: null, declared: null, losing: [was.declaration, ...was.losing], forcedOver: was.declaration });
  }
}

/** The direction context of an element (logical.ts), from its parent's computed direction or, at the root, the environment. */
function directionContext(parent: ResolvedElement | null, faults: CompilerFaults, environment: ResolveEnvironment): DirectionContext {
  const keyword = (v: CssValue): Direction => (v.kind === 'keyword' && v.value === 'rtl' ? 'rtl' : 'ltr');
  if (parent !== null) {
    const d = keyword((parent.props.get('direction') as ResolvedValue).value);
    return { undeclared: d, inherited: d };
  }
  return { undeclared: faults.ignoreEnvironmentDirection ? 'ltr' : environment.direction, inherited: keyword(parseValueText('direction', environment.ua.computed.html['direction'] as string)) };
}

// goal.md principle 3: a text node carries each inherited text property itself, inherited from its insertion parent.
function textProps(parent: ReadonlyMap<Longhand, ResolvedValue>, faults: CompilerFaults, ua: UaDataset): Map<TextLonghand, ResolvedValue> {
  const out = new Map<TextLonghand, ResolvedValue>();
  for (const p of TEXT_LONGHANDS) {
    const pv = parent.get(p) as ResolvedValue;
    out.set(p, { value: pv.value, origin: 'inherited', span: pv.span, declaration: null, declared: null, losing: [] });
  }
  // Planted fault dropInheritedText: the text node's font-size is its initial value (medium, 16px computed in Chrome's root).
  if (faults.dropInheritedText) out.set('font-size', { value: parseValueText('font-size', ua.computed.html['font-size'] as string), origin: 'initial', span: null, declaration: null, declared: null, losing: [] });
  return out;
}
