// The parse driver: parses one stylesheet use into rules with UTF-16 spans, validates values against the webref grammar, and
// expands shorthands into longhands. Selectors are parsed in selectors.ts, at-rules decided in at-rules.ts, tokens converted in
// values.ts and shorthands expanded by the registry in shorthands/ (see css/README.md).
import { generate, parse, tokenize, tokenTypes } from 'css-tree';
import type { CssNode } from 'css-tree';
import { authored, diagnostic } from '../diagnostics/catalogue.ts';
import type { Diagnostic, Origin, Span } from '../types.ts';
import { list, spanOf } from './ast.ts';
import type { AliasValueParser } from './aliases.ts';
import { aliasValueParser, legacyAliasRefusal, legacyAliasValue, resolveAlias } from './aliases.ts';
import { prefixedMaskBox } from './aliases/mask.ts';
import { CHROME_DROPPED_PROPERTIES } from './chrome-dropped.ts';
import { legacyDisplay } from './display-legacy.ts';
import { unprefixedSizeKeyword } from './size-keywords.ts';
import type { AtRuleContext, ContainerCondition, RuleCondition } from './at-rules.ts';
import { handleAtRule, refuseAtRule } from './at-rules.ts';
import { PAINT_VALUE_PARSERS } from './paint-parsers.ts';
import { asciiLower, canonicalizeEscapes, decodeName, preprocessInput, trimValue } from './escapes.ts';
import { GRID_VALUE_PROPERTIES, parseGridValue } from './grid-values.ts';
import { webrefLexer } from './lexer.ts';
import type { PlaceShorthand } from './place.ts';
import { isPlaceShorthand, PLACE_SHORTHANDS, splitPlace } from './place.ts';
import type { Longhand, Shorthand } from './properties.ts';
import { isLonghand, isShorthand, LONGHANDS } from './properties.ts';
import type { Selector } from './selectors.ts';
import { parseSelectorList, testsVisitState } from './selectors.ts';
import { markBrowserOnly, markNotApplicable } from './not-applicable.ts';
import { notApplicableEntry } from '../profiles/not-applicable-native.ts';
import { browserOnlyEntry } from '../profiles/browser-only-native.ts';
import { LISTS_VALUE_PROPERTIES, parseListsValue } from './properties/lists.ts';
import { parseTransformValue, TRANSFORM_VALUE_PROPERTIES } from './properties/transform.ts';
import { pairedLonghands } from './properties/overscroll.ts';
import { shorthandHandler } from './shorthands/index.ts';
import type { CssValue } from './values.ts';
import { COLOR_FIX, CSS_WIDE, familyValue, featureOf, isPositionProperty, PAIR_VALUE_PROPERTIES, pairValue, positionValue, ratioValue, tokenValue, toValue } from './values.ts';
import { webProfile } from '../profiles/web.ts';
import { provenContexts } from '../profiles/types.ts';
import { BLINK_MATH_FUNCTIONS, mathGrammarFor, mathInvalidity } from './math.ts';
import { holdsCurrentColorFunction, relativeColorGrammarText } from './color.ts';
import { checkEnvCalls, ENV_FIX, envVarRefusal, firstEnv, grammarText } from './env.ts';
import { mathFunctionRefusal, normalizeUnit, unitRefusalIn } from './units.ts';
import type { CustomValue, PendingSubstitution } from './variables.ts';
import { hasVar, MAX_NESTING, nestingDepth, parseVarParts } from './variables.ts';
import type { AnimationDeclValue } from './properties/animation.ts';
import type { KeyframesSource } from './at-rules/keyframes.ts';
import type { PropertySource } from './at-rules/property.ts';
import type { CascFaults } from '../faults/casc.ts';
import { CASC_FAULTS } from '../faults/casc.ts';
import { ANIM_INITIAL, isAnimationProperty, parseAnimationDeclaration } from './properties/animation.ts';
import type { AnimLonghand, AnimList } from './properties/animation.ts';
import { layerLonghandValue } from './shorthands/background.ts';
import { isBackgroundLayerLonghand } from './properties/background-layers.ts';
import { parseCss } from './parser.ts';

export type { CssValue } from './values.ts';
export { featureOf } from './values.ts';
export type { AttributeTest, Compound, Selector } from './selectors.ts';
export type { ContainerCondition, RuleCondition } from './at-rules.ts';

export type LonghandValue = {
  readonly property: Longhand;
  readonly value: CssValue;
  /** False when a shorthand filled this longhand with its initial value. */
  readonly explicit: boolean;
  /** Set when a flow-relative property maps to this longhand only on elements of this direction (analysis/logical.ts). */
  readonly direction?: 'ltr' | 'rtl';
};

export type Declaration = {
  readonly property: string;
  readonly text: string;
  readonly span: Span;
  readonly valueSpan: Span;
  readonly longhands: readonly LonghandValue[];
  readonly order: number;
  /** css-cascade-5 §6.4: present and true on an !important declaration. */
  readonly important?: true;
  /** A custom property declaration (css-variables-1 §2); its longhands are empty. */
  readonly custom?: CustomValue;
  /** A declaration whose value holds var(); its longhands are empty until substitution (css-variables-1 §3.1). */
  readonly pending?: PendingSubstitution;
  /** T065: a transition or animation declaration; its longhands are empty, and analysis/animations.ts cascades these values. */
  readonly animation?: AnimationDeclValue;
  /** The legacy alias the declaration was written with (aliases.ts); property is the property it stands for. */
  readonly alias?: string;
  /** SVG-a1: a presentation attribute's stand-in declaration, at the element's start tag, so its value is profile-checked like CSS. */
  readonly presentationHint?: true;
  /** CASC 3: the cascade rank of the declaration's layer (layerRanks); absent when unlayered, which ranks above every layer. */
  readonly layer?: number;
  /** css-cascade-5 §6.2: a declaration of the element's style attribute, attached to it rather than mapped by a selector. */
  readonly attached?: true;
};

/** A class selector in this rule matches only class symbols with this owner and sheet (docs/api.md §3.1). */
export type Rule = {
  readonly sheet: string;
  readonly owner: string;
  readonly selectors: readonly Selector[];
  readonly declarations: readonly Declaration[];
  /** MQ-a: the rule applies only where every condition holds (nested @media conjoin); absent on a rule outside @media. */
  readonly condition?: readonly RuleCondition[];
  /** CQ: the rule applies to an element only where every enclosing @container matches its query container; absent outside @container. */
  readonly container?: readonly ContainerCondition[];
  /** CASC 3: the key of the cascade layer the rule is in (css/at-rules/layer.ts); absent on an unlayered rule. */
  readonly layer?: string;
  /**
   * NA-NATIVE: the scrollbar-color the rule declares, auto or set (anything else but inherit and unset); absent when it declares none.
   * The declaration itself is dropped (not-applicable on native, refused on web), but a set one makes Chrome ignore every
   * ::-webkit-scrollbar rule on the elements it reaches (analysis/webkit-scrollbar.ts).
   */
  readonly scrollbarColor?: 'auto' | 'set';
};

/** One stylesheet use: its id, the owner its class symbols belong to, and whether it is component-scoped. */
export type SheetUse = { readonly id: string; readonly owner: string; readonly scope: 'component' | 'document' };

/**
 * T005 rec 3: the rules inside an unsupported at-rule, parsed with its block unwrapped. They are analysed so their diagnostics can be
 * reported with the at-rule, and never resolved into outputs. diagnostics: what parsing the enclosed block itself reported.
 */
export type EnclosedRules = { readonly atRule: Diagnostic; readonly span: Span; readonly rules: readonly Rule[]; readonly diagnostics: readonly Diagnostic[] };

type ParseState = { order: number; readonly base: Span; readonly text: string; readonly use: SheetUse; readonly fontFaces: AtRuleContext[]; readonly keyframes: KeyframesSource[]; readonly properties: PropertySource[]; readonly faults: CascFaults; readonly layers: string[]; readonly nested: { start: number; end: number }[] };

/**
 * Where a node that is not a style rule or declaration sits: top level (or inside a top-level at-rule), or in a rule block.
 * conditions: the enclosing @media conditions of a top-level node; containers its enclosing @container conditions (CQ).
 */
type Where = { readonly label: string; readonly selectors: readonly Selector[] | null | 'top'; readonly conditions: readonly RuleCondition[]; readonly containers?: readonly ContainerCondition[]; readonly layer: string | null };

/** fontFaces: collects the accepted @font-face rules, in document order, for the fonts module; keyframes the @keyframes (T065). */
/**
 * properties: the accepted top-level @property rules (CASC 2); faults: CASC's planted parse faults (faults/casc.ts); layers: the
 * cascade layer keys in order of first declaration, shared by every sheet of the document (CASC 3).
 */
export function parseStylesheet(authoredText: string, base: Span, use: SheetUse, orderStart: number, diagnostics: Diagnostic[], enclosed: EnclosedRules[] = [], fontFaces: AtRuleContext[] = [], keyframes: KeyframesSource[] = [], properties: PropertySource[] = [], faults: CascFaults = CASC_FAULTS, layers: string[] = []): Rule[] {
  const text = preprocessInput(authoredText);
  // Chrome 145 reads a literal U+0000 as U+FFFD inside a name but not where it would start a hash or follow a leading "-" (probed),
  // so Dragon reports it rather than guess which reading applies.
  const nul = authoredText.indexOf('\u0000');
  if (nul >= 0) {
    const at = { source: base.source, start: base.start + nul, end: base.start + nul + 1 };
    diagnostics.push(diagnostic('DRAGON_CSS_PARSE', { origin: authored(at), message: 'the stylesheet holds a U+0000 code point, which Chrome 145 reads differently by position', manual: 'Remove the U+0000, or write the escape \\FFFD for U+FFFD.' }));
  }
  const errors: { message: string; offset: number }[] = [];
  const ast = parseCss(text, { positions: true, parseValue: true, onParseError: (e) => errors.push({ message: e.message, offset: e.offset }) });
  // Only a backslash spells an escape once the input is preprocessed.
  if (text.includes('\\')) canonicalizeEscapes(ast);
  // An @media prelude is parsed by media/parse.ts, which Chrome 145 proves (an invalid query is `not all`); css-tree's own
  // prelude grammar rejects valid MQ4 such as `(1px < width < 2px)` and `(not (width))`, so its errors there are not reported.
  // An @supports prelude is parsed by at-rules/supports.ts, which refuses what it cannot decide, so the same holds there.
  const preludes: { start: number; end: number }[] = [];
  const visit = (node: CssNode): void => {
    const block = node['block'] as CssNode | null | undefined;
    // The whole header, from "@" to the block: css-tree's own prelude location is wrong where its prelude grammar fails.
    if (node.type === 'Atrule' && ['media', 'supports', 'container'].includes(asciiLower(String(node['name']))) && node.loc !== null && node.loc !== undefined) {
      preludes.push({ start: node.loc.start.offset, end: block?.loc?.start.offset ?? node.loc.end.offset });
    }
    for (const c of [...list(node, 'children'), ...(block === null || block === undefined ? [] : [block])]) visit(c);
  };
  visit(ast);
  const rules: Rule[] = [];
  const st: ParseState = { order: orderStart, base, text, use, fontFaces, keyframes, properties, faults, layers, nested: [] };
  const parsed: Diagnostic[] = [];
  parseTopLevel(list(ast, 'children'), st, { label: 'the stylesheet', selectors: 'top', conditions: [], layer: null }, parsed, enclosed, rules);
  // A block holding nested rules is parsed again by parseNestingBlock, which reports its own errors, so css-tree's are not.
  for (const e of errors) {
    if (preludes.some((m) => e.offset >= m.start && e.offset <= m.end)) continue;
    if (st.nested.some((m) => e.offset >= m.start && e.offset <= m.end)) continue;
    const at = { source: base.source, start: base.start + e.offset, end: base.start + e.offset };
    diagnostics.push(diagnostic('DRAGON_CSS_PARSE', { origin: authored(at), message: `CSS parse error: ${e.message}` }));
  }
  diagnostics.push(...parsed);
  return rules;
}

/**
 * css-style-attr §3: a style attribute's value is the contents of a declaration block, parsed as one (an at-rule or a stray token
 * drops only itself, and a "}" is an invalid token, not the end). Every declaration is element-attached (css-cascade-5 §6.2). The
 * value's place inside its start tag is not known, so every declaration's span, and every diagnostic's, is the attribute's (`at`).
 */
export function parseStyleAttribute(authoredText: string, at: Span, diagnostics: Diagnostic[]): Declaration[] {
  const text = preprocessInput(authoredText);
  const base: Span = { source: at.source, start: at.start, end: at.start + text.length };
  const local: Diagnostic[] = [];
  if (authoredText.includes('\u0000')) local.push(diagnostic('DRAGON_CSS_PARSE', { origin: authored(at), message: 'the style attribute holds a U+0000 code point, which Chrome 145 reads differently by position', manual: 'Remove the U+0000, or write the escape \\FFFD for U+FFFD.' }));
  const errors: string[] = [];
  const ast = parseCss(text, { context: 'declarationList', positions: true, parseValue: true, onParseError: (e) => errors.push(e.message) });
  if (text.includes('\\')) canonicalizeEscapes(ast);
  const out: Declaration[] = [];
  let order = 0;
  for (const d of list(ast, 'children')) {
    if (d.type !== 'Declaration') {
      local.push(diagnostic('DRAGON_CSS_PARSE', { origin: authored(at), message: `the style attribute holds ${d.type === 'Atrule' ? 'an at-rule' : 'a rule or a stray token'}, which Chrome drops; a style attribute holds declarations only (css-style-attr §3)` }));
      continue;
    }
    const parsed = parseDeclaration(d, base, text, order++, local);
    if (parsed !== null) out.push({ ...parsed, span: at, valueSpan: at, attached: true });
  }
  for (const e of errors) local.push(diagnostic('DRAGON_CSS_PARSE', { origin: authored(at), message: `CSS parse error in the style attribute: ${e}` }));
  const here = (o: Origin): Origin => (o.kind === 'authored' ? { kind: 'authored', span: at } : o);
  for (const x of local) {
    const related = x.related.map((r) => ({ ...r, origin: here(r.origin) }));
    // An edit fix needs the declaration's own span, which the attribute does not give, so the refusal names the attribute instead.
    if (x.fix !== null && 'edits' in x.fix) diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ATTRIBUTE', { origin: authored(at), target: x.target, message: `the style attribute holds a declaration Dragon refuses: ${x.message}`, manual: `${x.fix.title} from the style attribute.`, related, ...(x.profile === null ? {} : { profile: x.profile }) }));
    else diagnostics.push({ ...x, origin: here(x.origin), related });
  }
  return out;
}

/** The children of the stylesheet or of a conditional at-rule's block: style rules, and every other node through refuseNode. */
function parseTopLevel(nodes: readonly CssNode[], st: ParseState, at: Where, diagnostics: Diagnostic[], enclosed: EnclosedRules[], rules: Rule[]): void {
  for (const node of nodes) {
    if (node.type !== 'Rule') {
      refuseNode(node, st, at, diagnostics, enclosed, rules);
      continue;
    }
    rules.push(...parseRule(node, st, diagnostics, enclosed, at.conditions, at.layer, at.containers ?? []));
  }
}

/** A style rule and, under css-nesting-1, the rules nested in its block, each after the declarations before it. */
function parseRule(node: CssNode, st: ParseState, diagnostics: Diagnostic[], enclosed: EnclosedRules[], conditions: readonly RuleCondition[], layer: string | null, containers: readonly ContainerCondition[] = []): Rule[] {
  const prelude = node['prelude'] as CssNode;
  return styleRule(prelude, generate(prelude), node['block'] as CssNode, st, diagnostics, enclosed, conditions, layer, containers);
}

/** selectorText: the selector list as the & of a nested rule reads it (css-nesting-1 §3.2). */
function styleRule(prelude: CssNode, selectorText: string, block: CssNode, st: ParseState, diagnostics: Diagnostic[], enclosed: EnclosedRules[], conditions: readonly RuleCondition[], layer: string | null, containers: readonly ContainerCondition[] = []): Rule[] {
  const before = diagnostics.length;
  const selectors = parseSelectorList(prelude, st.base, st.use, diagnostics);
  // Chrome never parses the block of a rule it drops, so neither do its diagnostics count.
  const dropped = diagnostics.slice(before).some((d) => d.code === 'DRAGON_SELECTOR_DROPPED');
  // A part-only rule matches nothing or has its selector refused (pseudo-hosts.ts), so its refused values change nothing.
  const partOnly = selectors !== null && selectors.length > 0 && selectors.every((s) => s.pseudoElement?.kind === 'static-empty' && s.pseudoElement.name !== 'backdrop');
  const partDiagnostics: Diagnostic[] = [];
  const blockDiagnostics = dropped ? [] : partOnly ? partDiagnostics : diagnostics;
  const declarations: Declaration[] = [];
  let scrollbarColor: 'auto' | 'set' | undefined;
  const rule = (): Rule[] => {
    if (selectors === null) return [];
    checkVisitedColors(prelude, selectors, declarations, st.base, blockDiagnostics);
    diagnostics.push(...partDiagnostics.filter((d) => d.code !== 'DRAGON_UNSUPPORTED_VALUE'));
    return [{ sheet: st.use.id, owner: st.use.owner, selectors, declarations, ...(conditions.length === 0 ? {} : { condition: conditions }), ...(containers.length === 0 ? {} : { container: containers }), ...(layer === null ? {} : { layer }), ...(scrollbarColor === undefined ? {} : { scrollbarColor }) }];
  };
  const children = list(block, 'children');
  const conditional = (c: CssNode): boolean => c.type === 'Atrule' && ['media', 'supports'].includes(asciiLower(decodeName(String(c['name'])))) && c['block'] !== null && c['block'] !== undefined;
  // css-tree reads a nested rule whose selector starts with a type and a colon (span:first-child { }) as a declaration.
  const braced = (c: CssNode): boolean => {
    const s = spanOf(c, st.base);
    return st.text.slice(s.start - st.base.start, s.end - st.base.start).includes('{');
  };
  const declarationRule = (c: CssNode): boolean => c.type === 'Declaration' && !String(c['property']).startsWith('--') && braced(c);
  if (children.some((c) => c.type === 'Rule' || conditional(c) || declarationRule(c) || (c.type === 'Raw' && String(c['value']).includes('{')))) {
    const nested = parseNestingBlock(block, selectorText, selectors, st, blockDiagnostics, dropped ? [] : enclosed, conditions, layer, declarations, containers);
    return dropped ? rule() : [...rule(), ...nested];
  }
  for (const d of children) {
    if (d.type !== 'Declaration') {
      refuseNode(d, st, { label: 'a rule block', selectors, conditions, containers, layer }, blockDiagnostics, dropped ? [] : enclosed, []);
      continue;
    }
    if (asciiLower(decodeName(String(d['property']))) === 'scrollbar-color') {
      const v = asciiLower(generate(d['value'] as CssNode)).trim();
      // Anything but a keyword or two colours is invalid, so Chrome drops it (an unsupported colour still counts as set).
      const words = list(d['value'] as CssNode, 'children').filter((n) => n.type !== 'WhiteSpace').length;
      if (v !== 'inherit' && v !== 'unset' && (words === 2 || ['auto', 'initial', 'revert', 'revert-layer'].includes(v))) scrollbarColor = ['auto', 'initial', 'revert', 'revert-layer'].includes(v) ? 'auto' : 'set';
    }
    const parsed = parseDeclaration(d, st.base, st.text, st.order++, blockDiagnostics);
    if (parsed !== null) declarations.push(parsed);
  }
  return rule();
}

/** One item of a rule block: a declaration, an at-rule, or a nested style rule (css-syntax-3 §5.4.4), as offsets in the block text. */
type BlockItem = { readonly kind: 'declaration'; readonly start: number; readonly end: number } | { readonly kind: 'at-rule'; readonly start: number; readonly end: number } | { readonly kind: 'rule'; readonly start: number; readonly brace: number; readonly end: number };

/**
 * css-syntax-3 §5.4.4 "consume a block's contents": splits a rule block into declarations, at-rules and qualified rules. An item
 * that starts with an identifier is a declaration up to the next top-level ";", unless a top-level {} block follows other tokens
 * in a property that is not custom (a:hover { }), which makes it a rule; any other item is a rule ending at its block.
 */
function splitBlock(text: string): BlockItem[] {
  const tokens: { type: number; start: number; end: number }[] = [];
  tokenize(text, (type, start, end) => tokens.push({ type, start, end }));
  const T = tokenTypes;
  const items: BlockItem[] = [];
  let i = 0;
  // The index after the bracket that closes the one at index open, or tokens.length.
  const closeOf = (open: number): number => {
    const stack: number[] = [];
    for (let k = open; k < tokens.length; k++) {
      const t = (tokens[k] as { type: number }).type;
      if (t === T.LeftCurlyBracket || t === T.LeftParenthesis || t === T.LeftSquareBracket || t === T.Function) stack.push(t);
      else if (t === T.RightCurlyBracket || t === T.RightParenthesis || t === T.RightSquareBracket) {
        stack.pop();
        if (stack.length === 0) return k + 1;
      }
    }
    return tokens.length;
  };
  const isOpen = (t: number): boolean => t === T.LeftParenthesis || t === T.LeftSquareBracket || t === T.Function;
  while (i < tokens.length) {
    const first = tokens[i] as { type: number; start: number; end: number };
    if (first.type === T.WhiteSpace || first.type === T.Semicolon || first.type === T.Comment) {
      i++;
      continue;
    }
    const start = first.start;
    if (first.type === T.AtKeyword) {
      let k = i + 1;
      while (k < tokens.length) {
        const t = (tokens[k] as { type: number }).type;
        if (t === T.Semicolon) { k++; break; }
        if (t === T.LeftCurlyBracket) { k = closeOf(k); break; }
        k = isOpen(t) ? closeOf(k) : k + 1;
      }
      items.push({ kind: 'at-rule', start, end: (tokens[k - 1] as { end: number }).end });
      i = k;
      continue;
    }
    const custom = first.type === T.Ident && text.slice(first.start, first.end).startsWith('--');
    // Scan to the end of the item, noting the first top-level {} block and whether anything but white space precedes it after the colon.
    let k = i;
    let brace = -1;
    let colon = -1;
    let before = false;
    while (k < tokens.length) {
      const t = (tokens[k] as { type: number }).type;
      if (t === T.Semicolon && (first.type === T.Ident || brace < 0)) break;
      if (t === T.Colon && colon < 0) colon = k;
      if (t === T.LeftCurlyBracket) {
        if (brace < 0) brace = k;
        k = closeOf(k);
        if (first.type !== T.Ident) break;
        continue;
      }
      if (brace < 0 && colon >= 0 && k > colon && t !== T.WhiteSpace && t !== T.Comment) before = true;
      k = isOpen(t) ? closeOf(k) : k + 1;
    }
    const declaration = first.type === T.Ident && (brace < 0 || custom || (colon >= 0 && colon < brace && !before));
    if (declaration) {
      items.push({ kind: 'declaration', start, end: (tokens[Math.min(k, tokens.length) - 1] as { end: number }).end });
      i = k + 1;
      continue;
    }
    if (brace < 0) {
      // A rule prelude with no block ends at the next ";" or the end of the block and is dropped (css-syntax-3 §5.4.3).
      items.push({ kind: 'rule', start, brace: -1, end: (tokens[Math.min(k, tokens.length) - 1] as { end: number }).end });
      i = k + 1;
      continue;
    }
    const end = closeOf(brace);
    items.push({ kind: 'rule', start, brace: (tokens[brace] as { start: number }).start, end: (tokens[end - 1] as { end: number }).end });
    i = end;
  }
  return items;
}

/**
 * An at-rule's prelude as written: after its at-keyword, up to its block (or its end). css-tree's prelude location is wrong where
 * its own prelude grammar fails: for `@supports (not (a: b)) or (c: d)` it starts after the first "(" and ends before the last ")".
 */
function preludeText(node: CssNode, span: Span, st: { readonly base: Span; readonly text: string }): string {
  const source = st.text.slice(span.start - st.base.start, span.end - st.base.start);
  const block = node['block'] as CssNode | null | undefined;
  const end = block === null || block === undefined ? source.length : spanOf(block, st.base).start - span.start;
  // css-syntax-3 §4.3.2: a comment is consumed with no token, so it is read as white space, as @container's prelude is
  // (at-rules.ts); a statement's closing ";" is not prelude.
  let out = '';
  let first = true;
  tokenize(source.slice(0, end), (type, start, stop) => {
    if (first) {
      first = false; // the at-keyword
      return;
    }
    if (type === tokenTypes.Comment) out += ' ';
    else if (!(type === tokenTypes.Semicolon && stop === end)) out += source.slice(start, stop);
  });
  return out.trim();
}

/**
 * A conditional at-rule nested in a style rule (css-nesting-1 §3.3): @media gives its condition, a true @supports 'holds' and a false
 * one 'dropped' (decided at build time, at-rules/supports.ts); any other at-rule, or one the handlers refuse, is null.
 */
function nestedCondition(node: CssNode, st: ParseState): RuleCondition | 'holds' | 'dropped' | null {
  const name = asciiLower(decodeName(String(node['name'])));
  if (name !== 'media' && name !== 'supports') return null;
  const span = spanOf(node, st.base);
  const outcome = handleAtRule({
    node, name: String(node['name']), where: 'a rule block', span,
    prelude: preludeText(node, span, st),
    source: st.text.slice(span.start - st.base.start, span.end - st.base.start),
    atSheetStart: false,
  });
  if (outcome.kind === 'conditional') return outcome.condition;
  if (outcome.kind === 'supports') return outcome.holds || st.faults.supportsConditionIgnored ? 'holds' : 'dropped';
  return null;
}

/** The & of a nested selector: css-nesting-1 §3.2 reads it as :is() of the parent's selector list. */
function nestedSelectorText(prelude: string, parent: string): string | null {
  const is = `:is(${parent})`;
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let amp = false;
  const T = tokenTypes;
  let empty = false;
  const done = (): void => {
    const trimmed = current.trim();
    if (trimmed === '') empty = true;
    // A relative selector without & is relative to & (css-nesting-1 §3.1), with a leading combinator or as a descendant.
    parts.push(amp ? trimmed : `${is} ${trimmed}`);
    current = '';
    amp = false;
  };
  tokenize(prelude, (type, start, end) => {
    const t = prelude.slice(start, end);
    if (type === T.LeftParenthesis || type === T.LeftSquareBracket || type === T.Function) depth++;
    if (type === T.RightParenthesis || type === T.RightSquareBracket) depth--;
    if (type === T.Comma && depth === 0) return done();
    if (type === T.Delim && t === '&') {
      amp = true;
      current += is;
      return;
    }
    current += t;
  });
  done();
  return empty ? null : parts.join(', ');
}

/**
 * css-nesting-1: the block of a style rule that nests rules, split by splitBlock. Its declarations go to declarations in order,
 * wherever they stand (Chrome 145 keeps a run after a nested rule as a nested declarations rule that matches as the parent does);
 * each nested style rule is returned with its selectors read through the parent's, its own nested rules after it.
 */
function parseNestingBlock(block: CssNode, parentText: string, parent: readonly Selector[] | null, st: ParseState, diagnostics: Diagnostic[], enclosed: EnclosedRules[], conditions: readonly RuleCondition[], layer: string | null, declarations: Declaration[], containers: readonly ContainerCondition[] = []): Rule[] {
  const span = spanOf(block, st.base);
  const open = span.start - st.base.start;
  const close = st.text[span.end - st.base.start - 1] === '}' ? span.end - st.base.start - 1 : span.end - st.base.start;
  st.nested.push({ start: open, end: close });
  const blockText = st.text.slice(open + 1, close);
  const out: Rule[] = [];
  for (const item of splitBlock(blockText)) {
    const itemText = blockText.slice(item.start, item.end);
    // Each item is parsed alone, located in the sheet by a base at its start.
    const base: Span = { source: st.base.source, start: st.base.start + open + 1 + item.start, end: st.base.start + open + 1 + item.end };
    const sub: ParseState = { ...st, base, text: itemText, nested: [] };
    const errors: { message: string; offset: number }[] = [];
    const parseItem = (context: string): CssNode => {
      // A nested rule's prelude is read by nestedSelectorText, so css-tree parses only its block.
      const node = parse(itemText, { context, positions: true, parseValue: true, parseRulePrelude: false, onParseError: (e) => errors.push({ message: e.message, offset: e.offset }) } as Parameters<typeof parse>[1]);
      if (itemText.includes('\\')) canonicalizeEscapes(node);
      return node;
    };
    const reportErrors = (): void => {
      for (const e of errors) if (!sub.nested.some((m) => e.offset >= m.start && e.offset <= m.end)) diagnostics.push(diagnostic('DRAGON_CSS_PARSE', { origin: authored({ source: base.source, start: base.start + e.offset, end: base.start + e.offset }), message: `CSS parse error: ${e.message}` }));
    };
    if (item.kind === 'declaration') {
      // css-tree throws on a declaration with no colon, which Chrome drops (css-syntax-3 §5.4.6).
      let node: CssNode | null = null;
      try {
        node = parseItem('declaration');
      } catch {
        node = null;
      }
      reportErrors();
      if (node === null || node.type !== 'Declaration') {
        diagnostics.push(diagnostic('DRAGON_CSS_PARSE', { origin: authored(base), message: 'CSS in a rule block is not a declaration or style rule' }));
        continue;
      }
      const parsed = parseDeclaration(node, base, itemText, st.order++, diagnostics);
      if (parsed !== null) declarations.push(parsed);
      continue;
    }
    if (item.kind === 'at-rule') {
      const node = parseItem('atrule');
      const nestedBlock = node['block'] as CssNode | null | undefined;
      const outcome = nestedBlock === null || nestedBlock === undefined || parent === null ? null : nestedCondition(node, sub);
      if (outcome === null || nestedBlock === null || nestedBlock === undefined || parent === null) {
        refuseNode(node, sub, { label: 'a rule block', selectors: parent, conditions, layer }, diagnostics, enclosed, []);
      } else if (outcome !== 'dropped') {
        // css-nesting-1 §3.3: a conditional rule nested in a style rule applies its declarations to the parent's elements while the
        // condition holds, as a nested declarations rule (the parent's specificity), and its own nested rules read & as the parent.
        // Its block is split again and its prelude read by media/parse.ts or at-rules/supports.ts, so css-tree's errors are not reported.
        const own: Declaration[] = [];
        const within = outcome === 'holds' ? conditions : [...conditions, outcome];
        const inner = parseNestingBlock(nestedBlock, parentText, parent, sub, diagnostics, enclosed, within, layer, own, containers);
        out.push({ sheet: st.use.id, owner: st.use.owner, selectors: parent, declarations: own, ...(within.length === 0 ? {} : { condition: within }), ...(containers.length === 0 ? {} : { container: containers }), ...(layer === null ? {} : { layer }) }, ...inner);
      }
      st.order = sub.order;
      continue;
    }
    const where = authored({ source: base.source, start: base.start, end: base.start + (item.brace < 0 ? itemText : itemText.slice(0, item.brace - item.start)).trimEnd().length });
    if (item.brace < 0) {
      diagnostics.push(diagnostic('DRAGON_CSS_PARSE', { origin: where, message: `"${itemText.trim()}" in a rule block has no block, so Chrome drops it` }));
      continue;
    }
    const preludeText = itemText.slice(0, item.brace - item.start);
    if (parent === null) continue;
    if (parent.some((s) => s.pseudoElement !== null)) {
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_NESTED_RULE', { origin: where, message: `the nested rule "${preludeText.trim()}" in a rule for a pseudo-element is not supported (css-nesting-1: & cannot represent a pseudo-element, so Chrome matches nothing)` }));
      continue;
    }
    const selectorText = nestedSelectorText(preludeText, parentText);
    if (selectorText === null) {
      diagnostics.push(diagnostic('DRAGON_CSS_PARSE', { origin: where, message: `the nested rule "${preludeText.trim()}" has an empty selector, so Chrome drops it` }));
      continue;
    }
    // The selector list as & expands it; its nodes point at the nested prelude, which is what the author wrote.
    // A selector css-tree cannot read is invalid, and Chrome drops only that nested rule.
    let selectorError: string | null = null;
    let selectorNode: CssNode;
    try {
      selectorNode = parse(selectorText, { context: 'selectorList', positions: true, onParseError: (e) => (selectorError ??= e.message) } as Parameters<typeof parse>[1]);
    } catch (e) {
      selectorError = e instanceof Error ? e.message : String(e);
      selectorNode = { type: 'SelectorList', children: null } as unknown as CssNode;
    }
    if (selectorError !== null) {
      diagnostics.push(diagnostic('DRAGON_CSS_PARSE', { origin: where, message: `the nested rule "${preludeText.trim()}" has an invalid selector (${selectorError}), so Chrome drops it` }));
      continue;
    }
    if (selectorText.includes('\\')) canonicalizeEscapes(selectorNode);
    const at = { source: null, start: { offset: 0, line: 1, column: 1 }, end: { offset: preludeText.trimEnd().length, line: 1, column: 1 } };
    const relocate = (n: CssNode): void => {
      (n as { loc: unknown }).loc = at;
      for (const c of list(n, 'children')) relocate(c);
      for (const key of ['selector', 'value']) {
        const v = n[key] as CssNode | null | undefined;
        if (v !== null && v !== undefined && typeof v === 'object' && 'type' in v) relocate(v);
      }
    };
    relocate(selectorNode);
    const ruleNode = parseItem('rule');
    out.push(...styleRule(selectorNode, selectorText, ruleNode['block'] as CssNode, sub, diagnostics, enclosed, conditions, layer, containers));
    st.order = sub.order;
    // css-tree's errors inside a block that nests rules are its own misreading; that block was split again above.
    reportErrors();
  }
  return out;
}

/**
 * The properties a visited link takes from :visited rules (Chrome 145 css_properties.json5, the -internal-visited- longhands): every
 * other property comes from the link's unvisited style, so for them :link and :visited rules apply as to an unvisited link.
 */
const VISITED_COLORS: ReadonlySet<string> = new Set([
  'color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'border-block-start-color',
  'border-block-end-color', 'border-inline-start-color', 'border-inline-end-color', 'caret-color', 'column-rule-color', 'fill', 'outline-color',
  'stroke', 'text-decoration-color', 'text-emphasis-color', '-webkit-text-fill-color', '-webkit-text-stroke-color',
]);

/**
 * LINK-RT: Dragon styles every hyperlink as unvisited (selectors.ts LinkState). On the web a visited link would take its colours from
 * :visited rules instead of :link ones, which Dragon's per-element web output does not express, so a rule that tests :link or
 * :visited and sets one of those colours is refused on the web. Native apps keep no visit history, so it compiles there.
 */
function checkVisitedColors(prelude: CssNode, selectors: readonly Selector[], declarations: readonly Declaration[], base: Span, diagnostics: Diagnostic[]): void {
  if (!selectors.some(testsVisitState)) return;
  const colors = declarations.flatMap((d) => [...d.longhands.map((l) => l.property as string), ...(d.pending?.longhands ?? [])]).filter((p) => VISITED_COLORS.has(p));
  if (colors.length === 0) return;
  diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_SELECTOR', {
    origin: authored(spanOf(prelude, base)),
    target: 'web',
    message: `"${generate(prelude)}" tests whether a link was visited and sets ${[...new Set(colors)].join(', ')}: a visited link takes those colours from its :visited rules, and Dragon's web output styles every link as unvisited (LINK-RT)`,
    manual: 'Select links with :any-link, which matches visited and unvisited links alike, or move the colours to a rule without :link or :visited.',
  }));
}

/** css-syntax-3 §5.4: an empty declaration (a lone ";") and the <!-- --> tokens produce no rule or declaration in the CSSOM. */
const EMPTY_RAW = /^[\s;]*$/;

// Every node that is not a style rule at the top level, or not a declaration in a rule block, is diagnosed: css-nesting-1 nested
// rules, nested and top-level at-rules, and anything the parser kept as raw text. Nothing is dropped silently. A conditional
// at-rule (@media) at the top level is the one exception: its block's rules are parsed into accepted.
function refuseNode(node: CssNode, st: ParseState, at: Where, diagnostics: Diagnostic[], enclosed: EnclosedRules[], accepted: Rule[]): void {
  const { base, text } = st;
  const where = at.label;
  const span = spanOf(node, base);
  if (where === 'the stylesheet' && (node.type === 'CDO' || node.type === 'CDC')) return;
  // css-syntax-3 §4.3.2: the tokenizer consumes comments, so Chrome never sees one; css-tree keeps a `/*! */` comment as a node.
  if (node.type === 'Comment') return;
  if (node.type === 'Raw' && EMPTY_RAW.test(String(node['value']))) return;
  if (node.type === 'Atrule') {
    const context = {
      node, name: String(node['name']), where, span,
      prelude: preludeText(node, span, st),
      source: text.slice(span.start - base.start, span.end - base.start),
      atSheetStart: where === 'the stylesheet' && span.start === base.start,
    };
    // at-rules.ts decides each at-rule: an accepted @font-face goes to the fonts collector; a conditional one in a rule block is
    // css-nesting-1, and one without a block is invalid, so both are refused.
    const outcome = handleAtRule(context);
    if (outcome.kind === 'drop') return;
    if (outcome.kind === 'font-face') {
      st.fontFaces.push(outcome.context);
      return;
    }
    if (outcome.kind === 'keyframes') {
      st.keyframes.push({ context: outcome.context, base: st.base, text: st.text, use: st.use });
      return;
    }
    if (outcome.kind === 'property') {
      st.properties.push({ context: outcome.context, base: st.base, text: st.text });
      return;
    }
    const block = node['block'] as CssNode | null | undefined;
    let layerRefusal: Diagnostic | null = null;
    if (outcome.kind === 'layer' && at.selectors === 'top') {
      const key = (n: string): string => (at.layer === null ? n : `${at.layer}.${n}`);
      // An anonymous layer gets a key no author name can spell, unique in the document.
      const keys = outcome.block && outcome.names.length === 0 ? [key(`#anon${st.layers.length}`)] : outcome.names.map((n) => key(n.join('.')));
      const fresh = [...new Set(keys.flatMap((k) => k.split('.').map((_, i, parts) => parts.slice(0, i + 1).join('.'))))].filter((k) => !st.layers.includes(k));
      if (fresh.length > 0 && at.conditions.length > 0) {
        layerRefusal = diagnostic('DRAGON_UNSUPPORTED_AT_RULE', {
          origin: authored(span),
          message: `@${String(node['name'])} ${context.prelude} in ${where} first declares ${fresh.join(', ')} inside a condition, where Chrome counts it only while the condition holds; declare the layer order at the top level first`,
        });
      } else {
        st.layers.push(...fresh);
        if (block !== null && block !== undefined) parseTopLevel(list(block, 'children'), st, { label: `@${String(node['name'])}`, selectors: 'top', conditions: at.conditions, containers: at.containers ?? [], layer: keys[0] as string }, diagnostics, enclosed, accepted);
        return;
      }
    }
    // CASC: a true @supports keeps its rules as plain rules (under any enclosing @media); Chrome never applies a false one's.
    if (outcome.kind === 'supports' && at.selectors === 'top' && block !== null && block !== undefined) {
      if (outcome.holds || st.faults.supportsConditionIgnored) parseTopLevel(list(block, 'children'), st, { label: '@supports', selectors: 'top', conditions: at.conditions, containers: at.containers ?? [], layer: at.layer }, diagnostics, enclosed, accepted);
      return;
    }
    if (outcome.kind === 'conditional' && at.selectors === 'top' && block !== null && block !== undefined) {
      const inner = { label: `@${String(node['name'])}`, selectors: 'top' as const, conditions: [...at.conditions, outcome.condition], containers: at.containers ?? [], layer: at.layer };
      parseTopLevel(list(block, 'children'), st, inner, diagnostics, enclosed, accepted);
      return;
    }
    if (outcome.kind === 'container' && at.selectors === 'top' && block !== null && block !== undefined) {
      const inner = { label: '@container', selectors: 'top' as const, conditions: at.conditions, containers: [...(at.containers ?? []), outcome.condition], layer: at.layer };
      parseTopLevel(list(block, 'children'), st, inner, diagnostics, enclosed, accepted);
      return;
    }
    const refusal = outcome.kind === 'refuse' ? outcome.diagnostic : layerRefusal ?? refuseAtRule(context).diagnostic;
    // BROWSER-ONLY: a listed at-rule is refused on web as before and is a browser-only error on native (css/not-applicable.ts).
    const browserOnly = browserOnlyEntry(`@${asciiLower(String(node['name']))}`);
    if (browserOnly !== null) markBrowserOnly(refusal, browserOnly);
    diagnostics.push(refusal);
    if (block === null || block === undefined) return;
    // T005 rec 3: the enclosed rules are parsed with the block unwrapped, for analysis only.
    const inner: Diagnostic[] = [];
    const rules: Rule[] = [];
    const label = `@${String(node['name'])}`;
    if (at.selectors === 'top') {
      for (const c of list(block, 'children')) {
        if (c.type === 'Rule') {
          rules.push(...parseRule(c, st, inner, enclosed, at.conditions, at.layer));
        } else if (c.type !== 'Declaration') refuseNode(c, st, { label, selectors: 'top', conditions: at.conditions, layer: at.layer }, inner, enclosed, rules);
      }
    } else {
      const declarations: Declaration[] = [];
      for (const c of list(block, 'children')) {
        if (c.type !== 'Declaration') {
          refuseNode(c, st, { label, selectors: at.selectors, conditions: at.conditions, layer: at.layer }, inner, enclosed, []);
          continue;
        }
        const parsed = parseDeclaration(c, base, text, st.order++, inner);
        if (parsed !== null) declarations.push(parsed);
      }
      if (at.selectors !== null) rules.push({ sheet: st.use.id, owner: st.use.owner, selectors: at.selectors, declarations });
    }
    enclosed.push({ atRule: refusal, span, rules, diagnostics: inner });
    return;
  }
  if (node.type === 'Rule') {
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_NESTED_RULE', {
      origin: authored(span),
      message: `the nested rule "${text.slice(span.start - base.start, span.end - base.start).split('{')[0]?.trim()}" in ${where} is not supported (css-nesting-1)`,
    }));
    return;
  }
  diagnostics.push(diagnostic('DRAGON_CSS_PARSE', { origin: authored(span), message: `CSS ${node.type} in ${where} is not a declaration or style rule` }));
}

function parseDeclaration(d: CssNode, base: Span, sheetText: string, order: number, diagnostics: Diagnostic[]): Declaration | null {
  // css-syntax-3 §4.3.7: a property name is the identifier's value, so \63 olor is color and --\61 is --a.
  const written = decodeName(String(d['property']));
  // css-variables-1 §2: custom property names are case-sensitive.
  const name = written.startsWith('--') ? written : asciiLower(written);
  // A legacy alias is its property (aliases.ts); its diagnostics name the alias as written too.
  const property = resolveAlias(name);
  if (property === name) return parseResolved(d, property, base, sheetText, order, diagnostics);
  const valueSpan = spanOf(d['value'] as CssNode, base);
  const source = sheetText.slice(valueSpan.start - base.start, valueSpan.end - base.start);
  const rewritten = legacyAliasValue(name, d['value'] as CssNode, source, d['important'] !== false && d['important'] !== undefined);
  const legacy = 'refusal' in rewritten ? rewritten.refusal : legacyAliasRefusal(name, source);
  if (legacy !== null) {
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(valueSpan), message: `${name}: ${generate(d['value'] as CssNode)} is unsupported: ${legacy}`, manual: `Write ${property} instead of ${name}.` }));
    return null;
  }
  const from = diagnostics.length;
  const declaration = parseResolved({ ...d, value: rewritten } as CssNode, property, base, sheetText, order, diagnostics, aliasValueParser(name));
  for (let i = from; i < diagnostics.length; i++) {
    const x = diagnostics[i] as Diagnostic;
    diagnostics[i] = { ...x, message: `${x.message} (${name} is an alias of ${property})` };
  }
  if (declaration === null) return null;
  const longhands = declaration.longhands.map((l) => {
    const box = prefixedMaskBox(name, l.value);
    return box === null ? l : { ...l, value: box };
  });
  return { ...declaration, longhands, alias: name };
}

function parseResolved(d: CssNode, property: string, base: Span, sheetText: string, order: number, diagnostics: Diagnostic[], aliasParse?: AliasValueParser): Declaration | null {
  const span = spanOf(d, base);
  const valueNode = d['value'] as CssNode;
  const valueSpan = spanOf(valueNode, base);
  const text = generate(valueNode);
  const priority = d['important'];
  // css-syntax-3 §5.4.6: "!important" (ASCII case-insensitive) is the only priority; any other "!name" drops the declaration.
  if (priority !== false && priority !== true && asciiLower(decodeName(String(priority))) !== 'important') {
    diagnostics.push(diagnostic('DRAGON_CSS_INVALID_VALUE', {
      origin: authored(span),
      message: `"!${String(priority)}" on ${property} is not a valid priority; only !important is (css-syntax-3 §5.4.6)`,
      manual: 'Remove the priority or write !important.',
    }));
    return null;
  }
  const important = priority === false ? {} : { important: true as const };
  // css-env-1: env() is read before var() is substituted, so a var() inside env() is refused on the text as written.
  const envVar = envVarRefusal(sheetText.slice(valueSpan.start - base.start, valueSpan.end - base.start));
  if (envVar !== null) {
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(valueSpan), message: `${property}: ${text} is unsupported: ${envVar}`, manual: ENV_FIX }));
    return null;
  }
  if (property.startsWith('--')) return parseCustomDeclaration(property, valueNode, span, valueSpan, order, important, diagnostics);
  if (isAnimationProperty(property)) {
    const source = sheetText.slice(valueSpan.start - base.start, valueSpan.end - base.start);
    const animation = parseAnimationDeclaration(property, valueNode, { span, valueSpan, text, source, base }, diagnostics);
    return animation === null ? null : { property, text, span, valueSpan, longhands: [], order, ...important, animation };
  }
  if (property === 'all') return parseAll(valueNode, span, valueSpan, text, order, important, diagnostics);
  if (CHROME_DROPPED_PROPERTIES.has(property)) {
    // TXT2-i: Chrome does not know the property and drops the declaration, so Dragon drops it too (css/chrome-dropped.ts).
    diagnostics.push(diagnostic('DRAGON_PROPERTY_DROPPED', {
      origin: authored(span),
      message: `${property} is dropped: Chrome 145 does not know the property, so the declaration never applies`,
    }));
    return null;
  }
  if (!isLonghand(property) && !isShorthand(property)) {
    const refusal = diagnostic('DRAGON_UNSUPPORTED_PROPERTY', {
      origin: authored(span),
      message: `${property} is not supported in milestone 1`,
      edits: [{ span, replacement: '' }],
    });
    // NA-NATIVE: a listed property is refused on web only; native reports it as not applicable (css/not-applicable.ts).
    const entry = notApplicableEntry(property);
    if (entry !== null) markNotApplicable(refusal, entry);
    diagnostics.push(refusal);
    return null;
  }
  // css-variables-1 §3.1: a value holding var() is valid at parse time; it is parsed against the grammar after substitution.
  const source = sheetText.slice(valueSpan.start - base.start, valueSpan.end - base.start);
  // An escape may spell var( or url( (css-syntax-3 §4.3.7), so a value with one is split too.
  const mentionsVar = /var\(|\\/i.test(source);
  if (mentionsVar && nestingDepth(source) > MAX_NESTING) {
    diagnostics.push(tooDeep(property, valueSpan));
    return null;
  }
  const parts = mentionsVar ? parseVarParts(source) : null;
  if (mentionsVar && parts === null) {
    diagnostics.push(invalidVar(property, text, valueSpan));
    return null;
  }
  // css-color-5 §2: a colour function holding currentcolor resolves on each element, so it is substituted there as var() is.
  const currentColor = holdsCurrentColorFunction(valueNode);
  if ((parts !== null && hasVar(parts)) || currentColor) {
    const longhands: readonly Longhand[] = isLonghand(property) ? pairedLonghands(property) : shorthandHandler(property).longhands;
    // Substitution runs per longhand winner, so a refusing shorthand with no longhands (writing-mode) could never check its value.
    if (longhands.length === 0 && !isLonghand(property) && shorthandHandler(property).refuse !== undefined) {
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin: authored(valueSpan),
        message: `${property}: ${source.trim()} is unsupported: Dragon checks ${property} values it can read at parse time, and a var() value only exists after substitution`,
        manual: `Write the ${property} value without var().`,
      }));
      return null;
    }
    const sides = directionSides(property);
    // The source text, since serializing the parsed value would add white space between adjacent var() references.
    const pendingParts = parts ?? parseVarParts(source) ?? [{ kind: 'text' as const, text: source }];
    return { property, text: source.trim(), span, valueSpan, longhands: [], order, ...important, pending: { parts: pendingParts, longhands, ...(sides === null ? {} : { sides }), ...(currentColor ? { currentColor: true as const } : {}) } };
  }
  const tokens = list(valueNode, 'children').filter((n) => n.type !== 'WhiteSpace');
  // A var() value is parsed after substitution as the property, as Chrome does; an alias Chrome parses differently parses its own way here.
  const parsed = aliasParse?.(tokens) ?? parseValue(property, valueNode, tokens, base, sheetText);
  switch (parsed.kind) {
    case 'invalid':
      diagnostics.push(diagnostic('DRAGON_CSS_INVALID_VALUE', {
        origin: authored(valueSpan),
        message: parsed.reason === undefined ? `"${text}" is not a valid value for ${property} (@webref/css grammar)` : `"${text}" is not a valid value for ${property}: ${parsed.reason}`,
        manual: `Use a value that matches the ${property} grammar.`,
      }));
      return null;
    case 'token':
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(spanOf(parsed.token, base)), message: `${property}: ${generate(parsed.token)} is unsupported: ${parsed.reason}`, manual: COLOR_FIX }));
      return null;
    case 'refused':
      diagnostics.push(parsed.diagnostic);
      return null;
    case 'multi':
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(valueSpan), message: `multi-token value "${text}" for ${property} is not supported in milestone 1`, manual: 'Use a single value.' }));
      return null;
    case 'ok':
      return { property, text, span, valueSpan, longhands: parsed.longhands, order, ...important };
  }
}

/**
 * css-cascade-5 §3.2: all takes only a CSS-wide keyword and sets it on every property but direction, unicode-bidi and the custom
 * properties (css_properties.json5 affected_by_all at tag 145.0.7632.6), so here on every Dragon longhand but direction, and on
 * the transition and animation lists. A var() value is refused: Dragon reads the keyword at parse time.
 */
function parseAll(valueNode: CssNode, span: Span, valueSpan: Span, text: string, order: number, important: { important?: true }, diagnostics: Diagnostic[]): Declaration | null {
  const tokens = list(valueNode, 'children').filter((n) => n.type !== 'WhiteSpace');
  const only = tokens[0];
  const keyword = tokens.length === 1 && only?.type === 'Identifier' ? asciiLower(decodeName(String(only['name']))) : null;
  if (keyword === null || !CSS_WIDE.has(keyword)) {
    if (tokens.some((t) => t.type === 'Function' && asciiLower(String(t['name'])) === 'var')) {
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(valueSpan), message: `all: ${text} is unsupported: Dragon reads the CSS-wide keyword of all at parse time, and a var() value only exists after substitution`, manual: 'Write all: initial, inherit, unset, revert or revert-layer without var().' }));
      return null;
    }
    diagnostics.push(diagnostic('DRAGON_CSS_INVALID_VALUE', { origin: authored(valueSpan), message: `"${text}" is not a valid value for all: it takes only initial, inherit, unset, revert or revert-layer (css-cascade-5 §3.2)`, manual: 'Write all: initial, inherit, unset, revert or revert-layer.' }));
    return null;
  }
  const value: CssValue = { kind: 'keyword', value: keyword };
  // Chrome's all skips direction, unicode-bidi and -webkit-user-modify (Chrome 145, landing review of #480).
  const longhands = LONGHANDS.filter((p) => p !== 'direction' && p !== 'unicode-bidi' && p !== '-webkit-user-modify').map((p) => ({ property: p, value, explicit: true }));
  const animation: AnimationDeclValue = { longhands: new Map((Object.keys(ANIM_INITIAL) as AnimLonghand[]).map((p): [AnimLonghand, AnimList] => [p, { kind: 'wide', keyword }])) };
  return { property: 'all', text, span, valueSpan, longhands, order, ...important, animation };
}

/**
 * CASC: how Chrome treats one declaration in a @supports condition, decided by parsing it as in a style rule. valid: kept;
 * invalid: dropped (DRAGON_CSS_INVALID_VALUE only); refused: Dragon cannot tell (it refuses the property or the value).
 */
export function declarationSupport(declarationText: string): 'valid' | 'invalid' | { readonly refused: string } {
  const text = `x{${declarationText}}`;
  const errors: string[] = [];
  const ast = parse(text, { positions: true, parseValue: true, onParseError: (e) => errors.push(e.message) });
  if (text.includes('\\')) canonicalizeEscapes(ast);
  const rule = list(ast, 'children')[0];
  const children = rule === undefined || rule.type !== 'Rule' ? [] : list(rule['block'] as CssNode, 'children');
  const only = children[0];
  if (errors.length > 0 || children.length !== 1 || only === undefined || only.type !== 'Declaration') return { refused: 'it is not one declaration' };
  const diagnostics: Diagnostic[] = [];
  const parsed = parseDeclaration(only, { source: { uri: '@supports', revision: '', hash: '' }, start: 0, end: text.length }, text, 0, diagnostics);
  if (parsed !== null && diagnostics.length === 0) {
    // css-variables-1 §2, §3.1: Chrome keeps any custom property value and any value holding var() at parse time.
    if (parsed.custom !== undefined || parsed.pending !== undefined) return 'valid';
    // The grammar lists values Chrome 145 has not shipped (text-align: match-parent), so a kept value is trusted only when each
    // longhand it sets is a value a web profile row proves against Chrome.
    const unproven = parsed.longhands.find((lh) => provenContexts(webProfile, featureOf(lh.property, lh.value)).length === 0);
    if (parsed.animation === undefined && parsed.longhands.length > 0 && unproven === undefined) return 'valid';
    const what = unproven === undefined ? `${parsed.property}: ${parsed.text}` : featureOf(unproven.property, unproven.value);
    return { refused: `${what} is not a value Dragon has proven Chrome 145 keeps` };
  }
  // A property Chrome 145 does not know (css/chrome-dropped.ts, each pinned against Chrome): CSS.supports is false.
  if (parsed === null && diagnostics.length > 0 && diagnostics.every((d) => d.code === 'DRAGON_PROPERTY_DROPPED')) return 'invalid';
  if (parsed === null && diagnostics.length > 0 && diagnostics.every((d) => d.code === 'DRAGON_CSS_INVALID_VALUE')) {
    // The grammar is not Chrome's parser: Chrome keeps legacy keywords it lacks (overflow: overlay, position: -webkit-sticky), so
    // a dropped value is trusted only when every identifier in it is a keyword the property's grammar lists.
    const property = asciiLower(decodeName(String(only['property'])));
    const keywords = grammarKeywords(property);
    if (keywords === null) return { refused: `the CSS grammar Dragon checks for ${property} names a type it does not define` };
    const unlisted = identifiersOf(only['value'] as CssNode).find((id) => /^-[a-z]+-/.test(id) || !keywords.has(id));
    return unlisted === undefined ? 'invalid' : { refused: `Chrome may keep "${unlisted}" for ${property}, a keyword the CSS grammar Dragon checks does not list` };
  }
  const first = diagnostics[0];
  return { refused: first === undefined ? 'Dragon does not decide it' : first.message };
}

/** Every identifier in a value, ASCII lower case; function names are not identifiers. */
function identifiersOf(node: CssNode): string[] {
  const out: string[] = [];
  const walk = (n: CssNode): void => {
    if (n.type === 'Identifier') out.push(asciiLower(decodeName(String(n['name']))));
    for (const c of list(n, 'children')) walk(c);
  };
  walk(node);
  return out;
}

const KEYWORDS = new Map<string, ReadonlySet<string> | null>();

/** The keywords a property's webref grammar lists, through every type and property it references; null when a reference is undefined. */
export function grammarKeywords(property: string): ReadonlySet<string> | null {
  const known = KEYWORDS.get(property);
  if (known !== undefined) return known;
  const lexer = webrefLexer() as unknown as { getProperty(n: string): { syntax: unknown } | null; getType(n: string): { syntax: unknown } | null };
  const out = new Set<string>();
  const seen = new Set<string>();
  const walk = (node: unknown): void => {
    if (node === null || typeof node !== 'object') return;
    const n = node as { type?: string; name?: string; term?: unknown; terms?: unknown[]; children?: unknown[] };
    if (n.type === 'Keyword' && typeof n.name === 'string') out.add(asciiLower(n.name));
    if ((n.type === 'Type' || n.type === 'Property') && typeof n.name === 'string' && !seen.has(`${n.type}:${n.name}`)) {
      seen.add(`${n.type}:${n.name}`);
      const ref = n.type === 'Type' ? lexer.getType(n.name) : lexer.getProperty(n.name);
      if (ref !== null && ref !== undefined) walk(ref.syntax);
    }
    walk(n.term);
    for (const t of n.terms ?? []) walk(t);
    for (const c of n.children ?? []) walk(c);
  };
  let result: ReadonlySet<string> | null = out;
  try {
    walk(lexer.getProperty(property)?.syntax);
  } catch {
    // css-tree throws "Bad syntax reference" for a type the grammar names but does not define (<size-keyword>).
    result = null;
  }
  KEYWORDS.set(property, result);
  return result;
}

/** css-logical-1 §3: the physical longhands a flow-relative property sets in each direction, or null when it maps the same in both. */
function directionSides(property: string): { ltr: Longhand[]; rtl: Longhand[] } | null {
  const mapped = expandWide(property, { kind: 'keyword', value: 'unset' });
  if (!mapped.some((lh) => lh.direction !== undefined)) return null;
  const side = (dir: 'ltr' | 'rtl'): Longhand[] => [...new Set(mapped.filter((lh) => lh.direction === undefined || lh.direction === dir).map((lh) => lh.property))];
  return { ltr: side('ltr'), rtl: side('rtl') };
}

/** A malformed var(). */
const invalidVar = (property: string, text: string, valueSpan: Span): Diagnostic => diagnostic('DRAGON_CSS_INVALID_VALUE', {
  origin: authored(valueSpan),
  message: `"${text}" is not a valid value for ${property}: it holds a malformed var() (css-variables-1 §3: var( <custom-property-name> [, <fallback>]? )), an unmatched ")", "]" or "}", or a bad url()`,
  manual: 'Write var(--name) or var(--name, fallback), and balance every bracket.',
});

const tooDeep = (property: string, valueSpan: Span): Diagnostic => diagnostic('DRAGON_UNSUPPORTED_VALUE', {
  origin: authored(valueSpan),
  message: `the value of ${property} nests brackets more than ${MAX_NESTING} deep, which is not supported`,
  manual: 'Nest var() fallbacks and brackets less deeply.',
});

/** css-variables-1 §2: a custom property takes any value; a lone CSS-wide keyword is that keyword, not a token sequence. */
function parseCustomDeclaration(name: string, valueNode: CssNode, span: Span, valueSpan: Span, order: number, important: { important?: true }, diagnostics: Diagnostic[]): Declaration | null {
  // css-variables-1 §2: "--" alone is reserved, so it is not a custom property name.
  if (name === '--') {
    diagnostics.push(diagnostic('DRAGON_CSS_INVALID_VALUE', { origin: authored(span), message: 'the property name "--" is reserved and is not a custom property (css-variables-1 §2)', manual: 'Give the custom property a name after "--".' }));
    return null;
  }
  const written = String(valueNode.type === 'Raw' ? valueNode['value'] : generate(valueNode));
  // css-syntax-3 §5.4.6: leading and trailing white space tokens are not part of the value.
  const text = trimValue(written);
  // Comments are not tokens, so "inherit /**/" is still the keyword.
  const bare = asciiLower(decodeName(text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^[ \t\n\r\f]+|[ \t\n\r\f]+$/g, '')));
  const wide = CSS_WIDE.has(bare) ? bare : null;
  if (nestingDepth(text) > MAX_NESTING) {
    diagnostics.push(tooDeep(name, valueSpan));
    return null;
  }
  // A newline ending a string is trimmed from the text but still makes it a bad string, so validity is judged on what was written.
  const parts = wide === null && parseVarParts(written) !== null ? parseVarParts(text) : wide === null ? null : [];
  if (parts === null) {
    diagnostics.push(invalidVar(name, text, valueSpan));
    return null;
  }
  return { property: name, text, span, valueSpan, longhands: [], order, ...important, custom: { name, wide, parts } };
}

/** The grammar match of a value; css-tree throws "Bad syntax reference" for a type the grammar names but does not define. */
function grammarMatch(property: string, value: CssNode | string): ReturnType<ReturnType<typeof webrefLexer>['matchProperty']> | 'undefined-reference' {
  try {
    return webrefLexer().matchProperty(property, value);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Bad syntax reference')) return 'undefined-reference';
    throw e;
  }
}

/** How a value parses for a longhand or shorthand; the parse driver and var() substitution report the failures differently. */
export type ParsedValue =
  | { readonly kind: 'ok'; readonly longhands: readonly LonghandValue[] }
  /** reason: why a grammar-valid value is invalid (a rule Chrome's parser applies beyond the grammar); absent for a grammar mismatch. */
  | { readonly kind: 'invalid'; readonly reason?: string }
  | { readonly kind: 'token'; readonly token: CssNode; readonly reason: string }
  | { readonly kind: 'refused'; readonly diagnostic: Diagnostic }
  | { readonly kind: 'multi' };

/** The reason Chrome drops a top-level math function of the value, from its source text in sheetText; null when none is rejected. */
function invalidMath(property: string, tokens: readonly CssNode[], base: Span, sheetText: string): string | null {
  for (const t of tokens) {
    if (t.type !== 'Function' || !BLINK_MATH_FUNCTIONS.has(asciiLower(String(t['name'])))) continue;
    const span = spanOf(t, base);
    const text = sheetText.slice(span.start - base.start, span.end - base.start);
    const reason = mathInvalidity(text, mathGrammarFor(property));
    if (reason !== null) return `${text.trim()}: ${reason}, so Chrome drops the declaration`;
  }
  return null;
}

/** Grammar validation, token conversion and shorthand expansion of one value; base locates a shorthand refusal in sheetText. */
export function parseValue(property: Longhand | Shorthand, valueNode: CssNode, tokens: readonly CssNode[], base: Span, sheetText: string): ParsedValue {
  const wide = tokens.length === 1 && tokens[0]?.type === 'Identifier' && CSS_WIDE.has(asciiLower(String(tokens[0]['name'])));
  // css-env-1: env() is checked before the grammar, which is matched with each inset substituted (css/env.ts).
  const env = wide ? null : firstEnv(tokens);
  if (env !== null) {
    const special = property === 'aspect-ratio' || isPositionProperty(property) || GRID_VALUE_PROPERTIES.has(property) || TRANSFORM_VALUE_PROPERTIES.has(property) || PAINT_VALUE_PARSERS.has(property);
    const bad = special ? { node: env, reason: `env() in ${property} is not supported` } : checkEnvCalls(tokens);
    if (bad !== null) {
      return { kind: 'refused', diagnostic: diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(spanOf(bad.node, base)), message: `${property}: ${generate(bad.node)} is unsupported: ${bad.reason}`, manual: ENV_FIX }) };
    }
  }
  if (!wide) {
    const match = grammarMatch(property, env === null ? (relativeColorGrammarText(valueNode) ?? valueNode) : grammarText(tokens));
    if (match === 'undefined-reference') {
      return { kind: 'refused', diagnostic: diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(spanOf(valueNode, base)), message: `${property}: ${generate(valueNode)} is unsupported: the CSS grammar Dragon checks names a type it does not define for it, so Dragon cannot tell whether Chrome keeps it`, manual: `Use a value that matches the ${property} grammar without it.` }) };
    }
    if (match.error !== null) return { kind: 'invalid' };
    // css-tree types a math function loosely; Chrome drops one its math parser rejects (css/math.ts mathInvalidity).
    const mathInvalid = GRID_VALUE_PROPERTIES.has(property) ? null : invalidMath(property, tokens, base, sheetText);
    if (mathInvalid !== null) return { kind: 'invalid', reason: mathInvalid };
  }
  // css-sizing-4 §5.1: aspect-ratio is one value of up to four tokens (values.ts ratioValue).
  if (!wide && property === 'aspect-ratio') {
    const ratio = ratioValue(tokens);
    if (ratio === 'invalid') return { kind: 'invalid' };
    if ('token' in ratio) {
      return { kind: 'refused', diagnostic: diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(spanOf(ratio.token, base)), message: `${property}: ${generate(ratio.token)} is unsupported: ${ratio.reason}`, manual: 'Write the ratio as two numbers, for example 16 / 9.' }) };
    }
    return { kind: 'ok', longhands: [{ property, value: ratio, explicit: true }] };
  }
  // css-content-3 §2 and css-lists-3 §3: content, list-style-type and list-style-image (properties/lists.ts).
  if (!wide && LISTS_VALUE_PROPERTIES.has(property)) return parseListsValue(property as Longhand, tokens, base);
  // Chrome 145's legacy display keywords (display-legacy.ts).
  const legacy = !wide && property === 'display' ? legacyDisplay(tokens, base) : null;
  if (legacy !== null) return legacy.kind === 'refused' ? legacy : { kind: 'ok', longhands: [{ property: 'display', value: legacy.value, explicit: true }] };
  // css-align-3 place-*: each part parses as its own longhand (place.ts).
  if (!wide && isPlaceShorthand(property)) return parsePlaceValue(property, tokens, base);
  // css-grid-2 and justify-*: multi-token values, with the checks Chrome makes beyond the grammar (grid-values.ts).
  if (!wide && GRID_VALUE_PROPERTIES.has(property)) return parseGridValue(property, tokens, base);
  // css-images-3 §5.6 and css-transforms-2 §5: object-position and perspective-origin are one <position> of up to four tokens (values.ts positionValue).
  if (!wide && isPositionProperty(property)) {
    const position = positionValue(tokens, property);
    if (position === 'invalid') return { kind: 'invalid' };
    if ('token' in position) {
      return { kind: 'refused', diagnostic: diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(spanOf(position.token, base)), message: `${property}: ${generate(position.token)} is unsupported: ${position.reason}`, manual: `Write ${property} with keywords, px or percentages, measured from the left and top edges.` }) };
    }
    return { kind: 'ok', longhands: [{ property, value: position, explicit: true }] };
  }
  // css-transforms-1 (PNT2): multi-token transform, transform-origin and will-change values (properties/transform.ts).
  if (!wide && TRANSFORM_VALUE_PROPERTIES.has(property)) return parseTransformValue(property, tokens, base);
  // css-backgrounds-3 §2.2: a background layer longhand holds one comma-separated item per layer (BG2).
  if (!wide && isBackgroundLayerLonghand(property)) return layerLonghandValue(property, tokens, base, sheetText);
  // Paint families (PNT1): multi-token paint values, with the checks Chrome makes beyond the grammar (css/paint-parsers.ts), opacity
  // and z-index among them (properties/effects.ts: Chrome's clamps and whole-number calculations).
  const paint = wide ? undefined : PAINT_VALUE_PARSERS.get(property);
  if (paint !== undefined) return paint(tokens, base);
  // css-align-3 §4.2 <baseline-position> and css-fonts-4 §2.3 oblique <angle>: one value in two tokens.
  const pair = !wide && PAIR_VALUE_PROPERTIES.has(property) ? pairValue(property, tokens) : null;
  if (pair !== null && 'invalid' in pair) return { kind: 'invalid', reason: pair.invalid };
  if (pair !== null && 'refused' in pair) return { kind: 'refused', diagnostic: diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(spanOf(tokens[tokens.length - 1] as CssNode, base)), message: `${property}: ${pair.refused}`, manual: 'Write the angle in deg, between -90deg and 90deg.' }) };
  // Chrome 145 parses align-content's baseline with ConsumeFirstBaseline (css_parsing_utils.cc), which takes first but not last.
  if (property === 'align-content' && pair !== null && 'kind' in pair && pair.kind === 'keyword' && pair.value === 'last baseline') {
    return { kind: 'invalid', reason: 'Chrome takes only baseline or first baseline here (css_parsing_utils.cc ConsumeFirstBaseline)' };
  }
  const values: CssValue[] = pair === null ? [] : [pair];
  const declared: readonly string[] = isLonghand(property) ? [property] : shorthandHandler(property).longhands;
  for (const t of pair === null ? tokens : []) {
    const unitRefused = t.type === 'Dimension' ? unitRefusalIn(normalizeUnit(String(t['unit'])), declared) : t.type === 'Function' ? mathFunctionRefusal(String(t['name'])) : null;
    if (unitRefused !== null) {
      return { kind: 'refused', diagnostic: diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(spanOf(t, base)), message: `${property}: ${generate(t)} is unsupported: ${unitRefused.reason}`, manual: unitRefused.fix }) };
    }
    const v = wide ? toValue(t, property) : tokenValue(t, property);
    if (typeof v === 'string') return { kind: 'token', token: t, reason: v };
    values.push(wide ? v : unprefixedSizeKeyword(property, v));
  }
  // A shorthand may refuse a grammar-valid value it cannot express (white-space-trim, shorthands/text.ts).
  const refusal = isShorthand(property) && !wide ? (shorthandHandler(property).refuse?.(tokens, base, sheetText) ?? null) : null;
  if (refusal !== null) return { kind: 'refused', diagnostic: refusal };
  const longhands = wide
    ? expandWide(property, values[0] as CssValue)
    : isLonghand(property)
      ? [{ property, value: property === 'font-family' ? familyValue(tokens) : (values[0] as CssValue), explicit: true }]
      : shorthandHandler(property).expand(values, tokens);
  if (isLonghand(property) && !wide && values.length !== 1 && property !== 'font-family') return { kind: 'multi' };
  return { kind: 'ok', longhands };
}

/**
 * A place-* value as Chrome 145 parses it: the words split into the align and justify parts (place.ts splitPlace), each parsed as
 * its longhand, so the longhand's own grammar, Chrome checks and refusals apply. A part's refusal points at the part's words.
 */
function parsePlaceValue(property: PlaceShorthand, tokens: readonly CssNode[], base: Span): ParsedValue {
  if (!tokens.every((t) => t.type === 'Identifier')) return { kind: 'invalid' };
  const split = splitPlace(property, tokens.map((t) => asciiLower(decodeName(String(t['name'])))));
  if (split === null) return { kind: 'invalid' };
  const [alignProperty, justifyProperty] = PLACE_SHORTHANDS[property];
  const span = (from: number, to: number): Span => ({ ...spanOf(tokens[from] as CssNode, base), end: spanOf(tokens[to - 1] as CssNode, base).end });
  const alignSpan = span(0, split.align.length);
  const justifySpan = tokens.length === split.align.length ? alignSpan : span(split.align.length, tokens.length);
  const longhands: LonghandValue[] = [];
  for (const [longhand, words, at] of [[alignProperty, split.align, alignSpan], [justifyProperty, split.justify, justifySpan]] as const) {
    const text = words.join(' ');
    const parsed = parseSubstitutedValue(longhand, text, at);
    if (parsed.kind === 'invalid') return parsed;
    if (parsed.kind !== 'ok') {
      const reason = parsed.kind === 'refused' ? parsed.diagnostic.message : parsed.kind === 'token' ? parsed.reason : `${longhand} takes one keyword here`;
      return { kind: 'refused', diagnostic: diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(at), message: `${property}: its ${longhand} part "${text}" is unsupported: ${reason}`, manual: `Write a ${longhand} value Dragon supports, or set ${alignProperty} and ${justifyProperty} separately.` }) };
    }
    longhands.push(...parsed.longhands);
  }
  return { kind: 'ok', longhands };
}

/**
 * css-variables-1 §3.1: parses a value after var() substitution. A parse error or a grammar mismatch is 'invalid' (invalid at
 * computed-value time); the other failures are values the grammar accepts and Dragon cannot express.
 */
export function parseSubstitutedValue(property: Longhand | Shorthand, text: string, base: Span): ParsedValue {
  // Substitution can nest brackets past MAX_NESTING, which the css-tree parser would recurse through.
  if (nestingDepth(text) > MAX_NESTING) return { kind: 'refused', diagnostic: tooDeep(property, base) };
  let failed = false;
  let node: CssNode;
  try {
    node = parse(text, { context: 'value', positions: true, onParseError: () => { failed = true; } });
  } catch {
    // css-tree throws on some token runs Chrome only fails to match (an ident before a "%" delim: "NaN%").
    return { kind: 'invalid' };
  }
  if (failed) return { kind: 'invalid' };
  if (text.includes('\\')) canonicalizeEscapes(node);
  const tokens = list(node, 'children').filter((n) => n.type !== 'WhiteSpace');
  if (tokens.length === 0) return { kind: 'invalid' };
  return parseValue(property, node, tokens, base, text);
}

/** A CSS-wide keyword sets the longhand itself (and its overscroll logical pair), or every longhand of the shorthand. */
function expandWide(property: string, value: CssValue): LonghandValue[] {
  const wide = isShorthand(property) ? shorthandHandler(property).expandWide : undefined;
  if (wide !== undefined) return wide(value);
  const targets: readonly Longhand[] = isLonghand(property) ? pairedLonghands(property) : shorthandHandler(property as Shorthand).longhands;
  return targets.map((p) => ({ property: p, value, explicit: true }));
}
