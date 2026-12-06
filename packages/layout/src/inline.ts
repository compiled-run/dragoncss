// Inline formatting (CSS2 §9.4.2, §10.8; css-text-3 §4.1.2, §5, §7.1) of a block container whose children are inline-level: Ahem
// text leaves, inline boxes and line breaks. The content is flattened into items (characters, open and close tags, <br>), broken
// at UAX #14 opportunities as Blink's break iterator applies them (linebreak.ts) and at every <br>, fitted with Blink's fit test
// (linefit.ts), and each line box is sized from the strut and every inline box on it, aligned at their baselines (CSS2 §10.8.1).
// Rounding follows Blink 145 as INL-P measured it (docs/research/inline-spike/blink-notes.md §4, §5).
import type { CalcExpr, FontSpec, InlineBox, InlineChild, LayoutBox, LayoutNode, LineBreak, LineHeightValue, LineStrut, MarginValue, MulticolStyle, NormalValue, NumberValue, PaddingValue, Px, ReplacedLeaf, TextFont, TextLeaf, WhiteSpaceCollapse } from './input.ts';
import type { LU } from './units.ts';
import { add, clampNegativeToZero, divInt, floatToInlineRaw, floorToWholePx, fromFloatRound, fromPxCeil, fromRaw, inlineDivInt, inlineToFloat, lineHeightFromNumber, max, min, platformFontSize, sub, toFloat, toPx, ZERO } from './units.ts';
import type { WrapCandidate } from './text-wrap.ts';
import { linePenaltyOf, scoreBreakPoints } from './text-wrap.ts';
import type { Frag, Placed, Point } from './box.ts';
import { hasPercent, resolveBorder, resolveLength } from './box.ts';
import type { Ctx, PlacedLinesMemo } from './block.ts';
import { directionOf, memoAnswers, notedSince, noteAgain } from './block.ts';
import type { LineBreakFaults } from './linebreak.ts';
import { asciiPairBreaks } from './linebreak.ts';
import type { FontMetrics } from './text.ts';
import { AHEM_FACE_ID, AHEM_FONT_DATA, coveredIndex, NORMAL_NUMERIC, sameNumeric } from './text.ts';
import { scriptCode, scriptExtensions, USCRIPT_COMMON, USCRIPT_INHERITED, USCRIPT_LATIN } from './script-data.ts';
import type { AnywhereBreak, BreakItem, BreakResult, BrokenLine, LineView, ShapeItem } from './shaping.ts';
import { breakItemLines, breakMayShape, justifiedViewWidth, shapeEveryUnsafeEdge, subView } from './shaping.ts';
import type { FitFaults } from './linefit.ts';
import { fitsAvailable, isHangingSpace } from './linefit.ts';
import { unsupported } from './unsupported.ts';
import type { AtomicLayout, AtomicNode } from './inline-box.ts';
import { atomicContribution, isAtomicInline, layoutAtomic } from './inline-box.ts';
import type { TruncSource } from './truncate.ts';
import { truncateLine } from './truncate.ts';
import { graphemeBreaks } from './grapheme.ts';
import { balanceColumns, columnGeometry, columnOffsets } from './multicol.ts';

const SPACE = 0x20;
const ZWSP = 0x200b;
const HYPHEN_MINUS = 0x2d;
const SOLIDUS = 0x2f;
/** U+FFFC OBJECT REPLACEMENT CHARACTER: an atomic inline's item in the break text (Blink inline_items_builder.cc:1245-1251). */
const OBJECT = 0xfffc;

const TAB = 0x09;
const LINE_FEED = 0x0a;
const NO_BREAK_SPACE = 0xa0;
const SOFT_HYPHEN = 0xad;


/**
 * One item of the formatting context in tree order: a code point of a leaf, the open or close tag of an inline box, a <br>, a
 * preserved U+000A of a leaf (nl, a forced break, css-text-3 §4.1.1), or an atomic inline (U+FFFC; atom is its index). box is the
 * innermost inline box holding the item (-1 for the root), or for a tag the box it opens or closes.
 */
type Item = { readonly kind: 'char' | 'open' | 'close' | 'br' | 'nl' | 'atomic'; readonly leaf: number; readonly at: number; readonly ch: string; readonly cp: number; readonly box: number; readonly br: number; readonly atom: number };

/** The ascent and descent a box or the strut adds around the baseline with its half-leadings (CSS2 §10.8.1), and its font's A and D. */
export type BoxMetrics = { readonly above: LU; readonly below: LU; readonly ascent: LU; readonly descent: LU };

/** A place a line may start: an item index, and whether the line before it ends there by force (after a <br>). */
type Boundary = { readonly at: number; readonly forced: boolean };

export type Ifc = {
  readonly leaves: readonly TextLeaf[];
  readonly boxes: readonly InlineBox[];
  /** The index of each box's parent box, or -1 for the root. */
  readonly boxParent: readonly number[];
  readonly brs: readonly LineBreak[];
  /** The atomic inlines (inline-block, inline-flex and inline-grid boxes, and inline-level replaced leaves), in tree order. */
  readonly atomics: readonly AtomicNode[];
  readonly items: readonly Item[];
  readonly boundaries: readonly Boundary[];
  readonly strut: BoxMetrics;
  readonly boxMetrics: readonly BoxMetrics[];
  /** Each box's first and last item index holding its visible content or a <br>, or -1 when it holds none. */
  readonly firstContent: readonly number[];
  readonly lastContent: readonly number[];
  readonly openAt: readonly number[];
  readonly closeAt: readonly number[];
  /** Whether a leaf names a face other than Ahem: real-font lines come from LineBreaker (shaping.ts breakItemLines). */
  readonly shaped: boolean;
  /** For real-font text: the char items a line may start at (soft wrap opportunities), ascending. */
  readonly opportunityItems: readonly number[];
  /**
   * For real-font text: the char items after a hyphen-minus that a line may start at unless the line starts at that hyphen
   * (hyphenLeads), ascending. opportunityItems holds those that are opportunities when every opportunity starts a line.
   */
  readonly leadItems: readonly number[];
  /** The white-space-collapse of every leaf (one per context) and whether its lines wrap (text-wrap-mode). */
  readonly mode: WhiteSpaceCollapse;
  readonly wrap: boolean;
  /**
   * pre-wrap: the char items after the preserved spaces that start a paragraph, where Blink inserts a break opportunity and starts a
   * text item of its own (InlineItemsBuilder::InsertBreakOpportunityAfterLeadingPreservedSpaces), ascending.
   */
  readonly fragmentStarts: readonly number[];
  /**
   * TXT2-a (css-text-3 §5.5, Blink LineBreaker::SetCurrentStyleForce): anywhere is break_anywhere_if_overflow_ in content mode
   * (overflow-wrap anywhere or break-word, word-break: break-word); minAnywhere is break-character in min-content mode (overflow-wrap:
   * anywhere, word-break: break-word). graphemes are the break-character boundaries (UAX #29 grapheme cluster starts), graphemeItems
   * the char items they start at.
   */
  readonly anywhere: boolean;
  readonly minAnywhere: boolean;
  readonly graphemes: readonly Boundary[];
  readonly graphemeItems: readonly number[];
};

/**
 * One text result of a real-font line: the char items [from, to) of one leaf, its inline size, and its inline size without a
 * trailing space that hangs at the line end (visibleTo is where that space starts, else to).
 */
type ShapedPiece = {
  readonly from: number;
  readonly to: number;
  readonly visibleTo: number;
  readonly width: LU;
  readonly visibleWidth: LU;
  /** TXT2-c: pre-wrap's hanging spaces, a text result of their own. */
  readonly hangs: boolean;
  /** The text result's shaped item and view, and the item offset of char item from (justification reshapes the view's runs). */
  readonly item: ShapeItem;
  readonly view: LineView | null;
  readonly offset: number;
};

/**
 * A line: items [start, end); the characters before visibleEnd show, and the ones after it (spaces) hang. A real-font line also
 * carries its text results (pieces), whose inline sizes the line's widths sum; an Ahem line has none and is measured by width.
 */
type Line = {
  readonly start: number;
  readonly end: number;
  readonly visibleEnd: number;
  readonly pieces: readonly ShapedPiece[];
  readonly forced: boolean;
  /** Set on a line text-align: justify expands (justifyLine), else null. */
  readonly justified: Justified | null;
};

/** A justified line's text runs: char items [from, to) of one leaf and the run's inline size after expansion. */
type JustifiedRun = { readonly from: number; readonly to: number; readonly width: LU };

/** A justified line: its runs in order, and per char item of [line start, visible end) the 16.16 expansion added after it. */
type Justified = { readonly runs: readonly JustifiedRun[]; readonly expansions: readonly number[] };

/**
 * What one leaf shows on one line. Code points [start, visibleEnd) of the leaf show; [start, end) adds the leaf's own spaces that
 * hang at the line end. x is the line-left offset from the content-box left after text-align and width the advance, top the top
 * of the leaf's content area (its baseline minus its ascent) from the content-box top, ascent and descent the leaf font's.
 * text-overflow (truncate.ts): code points [start, paintEnd) are painted (visibleEnd unless the line is truncated); a truncated
 * piece also has a fragment of inline size truncatedWidth at x, beside its hidden full one.
 */
export type LinePiece = {
  readonly leaf: number;
  readonly start: number;
  readonly visibleEnd: number;
  readonly end: number;
  readonly x: LU;
  readonly width: LU;
  readonly top: LU;
  readonly ascent: LU;
  readonly descent: LU;
  /**
   * On a justified line (css-text-3 §7.3), per code point of [start, visibleEnd), the px its glyphs move right by the expansion of
   * the spaces before it in the piece; empty on any other line.
   */
  readonly shifts: readonly number[];
  readonly paintEnd: number;
  readonly truncated: boolean;
  readonly truncatedWidth: LU;
};

/**
 * The ellipsis of a truncated line (line_truncator.cc PlaceEllipsisNextTo): its text in the line's font, painted in the block's
 * colour, at x (from the content-box left) after the piece of leaf; top is its content-area top from the content-box top.
 */
export type LineEllipsis = {
  readonly leaf: number;
  readonly text: string;
  readonly font: TextFont;
  readonly x: LU;
  readonly width: LU;
  readonly top: LU;
  readonly ascent: LU;
  readonly descent: LU;
};

/** A rectangle in LU from the content-box top-left. */
export type Rect = { readonly x: LU; readonly y: LU; readonly width: LU; readonly height: LU };

/**
 * One line box: its top and height and its baseline, all from the content-box top, the leaf pieces on it in order (their leaf
 * indices are into inlineLeaves), and the inline box fragments and <br>s on it, by index into inlineBoxes and inlineBreaks.
 */
export type PlacedLine = {
  readonly top: LU;
  readonly height: LU;
  readonly baseline: LU;
  readonly pieces: readonly LinePiece[];
  readonly boxes: readonly number[];
  readonly boxRects: readonly Rect[];
  readonly breaks: readonly number[];
  readonly breakRects: readonly Rect[];
  readonly ellipsis: LineEllipsis | null;
};

/** A line box with the atomic inlines on it, by index into the formatting context's atomics, and their border boxes. */
type AtomicLine = { readonly line: PlacedLine; readonly atomics: readonly number[]; readonly atomicRects: readonly Rect[] };

/** UAX #9: in an rtl paragraph these code points keep logical order without reordering (strong L letters, space, U+200B). */
export function isRtlSafe(text: string): boolean {
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number;
    const letter = (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a);
    if (!letter && cp !== SPACE && cp !== ZWSP) return false;
  }
  return true;
}

// UAX #9 with css-writing-modes-4 §2.4: in an rtl paragraph, strong-L letters with the spaces and U+200B between them form one
// left-to-right run, so every line keeps logical order. Digits, punctuation and other neutrals would be reordered (W and N rules),
// and U+200B ending the paragraph takes the paragraph level (L1) and moves to the line-left end as its own fragment (measured,
// notes/T035-slice-4a.md). Both are refused rather than laid out as ltr.
function checkRtlText(box: LayoutBox, leaves: readonly TextLeaf[], items: readonly Item[]): void {
  for (const t of leaves) {
    if (!isRtlSafe(t.text)) unsupported('bidi-neutral', t.id, 'UAX #9 W1-W7, N1-N2', `text in the rtl paragraph of ${box.id} holds a character other than A-Z, a-z, space and U+200B`);
  }
  // UAX #9 L1: the whitespace sequence (spaces and U+200B) before a paragraph separator (a <br>, which Blink lays out as U+000A,
  // bidi class B) or at the end of the paragraph takes the paragraph level, so a U+200B in it becomes its own fragment; the leaf
  // holding the first such U+200B is named.
  let zwsp = -1;
  for (const it of items) {
    if (it.kind === 'br') {
      if (zwsp >= 0) unsupported('bidi-neutral', (leaves[zwsp] as TextLeaf).id, 'UAX #9 L1', `U+200B in the whitespace before a <br> in the rtl paragraph of ${box.id} would take the paragraph direction`);
      continue;
    }
    if (it.kind !== 'char') continue;
    if (it.cp === SPACE) continue;
    if (it.cp === ZWSP) {
      if (zwsp < 0) zwsp = it.leaf;
      continue;
    }
    zwsp = -1;
  }
  if (zwsp >= 0) unsupported('bidi-neutral', (leaves[zwsp] as TextLeaf).id, 'UAX #9 L1', `U+200B in the whitespace that ends the rtl paragraph of ${box.id} would take the paragraph direction`);
  checkRtlAtomics(box, items);
}

/** Whether a code point is a strong left-to-right letter of the rtl-safe set (A-Z, a-z). */
function isLetter(cp: number): boolean {
  return (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a);
}

// UAX #9 N1, N2: an atomic inline is U+FFFC, a neutral. Between letters in its paragraph (between <br>s) it resolves left-to-right
// with them, so the line keeps logical order; alone in a paragraph without letters it is the only item, so order cannot matter.
// Anywhere else it takes the paragraph's direction and would be reordered, which is refused.
function checkRtlAtomics(box: LayoutBox, items: readonly Item[]): void {
  let start = 0;
  for (let i = 0; i <= items.length; i++) {
    if (i < items.length && (items[i] as Item).kind !== 'br') continue;
    let letters = 0;
    let atomics = 0;
    for (let j = start; j < i; j++) {
      const it = items[j] as Item;
      if (it.kind === 'atomic') atomics++;
      else if (it.kind === 'char' && isLetter(it.cp)) letters++;
    }
    for (let j = start; j < i; j++) {
      const it = items[j] as Item;
      if (it.kind !== 'atomic') continue;
      if (letters === 0 && atomics === 1) continue;
      let before = false;
      let after = false;
      for (let k = start; k < j; k++) if ((items[k] as Item).kind === 'char' && isLetter((items[k] as Item).cp)) before = true;
      for (let k = j + 1; k < i; k++) if ((items[k] as Item).kind === 'char' && isLetter((items[k] as Item).cp)) after = true;
      if (!before || !after) unsupported('bidi-neutral', box.id, 'UAX #9 N1-N2', `an atomic inline in the rtl paragraph of ${box.id} without a letter on both sides would take the paragraph direction`);
    }
    start = i + 1;
  }
}

/** The text leaves of a block container's inline formatting context, in tree order (the leaf indices of LinePiece). */
export function inlineLeaves(box: LayoutBox): TextLeaf[] {
  const out: TextLeaf[] = [];
  const walk = (kids: readonly InlineChild[]): void => {
    for (const k of kids) {
      if (k.kind === 'text') out.push(k);
      else if (k.kind === 'inline') walk(k.children);
    }
  };
  walk(inlineContent(box));
  return out;
}

/** The inline boxes of a block container's inline formatting context, in tree order (the box indices of PlacedLine). */
export function inlineBoxes(box: LayoutBox): InlineBox[] {
  const out: InlineBox[] = [];
  const walk = (kids: readonly InlineChild[]): void => {
    for (const k of kids) {
      if (k.kind === 'inline') {
        out.push(k);
        walk(k.children);
      }
    }
  };
  walk(inlineContent(box));
  return out;
}

/** The <br>s of a block container's inline formatting context, in tree order (the break indices of PlacedLine). */
export function inlineBreaks(box: LayoutBox): LineBreak[] {
  const out: LineBreak[] = [];
  const walk = (kids: readonly InlineChild[]): void => {
    for (const k of kids) {
      if (k.kind === 'br') out.push(k);
      else if (k.kind === 'inline') walk(k.children);
    }
  };
  walk(inlineContent(box));
  return out;
}

/** A block container's inline content without its atomic inlines. */
function inlineContent(box: LayoutBox): InlineChild[] {
  const out: InlineChild[] = [];
  for (const c of box.children) if (c.kind !== 'box' && c.kind !== 'control' && c.kind !== 'replaced') out.push(c);
  return out;
}

/** A block container's children as inline content; validateLayoutInput rejects block-level boxes beside inline content. */
function inlineChildren(box: LayoutBox): (InlineChild | LayoutNode)[] {
  const out: (InlineChild | LayoutNode)[] = [];
  for (const c of box.children) {
    if ((c.kind === 'box' || c.kind === 'replaced' || c.kind === 'control') && !isAtomicInline(c)) throw new Error(`${box.id} mixes boxes and inline content; validateLayoutInput rejects this input`);
    out.push(c);
  }
  return out;
}

/** A font as the measurer reads it: the family and the computed size the environment pass wrote (environment.ts), unspaced. */
export function fontOf(f: FontSpec): TextFont {
  return { family: f.family, size: f.size, letterSpacing: 0, wordSpacing: 0, smallCaps: false, variantNumeric: NORMAL_NUMERIC };
}

/** A text leaf's font as the measurer reads it: its font with its letter-spacing and word-spacing in px, which the environment pass resolved, and its small caps. */
export function leafFontOf(t: TextLeaf): TextFont {
  const ls = t.letterSpacing;
  if (ls.kind !== 'px') throw new Error(`${t.id}: a ${ls.kind} letter-spacing reached layout; the environment pass resolves it`);
  const ws = t.wordSpacing;
  if (ws.kind !== 'px') throw new Error(`${t.id}: a ${ws.kind} word-spacing reached layout; the environment pass resolves it`);
  return { family: t.font.family, size: t.font.size, letterSpacing: ls.value, wordSpacing: ws.value, smallCaps: t.smallCaps, variantNumeric: t.variantNumeric };
}

/** A line height after the environment pass, which resolves percentages and calculations to px. */
function resolvedLineHeight(id: string, lh: LineHeightValue): NormalValue | NumberValue | Px {
  if (lh.kind === 'percent' || lh.kind === 'calc') throw new Error(`${id}: a ${lh.kind} line height reached layout; the environment pass resolves it`);
  return lh;
}

// CSS2 §10.8.1 (Blink InlineBoxState::ComputeTextMetrics): the font's rounded ascent and descent, and the line height's leading
// split around them. normal uses the font's ascent + descent + line gap; numbers multiply the font size. Blink
// CalculateLeadingSpace floors the ascent-side half-leading to a whole px, so a line-height below the glyphs gives negative
// leading, and the descent side takes the rest. The planted spec reading of deviation half-leading-floor keeps the exact half,
// and planted fault halfLeadingUnflooredPerBox keeps it for inline boxes only.
export function metricsOf(ctx: Ctx, id: string, font: FontSpec, lineHeight: LineHeightValue, inlineBox: boolean): BoxMetrics {
  const m = fontMetricsOf(ctx, id, font);
  const glyphHeight = add(add(m.ascent, m.descent), m.lineGap);
  const lh = resolvedLineHeight(id, lineHeight);
  const height = lh.kind === 'normal' ? glyphHeight : lh.kind === 'number' ? lineHeightFromNumber(font.size, lh.value) : fromFloatRound(lh.value);
  const exact = ctx.faults.halfLeadingSpec || (inlineBox && ctx.faults.halfLeadingUnflooredPerBox);
  const half = lh.kind === 'normal' ? m.normalGapAbove : exact ? divInt(sub(height, glyphHeight), 2) : floorToWholePx(divInt(sub(height, glyphHeight), 2));
  const above = add(m.ascent, half);
  return { above, below: sub(height, above), ascent: m.ascent, descent: m.descent };
}

/** The rounded metrics of a node's font, or the text-glyph refusal for a face the measurer does not hold. */
export function fontMetricsOf(ctx: Ctx, id: string, font: FontSpec): FontMetrics {
  if (!ctx.measurer.hasFace(font.family)) unsupported('text-glyph', id, 'css-fonts-4 §5', `${id} names the face ${font.family}, which the measurer does not hold`);
  return ctx.measurer.metrics(fontOf(font));
}

/** Whether a margin or padding is zero: a zero px or percentage (a calculation counts as a decoration). */
function isZeroLength(kind: string, value: number): boolean {
  return (kind === 'px' || kind === 'percent') && value === 0;
}

function lengthValue(v: MarginValue | PaddingValue): number {
  return v.kind === 'px' || v.kind === 'percent' ? v.value : 1;
}

function zeroEdge(v: MarginValue | PaddingValue): boolean {
  return isZeroLength(v.kind, lengthValue(v));
}

// INL1a scope: inline box margins, borders and padding (INL1b), vertical-align other than baseline (INL2) and a relatively
// positioned inline box are refused with typed codes rather than laid out approximately. Block-axis margins do not apply to
// inline boxes (CSS2 §10.6.1), so they are ignored.
function checkInlineBox(ctx: Ctx, b: InlineBox): void {
  const s = b.style;
  const bor = resolveBorder(s, ctx.devicePixelRatio);
  const decorated = !zeroEdge(s.marginLeft) || !zeroEdge(s.marginRight) || !zeroEdge(s.paddingTop) || !zeroEdge(s.paddingRight) || !zeroEdge(s.paddingBottom)
    || !zeroEdge(s.paddingLeft) || bor.top !== 0 || bor.right !== 0 || bor.bottom !== 0 || bor.left !== 0;
  if (decorated) unsupported('inline-box-decoration', b.id, 'CSS2 §10.8, css-break-3 §5.4', `inline box ${b.id} has an inline margin, a border or padding (INL1b)`);
  const va = s.verticalAlign;
  if (va.kind !== 'keyword' || va.value !== 'baseline') unsupported('vertical-align', b.id, 'CSS2 §10.8.1', `vertical-align other than baseline on ${b.id} (INL2)`);
  if (s.position !== 'static') unsupported('inline-box-position', b.id, 'CSS2 §9.4.3', `a ${s.position} inline box ${b.id}`);
}

/** Collects the formatting context's leaves, boxes (with their parents), <br>s and items in tree order. */
type Flat = { readonly leaves: TextLeaf[]; readonly boxes: InlineBox[]; readonly boxParent: number[]; readonly brs: LineBreak[]; readonly atomics: AtomicNode[]; readonly items: Item[] };

// INL2a scope: an atomic inline's line is laid out without its block container's height (the native runtime places lines the same
// way), so a percentage block size, which would resolve against a definite one (CSS2 §10.5), is refused; and so is a relatively
// positioned atomic inline, as INL1a refuses a relatively positioned inline box, and vertical-align other than baseline (INL2).
function checkAtomic(a: LayoutNode): void {
  const s = a.style;
  if (s.position !== 'static') unsupported('inline-box-position', a.id, 'CSS2 §9.4.3', `a ${s.position} atomic inline ${a.id}`);
  const va = s.verticalAlign;
  if (va.kind !== 'keyword' || va.value !== 'baseline') unsupported('vertical-align', a.id, 'CSS2 §10.8.1', `vertical-align other than baseline on atomic inline ${a.id} (INL2)`);
  if (s.height.kind === 'stretch' || s.minHeight.kind === 'stretch' || s.maxHeight.kind === 'stretch') unsupported('intrinsic-size-keyword', a.id, 'css-sizing-4 §3.1', `a stretch block size on atomic inline ${a.id}, outside a block-level box in block flow`);
  const percent = ((s.height.kind === 'percent' || s.height.kind === 'calc') && hasPercent(s.height)) || (s.minHeight.kind !== 'auto' && hasPercent(s.minHeight)) || (s.maxHeight.kind !== 'none' && hasPercent(s.maxHeight));
  if (percent) unsupported('percent-height-flex', a.id, 'CSS2 §10.5', `a percentage block size on atomic inline ${a.id}, whose line boxes do not read their block container's height`);
}

/** The block container's children: atomic inlines become U+FFFC items, and inline content is flattened (flatten). */
function flattenTop(ctx: Ctx, kids: readonly (InlineChild | LayoutNode)[], out: Flat): void {
  for (const k of kids) {
    if (k.kind === 'control' && !isAtomicInline(k)) throw new Error(`${k.id}: a block-level control among inline content; validateLayoutInput rejects it`);
    if (k.kind === 'box' || k.kind === 'replaced' || k.kind === 'control') {
      checkAtomic(k);
      const atom = out.atomics.length;
      out.atomics.push(k);
      out.items.push({ kind: 'atomic', leaf: -1, at: -1, ch: '\ufffc', cp: OBJECT, box: -1, br: -1, atom });
    } else flatten(ctx, [k], -1, out);
  }
}

function flatten(ctx: Ctx, kids: readonly InlineChild[], parent: number, out: Flat): void {
  for (const k of kids) {
    if (k.kind === 'text') {
      const leaf = out.leaves.length;
      out.leaves.push(k);
      let at = 0;
      const preserved = k.whiteSpaceCollapse !== 'collapse';
      for (const ch of k.text) {
        const cp = ch.codePointAt(0) as number;
        out.items.push({ kind: preserved && cp === LINE_FEED ? 'nl' : 'char', leaf, at: at++, ch, cp, box: parent, br: -1, atom: -1 });
      }
    } else if (k.kind === 'br') {
      const br = out.brs.length;
      out.brs.push(k);
      out.items.push({ kind: 'br', leaf: -1, at: -1, ch: '', cp: -1, box: parent, br, atom: -1 });
    } else {
      checkInlineBox(ctx, k);
      const b = out.boxes.length;
      out.boxes.push(k);
      out.boxParent.push(parent);
      out.items.push({ kind: 'open', leaf: -1, at: -1, ch: '', cp: -1, box: b, br: -1, atom: -1 });
      flatten(ctx, k.children, b, out);
      out.items.push({ kind: 'close', leaf: -1, at: -1, ch: '', cp: -1, box: b, br: -1, atom: -1 });
    }
  }
}

/** Whether box b is inner or b itself (box indices; -1 is the root). */
function within(boxParent: readonly number[], inner: number, b: number): boolean {
  let at = inner;
  while (at >= 0) {
    if (at === b) return true;
    at = boxParent[at] as number;
  }
  return false;
}

/** Whether an item is content that shows or ends a line: a character that does not hang, or a <br>. */
function isContent(it: Item): boolean {
  return it.kind === 'br' || it.kind === 'nl' || it.kind === 'atomic' || (it.kind === 'char' && !isHangingSpace(it.cp));
}

/** The first (or, with last, the last) index of an item that is content of box b, or -1. */
function contentIndex(items: readonly Item[], boxParent: readonly number[], b: number, last: boolean): number {
  let found = -1;
  for (let i = 0; i < items.length; i++) {
    const it = items[i] as Item;
    if (!isContent(it) || !within(boxParent, it.box, b)) continue;
    if (!last) return i;
    found = i;
  }
  return found;
}

/** The index of box b's open (or close) tag. */
function tagIndex(items: readonly Item[], b: number, kind: 'open' | 'close'): number {
  for (let i = 0; i < items.length; i++) if ((items[i] as Item).kind === kind && (items[i] as Item).box === b) return i;
  throw new Error(`no ${kind} tag for inline box ${b}`);
}

/** The formatting context of a block container, built once per ctx: intrinsic sizing and line layout each read it. */
export function buildIfc(ctx: Ctx, box: LayoutBox): Ifc {
  const built = ctx.ifcs.get(box);
  if (built !== undefined) return built;
  const ifc = flattenIfc(ctx, box);
  ctx.ifcs.set(box, ifc);
  return ifc;
}

/** Flattens the formatting context into items and resolves its boxes' metrics. */
function flattenIfc(ctx: Ctx, box: LayoutBox): Ifc {
  const kids = inlineChildren(box);
  checkPreservedBesideInline(box, kids);
  const flat: Flat = { leaves: [], boxes: [], boxParent: [], brs: [], atomics: [], items: [] };
  flattenTop(ctx, kids, flat);
  if (flat.atomics.length > 0) checkAtomicContext(ctx, box);
  const items = flat.items;
  const first = flat.leaves[0];
  const mode: WhiteSpaceCollapse = first === undefined ? 'collapse' : first.whiteSpaceCollapse;
  if (mode !== 'collapse') checkPreservedText(ctx, box, flat, mode);
  if (directionOf(ctx, box) === 'rtl') checkRtlText(box, flat.leaves, items);
  let shaped = false;
  for (const t of flat.leaves) if (t.font.family !== AHEM_FACE_ID) shaped = true;
  if (shaped) checkShapedText(ctx, box, flat.leaves, items);
  // INL2a scope: Blink's LineBreaker for real-font text (shaping.ts) has no atomic item here (INL2c).
  const atom = flat.atomics[0];
  if (shaped && atom !== undefined) {
    for (const t of flat.leaves) {
      if (t.font.family !== AHEM_FACE_ID) unsupported('atomic-beside-shaped-text', t.id, 'CSS2 §9.2.4', `text ${t.id} in a real face shares the inline formatting context of ${box.id} with atomic inline ${atom.id} (INL2c)`);
    }
  }
  for (const t of flat.leaves) {
    // The generated hyphen at a soft hyphen break is shaped as its own item; how Blink spaces it is not measured yet.
    if (leafFontOf(t).letterSpacing !== 0) {
      for (const ch of t.text) if ((ch.codePointAt(0) as number) === 0xad) unsupported('letter-spacing', t.id, 'css-text-3 §8.2', `${t.id} has letter-spacing and a soft hyphen`);
    }
    if (leafFontOf(t).wordSpacing !== 0) {
      for (const ch of t.text) if ((ch.codePointAt(0) as number) === 0xad) unsupported('word-spacing', t.id, 'css-text-3 §8.1', `${t.id} has word-spacing and a soft hyphen`);
    }
    // Synthesized small caps is proven over Ahem without letter or word spacing only.
    if (t.smallCaps && t.font.family !== AHEM_FACE_ID) unsupported('font-variant-caps', t.id, 'css-fonts-4 §6.5', `small caps in the real face of ${t.id}, which may have smcp`);
    if (t.smallCaps && (leafFontOf(t).letterSpacing !== 0 || leafFontOf(t).wordSpacing !== 0)) unsupported('font-variant-caps', t.id, 'css-fonts-4 §6.5', `${t.id} has small caps and letter-spacing or word-spacing`);
    for (const segment of lineFeedSegments(t)) {
      if (segment === '') continue;
      const m = ctx.measurer.measure(segment, leafFontOf(t));
      if (!m.ok) {
        if (m.code === 'text-script') unsupported('text-script', t.id, 'notes/T056-txt1a-spec.md R4', m.reason);
        unsupported('text-glyph', t.id, 'css-fonts-4 §5', m.reason);
      }      // Under line-height: normal Blink's line box takes in each fallback face's ascent and descent (InlineBoxState::ComputeTextMetrics),
      // which the line metrics here, from the primary face, do not.
      if (t.lineHeight.kind === 'normal') {
        const shaped = ctx.measurer.shaped(segment, leafFontOf(t));
        if (shaped.ok) {
          for (const run of shaped.result.runs) {
            if (run.face !== t.font.family) unsupported('text-glyph', t.id, 'css-inline-3 §3.3', `${t.id} draws part of its text in the fallback face ${run.face} under line-height: normal, whose line box takes in the fallback face's metrics; give it a line-height`);
          }
        }
      }
    }
    if (first !== undefined && t.textWrapMode !== first.textWrapMode) {
      unsupported('mixed-text-wrap-mode', t.id, 'css-text-4 §5.1', `text runs with different text-wrap-mode in one formatting context of ${box.id}`);
    }
    // keep-all suppresses breaks between letters of the NU, AL, AI and ID classes; over the Latin set Chrome 145 breaks exactly as
    // under normal (TXT-BREAK-2, test/fixtures/linebreak/chrome145-break-all.json), so only auto-phrase is refused.
    if (t.wordBreak === 'auto-phrase') unsupported('word-break', t.id, 'css-text-3 §5.2', `word-break: ${t.wordBreak} on ${t.id}`);
    if (first !== undefined && (t.overflowWrap !== first.overflowWrap || t.wordBreak !== first.wordBreak)) {
      unsupported('mixed-text-wrap-mode', t.id, 'css-text-3 §5.2, §5.5', `text runs with different overflow-wrap or word-break in one formatting context of ${box.id}`);
    }
    // TXT2-a with TXT2-c: how Blink breaks preserved spaces at grapheme boundaries has no Chrome comparison yet, but for
    // overflow-wrap: break-word over white-space-collapse: preserve, a textarea's (FORM-b, the controls-textarea fixture: long
    // words, runs of preserved spaces at and across a break, leading and trailing spaces).
    const preservedBreakWord = t.overflowWrap === 'break-word' && t.wordBreak === 'normal' && t.whiteSpaceCollapse === 'preserve';
    if ((t.overflowWrap !== 'normal' || t.wordBreak !== 'normal') && t.whiteSpaceCollapse !== 'collapse' && !preservedBreakWord) {
      unsupported('word-break', t.id, 'css-text-3 §5.5', `overflow-wrap: ${t.overflowWrap} and word-break: ${t.wordBreak} on ${t.id}, whose white-space-collapse is ${t.whiteSpaceCollapse}`);
    }
  }
  // Blink LineBreaker::SetCurrentStyleForce (line_breaker.cc:4495-4542). Planted faults: wordBreakBreakWordIgnored reads
  // word-break: break-word as normal; anywhereMinContentIgnored keeps min-content's normal opportunities under anywhere;
  // breakWordShrinksMinContent lets overflow-wrap: break-word break anywhere in min-content too.
  const ow = first === undefined ? 'normal' : first.overflowWrap;
  const breakWordBreak = first !== undefined && first.wordBreak === 'break-word' && !ctx.faults.wordBreakBreakWordIgnored;
  const anywhere = ow !== 'normal' || breakWordBreak;
  const minAnywhere = ((ow === 'anywhere' || breakWordBreak) && !ctx.faults.anywhereMinContentIgnored) || (ow === 'break-word' && ctx.faults.breakWordShrinksMinContent);
  const strut = box.strut;
  if (strut === null) throw new Error(`${box.id} has inline content and no strut; validateLayoutInput rejects this input`);
  const starts: number[] = [];
  const leads: number[] = [];
  const wrap = first === undefined || first.textWrapMode === 'wrap';
  const breakAll = first !== undefined && first.wordBreak === 'break-all' && !ctx.faults.breakAllIgnored;
  const boundaries = boundariesOf(ctx, box, items, wrap, shaped, mode, breakAll, starts, leads);
  const graphemeItems: number[] = [];
  const graphemes = wrap && (anywhere || minAnywhere) ? graphemeBoundariesOf(items, graphemeItems) : [];
  return {
    leaves: flat.leaves,
    boxes: flat.boxes,
    boxParent: flat.boxParent,
    brs: flat.brs,
    atomics: flat.atomics,
    items,
    boundaries,
    strut: metricsOf(ctx, box.id, strut.font, strut.lineHeight, false),
    boxMetrics: flat.boxes.map((b) => metricsOf(ctx, b.id, b.font, b.lineHeight, true)),
    firstContent: flat.boxes.map((_, b) => contentIndex(items, flat.boxParent, b, false)),
    lastContent: flat.boxes.map((_, b) => contentIndex(items, flat.boxParent, b, true)),
    openAt: flat.boxes.map((_, b) => tagIndex(items, b, 'open')),
    closeAt: flat.boxes.map((_, b) => tagIndex(items, b, 'close')),
    shaped,
    opportunityItems: [...starts].sort((x, y) => x - y),
    leadItems: [...leads].sort((x, y) => x - y),
    mode,
    wrap,
    fragmentStarts: mode === 'preserve' && wrap ? leadingSpaceEnds(items) : [],
    anywhere: wrap && anywhere,
    minAnywhere: wrap && minAnywhere,
    graphemes,
    graphemeItems,
  };
}

/**
 * The break-character boundaries (UAX #29 extended grapheme cluster starts) of the text between <br>s, characters and atomic
 * inlines (U+FFFC) alike, placed after the close tags that follow the cluster before them, as boundariesOf places soft ones.
 */
function graphemeBoundariesOf(items: readonly Item[], startItems: number[]): Boundary[] {
  const out: Boundary[] = [];
  let run: number[] = [];
  const flushRun = (): void => {
    const breaks = graphemeBreaks(run.map((i) => (items[i] as Item).cp));
    for (let p = 1; p < run.length; p++) {
      if (!(breaks[p] as boolean)) continue;
      out.push({ at: afterCloses(items, run[p - 1] as number), forced: false });
      startItems.push(run[p] as number);
    }
    run = [];
  };
  for (let i = 0; i < items.length; i++) {
    const it = items[i] as Item;
    if (it.kind === 'char' || it.kind === 'atomic') run.push(i);
    else if (it.kind === 'br' || it.kind === 'nl') flushRun();
  }
  flushRun();
  return out;
}

/** Boundaries a and b merged in item order, one per place, a forced one winning (boundariesOf's rule). */
function mergeBoundaries(a: readonly Boundary[], b: readonly Boundary[]): Boundary[] {
  const ordered = [...a, ...b].sort((x, y) => (x.at !== y.at ? x.at - y.at : x.forced === y.forced ? 0 : x.forced ? -1 : 1));
  const out: Boundary[] = [];
  let lastAt = -1;
  for (const x of ordered) {
    if (x.at === lastAt) continue;
    out.push(x);
    lastAt = x.at;
  }
  return out;
}

/** A leaf's text split at its preserved U+000A (the whole text for collapse text): what the measurer shapes, one text item each. */
function lineFeedSegments(t: TextLeaf): string[] {
  if (t.whiteSpaceCollapse === 'collapse') return [t.text];
  const out: string[] = [];
  let seg = '';
  for (const ch of t.text) {
    if (ch === '\n') {
      out.push(seg);
      seg = '';
    } else seg += ch;
  }
  out.push(seg);
  return out;
}

/**
 * TXT2-c scope (notes/T149-txt2-spec.md R3): preserved text is laid out alone in its formatting context (no inline boxes, <br>s or
 * text of another white-space-collapse), left to right, with no tab (tab-size is TXT2-c3) and no control character but U+000A; and
 * break-spaces only in Ahem.
 */
function checkPreservedText(ctx: Ctx, box: LayoutBox, flat: Flat, mode: WhiteSpaceCollapse): void {
  if (flat.boxes.length > 0 || flat.brs.length > 0) unsupported('mixed-white-space', box.id, 'css-text-4 §4.1.1', `white-space-collapse: ${mode} text beside inline boxes or <br>s in ${box.id}`);
  for (const t of flat.leaves) {
    if (t.whiteSpaceCollapse !== mode) unsupported('mixed-white-space', t.id, 'css-text-4 §4.1.1', `text runs with different white-space-collapse in one formatting context of ${box.id}`);
    if (mode === 'break-spaces' && t.font.family !== AHEM_FACE_ID) unsupported('line-break', t.id, 'css-text-4 §5.1', `white-space-collapse: break-spaces in the real face of ${t.id} (TXT2-c2)`);
    // TXT2-b with TXT2-c: spacing after preserved spaces, hanging spaces and segment breaks has no Chrome comparison yet.
    if (leafFontOf(t).letterSpacing !== 0) unsupported('letter-spacing', t.id, 'css-text-3 §8.2', `${t.id} has letter-spacing and white-space-collapse: ${mode}`);
    if (leafFontOf(t).wordSpacing !== 0) unsupported('word-spacing', t.id, 'css-text-3 §8.1', `${t.id} has word-spacing and white-space-collapse: ${mode}`);
    if (t.smallCaps) unsupported('font-variant-caps', t.id, 'css-fonts-4 §6.5', `${t.id} has small caps and white-space-collapse: ${mode}`);
    for (const ch of t.text) {
      const cp = ch.codePointAt(0) as number;
      if (cp === 0x09) unsupported('tab-stop', t.id, 'css-text-3 §4.2', `a preserved tab in ${t.id}; tab stops are TXT2-c3`);
      if ((cp < 0x20 && cp !== LINE_FEED) || cp === 0x7f) unsupported('preserved-control', t.id, 'css-text-3 §4.1.2', `the preserved control character U+${cp.toString(16).toUpperCase()} in ${t.id}`);
    }
  }
  if (directionOf(ctx, box) === 'rtl') unsupported('bidi-neutral', box.id, 'UAX #9 L1', `preserved white space in the rtl paragraph of ${box.id} takes the paragraph direction`);
}

/** Preserved text beside an inline box or a <br> is refused before the boxes are checked, as the compiler refuses it (computed-checks.ts). */
function checkPreservedBesideInline(box: LayoutBox, kids: readonly (InlineChild | LayoutNode)[]): void {
  let inline = false;
  for (const k of kids) if (k.kind !== 'text') inline = true;
  if (!inline) return;
  const leaves = inlineLeaves(box);
  for (const t of leaves) if (t.whiteSpaceCollapse !== 'collapse') unsupported('mixed-white-space', t.id, 'css-text-4 §4.1.1', `white-space-collapse: ${t.whiteSpaceCollapse} text beside inline boxes, <br>s or atomic inlines in ${box.id}`);
}

/**
 * INL2a with TXT2 and TXT2-f: how Blink justifies a line around an atomic inline, and truncates one holding it, no Chrome case
 * covers yet, so a formatting context holding an atomic inline refuses text-align: justify and a truncating text-overflow.
 */
function checkAtomicContext(ctx: Ctx, box: LayoutBox): void {
  if (box.style.textAlign === 'justify') unsupported('text-align', box.id, 'css-text-3 §7.3', `text-align: justify on the inline formatting context of ${box.id}, which holds an atomic inline, is not proven against Chrome`);
  if (truncates(ctx, box)) unsupported('text-overflow', box.id, 'css-overflow-4 §3.1', `text-overflow: ellipsis on the inline formatting context of ${box.id}, which holds an atomic inline, is not proven against Chrome`);
}

/** The char items that end the run of spaces starting a paragraph (the context start, or after a preserved U+000A) and precede a non-space. */
function leadingSpaceEnds(items: readonly Item[]): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < items.length) {
    let j = i;
    while (j < items.length && (items[j] as Item).kind === 'char' && (items[j] as Item).cp === SPACE) j++;
    if (j > i && j < items.length && (items[j] as Item).kind === 'char') out.push(j);
    while (j < items.length && (items[j] as Item).kind !== 'nl') j++;
    i = j + 1;
  }
  return out;
}

/**
 * Why text is outside real-font Latin scope, or '': R4 (shaping.ts latinScopedMeasurer, every face) plus, for a real face, Common
 * or Inherited code points whose Script_Extensions exclude Latin, which Blink shapes in a run of their own.
 */
function latinScopeRefusal(text: string): string {
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number;
    const sc = scriptCode(cp);
    if (sc === USCRIPT_LATIN) continue;
    if (sc !== USCRIPT_COMMON && sc !== USCRIPT_INHERITED) return `U+${cp.toString(16).toUpperCase()} is outside Latin, Common and Inherited`;
    const ext = scriptExtensions(cp);
    let latin = false;
    for (const e of ext) if (e === USCRIPT_LATIN) latin = true;
    const plain = ext.length === 1 && ((ext[0] as number) === USCRIPT_COMMON || (ext[0] as number) === USCRIPT_INHERITED);
    if (!latin && !plain) return `U+${cp.toString(16).toUpperCase()} is Common or Inherited, but its Script_Extensions exclude Latin, so Blink shapes it in a run of its own`;
  }
  return '';
}

/**
 * TXT1a-1 scope for real-font text: R4's Latin scope (planted fault latinCheckSkipped skips it), and no two adjacent leaves in one
 * face and size, which Blink shapes as one run (InlineNode::ShapeText) where Dragon shapes each leaf alone.
 */
function checkShapedText(ctx: Ctx, box: LayoutBox, leaves: readonly TextLeaf[], items: readonly Item[]): void {
  if (!ctx.faults.latinCheckSkipped) {
    for (const t of leaves) {
      const r = latinScopeRefusal(t.text);
      if (r !== '') unsupported('text-script', t.id, 'notes/T056-txt1a-spec.md R4', `${r}; real-font text is Latin only (TXT1c, TXT2)`);
    }
  }
  let last = -1;
  for (const it of items) {
    if (it.kind === 'br') last = -1;
    if (it.kind !== 'char' || it.leaf === last) continue;
    const prev = last < 0 ? null : (leaves[last] as TextLeaf);
    const t = leaves[it.leaf] as TextLeaf;
    // ShouldBreakShapingBeforeText (inline_node.cc) breaks the run where the Font differs, and FontDescription's == compares letter
    // and word spacing and the variants, so a span with other spacing, caps or numeric variant is its own run.
    const pf = prev === null ? null : leafFontOf(prev);
    const tf = leafFontOf(t);
    if (prev !== null && pf !== null && prev.font.family === t.font.family && prev.font.size === t.font.size && pf.letterSpacing === tf.letterSpacing && pf.wordSpacing === tf.wordSpacing && pf.smallCaps === tf.smallCaps && sameNumeric(pf.variantNumeric, tf.variantNumeric)) {
      unsupported('text-shaping-run', t.id, 'css-text-3 §7.3 (boundary shaping)', `${prev.id} and ${t.id} are adjacent text in one face and size, which Blink shapes as one run`);
    }
    last = it.leaf;
  }
}

/** The first item index after item i and the close tags that follow it: where a line that ends at item i ends. */
function afterCloses(items: readonly Item[], i: number): number {
  let at = i + 1;
  while (at < items.length && (items[at] as Item).kind === 'close') at++;
  return at;
}

/**
 * Adds the soft boundaries of one run of text (the item indices of its characters) to out, the char items they start at to starts,
 * and for real-font text the char items after a hyphen whose break depends on the line start (hyphenLeads) to leads.
 */
function addSoftBoundaries(ctx: Ctx, box: LayoutBox, items: readonly Item[], run: readonly number[], wrap: boolean, shaped: boolean, mode: WhiteSpaceCollapse, breakAll: boolean, out: Boundary[], starts: number[], leads: number[]): void {
  const cps = run.map((i) => (items[i] as Item).cp);
  for (const p of opportunities(ctx, box, cps, wrap, shaped, mode, breakAll)) {
    out.push({ at: afterCloses(items, run[p - 1] as number), forced: false });
    starts.push(run[p] as number);
  }
  if (shaped && wrap && !ctx.faults.spaceOnlyBreaks) for (const p of hyphenLeads(cps)) leads.push(run[p] as number);
}

/**
 * Where lines may start (css-text-3 §5.1). Soft wrap opportunities come from Blink's break iterator over the text between <br>s
 * (ahemOpportunities; a <br> is class BK, a mandatory break, and no pair spans it), with the initial word-break, overflow-wrap,
 * line-break and hyphens and the leaves' text-wrap-mode. Tags add no characters, so box boundaries are transparent: an
 * opportunity between two characters becomes a boundary after the close tags that follow the first (Blink moves a break before a
 * close tag after it) and before any open tag. A <br> forces a boundary after it and the close tags that follow it.
 */
function boundariesOf(ctx: Ctx, box: LayoutBox, items: readonly Item[], wrap: boolean, shaped: boolean, mode: WhiteSpaceCollapse, breakAll: boolean, starts: number[], leads: number[]): Boundary[] {
  const out: Boundary[] = [];
  let run: number[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i] as Item;
    if (it.kind === 'char' || it.kind === 'atomic') run.push(i);
    else if ((it.kind === 'br' && !ctx.faults.brIgnored) || it.kind === 'nl') {
      addSoftBoundaries(ctx, box, items, run, wrap, shaped, mode, breakAll, out, starts, leads);
      run = [];
      out.push({ at: afterCloses(items, i), forced: true });
    } else if (ctx.faults.breakAtBoxBoundary && wrap && run.length > 0 && (it.kind === 'open' || it.kind === 'close')) {
      // Planted fault breakAtBoxBoundary: a soft wrap opportunity at every box boundary inside text.
      addSoftBoundaries(ctx, box, items, run, wrap, shaped, mode, breakAll, out, starts, leads);
      run = [];
      out.push({ at: it.kind === 'open' ? i : afterCloses(items, i), forced: false });
    }
  }
  addSoftBoundaries(ctx, box, items, run, wrap, shaped, mode, breakAll, out, starts, leads);
  // One boundary per place, in item order; a forced one wins over a soft one at the same place.
  const ordered = [...out].sort((x, y) => (x.at !== y.at ? x.at - y.at : x.forced === y.forced ? 0 : x.forced ? -1 : 1));
  const sorted: Boundary[] = [];
  let lastAt = 0;
  for (const b of ordered) {
    if (b.at <= lastAt || b.at >= items.length) continue;
    sorted.push(b);
    lastAt = b.at;
  }
  return sorted;
}

/** The soft wrap opportunities of one run of text: code point positions where a line may start (ahemOpportunities). */
function opportunities(ctx: Ctx, box: LayoutBox, cps: readonly number[], wrap: boolean, shaped: boolean, mode: WhiteSpaceCollapse, breakAll: boolean): number[] {
  const out: number[] = [];
  if (cps.length === 0) return out;
  if (ctx.faults.spaceOnlyBreaks) {
    // Planted fault spaceOnlyBreaks: the pre-UAX #14 rule, an opportunity only after a space or U+200B (after any spaces that follow).
    if (!wrap) return out;
    for (let i = 0; i + 1 < cps.length; i++) {
      const here = cps[i] as number;
      if ((here === SPACE || here === ZWSP) && (cps[i + 1] as number) !== SPACE) out.push(i + 1);
    }
    return out;
  }
  const faults: LineBreakFaults = { breakAfterSolidus: ctx.faults.breakAfterSolidus, noHyphenDigitBreak: ctx.faults.noHyphenDigitBreak };
  if (breakAll) {
    for (const cp of cps) if (cp === OBJECT) unsupported('word-break', box.id, 'css-text-3 §5.2', `word-break: break-all beside an atomic inline in ${box.id} is not measured`);
    if (!shaped) for (const cp of cps) if (coveredIndex(cp) < 0) unsupported('line-break', box.id, 'css-text-3 §5', `U+${cp.toString(16).toUpperCase()} is outside the code points the line breaker decides`);
  }
  const base = breakAll ? breakAllOpportunities(box, cps, wrap) : shaped ? latinOpportunities(box, cps, wrap, faults) : atomicOpportunities(box, cps, wrap, ctx.faults.noBreakAroundAtomic, faults);
  return wrap && mode === 'break-spaces' ? withEverySpace(cps, base) : base;
}

/**
 * Soft wrap opportunities of a run holding atomic inlines (U+FFFC): the text between them is broken on its own, and an
 * atomic allows a break before and after it (Blink line_breaker.cc:1127-1150, :1174-1210; INL-P f5-break-around), except
 * before a space, which hangs (after-space-run), and before U+200B (UAX #14 LB7). Planted fault noBreakAroundAtomic drops them.
 */
function atomicOpportunities(box: LayoutBox, cps: readonly number[], wrap: boolean, noBreak: boolean, faults: LineBreakFaults): number[] {
  const out: number[] = [];
  let start = 0;
  for (let i = 0; i <= cps.length; i++) {
    if (i < cps.length && (cps[i] as number) !== OBJECT) continue;
    const seg: number[] = [];
    for (let j = start; j < i; j++) seg.push(cps[j] as number);
    for (const p of ahemOpportunities(box, seg, wrap, faults)) out.push(start + p);
    start = i + 1;
  }
  if (!wrap || noBreak) return out;
  for (let i = 1; i < cps.length; i++) {
    const cur = cps[i] as number;
    const last = cps[i - 1] as number;
    if (cur !== OBJECT && last !== OBJECT) continue;
    if (cur === SPACE || cur === ZWSP) continue;
    let seen = false;
    for (const p of out) if (p === i) seen = true;
    if (!seen) out.push(i);
  }
  return out.sort((x, y) => x - y);
}

/** break-spaces (Blink BreakSpaceType::kAfterEverySpace, line_breaker.cc SetCurrentStyleForce): an opportunity after every space too. */
function withEverySpace(cps: readonly number[], base: readonly number[]): number[] {
  const out: number[] = [];
  let k = 0;
  for (let i = 1; i < cps.length; i++) {
    while (k < base.length && (base[k] as number) < i) k++;
    const listed = k < base.length && (base[k] as number) === i;
    if (listed || (cps[i - 1] as number) === SPACE) out.push(i);
  }
  return out;
}

/**
 * lineBreakOpportunitiesWith (linebreak.ts) on the code points the Ahem measurer covers: printable ASCII but the apostrophe, and
 * U+200B. Over them Blink's pair rules decide every position: a space run breaks after its end, ASCII pairs read Blink's ASCII
 * table (asciiPairBreaks) with the hyphen-before-digit rule, and a pair with U+200B follows UAX #14 LB7 (no break before ZW) and
 * LB8 (a break after ZW, after any spaces). It never reaches linebreak-data.ts, whose Unicode tables the Kotlin translation cannot
 * hold in one JVM class initializer; test/inline.test.ts proves it equal to lineBreakOpportunitiesWith on every pair and triple
 * of these code points and on generated runs. Any other code point is refused (the measurer refuses it first).
 */
export function ahemOpportunities(box: LayoutBox, cps: readonly number[], wrap: boolean, faults: LineBreakFaults): number[] {
  const out: number[] = [];
  for (const cp of cps) if (coveredIndex(cp) < 0) unsupported('line-break', box.id, 'css-text-3 §5', `U+${cp.toString(16).toUpperCase()} is outside the code points the line breaker decides`);
  if (!wrap) return out;
  for (let i = 1; i < cps.length; i++) {
    const cur = cps[i] as number;
    const last = cps[i - 1] as number;
    // BreakSpaceType::kAfterSpaceRun
    if (cur === SPACE) continue;
    if (last === SPACE) {
      out.push(i);
      continue;
    }
    // UAX #14 LB7 (no break before ZW) comes before LB8 (a break after it).
    if (cur === ZWSP) continue;
    if (last === ZWSP) {
      out.push(i);
      continue;
    }
    // LazyLineBreakIterator::ShouldBreakFast over two ASCII code points.
    let breaks = false;
    if (last === HYPHEN_MINUS && cur >= 0x30 && cur <= 0x39) breaks = !faults.noHyphenDigitBreak && i >= 2 && isAsciiAlphanumeric(cps[i - 2] as number);
    else if (faults.breakAfterSolidus && last === SOLIDUS && isAsciiAlphanumeric(cur)) breaks = true;
    else breaks = asciiPairBreaks(last, cur);
    if (breaks) out.push(i);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------
// R4 (TXT1a-1): soft wrap opportunities of real-font Latin text. linebreak-data.ts stays out of the translated engine (its tables do
// not fit one JVM class initializer), so the classes of the Latin code points Dragon breaks are listed here and the UAX #14 rules
// that reach them are applied; test/inline-latin.test.ts proves this equal to lineBreakOpportunitiesWith (linebreak.ts) on every
// pair and triple of these code points and on generated runs. Any other code point is refused.

const LC_AL = 0;
const LC_SP = 1;
const LC_EX = 2;
const LC_QU = 3;
const LC_QU_PI = 4;
const LC_QU_PF = 5;
const LC_PR = 6;
const LC_PO = 7;
const LC_OP = 8;
const LC_CP = 9;
const LC_CL = 10;
const LC_IS = 11;
const LC_HY = 12;
const LC_SY = 13;
const LC_NU = 14;
const LC_BA = 15;
const LC_BB = 16;
const LC_GL = 17;
const LC_B2 = 18;
const LC_IN = 19;
const LC_ZW = 20;

/** Line_Break of U+0020..U+007E (UCD 16.0.0, AI resolved to AL by LB1). */
const ASCII_CLASSES: readonly number[] = [
  LC_SP, LC_EX, LC_QU, LC_AL, LC_PR, LC_PO, LC_AL, LC_QU, LC_OP, LC_CP, LC_AL, LC_PR, LC_IS, LC_HY, LC_IS, LC_SY,
  LC_NU, LC_NU, LC_NU, LC_NU, LC_NU, LC_NU, LC_NU, LC_NU, LC_NU, LC_NU, LC_IS, LC_IS, LC_AL, LC_AL, LC_AL, LC_EX,
  LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL,
  LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_OP, LC_PR, LC_CP, LC_AL, LC_AL,
  LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL,
  LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_OP, LC_BA, LC_CL, LC_AL,
];

/** Line_Break of U+00A0..U+00FF (AI resolved to AL). */
const LATIN1_CLASSES: readonly number[] = [
  LC_GL, LC_OP, LC_PO, LC_PR, LC_PR, LC_PR, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_QU_PI, LC_AL, LC_BA, LC_AL, LC_AL,
  LC_PO, LC_PR, LC_AL, LC_AL, LC_BB, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_QU_PF, LC_AL, LC_AL, LC_AL, LC_OP,
  LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL,
  LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL,
  LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL,
  LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL, LC_AL,
];

/** The resolved Line_Break class of a code point Dragon breaks in real-font text, or -1 when it is outside that set. */
export function latinBreakClass(cp: number): number {
  if (cp >= 0x20 && cp <= 0x7e) return ASCII_CLASSES[cp - 0x20] as number;
  if (cp >= 0xa0 && cp <= 0xff) return LATIN1_CLASSES[cp - 0xa0] as number;
  if (cp === 0x2010 || cp === 0x2012 || cp === 0x2013) return LC_BA;
  if (cp === 0x2011 || cp === 0x202f) return LC_GL;
  if (cp === 0x2014) return LC_B2;
  if (cp === 0x2018 || cp === 0x201c || cp === 0x2039) return LC_QU_PI;
  if (cp === 0x2019 || cp === 0x201d || cp === 0x203a) return LC_QU_PF;
  if (cp === 0x2026) return LC_IN;
  if (cp === 0x2212) return LC_PR;
  if (cp === ZWSP) return LC_ZW;
  // Geometric Shapes (U+25A0..U+25FF) are AL or AI, and U+2713 CHECK MARK is AL: icons a page draws in a fallback face.
  if ((cp >= 0x25a0 && cp <= 0x25ff) || cp === 0x2713) return LC_AL;
  return -1;
}

function isQuote(c: number): boolean {
  return c === LC_QU || c === LC_QU_PI || c === LC_QU_PF;
}

function latinClassAt(cls: readonly number[], k: number): number {
  return k >= 0 && k < cls.length ? (cls[k] as number) : -1;
}

function spacesBack(cls: readonly number[], k: number): number {
  let j = k;
  while (j >= 0 && (cls[j] as number) === LC_SP) j--;
  return j;
}

/**
 * UAX #14 (revision 53) before unit k of the classes, restricted to the classes latinBreakClass gives: none of them is East Asian
 * wide, combining, ideographic, Hangul, regional, emoji or Brahmic, so those rules never apply (linebreak.ts unitBreak).
 */
function latinUnitBreak(cls: readonly number[], cps: readonly number[], k: number): boolean {
  const p = latinClassAt(cls, k - 1);
  const c = latinClassAt(cls, k);
  const n = latinClassAt(cls, k + 1);
  // LB7
  if (c === LC_SP || c === LC_ZW) return false;
  // LB8
  const beforeSpaces = spacesBack(cls, k - 1);
  if (latinClassAt(cls, beforeSpaces) === LC_ZW) return true;
  // LB12, LB12a
  if (p === LC_GL) return false;
  if (c === LC_GL && p !== LC_SP && p !== LC_BA && p !== LC_HY) return false;
  // LB13
  if (c === LC_CL || c === LC_CP || c === LC_EX || c === LC_SY) return false;
  // LB14
  if (latinClassAt(cls, beforeSpaces) === LC_OP) return false;
  // LB15a
  if (latinClassAt(cls, beforeSpaces) === LC_QU_PI) {
    const b = latinClassAt(cls, beforeSpaces - 1);
    if (beforeSpaces === 0 || b === LC_OP || isQuote(b) || b === LC_GL || b === LC_SP || b === LC_ZW) return false;
  }
  // LB15b
  if (c === LC_QU_PF) {
    if (k + 1 >= cls.length) return false;
    if (n === LC_SP || n === LC_GL || n === LC_CL || isQuote(n) || n === LC_CP || n === LC_EX || n === LC_IS || n === LC_SY || n === LC_ZW) return false;
  }
  // LB15c, LB15d
  if (p === LC_SP && c === LC_IS && n === LC_NU) return true;
  if (c === LC_IS) return false;
  // LB17
  if (c === LC_B2 && latinClassAt(cls, beforeSpaces) === LC_B2) return false;
  // LB18
  if (p === LC_SP) return true;
  // LB19, LB19a (no Latin quote neighbour is East Asian)
  if (isQuote(c) || isQuote(p)) return false;
  // LB20a
  if ((p === LC_HY || (cps[k - 1] as number) === 0x2010) && c === LC_AL) {
    const b = latinClassAt(cls, k - 2);
    if (k - 2 < 0 || b === LC_SP || b === LC_ZW || b === LC_GL) return false;
  }
  // LB21
  if (c === LC_BA || c === LC_HY || p === LC_BB) return false;
  // LB22
  if (c === LC_IN) return false;
  // LB23
  if (p === LC_AL && c === LC_NU) return false;
  if (p === LC_NU && c === LC_AL) return false;
  // LB24
  if ((p === LC_PR || p === LC_PO) && c === LC_AL) return false;
  if (p === LC_AL && (c === LC_PR || c === LC_PO)) return false;
  // LB25
  if (c === LC_PO || c === LC_PR) {
    let j = k - 1;
    if (latinClassAt(cls, j) === LC_CL || latinClassAt(cls, j) === LC_CP) j--;
    while (latinClassAt(cls, j) === LC_SY || latinClassAt(cls, j) === LC_IS) j--;
    if (latinClassAt(cls, j) === LC_NU) return false;
  }
  if (p === LC_PO || p === LC_PR) {
    if (c === LC_NU) return false;
    if (c === LC_OP && n === LC_NU) return false;
    if (c === LC_OP && n === LC_IS && latinClassAt(cls, k + 2) === LC_NU) return false;
  }
  if ((p === LC_HY || p === LC_IS) && c === LC_NU) return false;
  if (c === LC_NU) {
    let j = k - 1;
    while (latinClassAt(cls, j) === LC_SY || latinClassAt(cls, j) === LC_IS) j--;
    if (latinClassAt(cls, j) === LC_NU) return false;
  }
  // LB28
  if (p === LC_AL && c === LC_AL) return false;
  // LB29
  if (p === LC_IS && c === LC_AL) return false;
  // LB30
  if ((p === LC_AL || p === LC_NU) && c === LC_OP) return false;
  if (p === LC_CP && (c === LC_AL || c === LC_NU)) return false;
  // LB31
  return true;
}

/** UAX #14 break permission before every unit of the run (index 0 never), as uax14BreakAllowed gives it. */
function latinBreaksAllowed(cps: readonly number[]): boolean[] {
  const cls: number[] = [];
  for (const cp of cps) cls.push(latinBreakClass(cp));
  const out: boolean[] = [];
  for (let i = 0; i < cps.length; i++) out.push(i > 0 && latinUnitBreak(cls, cps, i));
  return out;
}

/**
 * A hyphen-minus before a Latin-1 letter (UAX #14 HY then AL): Chrome 145 breaks there unless the hyphen begins the text its line
 * breaker reads (LB20a: sot, SP, ZW, GL before it). Blink restarts that text at every line start, so the break holds unless the
 * hyphen is the first code point, follows a space, U+200B or a no-break space, or starts the line (TXT-BREAK-2, test/fixtures/
 * linebreak/chrome145-break-all.json at width 0 and parity fixture text-break-hyphen-lato at real widths, under keep-all, which
 * breaks as normal here, and break-all). The line start is the fitter's (hyphenLeads, shaping.ts itemBreakable); this static
 * answer reads every opportunity as a line start, as min-content does (HandleTextForFastMinContent gives the hyphen and the
 * letter one segment when the hyphen follows an opportunity). out holds the opportunities before position i.
 */
function hyphenLetterBreaks(cps: readonly number[], i: number, out: readonly number[]): boolean {
  return i >= 2 && (out.length === 0 || (out[out.length - 1] as number) !== i - 1) && latinBreakClass(cps[i - 2] as number) !== LC_GL;
}

/** The positions after a hyphen-minus before a Latin-1 letter whose break holds unless the line starts at the hyphen (hyphenLetterBreaks). */
function hyphenLeads(cps: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 2; i < cps.length; i++) {
    const cur = cps[i] as number;
    if ((cps[i - 1] as number) !== HYPHEN_MINUS || cur <= 0x7f || cur > 0xff || latinBreakClass(cur) !== LC_AL) continue;
    const before = latinBreakClass(cps[i - 2] as number);
    if (before !== LC_SP && before !== LC_ZW && before !== LC_GL) out.push(i);
  }
  return out;
}

/**
 * lineBreakOpportunitiesWith (linebreak.ts) on the code points latinBreakClass covers: a space run breaks after its end; ASCII
 * pairs read Blink's ASCII table with the hyphen-before-digit rule; Latin-1 pairs read ICU's rule on the pair alone
 * (LineBreakData::FillFromIcu); any other pair reads UAX #14 over the whole run. Returns code point positions where a line may
 * start; a code point outside the set is refused.
 */
export function latinOpportunities(box: LayoutBox, cps: readonly number[], wrap: boolean, faults: LineBreakFaults): number[] {
  const out: number[] = [];
  for (const cp of cps) if (latinBreakClass(cp) < 0) unsupported('line-break', box.id, 'css-text-3 §5', `U+${cp.toString(16).toUpperCase()} is outside the code points the line breaker decides`);
  if (!wrap) return out;
  let full: boolean[] = [];
  let haveFull = false;
  for (let i = 1; i < cps.length; i++) {
    const cur = cps[i] as number;
    const last = cps[i - 1] as number;
    if (cur === SPACE) continue;
    if (last === SPACE) {
      out.push(i);
      continue;
    }
    let decided = false;
    let breaks = false;
    if (last >= 0x21 && cur >= 0x21) {
      if (last === HYPHEN_MINUS && cur <= 0x7f && cur >= 0x30 && cur <= 0x39) {
        decided = true;
        breaks = !faults.noHyphenDigitBreak && i >= 2 && isAsciiAlphanumeric(cps[i - 2] as number);
      } else if (last === HYPHEN_MINUS && cur > 0x7f && cur <= 0xff && latinBreakClass(cur) === LC_AL) {
        decided = true;
        breaks = hyphenLetterBreaks(cps, i, out);
      } else if (last <= 0xff && cur <= 0xff) {
        decided = true;
        if (last <= 0x7f && cur <= 0x7f) breaks = faults.breakAfterSolidus && last === SOLIDUS && isAsciiAlphanumeric(cur) ? true : asciiPairBreaks(last, cur);
        else breaks = latinBreaksAllowed([last, cur])[1] as boolean;
      }
    } else {
      decided = true;
      breaks = false;
    }
    if (!decided) {
      if (!haveFull) {
        full = latinBreaksAllowed(cps);
        haveFull = true;
      }
      breaks = full[i] as boolean;
    }
    if (breaks) out.push(i);
  }
  return out;
}

// word-break: break-all (TXT-BREAK-2): the soft wrap opportunities Chrome 145 gives between two code points of the Latin set,
// as a matrix of row classes (the code point before) and column classes (the code point after). Measured with the width-0 method
// over every pair of the set and 5,000 generated runs (test/fixtures/linebreak/chrome145-break-all.json); the pair alone decides
// every position but a hyphen-minus before a Latin-1 letter (hyphenLetterBreaks), and U+00AD, which the engine refuses here.
const BREAK_ALL_COLUMNS = 18;
/** The break-all row class of U+0020..U+007E (-1: U+0020, which the space rules decide). */
const BREAK_ALL_ROW_ASCII: readonly number[] = [
  -1, 0, 1, 2, 3, 0, 2, 4, 4, 5, 2, 5, 6, 7, 6, 5, 2, 2, 2, 2, 2, 2, 2, 2,
  2, 2, 6, 6, 2, 2, 2, 0, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
  2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 4, 8, 5, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
  2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 4, 9, 5, 2,
];
/** The break-all column class of U+0020..U+007E. */
const BREAK_ALL_COL_ASCII: readonly number[] = [
  -1, 0, 1, 2, 3, 4, 2, 1, 5, 0, 2, 6, 0, 7, 0, 0, 2, 2, 2, 2, 2, 2, 2, 2,
  2, 2, 0, 0, 8, 2, 2, 0, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
  2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 5, 9, 0, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
  2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 5, 7, 0, 2,
];
/** The break-all row class of U+00A0..U+00FF. */
const BREAK_ALL_ROW_LATIN1: readonly number[] = [
  4, 4, 0, 10, 10, 10, 2, 2, 2, 2, 2, 4, 2, 11, 2, 2, 0, 10, 2, 2, 4, 2, 2, 2,
  2, 2, 2, 4, 2, 2, 2, 4, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
  2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
  2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
];
/** The break-all column class of U+00A0..U+00FF. */
const BREAK_ALL_COL_LATIN1: readonly number[] = [
  10, 11, 12, 11, 11, 11, 13, 13, 13, 13, 13, 0, 13, 14, 13, 13, 12, 11, 13, 13, 11, 13, 13, 13,
  13, 13, 13, 0, 13, 13, 13, 11, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13,
  13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13,
  13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13,
];
/** The other code points of the Latin set, with their break-all row and column classes. */
const BREAK_ALL_EXTRA: readonly number[] = [0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2026, 0x2039, 0x203a, 0x2212, 0x202f, 0x200b];
const BREAK_ALL_ROW_EXTRA: readonly number[] = [12, 4, 12, 12, 13, 4, 4, 4, 4, 14, 4, 4, 10, 4, 15];
const BREAK_ALL_COL_EXTRA: readonly number[] = [15, 10, 15, 15, 16, 0, 0, 0, 0, 0, 0, 0, 11, 10, 17];
/** Whether a break-all line may break between a code point of row class r and one of column class c: BREAK_ALL[r * 18 + c]. */
const BREAK_ALL: readonly number[] = [
  0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0,
  0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 0, 1, 1, 1, 1, 0,
  0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0,
  0, 0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 0,
  0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 0,
  0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0,
  0, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0,
  0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 0,
  0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0,
  0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0,
  0, 0, 1, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 0, 0, 0,
  0, 0, 1, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 0, 1, 0,
  1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0,
];

function breakAllClass(cp: number, row: boolean): number {
  if (cp >= 0x20 && cp <= 0x7e) return (row ? BREAK_ALL_ROW_ASCII : BREAK_ALL_COL_ASCII)[cp - 0x20] as number;
  if (cp >= 0xa0 && cp <= 0xff) return (row ? BREAK_ALL_ROW_LATIN1 : BREAK_ALL_COL_LATIN1)[cp - 0xa0] as number;
  for (let i = 0; i < BREAK_ALL_EXTRA.length; i++) if ((BREAK_ALL_EXTRA[i] as number) === cp) return (row ? BREAK_ALL_ROW_EXTRA : BREAK_ALL_COL_EXTRA)[i] as number;
  return -1;
}

/**
 * The soft wrap opportunities of word-break: break-all over the Latin set (latinBreakClass): a space run breaks after its end, as
 * under normal, a hyphen-minus before a Latin-1 letter reads hyphenLetterBreaks, and every other position reads BREAK_ALL for the
 * pair. A code point outside the set and U+00AD, whose break Chrome shows with a hyphen, are refused.
 */
export function breakAllOpportunities(box: LayoutBox, cps: readonly number[], wrap: boolean): number[] {
  const out: number[] = [];
  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i] as number;
    if (latinBreakClass(cp) < 0) unsupported('line-break', box.id, 'css-text-3 §5', `U+${cp.toString(16).toUpperCase()} is outside the code points the line breaker decides`);
    if (cp === SOFT_HYPHEN) unsupported('word-break', box.id, 'css-text-3 §5.2', `word-break: break-all with a soft hyphen in ${box.id} is not measured`);
  }
  if (!wrap) return out;
  for (let i = 1; i < cps.length; i++) {
    const cur = cps[i] as number;
    const last = cps[i - 1] as number;
    if (cur === SPACE) continue;
    if (last === SPACE) {
      out.push(i);
      continue;
    }
    if (last === HYPHEN_MINUS && cur > 0x7f && cur <= 0xff && latinBreakClass(cur) === LC_AL) {
      if (hyphenLetterBreaks(cps, i, out)) out.push(i);
    } else if ((BREAK_ALL[breakAllClass(last, true) * BREAK_ALL_COLUMNS + breakAllClass(cur, false)] as number) === 1) out.push(i);
  }
  return out;
}

function isAsciiAlphanumeric(cp: number): boolean {
  return (cp >= 0x30 && cp <= 0x39) || (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a);
}

/**
 * The end of what items [start, end) show: after the last character that does not hang (css-text-3 §4.1.3). Spaces before a <br>
 * hang like spaces before a soft wrap (INL-P f2-after-space), and a <br> advances nothing.
 */
function visibleEndOf(ifc: Ifc, start: number, end: number): number {
  for (let i = end - 1; i >= start; i--) {
    const it = ifc.items[i] as Item;
    if ((it.kind === 'char' && !isHangingSpace(it.cp)) || it.kind === 'atomic') return i + 1;
  }
  return start;
}

/**
 * The advance of the characters and atomic inlines in items [start, end): each leaf's piece is measured as one run (Blink shapes per
 * text item), and atomic k advances adv[k].
 */
function width(ctx: Ctx, ifc: Ifc, adv: readonly LU[], start: number, end: number): LU {
  let total = ZERO;
  let i = start;
  while (i < end) {
    const it = ifc.items[i] as Item;
    if (it.kind === 'atomic') total = add(total, adv[it.atom] as LU);
    if (it.kind !== 'char') {
      i++;
      continue;
    }
    let text = '';
    let afterSpace = false;
    // Planted fault preservedSpaceCollapsed: a run of preserved spaces advances as one space.
    const collapseSpaces = ctx.faults.preservedSpaceCollapsed && ifc.mode !== 'collapse';
    while (i < end && (ifc.items[i] as Item).kind === 'char' && (ifc.items[i] as Item).leaf === it.leaf) {
      const ch = (ifc.items[i++] as Item).ch;
      if (!(collapseSpaces && ch === ' ' && afterSpace)) text += ch;
      afterSpace = ch === ' ';
    }
    const t = ifc.leaves[it.leaf] as TextLeaf;
    const m = ctx.measurer.measure(text, leafFontOf(t));
    if (!m.ok) {
      if (m.code === 'text-script') unsupported('text-script', t.id, 'notes/T056-txt1a-spec.md R4', m.reason);
      unsupported('text-glyph', t.id, 'css-fonts-4 §5', m.reason);
    }
    total = add(total, m.measure.width);
  }
  return total;
}

/**
 * R4: the min-content advance of the characters in items [start, end), as Blink's fast min-content path measures it
 * (line_breaker.cc HandleTextForFastMinContent): each leaf is one text item, and each leaf's piece is ShapeResult::CachedWidth of
 * its range in the leaf, the difference of the item's ceiled character positions.
 */
function cachedWidth(ctx: Ctx, ifc: Ifc, adv: readonly LU[], start: number, end: number): LU {
  let total = ZERO;
  let i = start;
  while (i < end) {
    const first = ifc.items[i] as Item;
    if (first.kind === 'atomic') total = add(total, adv[first.atom] as LU);
    if (first.kind !== 'char') {
      i++;
      continue;
    }
    let last = first;
    while (i < end && (ifc.items[i] as Item).kind === 'char' && (ifc.items[i] as Item).leaf === first.leaf) last = ifc.items[i++] as Item;
    const t = ifc.leaves[first.leaf] as TextLeaf;
    const seg = segmentAt(t, first.at);
    const m = ctx.measurer.measureRange(seg.text, first.at - seg.start, last.at + 1 - seg.start, leafFontOf(t));
    if (!m.ok) {
      if (m.code === 'text-script') unsupported('text-script', t.id, 'notes/T056-txt1a-spec.md R4', m.reason);
      unsupported('text-glyph', t.id, 'css-fonts-4 §5', m.reason);
    }
    total = add(total, m.measure.width);
  }
  return total;
}

type LineFeedSegment = { readonly text: string; readonly start: number };

/** The text between the preserved U+000A of a leaf that holds code point at, and the code point it starts at (the whole text for collapse text). */
function segmentAt(t: TextLeaf, at: number): LineFeedSegment {
  if (t.whiteSpaceCollapse === 'collapse') return { text: t.text, start: 0 };
  let start = 0;
  let k = 0;
  let text = '';
  for (const ch of t.text) {
    if (ch === '\n') {
      if (k >= at) return { text, start };
      start = k + 1;
      text = '';
    } else text += ch;
    k++;
  }
  return { text, start };
}

/** Whether items [start, end) hold a character, a <br>, a preserved U+000A or an atomic inline: a line without any is empty and makes no line box (Blink IsEmptyLine). */
function hasContent(ifc: Ifc, start: number, end: number): boolean {
  for (let i = start; i < end; i++) {
    const k = (ifc.items[i] as Item).kind;
    if (k === 'char' || k === 'br' || k === 'nl' || k === 'atomic') return true;
  }
  return false;
}

/** The end of the characters in items [start, end): after the last char item (spaces included), or start. */
function contentEndOf(ifc: Ifc, start: number, end: number): number {
  for (let i = end - 1; i >= start; i--) if ((ifc.items[i] as Item).kind === 'char') return i + 1;
  return start;
}

/**
 * Whether spaces at the end of a line hang (css-text-3 §4.1.3): collapsible spaces and pre-wrap's preserved spaces do (Blink
 * HandleTrailingSpaces, only for text that wraps); pre's and break-spaces spaces never do (planted faults trailingPreWrapNotHanging and breakSpacesHanging).
 */
function spacesHang(ctx: Ctx, ifc: Ifc): boolean {
  if (ifc.mode === 'preserve') return ifc.wrap && !ctx.faults.trailingPreWrapNotHanging;
  if (ifc.mode === 'break-spaces') return ctx.faults.breakSpacesHanging;
  return true;
}

/** The end of what the fit test measures of items [start, end): without the spaces that hang. */
function fitEndOf(ctx: Ctx, ifc: Ifc, start: number, end: number): number {
  return spacesHang(ctx, ifc) ? visibleEndOf(ifc, start, end) : contentEndOf(ifc, start, end);
}

/** The boundaries, then the end of the items as a final forced one. */
function endsOf(ifc: Ifc): Boundary[] {
  const out: Boundary[] = [];
  for (const b of ifc.boundaries) out.push(b);
  out.push({ at: ifc.items.length, forced: true });
  return out;
}

/** min-content's boundaries: under break-character (Ifc minAnywhere) every grapheme boundary too (HandleTextForFastMinContent). */
function minEndsOf(ifc: Ifc): Boundary[] {
  if (!ifc.minAnywhere) return endsOf(ifc);
  return mergeBoundaries(endsOf(ifc), ifc.graphemes);
}

// css-text-3 §5: greedy line breaking. A line takes segments between boundaries while they fit, and always its first; a forced
// boundary ends it. A line fits when its width without the hanging spaces passes Blink's fit test (linefit.ts fitsAvailable: at
// most the available width plus one LayoutUnit); the planted fault fitWithoutEpsilon drops that LayoutUnit. Items after the last
// <br> without a character make no line (Blink IsEmptyLine); an inline box that would start there is refused, as where Blink
// puts it is not measured. A context without any character or <br> has no line at all (INL-P f1-empty-root).
function breakLines(ctx: Ctx, ifc: Ifc, adv: readonly LU[], available: LU, indent: LU): Line[] {
  // Planted fault breakOffByOne: a line accepts one more glyph advance than fits, so breaks land one glyph late.
  const firstLeaf = ifc.leaves[0];
  let slack = ZERO;
  if (ctx.faults.breakOffByOne && firstLeaf !== undefined) {
    const glyph = ctx.measurer.measure('X', fontOf(firstLeaf.font));
    if (glyph.ok) slack = glyph.measure.width;
  }
  const fit: FitFaults = { noEpsilon: ctx.faults.fitWithoutEpsilon, breakInsideWord: false };
  // Planted fault breakAnywhereAlways: break-character opportunities from the start instead of only after an overflow.
  const always = ifc.anywhere && ctx.faults.breakAnywhereAlways;
  const ends = always ? mergeBoundaries(endsOf(ifc), ifc.graphemes) : endsOf(ifc);
  const limit = add(available, slack);
  const lines: Line[] = [];
  let start = 0;
  let k = 0;
  while (start < ifc.items.length) {
    if (!hasContent(ifc, start, ifc.items.length)) {
      for (let i = start; i < ifc.items.length && lines.length > 0; i++) {
        const it = ifc.items[i] as Item;
        if (it.kind === 'open') unsupported('inline-empty-line', (ifc.boxes[it.box] as InlineBox).id, 'CSS2 §9.4.2', `inline box ${(ifc.boxes[it.box] as InlineBox).id} starts on an empty line after the last line break`);
      }
      break;
    }
    let end = (ends[k] as Boundary).at;
    let forced = (ends[k] as Boundary).forced;
    k++;
    const firstEnd = end;
    // The indented line starts at its indent (LineBreaker position_), so its text fits in what the indent leaves.
    const lineLimit = indented(ctx, lines, lines.length) ? sub(limit, indent) : limit;
    while (!forced && k < ends.length) {
      const next = ends[k] as Boundary;
      if (!lineFits(ctx, ifc, adv, start, next.at, lineLimit, fit)) {
        // Planted fault emergencyBreakBeforeOpportunity: the next segment is broken at graphemes on this line instead of wrapping.
        if (ifc.anywhere && ctx.faults.emergencyBreakBeforeOpportunity) {
          const g = graphemeBreakIn(ctx, ifc, adv, start, end, next.at, lineLimit, fit);
          if (g > end) end = g;
        }
        break;
      }
      end = next.at;
      forced = next.forced;
      k++;
    }
    // line_breaker.cc:4182-4187 with RetryAfterOverflow (:4226-4250): when the line's first segment overflows (no opportunity fits)
    // and break_anywhere_if_overflow_ is set, the line is broken again at grapheme cluster boundaries; the last that fits ends it,
    // or the first one when none does. The next line starts there, at the same boundaries as before. HandleTrailingSpaces keeps the
    // collapsible spaces after a break-character break on this line, so a break before nothing but hanging space is no break.
    if (ifc.anywhere && !always && end === firstEnd && !lineFits(ctx, ifc, adv, start, end, lineLimit, fit)) {
      const g = graphemeBreakIn(ctx, ifc, adv, start, start, end, lineLimit, fit);
      if (g > start && visibleEndOf(ifc, g, end) > g) {
        end = g;
        forced = false;
        k--;
      }
    }
    lines.push({ start, end, visibleEnd: visibleEndOf(ifc, start, end), pieces: [], forced, justified: null });
    start = end;
  }
  return lines;
}

/** Whether items [start, end) fit a line of the limit width without their hanging spaces (linefit.ts fitsAvailable). */
function lineFits(ctx: Ctx, ifc: Ifc, adv: readonly LU[], start: number, end: number, limit: LU, fit: FitFaults): boolean {
  return fitsAvailable(toPx(width(ctx, ifc, adv, start, fitEndOf(ctx, ifc, start, end))), limit, fit);
}

/**
 * The break-character end of a line from start that breaks inside items [from, to): the last grapheme boundary there that fits,
 * or the first one after start when none fits and from is start (the overflowing first cluster stays on the line); else from.
 */
function graphemeBreakIn(ctx: Ctx, ifc: Ifc, adv: readonly LU[], start: number, from: number, to: number, limit: LU, fit: FitFaults): number {
  let best = from;
  let first = -1;
  for (const g of ifc.graphemes) {
    if (g.at <= from || g.at >= to) continue;
    if (first < 0) first = g.at;
    if (lineFits(ctx, ifc, adv, start, g.at, limit, fit)) best = g.at;
  }
  if (best === from && from === start && first >= 0) return first;
  return best;
}

/** Whether ShapeLine must reshape a line end at a space (LineInfo::ComputeNeedsAccurateEndPosition): text-align off the start side. */
function needsAccurateEnd(ctx: Ctx, box: LayoutBox): boolean {
  const a = box.style.textAlign;
  const rtl = directionOf(ctx, box) === 'rtl';
  return a === 'end' || a === 'center' || a === '-webkit-center' || a === 'justify' || (a === 'left' && rtl) || (a === 'right' && !rtl);
}

/** The next char after item i (skipping tags), or -1 at a <br> or the end. */
function nextCharAfter(ifc: Ifc, i: number): number {
  for (let j = i + 1; j < ifc.items.length; j++) {
    const it = ifc.items[j] as Item;
    if (it.kind === 'char') return j;
    if (it.kind === 'br' || it.kind === 'nl') return -1;
  }
  return -1;
}

function prevCharBefore(ifc: Ifc, i: number): number {
  for (let j = i - 1; j >= 0; j--) {
    const it = ifc.items[j] as Item;
    if (it.kind === 'char') return j;
    if (it.kind === 'br' || it.kind === 'nl') return -1;
  }
  return -1;
}

function fragmentStartAt(ifc: Ifc, i: number): boolean {
  for (const f of ifc.fragmentStarts) if (f === i) return true;
  return false;
}

function leadAt(ifc: Ifc, i: number): boolean {
  for (const o of ifc.leadItems) if (o === i) return true;
  return false;
}

function opportunityAt(ifc: Ifc, i: number): boolean {
  for (const o of ifc.opportunityItems) if (o === i) return true;
  return false;
}

/** The formatting context as LineBreaker items (shaping.ts BreakItem): one text item per leaf, its tags and <br>s; and their first item indices. */
type ShapedItems = { readonly items: readonly BreakItem[]; readonly firstItem: readonly number[]; readonly graphemes: readonly (readonly number[])[]; readonly graphemeAtEnd: readonly boolean[] };

function graphemeAt(ifc: Ifc, i: number): boolean {
  for (const g of ifc.graphemeItems) if (g === i) return true;
  return false;
}

function shapedItemsOf(ctx: Ctx, ifc: Ifc): ShapedItems {
  const items: BreakItem[] = [];
  const firstItem: number[] = [];
  // TXT2-a: each item's break-character opportunities (grapheme cluster starts inside it, and whether one follows its end).
  const graphemes: (readonly number[])[] = [];
  const graphemeAtEnd: boolean[] = [];
  let offset = 0;
  let i = 0;
  while (i < ifc.items.length) {
    const it = ifc.items[i] as Item;
    if (it.kind === 'char') {
      const first = i;
      // One text item per leaf, or per run of a leaf between its preserved U+000A and its leading-space breaks (InlineItemsBuilder).
      let text = '';
      while (i < ifc.items.length && (ifc.items[i] as Item).kind === 'char' && (ifc.items[i] as Item).leaf === it.leaf && (i === first || !fragmentStartAt(ifc, i))) text += (ifc.items[i++] as Item).ch;
      const t = ifc.leaves[it.leaf] as TextLeaf;
      const s = ctx.measurer.shaped(text, leafFontOf(t));
      if (!s.ok) {
        if (s.code === 'text-script') unsupported('text-script', t.id, 'notes/T056-txt1a-spec.md R4', s.reason);
        unsupported('text-glyph', t.id, 'css-fonts-4 §5', s.reason);
      }
      if (s.result.end !== i - first) unsupported('text-glyph', t.id, 'css-fonts-4 §5', `${t.id} holds a code point outside the Basic Multilingual Plane`);
      const opps: number[] = [];
      for (let o = 1; o < i - first; o++) if (opportunityAt(ifc, first + o)) opps.push(o);
      const leads: number[] = [];
      for (let o = 1; o < i - first; o++) if (leadAt(ifc, first + o)) leads.push(o);
      // CanBreakAfter: an opportunity before the next char; none before a <br> (UAX #14 LB6); the end of the text is one.
      const next = nextCharAfter(ifc, i - 1);
      let atEnd = next >= 0 ? opportunityAt(ifc, next) : true;
      if (next < 0) for (let j = i; j < ifc.items.length && (ifc.items[j] as Item).kind !== 'char'; j++) if ((ifc.items[j] as Item).kind === 'br' || (ifc.items[j] as Item).kind === 'nl') atEnd = false;
      if (next >= 0 && leadAt(ifc, next)) leads.push(i - first);
      items.push({ kind: 'text', item: s.item, result: s.result, opportunities: opps, atEnd, leads, offset });
      firstItem.push(first);
      const gs: number[] = [];
      for (let o = 1; o < i - first; o++) if (graphemeAt(ifc, first + o)) gs.push(o);
      graphemes.push(gs);
      graphemeAtEnd.push(next >= 0 ? graphemeAt(ifc, next) : atEnd);
      offset = offset + (i - first);
      continue;
    }
    if (it.kind === 'open') items.push({ kind: 'open', offset });
    else if (it.kind === 'close') {
      const before = prevCharBefore(ifc, i);
      const after = nextCharAfter(ifc, i);
      items.push({ kind: 'close', offset, spaceBefore: before >= 0 && (ifc.items[before] as Item).cp === SPACE, spaceAfter: after >= 0 && (ifc.items[after] as Item).cp === SPACE });
    } else {
      items.push({ kind: 'br', offset });
      offset++;
    }
    firstItem.push(i);
    graphemes.push([]);
    graphemeAtEnd.push(false);
    i++;
  }
  return { items, firstItem, graphemes, graphemeAtEnd };
}

/** The item index of a LineBreaker position. */
function itemIndexOf(ifc: Ifc, s: ShapedItems, index: number, offset: number): number {
  if (index >= s.items.length) return ifc.items.length;
  return (s.firstItem[index] as number) + ((s.items[index] as BreakItem).kind === 'text' ? offset : 0);
}

/** Notes why the layout's measuring calls can change with the root width, for the plan recorder (layout.ts widthDependence). */
function widthDepends(ctx: Ctx, why: string): void {
  if (ctx.widthDependence.length === 0) ctx.widthDependence.push(why);
}

// css-text-3 §5 for real-font text: Blink's LineBreaker over the shaped leaves (shaping.ts breakItemLines), with its fit test
// (one LayoutUnit of epsilon; planted fault fitWithoutEpsilon drops it) and ShapeLine's reshaping at line edges. A line's text
// results keep their inline sizes, which place the pieces.
function breakShapedLines(ctx: Ctx, box: LayoutBox, ifc: Ifc, available: LU, indent: LU, atWidth: boolean): Line[] {
  const firstLeaf = ifc.leaves[0];
  let slack = ZERO;
  if (ctx.faults.breakOffByOne && firstLeaf !== undefined) {
    const glyph = ctx.measurer.measure('X', fontOf(firstLeaf.font));
    if (glyph.ok) slack = glyph.measure.width;
  }
  const s = shapedItemsOf(ctx, ifc);
  const wrap = firstLeaf === undefined || firstLeaf.textWrapMode === 'wrap';
  const anywhere: AnywhereBreak = { anywhere: ifc.anywhere, always: ifc.anywhere && ctx.faults.breakAnywhereAlways, graphemes: s.graphemes, graphemeAtEnd: s.graphemeAtEnd };
  if (atWidth && wrap && ctx.widthDependence.length === 0) {
    const why = breakMayShape(s.items, needsAccurateEnd(ctx, box), anywhere, ctx.lineEdges === 'width');
    if (why !== null) widthDepends(ctx, `${box.id}: ${why}`);
    else if (ctx.lineEdges === 'shape') shapeEveryUnsafeEdge(s.items, anywhere);
  }
  const r = breakItemLines(s.items, add(available, slack), wrap, needsAccurateEnd(ctx, box), !ctx.faults.fitWithoutEpsilon, ifc.mode === 'preserve', indent, ctx.faults.indentEveryLine, ctx.faults.indentAfterBr, anywhere);
  if (!r.ok) unsupported('line-break', box.id, 'css-text-3 §5', r.reason);
  const lines: Line[] = [];
  let start = 0;
  for (const bl of r.lines) {
    if (!hasContent(ifc, start, ifc.items.length)) break;
    const end = itemIndexOf(ifc, s, bl.nextItem, bl.nextOffset);
    lines.push({ start, end, visibleEnd: visibleEndOf(ifc, start, end), pieces: piecesOf(ifc, s, bl), forced: bl.forced, justified: null });
    start = end;
  }
  for (let i = start; i < ifc.items.length && lines.length > 0; i++) {
    const it = ifc.items[i] as Item;
    if (it.kind === 'open') unsupported('inline-empty-line', (ifc.boxes[it.box] as InlineBox).id, 'CSS2 §9.4.2', `inline box ${(ifc.boxes[it.box] as InlineBox).id} starts on an empty line after the last line break`);
  }
  return lines;
}

function piecesOf(ifc: Ifc, s: ShapedItems, bl: BrokenLine): ShapedPiece[] {
  const out: ShapedPiece[] = [];
  for (let k = 0; k < bl.results.length; k++) {
    const res = bl.results[k] as BreakResult;
    const it = s.items[res.index] as BreakItem;
    if (it.kind !== 'text' || res.end === res.start) continue;
    const from = (s.firstItem[res.index] as number) + res.start;
    const to = (s.firstItem[res.index] as number) + res.end;
    const visibleWidth = bl.visibleWidths[k] as LU;
    // pre-wrap's hanging spaces are a result of their own, which shows nothing of its width (breakItemLines).
    const own = ifc.mode === 'preserve' && visibleWidth === ZERO && res.width !== ZERO;
    const hangs = visibleWidth !== res.width && (ifc.items[to - 1] as Item).cp === SPACE;
    out.push({ from, to, visibleTo: own ? to : hangs ? to - 1 : to, width: res.width, visibleWidth, hangs: own, item: it.item, view: res.view, offset: res.start });
  }
  return out;
}

/**
 * The advance of items [start, end) of a line: an Ahem line measures its leaf pieces (width); a real-font line sums the inline
 * sizes of its text results there, a result cut at its hanging trailing space taking its size without it.
 */
function spanWidth(ctx: Ctx, ifc: Ifc, adv: readonly LU[], line: Line, start: number, end: number): LU {
  if (line.justified !== null) return justifiedSpan(line.justified, start, end);
  if (!ifc.shaped) return width(ctx, ifc, adv, start, end);
  let total = ZERO;
  for (const p of line.pieces) {
    if (p.from < start || p.from >= end) continue;
    if (end >= p.to) total = add(total, p.width);
    else if (end >= p.visibleTo) total = add(total, p.visibleWidth);
    else throw new Error(`a span of items [${start}, ${end}) cuts the text result [${p.from}, ${p.to})`);
  }
  return total;
}

/** Character::TreatAsSpace: the characters text-justify auto expands after in Latin text (CheckJustificationOpportunity). */
function treatAsSpace(cp: number): boolean {
  return cp === SPACE || cp === TAB || cp === LINE_FEED || cp === NO_BREAK_SPACE;
}

// Character::IsCJKIdeographOrSymbol (Blink 145 character_property_data.h kIsCJKIdeographOrSymbolRanges and
// kIsCJKIdeographOrSymbolArray, with every Emoji_Presentation code point the generator adds; U+2695-2696 lies inside U+2300-2BFF): text-justify auto gives such a
// character an opportunity on each side (CheckJustificationOpportunity). The two emoji spans are a superset of
// Emoji_Presentation, so a code point that may be in Blink's set is never missed.
const CJK_IDEOGRAPH_OR_SYMBOL_RANGES: readonly number[] = [
  0x2156, 0x215a, 0x2160, 0x216b, 0x2170, 0x217b,
  // Every range and value from U+2300 through U+2BFF, with Emoji_Presentation there, taken whole.
  0x2300, 0x2bff,
  0x2e80, 0x2fdf, 0x2ff0, 0x302d, 0x3031, 0x312f, 0x3190, 0x31bf, 0x31c0, 0x31ef, 0x3200, 0x33ff, 0x3400, 0x4dbf, 0x4dc0, 0x4dff,
  0x4e00, 0x9fff, 0xf860, 0xf862, 0xf900, 0xfaff, 0xfe30, 0xfe6f, 0xff00, 0xff0c, 0xff0e, 0xff1a, 0xff1f, 0xffef, 0x16fe0, 0x16fff,
  0x17000, 0x187ff, 0x18800, 0x18aff, 0x1b000, 0x1b0ff, 0x1b100, 0x1b12f, 0x1b170, 0x1b2ff,
  // Every emoji range and value, with Emoji_Presentation, taken whole.
  0x1f000, 0x1faff,
  0x20000, 0x2ffff,
];
const CJK_IDEOGRAPH_OR_SYMBOL_VALUES: readonly number[] = [
  0x2c7, 0x2ca, 0x2cb, 0x2d9, 0x2020, 0x2021, 0x2030, 0x203b, 0x203c, 0x2042, 0x2047, 0x2048, 0x2049, 0x2051, 0x20dd, 0x20de,
  0x2100, 0x2103, 0x2105, 0x2109, 0x210a, 0x2113, 0x2116, 0x2121, 0x212b, 0x213b, 0x2150, 0x2151, 0x2152, 0x217f, 0x2189, 0xfe10,
  0xfe11, 0xfe12, 0xfe19, 0xff1d,
];

/** True when Blink may give cp CJK justification opportunities (a superset of Character::IsCJKIdeographOrSymbol). */
export function maybeCjkIdeographOrSymbol(cp: number): boolean {
  if (cp < 0x2c7) return false;
  for (let k = 0; k + 1 < CJK_IDEOGRAPH_OR_SYMBOL_RANGES.length; k += 2) {
    if (cp >= (CJK_IDEOGRAPH_OR_SYMBOL_RANGES[k] as number) && cp <= (CJK_IDEOGRAPH_OR_SYMBOL_RANGES[k + 1] as number)) return true;
  }
  for (const v of CJK_IDEOGRAPH_OR_SYMBOL_VALUES) if (cp === v) return true;
  return false;
}

// css-text-3 §7.3 and §7.4 with text-align-last and text-justify at their initial auto, as Blink 145 justifies Latin text
// (ApplyJustificationInternal, justification_utils.cc 398-492; ShapeResultSpacing::ExpansionSetup and NextExpansion,
// shape_result_spacing.cc 34-117; CheckJustificationOpportunity, justification_opportunity.cc 35-123). Every line but the last and
// one ending in a forced break expands when it has free space: each space or no-break space in its visible content is one
// opportunity after it; the free space in 16.16 (InlineLayoutUnit) divided by the count, truncated, goes to each opportunity in
// logical order and the last takes what is left. A line without an opportunity, or without free space, is start-aligned.
function justifyLine(ctx: Ctx, box: LayoutBox, ifc: Ifc, adv: readonly LU[], line: Line, last: boolean, available: LU): Justified | null {
  if (box.style.textAlign !== 'justify' || last || line.forced) return null;
  const free = sub(available, spanWidth(ctx, ifc, adv, line, line.start, line.visibleEnd));
  if (free <= 0) return null;
  // TXT2-b with TXT2: Blink applies letter and word spacing and expansion in one ShapeResultSpacing pass, which no Chrome case covers yet.
  for (let i = line.start; i < line.end; i++) {
    const it = ifc.items[i] as Item;
    if (it.kind === 'char' && leafFontOf(ifc.leaves[it.leaf] as TextLeaf).letterSpacing !== 0) unsupported('text-align', box.id, 'css-text-3 §7.3', `text-align: justify on a line with letter-spacing (${(ifc.leaves[it.leaf] as TextLeaf).id}) is not proven against Chrome`);
    if (it.kind === 'char' && leafFontOf(ifc.leaves[it.leaf] as TextLeaf).wordSpacing !== 0) unsupported('text-align', box.id, 'css-text-3 §7.3', `text-align: justify on a line with word-spacing (${(ifc.leaves[it.leaf] as TextLeaf).id}) is not proven against Chrome`);
    if (it.kind === 'char' && (ifc.leaves[it.leaf] as TextLeaf).smallCaps) unsupported('text-align', box.id, 'css-text-3 §7.3', `text-align: justify on a line with small caps (${(ifc.leaves[it.leaf] as TextLeaf).id}) is not proven against Chrome`);
  }
  // Blink expands around a CJK ideograph or symbol too (both sides, text-justify auto on 16-bit text); no fixture proves that,
  // so a line holding one, its hanging end included, is refused rather than given Latin-only opportunities.
  for (let i = line.start; i < line.end; i++) {
    const it = ifc.items[i] as Item;
    if (it.kind === 'char' && maybeCjkIdeographOrSymbol(it.cp)) unsupported('text-align', box.id, 'css-text-3 §7.3', `text-align: justify on a line holding U+${it.cp.toString(16).toUpperCase()}, a CJK ideograph or symbol Chrome expands around, is not proven against Chrome`);
  }
  let count = 0;
  let first = -1;
  let final = -1;
  for (let i = line.start; i < line.visibleEnd; i++) {
    const it = ifc.items[i] as Item;
    if (it.kind !== 'char') continue;
    if (first < 0) first = i;
    final = i;
    if (it.cp === TAB || it.cp === LINE_FEED) unsupported('text-align', box.id, 'css-text-3 §7.3', 'text-align: justify on a line holding a preserved tab or line feed is not proven against Chrome');
    if (treatAsSpace(it.cp)) count++;
  }
  if (first < 0) return null;
  // Blink counts an opportunity at a line's edge differently from where it spends it (allows_leading_expansion and
  // allows_trailing_expansion false); collapsible white space never puts one there, and no fixture measures one.
  if (treatAsSpace((ifc.items[first] as Item).cp) || treatAsSpace((ifc.items[final] as Item).cp)) unsupported('text-align', box.id, 'css-text-3 §7.3', 'text-align: justify on a line that starts or ends with a space Chrome keeps is not proven against Chrome');
  if ((ifc.items[final] as Item).cp === SOFT_HYPHEN) unsupported('text-align', box.id, 'css-text-3 §7.3', 'text-align: justify on a hyphenated line is not proven against Chrome');
  if (count === 0) return null;
  const total = free * 1024;
  const each = inlineDivInt(total, count);
  const expansions: number[] = [];
  let seen = 0;
  for (let i = line.start; i < line.visibleEnd; i++) {
    const it = ifc.items[i] as Item;
    if (it.kind === 'char' && treatAsSpace(it.cp)) {
      seen++;
      expansions.push(seen === count ? total - (count - 1) * each : each);
    } else expansions.push(0);
  }
  const runs = ifc.shaped ? shapedJustifiedRuns(line, expansions) : ahemJustifiedRuns(box, ifc, line, expansions);
  return { runs, expansions };
}

/**
 * Ahem runs after expansion: each glyph's 16.16 advance (its whole ems times the instance size, which must be exact in 16.16) and
 * the expansions after it summed exactly, as float, then LayoutUnit::FromFloatCeil (ShapeResult::SnappedWidth).
 */
function ahemJustifiedRuns(box: LayoutBox, ifc: Ifc, line: Line, expansions: readonly number[]): JustifiedRun[] {
  const runs: JustifiedRun[] = [];
  let i = line.start;
  while (i < line.visibleEnd) {
    const it = ifc.items[i] as Item;
    if (it.kind !== 'char') {
      i++;
      continue;
    }
    const from = i;
    const t = ifc.leaves[it.leaf] as TextLeaf;
    const em = floatToInlineRaw(platformFontSize(t.font.size));
    if (!Number.isInteger(em)) unsupported('text-align', box.id, 'css-text-3 §7.3', `text-align: justify needs ${t.id}'s glyph advance exact in 16.16, and ${platformFontSize(t.font.size)}px is not`);
    let raw = 0;
    while (i < line.visibleEnd && (ifc.items[i] as Item).kind === 'char' && (ifc.items[i] as Item).leaf === it.leaf) {
      const k = coveredIndex((ifc.items[i] as Item).cp);
      const units = k < 0 ? undefined : AHEM_FONT_DATA.advances[k];
      if (units === undefined) unsupported('text-glyph', t.id, 'css-fonts-4 §5', `U+${(ifc.items[i] as Item).cp.toString(16).toUpperCase()} is not an Ahem glyph`);
      raw = raw + (units / AHEM_FONT_DATA.unitsPerEm) * em + (expansions[i - line.start] as number);
      i++;
    }
    runs.push({ from, to: i, width: fromPxCeil(inlineToFloat(raw)) });
  }
  return runs;
}

/** Real-font runs after expansion: each text result's view without its hanging space, with the expansions (justifiedViewWidth). */
function shapedJustifiedRuns(line: Line, expansions: readonly number[]): JustifiedRun[] {
  const runs: JustifiedRun[] = [];
  for (const p of line.pieces) {
    if (p.from < line.start || p.visibleTo > line.visibleEnd) throw new Error(`the text result [${p.from}, ${p.to}) is outside its line`);
    if (p.view === null) throw new Error(`the text result [${p.from}, ${p.to}) has no view`);
    const view = p.visibleTo < p.to ? subView(p.view, p.offset, p.offset + (p.visibleTo - p.from)) : p.view;
    const own: number[] = [];
    for (let i = p.from; i < p.visibleTo; i++) own.push(expansions[i - line.start] as number);
    runs.push({ from: p.from, to: p.visibleTo, width: justifiedViewWidth(p.item, view, p.offset, own) });
  }
  return runs;
}

/** The inline size of items [start, end) of a justified line: its runs that start there, each whole. */
function justifiedSpan(j: Justified, start: number, end: number): LU {
  let total = ZERO;
  for (const r of j.runs) {
    if (r.from < start || r.from >= end) continue;
    if (end < r.to) throw new Error(`a span of items [${start}, ${end}) cuts the justified run [${r.from}, ${r.to})`);
    total = add(total, r.width);
  }
  return total;
}

/** LinePiece.shifts of char items [from, to) of a line: the expansions before each code point in the piece, in px. */
function shiftsOf(line: Line, from: number, to: number): number[] {
  const out: number[] = [];
  if (line.justified === null) return out;
  let raw = 0;
  for (let i = from; i < to; i++) {
    out.push(raw / 65536);
    raw = raw + (line.justified.expansions[i - line.start] as number);
  }
  return out;
}

// css-text-3 §7.1 (Blink LineOffsetForTextAlign): the line-left offset of a line with free space free. start and end map through
// the box's direction to left and right; center takes LayoutUnit / 2 from the left. A line wider than the box is start-aligned,
// so it overflows to the right in ltr and to the left in rtl.
function alignOffset(ctx: Ctx, box: LayoutBox, free: LU): LU {
  // A line justify does not expand (the last line, a line ending in a forced break, a full line or one without an expansion
  // opportunity) is start-aligned (Blink ApplyTextAlign, inline_layout_algorithm.cc 902-928, with text-align-last auto).
  const align = box.style.textAlign === 'justify' ? 'start' : box.style.textAlign === '-webkit-center' ? 'center' : box.style.textAlign;
  const rtl = directionOf(ctx, box) === 'rtl';
  if (free <= 0) return rtl ? free : ZERO;
  const physical = align === 'start' ? (rtl ? 'right' : 'left') : align === 'end' ? (rtl ? 'left' : 'right') : align;
  if (physical === 'left') return ZERO;
  if (physical === 'center') return divInt(free, 2);
  return free;
}

/**
 * Whether box b is on a line of items [start, end): it holds visible content or a <br> there, or it holds none anywhere and opens
 * there (an empty box, INL-P f1-empty-box). A box whose line holds only its open tag and hanging spaces is on the next line
 * instead (Blink RewindTrailingOpenTags, INL-P f3-box-space-inside).
 */
function boxOnLine(ifc: Ifc, b: number, start: number, end: number): boolean {
  const first = ifc.firstContent[b] as number;
  if (first < 0) return (ifc.openAt[b] as number) >= start && (ifc.openAt[b] as number) < end;
  return first < end && (ifc.lastContent[b] as number) >= start;
}

/** The x of the pen before item i of a line, from the content-box left: tags and hanging spaces advance nothing. */
function penAt(ctx: Ctx, ifc: Ifc, adv: readonly LU[], line: Line, offset: LU, i: number): LU {
  return add(offset, spanWidth(ctx, ifc, adv, line, line.start, i < line.visibleEnd ? i : line.visibleEnd));
}

/**
 * The x of a <br> at item i: after the line's content, at the paragraph level, so in rtl at the line-left end of the content
 * (UAX #9 L1, INL-P f2-*).
 */
function breakX(ctx: Ctx, ifc: Ifc, adv: readonly LU[], line: Line, offset: LU, rtl: boolean, i: number): LU {
  return rtl ? offset : penAt(ctx, ifc, adv, line, offset, i);
}

/** The first <br> inside box b (between its tags) within items [start, end), or -1 when a visible character comes first or there is none. */
function onlyBreakIn(ifc: Ifc, b: number, start: number, end: number): number {
  const open = ifc.openAt[b] as number;
  const close = ifc.closeAt[b] as number;
  let br = -1;
  for (let i = open + 1 > start ? open + 1 : start; i < close && i < end; i++) {
    const it = ifc.items[i] as Item;
    if (it.kind === 'br' && br < 0) br = i;
    else if (it.kind === 'char' && !isHangingSpace(it.cp)) return -1;
  }
  return br;
}

/** score_line_break_context.h kMaxLinesForBalance and kMaxLinesForOptimal: the lines one balance or pretty pass takes. */
const MAX_LINES_FOR_BALANCE = 6;
const MAX_LINES_FOR_OPTIMAL = 4;

/**
 * css-text-4 §5.1 text-wrap-style: balance and pretty as Blink 145 lays them out (inline_layout_algorithm.cc LineBreakStrategy), from
 * the greedy lines of a context wrapStyleContext accepted. A greedy line that overflows suspends both passes (LineBreaker
 * HandleOverflow disables the score and bisect line breakers), and one line needs neither. balance initiates at the block start:
 * ScoreLineBreaker::BalanceBreakPoints when the paragraph ends within 6 lines, else, or when that finds too few break opportunities,
 * ParagraphLineBreaker::AttemptParagraphBalancing (bisectedLines). pretty runs ScoreLineBreaker::OptimalBreakPoints over a window of
 * 4 lines that slides with each line laid out, so only the paragraph's last 4 greedy lines are optimized, and only when the last one
 * is shorter than a third of the line and has no break opportunity (ShouldOptimize). Planted fault wrapStyleGreedy keeps the greedy
 * lines.
 */
function wrapStyleLines(ctx: Ctx, box: LayoutBox, ifc: Ifc, adv: readonly LU[], available: LU, greedy: Line[]): Line[] {
  const style = box.style.textWrapStyle;
  if (style.kind === 'auto') return greedy;
  if (ctx.faults.wrapStyleGreedy || greedy.length <= 1 || overflowingLine(ctx, ifc, adv, greedy, available)) return greedy;
  if (style.kind === 'balance') {
    if (greedy.length <= MAX_LINES_FOR_BALANCE) {
      const scored = scoredLines(ctx, box, ifc, adv, available, greedy, 0, style.zoom, true);
      if (scored !== null) return scored;
    }
    const bisected = bisectedLines(ctx, box, ifc, adv, available, greedy, style.zoom);
    return bisected === null ? greedy : bisected;
  }
  const last = greedy[greedy.length - 1] as Line;
  const lastWidth = clampNegativeToZero(width(ctx, ifc, adv, last.start, last.visibleEnd));
  if (!(lastWidth < divInt(available, 3)) || breaksInside(ifc, last)) return greedy;
  const from = greedy.length > MAX_LINES_FOR_OPTIMAL ? greedy.length - MAX_LINES_FOR_OPTIMAL : 0;
  const scored = scoredLines(ctx, box, ifc, adv, available, greedy, from, style.zoom, false);
  return scored === null ? greedy : scored;
}

/**
 * The contexts balance and pretty are proven in against Chrome: one Ahem text leaf in its block container's font directly in it
 * (no inline box, <br> or atomic inline), collapsed white space that wraps at normal opportunities, no spacing, soft
 * hyphen, small caps, text-indent, justification, line clamp or truncation, and no list marker. The compiler refuses the rest first
 * (analysis/computed-checks.ts checkTextWrapStyle).
 */
function wrapStyleContext(ctx: Ctx, box: LayoutBox, ifc: Ifc, indent: LU, kind: string): void {
  const leaf = ifc.leaves.length === 1 ? (ifc.leaves[0] as TextLeaf) : null;
  const strut = box.strut;
  let beside = '';
  if (leaf === null || ifc.boxes.length > 0 || ifc.brs.length > 0 || ifc.atomics.length > 0) beside = 'beside anything but one text run';
  else if (ifc.shaped || leaf.font.family !== AHEM_FACE_ID) beside = 'in a real face';
  else if (strut === null || strut.font.family !== leaf.font.family || strut.font.size !== leaf.font.size) beside = 'in a font other than its block container\'s';
  else if (ifc.mode !== 'collapse' || !ifc.wrap) beside = 'with preserved white space or without wrapping';
  else if (ifc.anywhere || ifc.minAnywhere || leaf.overflowWrap !== 'normal' || leaf.wordBreak !== 'normal') beside = 'with overflow-wrap or word-break';
  else if (!zeroSpacing(leaf.letterSpacing) || !zeroSpacing(leaf.wordSpacing)) beside = 'with letter-spacing or word-spacing';
  else if (leaf.smallCaps) beside = 'in small caps';
  else if (holdsSoftHyphen(ifc)) beside = 'with a soft hyphen';
  else if (indent !== ZERO) beside = 'with text-indent';
  else if (box.style.textAlign === 'justify') beside = 'with text-align: justify';
  else if (box.style.lineClamp !== 0) beside = 'with -webkit-line-clamp';
  else if (box.style.textOverflow === 'ellipsis' && (box.style.overflowX !== 'visible' || box.style.overflowY !== 'visible')) beside = 'with text-overflow: ellipsis';
  else if (box.marker !== null) beside = 'with a list marker';
  if (beside !== '') unsupported('text-wrap-style', box.id, 'css-text-4 §5.1', `text-wrap-style: ${kind} on ${box.id} ${beside} is not proven against Chrome`);
}

function zeroSpacing(e: CalcExpr): boolean {
  return e.kind === 'px' && e.value === 0;
}

function holdsSoftHyphen(ifc: Ifc): boolean {
  for (const it of ifc.items) if (it.kind === 'char' && it.cp === SOFT_HYPHEN) return true;
  return false;
}

/** Whether a line overflows the available width (LineBreaker HandleOverflow): the greedy breaker put one segment on it that does not fit. */
function overflowingLine(ctx: Ctx, ifc: Ifc, adv: readonly LU[], lines: readonly Line[], available: LU): boolean {
  const fit: FitFaults = { noEpsilon: ctx.faults.fitWithoutEpsilon, breakInsideWord: false };
  for (const l of lines) if (!lineFits(ctx, ifc, adv, l.start, l.end, available, fit)) return true;
  return false;
}

/** LineBreaker::CanBreakInside(const LineInfo&) for a line of one text item: a break opportunity inside it, before its end. */
function breaksInside(ifc: Ifc, line: Line): boolean {
  for (const b of ifc.boundaries) if (b.at > line.start && b.at < line.end) return true;
  return false;
}

/**
 * ScoreLineBreaker::Optimize over lines [from, end) (the paragraph's last lines): their break candidates as
 * LineBreakCandidateContext::AppendLine and LineBreaker::AppendCandidates build them for one text item (a sentinel at the first
 * line's start, one candidate per break opportunity after it, and the end of the text), positions in float px from the first line's
 * start, then the score pass (text-wrap.ts). The lines before from stay; null
 * where the pass finds too few opportunities.
 */
function scoredLines(ctx: Ctx, box: LayoutBox, ifc: Ifc, adv: readonly LU[], available: LU, lines: readonly Line[], from: number, zoom: number, balanced: boolean): Line[] | null {
  const n = ifc.items.length;
  const first = (lines[from] as Line).start;
  const offsets: number[] = [first];
  for (const b of ifc.boundaries) if (b.at > first && b.at < n) offsets.push(b.at);
  offsets.push(n);
  // ShapeResult::CachedPositionForOffset: the advance sum from the item's start ceiled to a LayoutUnit, made relative to the first
  // line's start in float (SetBasePosition).
  const base = Math.fround(0 - toFloat(width(ctx, ifc, adv, 0, first)));
  const candidates: WrapCandidate[] = [{ offset: first, posNoBreak: 0, posIfBreak: 0, penalty: 0 }];
  for (let k = 1; k < offsets.length; k++) {
    const at = offsets[k] as number;
    const end = visibleEndOf(ifc, offsets[k - 1] as number, at);
    const posNoBreak = Math.fround(base + toFloat(width(ctx, ifc, adv, 0, at)));
    candidates.push({ offset: at, posNoBreak, posIfBreak: Math.fround(base + toFloat(width(ctx, ifc, adv, 0, end))), penalty: 0 });
  }
  const line = clampNegativeToZero(available);
  const fontSize = (box.strut as LineStrut).font.size;
  const points = scoreBreakPoints(candidates, toFloat(add(line, fromRaw(1))), linePenaltyOf(toFloat(line), fontSize, zoom), zoom, balanced);
  if (points === null) return null;
  const out: Line[] = [];
  for (let k = 0; k < from; k++) out.push(lines[k] as Line);
  let start = first;
  for (const p of points) {
    const end = offsets[p] as number;
    out.push({ start, end, visibleEnd: visibleEndOf(ifc, start, end), pieces: [], forced: end === n, justified: null });
    start = end;
  }
  return out;
}

/**
 * ParagraphLineBreaker::AttemptParagraphBalancing (paragraph_line_breaker.cc): gives up on text estimated at more than 12 lines (its
 * length over how many spaces fit a line) or laid out greedily in more than 6, else bisects the available width, from 80% of the
 * average line width up, in steps down to the zoom ceiled to a LayoutUnit, for the narrowest that keeps the greedy line count with no
 * line overflowing. The lines are the greedy ones at that width; null where it gives up. A one-line paragraph never comes here.
 */
function bisectedLines(ctx: Ctx, box: LayoutBox, ifc: Ifc, adv: readonly LU[], available: LU, greedy: readonly Line[], zoom: number): Line[] | null {
  if (!(available > ZERO)) return null;
  const font = (box.strut as LineStrut).font;
  const space = ctx.measurer.measure(' ', fontOf(font));
  if (!space.ok) return null;
  const spaceWidth = toFloat(space.measure.width);
  if (spaceWidth > 0) {
    // EstimateNumLines: the text content's length over the whole spaces a line holds, ceiled (a zero quotient gives up).
    const lineChars = Math.trunc(Math.fround(toFloat(available) / spaceWidth));
    if (lineChars <= 0) return null;
    const estimate = Math.trunc((textContentLength(ifc) + lineChars - 1) / lineChars);
    if (estimate > MAX_LINES_FOR_BALANCE * 2) return null;
  }
  const numLines = greedy.length;
  if (numLines > MAX_LINES_FOR_BALANCE) return null;
  let total = ZERO;
  for (const l of greedy) total = add(total, clampNegativeToZero(width(ctx, ifc, adv, l.start, l.visibleEnd)));
  const average = divInt(total, numLines);
  const epsilon = fromPxCeil(zoom);
  let lower = fromFloatRound(Math.fround(toFloat(average) * Math.fround(0.8)));
  let upper = available;
  while (add(lower, epsilon) < upper) {
    const middle = divInt(add(upper, lower), 2);
    const lines = breakLines(ctx, ifc, adv, middle, ZERO);
    if (lines.length <= numLines && !overflowingLine(ctx, ifc, adv, lines, middle)) upper = middle;
    else lower = middle;
  }
  return breakLines(ctx, ifc, adv, upper, ZERO);
}

/** The length of the context's text content (InlineItemsData text_content): its characters without the collapsible spaces at its edges. */
function textContentLength(ifc: Ifc): number {
  let first = -1;
  let last = -1;
  for (let i = 0; i < ifc.items.length; i++) {
    const it = ifc.items[i] as Item;
    if (it.kind !== 'char' || it.cp === SPACE) continue;
    if (first < 0) first = i;
    last = i;
  }
  return first < 0 ? 0 : last + 1 - first;
}

// css-text-3 §8.1 (Blink LineBreaker::ComputeTextIndent, line_breaker.cc 811-822): the indent of a block container's first formatted
// line, against the line's available inline size. What no Chrome case covers yet beside a nonzero indent is refused.
function textIndentOf(ctx: Ctx, box: LayoutBox, ifc: Ifc, available: LU): LU {
  const v = box.style.textIndent;
  if ((v.kind === 'px' || v.kind === 'percent') && v.value === 0) return ZERO;
  let beside = '';
  if (box.boxType === 'anonymous') beside = 'in an anonymous block';
  else if (ifc.mode !== 'collapse') beside = 'with preserved white space';
  else if (box.style.textAlign === 'justify') beside = 'with text-align: justify';
  else if (box.style.textOverflow === 'ellipsis' && (box.style.overflowX !== 'visible' || box.style.overflowY !== 'visible')) beside = 'with text-overflow: ellipsis';
  else if (ifc.atomics.length > 0) beside = 'beside an atomic inline';
  if (beside !== '') unsupported('text-indent', box.id, 'css-text-3 §8.1', `text-indent on ${box.id} ${beside} is not proven against Chrome`);
  return resolveLength(v, available, ctx.faults);
}

/**
 * Whether line n after lines takes the indent: only the first formatted line, not one after a <br> (ShouldApplyTextIndent,
 * line_breaker.cc 44-54). Planted faults indentEveryLine and indentAfterBr indent more.
 */
function indented(ctx: Ctx, lines: readonly Line[], n: number): boolean {
  const prev = n > 0 ? (lines[n - 1] as Line) : undefined;
  return prev === undefined || ctx.faults.indentEveryLine || (ctx.faults.indentAfterBr && prev.forced);
}

/** text-indent in an intrinsic size: a percentage is of nothing (0); planted fault indentPercentInIntrinsic takes it of the line's width. */
function intrinsicIndentOf(ctx: Ctx, box: LayoutBox, lineWidth: LU): LU {
  const v = box.style.textIndent;
  return resolveLength(v, ctx.faults.indentPercentInIntrinsic ? lineWidth : ZERO, ctx.faults);
}

/**
 * The line boxes of a block container's inline formatting context (CSS2 §10.8, css-text-3 §5 and §7.1), stacked by their own
 * heights from the content-box top. This is the one source of lines: layout, the native runtime, the break vectors and the
 * line-break reference all read it. A leaf that shows nothing on a line has no piece there.
 */
export function placeLines(ctx: Ctx, box: LayoutBox, available: LU): PlacedLine[] {
  const kept = ctx.placed.get(box);
  if (kept !== undefined) {
    for (const m of kept) {
      if (m.available === available && memoAnswers(ctx, m.sure)) {
        noteAgain(ctx, m.why);
        return m.lines;
      }
    }
  }
  const before = ctx.widthDependence.length;
  const lines = placeIfcLines(ctx, box, buildIfc(ctx, box), available);
  const memo: PlacedLinesMemo = { available, lines, why: notedSince(ctx, before), sure: before === 0 };
  if (kept === undefined) ctx.placed.set(box, [memo]);
  else kept.push(memo);
  return lines;
}

export function placeIfcLines(ctx: Ctx, box: LayoutBox, ifc: Ifc, available: LU): PlacedLine[] {
  if (box.style.multicol !== null) return multicolLines(ctx, box, ifc, available).lines.map((l) => l.line);
  return placeAtomicLines(ctx, box, ifc, layoutAtomics(ctx, ifc, available), available).map((l) => l.line);
}

/** A line box with its atomic inlines (by index into the formatting context's atomics), their border boxes and inline margins. */
export type HitLine = { readonly line: PlacedLine; readonly atomics: readonly number[]; readonly atomicRects: readonly Rect[]; readonly marginLefts: readonly LU[]; readonly marginRights: readonly LU[] };

/** placeLines with each line's atomic inlines, as layoutInline places them (a multi-column container refuses atomic inlines). */
export function placeHitLines(ctx: Ctx, box: LayoutBox, available: LU): HitLine[] {
  const ifc = buildIfc(ctx, box);
  const atoms = layoutAtomics(ctx, ifc, available);
  const lines = box.style.multicol === null ? placeAtomicLines(ctx, box, ifc, atoms, available) : multicolLines(ctx, box, ifc, available).lines;
  return lines.map((l): HitLine => {
    const lefts: LU[] = [];
    const rights: LU[] = [];
    for (const a of l.atomics) {
      lefts.push((atoms[a] as AtomicLayout).marginLeft);
      rights.push((atoms[a] as AtomicLayout).marginRight);
    }
    return { line: l.line, atomics: l.atomics, atomicRects: l.atomicRects, marginLefts: lefts, marginRights: rights };
  });
}

/** The lines of a multi-column container in their columns (multicol.ts), and the block size of its columns. */
type ColumnLines = { readonly lines: readonly AtomicLine[]; readonly height: LU };

/**
 * css-multicol-1 §3 and §7: the lines break at the column inline size, the columns are balanced over their block sizes, and each
 * column's lines move to its column: inline by the column's offset (from the content box's right edge in rtl), block to the top.
 */
function multicolLines(ctx: Ctx, box: LayoutBox, ifc: Ifc, available: LU): ColumnLines {
  const m = box.style.multicol as MulticolStyle;
  checkMulticolContext(box, ifc);
  const g = columnGeometry(m, box.style.columnGap, (box.strut as LineStrut).font.size, available);
  const lines = placeAtomicLines(ctx, box, ifc, [], g.width).map((l) => l.line);
  const columns = balanceColumns(lines.map((l) => l.height), g.count);
  const offsets = columnOffsets(g, columns.starts.length);
  const rtl = directionOf(ctx, box) === 'rtl';
  // A <br>'s rect keeps the first column's inline offset in every column: Chrome 145 reports a <br> on a later column's line at
  // its place in the first column, inline, and in its own column, block (measured, fixture multicol-ahem h3 and n; source not located).
  const first = rtl ? sub(available, g.width) : ZERO;
  const out: AtomicLine[] = [];
  for (let c = 0; c < columns.starts.length; c++) {
    const from = columns.starts[c] as number;
    const to = c + 1 < columns.starts.length ? (columns.starts[c + 1] as number) : lines.length;
    const offset = offsets[c] as LU;
    const dx = rtl ? sub(sub(available, offset), g.width) : offset;
    for (let j = from; j < to; j++) {
      const line = lines[j] as PlacedLine;
      out.push({ line: shiftLine(line, dx, sub(ZERO, (lines[from] as PlacedLine).top), first), atomics: [], atomicRects: [] });
    }
  }
  return { lines: out, height: columns.height };
}

function shiftRect(r: Rect, dx: LU, dy: LU): Rect {
  return { x: add(r.x, dx), y: add(r.y, dy), width: r.width, height: r.height };
}

/** A line moved by dx and dy, its <br> rects by breakDx and dy. */
function shiftLine(line: PlacedLine, dx: LU, dy: LU, breakDx: LU): PlacedLine {
  const pieces = line.pieces.map((p): LinePiece => ({ ...p, x: add(p.x, dx), top: add(p.top, dy) }));
  return { ...line, top: add(line.top, dy), baseline: add(line.baseline, dy), pieces, boxRects: line.boxRects.map((r) => shiftRect(r, dx, dy)), breakRects: line.breakRects.map((r) => shiftRect(r, breakDx, dy)) };
}

/**
 * The multi-column containers the engine lays out: one inline formatting context of collapsible text without inline boxes or
 * atomic inlines, an auto block size, a px or normal column gap, overflow visible and no line clamp. The compiler refuses the
 * rest; these guard the engine's own inputs.
 */
function checkMulticolContext(box: LayoutBox, ifc: Ifc): void {
  const s = box.style;
  const minHeight = s.minHeight;
  if (ifc.atomics.length > 0) refuseMulticol(box, 'holds an atomic inline');
  if (ifc.boxes.length > 0) refuseMulticol(box, 'holds an inline box');
  if (ifc.mode !== 'collapse') refuseMulticol(box, 'preserves white space');
  if (s.lineClamp !== 0) refuseMulticol(box, 'clamps its lines');
  if (s.overflowX !== 'visible' || s.overflowY !== 'visible') refuseMulticol(box, 'clips its overflow');
  const zeroMin = minHeight.kind === 'auto' || (minHeight.kind === 'px' && minHeight.value === 0);
  if (s.height.kind !== 'auto' || s.maxHeight.kind !== 'none' || !zeroMin) refuseMulticol(box, 'has a specified block size');
  if (s.columnGap.kind !== 'px' && s.columnGap.kind !== 'normal') refuseMulticol(box, 'has a percentage or calculated column gap');
  if (s.textIndent.kind !== 'px') refuseMulticol(box, 'has a percentage or calculated text-indent');
}

function refuseMulticol(box: LayoutBox, what: string): never {
  return unsupported('multicol', box.id, 'css-multicol-1 §3', `the multi-column container ${box.id} ${what}, which is not yet proven against Chrome`);
}

/** Lays out the atomic inlines of a formatting context whose content box is available wide (CSS2 §10.3.9). */
function layoutAtomics(ctx: Ctx, ifc: Ifc, available: LU): AtomicLayout[] {
  return ifc.atomics.map((a) => layoutAtomic(ctx, a, available));
}

function placeAtomicLines(ctx: Ctx, box: LayoutBox, ifc: Ifc, atoms: readonly AtomicLayout[], available: LU): AtomicLine[] {
  const adv = atoms.map((a) => a.advance);
  const indent = textIndentOf(ctx, box, ifc, available);
  const wrapStyle = box.style.textWrapStyle;
  if (wrapStyle.kind !== 'auto') wrapStyleContext(ctx, box, ifc, indent, wrapStyle.kind);
  if (wrapStyle.kind !== 'auto') widthDepends(ctx, `${box.id}: text-wrap-style ${wrapStyle.kind}`);
  if (box.style.lineClamp !== 0 || (box.style.textOverflow === 'ellipsis' && (box.style.overflowX !== 'visible' || box.style.overflowY !== 'visible'))) widthDepends(ctx, `${box.id}: a line can be truncated`);
  if (!ifc.shaped && ifc.leaves.length > 0) widthDepends(ctx, `${box.id}: lines are measured piece by piece`);
  const greedy = ifc.shaped ? breakShapedLines(ctx, box, ifc, available, indent, true) : breakLines(ctx, ifc, adv, available, indent);
  const broken = wrapStyle.kind === 'auto' ? greedy : wrapStyleLines(ctx, box, ifc, adv, available, greedy);
  const rtl = directionOf(ctx, box) === 'rtl';
  checkClampContext(ctx, box, ifc, atoms.length);
  checkTextBoxTrimContext(ctx, box, ifc, atoms.length);
  const out: AtomicLine[] = [];
  let top = ZERO;
  for (let n = 0; n < broken.length; n++) {
    const unjustified = broken[n] as Line;
    const lineIndent = indented(ctx, broken, n) ? indent : ZERO;
    if (ifc.mode !== 'collapse') {
      // TXT2-c with TXT2: Blink justifies a soft-wrapped preserved line around its preserved spaces, which no Chrome case covers yet.
      const lastItem = ifc.items[unjustified.end - 1] as Item | undefined;
      if (box.style.textAlign === 'justify' && n !== broken.length - 1 && !unjustified.forced && (lastItem === undefined || lastItem.kind !== 'nl')) {
        unsupported('text-align', box.id, 'css-text-3 §7.3', `text-align: justify on a wrapped line of preserved white space in ${box.id} is not proven against Chrome`);
      }
      const placed = placePreservedLine(ctx, box, ifc, adv, unjustified, available, top);
      out.push({ line: placed, atomics: [], atomicRects: [] });
      top = add(top, placed.height);
      continue;
    }
    const justified = justifyLine(ctx, box, ifc, adv, unjustified, n === broken.length - 1, available);
    const line: Line = justified === null ? unjustified : { start: unjustified.start, end: unjustified.end, visibleEnd: unjustified.visibleEnd, pieces: unjustified.pieces, forced: unjustified.forced, justified };
    // A justified line starts at its line-left edge in either direction (ApplyJustification returns inset / 2, zero outside ruby).
    // LineInfo::ComputeWidth counts the indent, which sits on the line's start side: before the text in ltr, after it in rtl.
    const aligned = justified === null ? alignOffset(ctx, box, sub(available, add(lineIndent, spanWidth(ctx, ifc, adv, line, line.start, line.visibleEnd)))) : ZERO;
    const offset = rtl && !ctx.faults.indentRtlFromLeft ? aligned : add(aligned, lineIndent);
    const on: number[] = [];
    for (let b = 0; b < ifc.boxes.length; b++) if (boxOnLine(ifc, b, line.start, line.end)) on.push(b);
    // CSS2 §10.8.1 with baseline alignment: the strut and every inline box on the line add their ascent and descent with their
    // half-leadings around one baseline (planted fault lineHeightIgnoresInlineBoxes keeps the strut's only).
    let above = ifc.strut.above;
    let below = ifc.strut.below;
    if (!ctx.faults.lineHeightIgnoresInlineBoxes) {
      for (const b of on) {
        above = max(above, (ifc.boxMetrics[b] as BoxMetrics).above);
        below = max(below, (ifc.boxMetrics[b] as BoxMetrics).below);
      }
    }
    // An atomic inline adds its margin box around its baseline (Blink logical_line_builder.cc:470-532).
    const onAtoms: number[] = [];
    for (let j = line.start; j < line.end; j++) {
      const it = ifc.items[j] as Item;
      if (it.kind !== 'atomic') continue;
      onAtoms.push(j);
      above = max(above, (atoms[it.atom] as AtomicLayout).above);
      below = max(below, (atoms[it.atom] as AtomicLayout).below);
    }
    const baseline = add(top, above);
    const height = add(above, below);
    const endX = penAt(ctx, ifc, adv, line, offset, line.visibleEnd);
    const pieces: LinePiece[] = [];
    let i = line.start;
    while (i < line.visibleEnd) {
      const it = ifc.items[i] as Item;
      if (it.kind !== 'char') {
        i++;
        continue;
      }
      const from = i;
      while (i < line.visibleEnd && (ifc.items[i] as Item).kind === 'char' && (ifc.items[i] as Item).leaf === it.leaf) i++;
      let through = i;
      while (through < line.end && (ifc.items[through] as Item).kind === 'char' && (ifc.items[through] as Item).leaf === it.leaf) through++;
      const t = ifc.leaves[it.leaf] as TextLeaf;
      const m = fontMetricsOf(ctx, t.id, t.font);
      // Planted fault fragmentFromLineTop: the leaf's content area starts at the line top instead of its baseline minus its ascent.
      const pieceTop = ctx.faults.fragmentFromLineTop ? top : sub(baseline, m.ascent);
      const visibleEnd = it.at + (i - from);
      pieces.push({ leaf: it.leaf, start: it.at, visibleEnd, end: it.at + (through - from), x: penAt(ctx, ifc, adv, line, offset, from), width: spanWidth(ctx, ifc, adv, line, from, i), top: pieceTop, ascent: m.ascent, descent: m.descent, shifts: shiftsOf(line, from, i), paintEnd: visibleEnd, truncated: false, truncatedWidth: ZERO });
    }
    const clamp = clampsLine(ctx, box, n, broken.length);
    const cut = clamp || truncates(ctx, box) ? truncatePieces(ctx, box, ifc, available, on, baseline, spanWidth(ctx, ifc, adv, line, line.start, line.visibleEnd), pieces, clamp && !ctx.faults.clampEllipsisMissingWhenLineFits) : null;
    // A <br>'s content area is its parent box's (Blink places the control item with the parent's text top and height).
    const breaks: number[] = [];
    const breakRects: Rect[] = [];
    for (let j = line.start; j < line.end; j++) {
      const it = ifc.items[j] as Item;
      if (it.kind !== 'br') continue;
      const p = it.box < 0 ? ifc.strut : (ifc.boxMetrics[it.box] as BoxMetrics);
      breaks.push(it.br);
      breakRects.push({ x: breakX(ctx, ifc, adv, line, offset, rtl, j), y: sub(baseline, p.ascent), width: ZERO, height: add(p.ascent, p.descent) });
    }
    // An inline box's fragment spans its content on the line over its own content area (INL-P f1-*): from its open tag, or the
    // line start when it continues, to its close tag, or the end of the line's content when it continues. A box whose only
    // content on the line is a <br> sits at the <br>.
    const boxRects: Rect[] = [];
    for (const b of on) {
      const bm = ifc.boxMetrics[b] as BoxMetrics;
      const open = ifc.openAt[b] as number;
      const close = ifc.closeAt[b] as number;
      let left = open >= line.start ? penAt(ctx, ifc, adv, line, offset, open) : offset;
      let right = close < line.end ? penAt(ctx, ifc, adv, line, offset, close) : endX;
      const br = onlyBreakIn(ifc, b, line.start, line.end);
      if (br >= 0) {
        left = breakX(ctx, ifc, adv, line, offset, rtl, br);
        right = left;
      }
      boxRects.push({ x: left, y: sub(baseline, bm.ascent), width: sub(right, left), height: add(bm.ascent, bm.descent) });
    }
    // An atomic inline's border box: after its margin at the pen, its margin-box top above the baseline by its ascent.
    const atomics: number[] = [];
    const atomicRects: Rect[] = [];
    for (const j of onAtoms) {
      const it = ifc.items[j] as Item;
      const a = atoms[it.atom] as AtomicLayout;
      atomics.push(it.atom);
      atomicRects.push({ x: add(penAt(ctx, ifc, adv, line, offset, j), a.marginLeft), y: add(sub(baseline, a.above), a.marginTop), width: a.frag.width, height: a.frag.height });
    }
    out.push({ line: { top, height, baseline, pieces: cut === null ? pieces : cut.pieces, boxes: on, boxRects, breaks, breakRects, ellipsis: cut === null ? null : cut.ellipsis }, atomics, atomicRects });
    top = add(top, height);
  }
  return trimLineStart(ctx, box, ifc, out);
}

/**
 * css-inline-3 §5.1 text-box-trim: trim-start (InlineLayoutAlgorithm::ApplyTextBoxTrim): the first formatted line's box starts at
 * its over edge, the strut font's ascent above its baseline (InlineBoxState::AdjustEdges, text-box-edge text or auto) instead of
 * the line's own ascent, and every later line follows it (BlockLayoutAlgorithm places each line after the one before).
 */
function trimLineStart(ctx: Ctx, box: LayoutBox, ifc: Ifc, lines: readonly AtomicLine[]): AtomicLine[] {
  const t = box.style.textBoxTrim;
  const first = lines[0];
  if (t === null || !t.start || first === undefined || ctx.faults.textBoxTrimIgnored) return [...lines];
  const dy = sub(ifc.strut.ascent, sub(first.line.baseline, first.line.top));
  return lines.map((l): AtomicLine => ({ line: trimShiftLine(l.line, dy), atomics: l.atomics, atomicRects: l.atomicRects.map((r) => trimShiftRect(r, dy)) }));
}

function trimShiftRect(r: Rect, dy: LU): Rect {
  return { x: r.x, y: add(r.y, dy), width: r.width, height: r.height };
}

function trimShiftEllipsis(e: LineEllipsis, dy: LU): LineEllipsis {
  return { ...e, top: add(e.top, dy) };
}

function trimShiftLine(line: PlacedLine, dy: LU): PlacedLine {
  const pieces = line.pieces.map((p): LinePiece => ({ ...p, top: add(p.top, dy) }));
  const ellipsis: LineEllipsis | null = line.ellipsis === null ? null : trimShiftEllipsis(line.ellipsis, dy);
  return { ...line, top: add(line.top, dy), baseline: add(line.baseline, dy), pieces, boxRects: line.boxRects.map((r) => trimShiftRect(r, dy)), breakRects: line.breakRects.map((r) => trimShiftRect(r, dy)), ellipsis };
}

/**
 * css-inline-3 §5.1 text-box-trim: trim-end (ApplyTextBoxTrim, SetTrimBlockEndBy): the block's content ends at the last line's under
 * edge, the strut font's descent below its baseline (text-box-edge text or auto) or the baseline itself (alphabetic,
 * FixedAlphabetic), instead of the line box's end. The amount the content's end moves up; zero without trim-end or lines.
 */
function trimmedLineEnd(ctx: Ctx, box: LayoutBox, ifc: Ifc, lines: readonly PlacedLine[]): LU {
  const t = box.style.textBoxTrim;
  const last = lines[lines.length - 1];
  if (t === null || !t.end || last === undefined || ctx.faults.textBoxTrimIgnored) return ZERO;
  const below = sub(add(last.top, last.height), last.baseline);
  return t.alphabetic ? below : sub(below, ifc.strut.descent);
}

/**
 * The text-box-trim containers the engine lays out: an in-flow, unfloated box that is not a grid item or a multi-column container,
 * holding one inline formatting context of collapsible text and inline boxes, with no atomic inline, line clamp or text-overflow
 * ellipsis. The compiler refuses the rest (analysis/text-box.ts); these guard the engine's own inputs.
 */
function checkTextBoxTrimContext(ctx: Ctx, box: LayoutBox, ifc: Ifc, atomics: number): void {
  if (box.style.textBoxTrim === null) return;
  const position = box.style.position;
  const float = box.style.float;
  const gridItem = box.style.gridItem;
  if (box.style.multicol !== null) unsupported('text-box-trim', box.id, 'css-inline-3 §5.1', `text-box-trim on the multi-column container ${box.id} is not yet proven against Chrome`);
  if (position !== 'static' && position !== 'relative') unsupported('text-box-trim', box.id, 'css-inline-3 §5.1', `text-box-trim on ${box.id}, which is position: ${position}, is not yet proven against Chrome`);
  if (float !== 'none') unsupported('text-box-trim', box.id, 'css-inline-3 §5.1', `text-box-trim on the float ${box.id} is not yet proven against Chrome`);
  if (gridItem !== null) unsupported('text-box-trim', box.id, 'css-inline-3 §5.1', `text-box-trim on the grid item ${box.id} is not yet proven against Chrome`);
  if (ifc.mode !== 'collapse') unsupported('text-box-trim', box.id, 'css-inline-3 §5.1', `text-box-trim on ${box.id}, whose white space is preserved, is not yet proven against Chrome`);
  if (atomics > 0) unsupported('text-box-trim', box.id, 'css-inline-3 §5.1', `text-box-trim on ${box.id}, which holds an atomic inline, is not yet proven against Chrome`);
  if (box.style.lineClamp !== 0) unsupported('text-box-trim', box.id, 'css-inline-3 §5.1', `text-box-trim on the line-clamp container ${box.id} is not yet proven against Chrome`);
  if (truncates(ctx, box)) unsupported('text-box-trim', box.id, 'css-inline-3 §5.1', `text-box-trim on ${box.id}, which truncates its lines with an ellipsis, is not yet proven against Chrome`);
}

/** Whether a block container truncates its overflowing lines (LayoutBlockFlow::ShouldTruncateOverflowingText): overflow not visible. */
function truncates(ctx: Ctx, box: LayoutBox): boolean {
  if (box.style.textOverflow !== 'ellipsis' || (box.style.overflowX === 'visible' && box.style.overflowY === 'visible')) return false;
  if (directionOf(ctx, box) === 'rtl') unsupported('text-overflow', box.id, 'css-overflow-4 §3.1', `text-overflow: ellipsis in the rtl block ${box.id} is not yet proven against Chrome`);
  return true;
}

/**
 * TXT2-g: a line-clamp container (lineClamp N, input.ts) lays out every line; the engine's port of Blink's legacy line clamp
 * (block_layout_algorithm.cc BlockLineClampData) covers one inline formatting context of collapsible text and inline boxes, left
 * to right. The compiler refuses the rest; these guard the engine's own inputs.
 */
function checkClampContext(ctx: Ctx, box: LayoutBox, ifc: Ifc, atomics: number): void {
  if (box.style.lineClamp === 0) return;
  if (directionOf(ctx, box) === 'rtl') unsupported('line-clamp', box.id, 'css-overflow-4 §4.2', `-webkit-line-clamp on the rtl block ${box.id} is not yet proven against Chrome`);
  if (ifc.mode !== 'collapse') unsupported('line-clamp', box.id, 'css-overflow-4 §4.2', `-webkit-line-clamp on ${box.id}, whose white space is preserved, is not yet proven against Chrome`);
  if (atomics > 0) unsupported('line-clamp', box.id, 'css-overflow-4 §4.2', `-webkit-line-clamp on ${box.id}, which holds an atomic inline, is not yet proven against Chrome`);
}

/**
 * TXT2-g, InlineLayoutAlgorithm::GetLineClampState (kLineClampEllipsis at IsAtClampPoint): line N of a clamp container is truncated
 * with an ellipsis even when it fits, when content follows it; with nothing after it Blink lays the container out again without the
 * clamp (BlockLineClampData::ShouldRelayoutWithNoForcedTruncate), so the last line keeps no ellipsis. A negative lineClamp is a
 * nested clamp (block.ts), whose container holds content after this box.
 */
function clampsLine(ctx: Ctx, box: LayoutBox, n: number, count: number): boolean {
  const c = box.style.lineClamp;
  const at = c < 0 ? -c : c;
  if (at === 0 || n !== at - 1) return false;
  return c < 0 || count > at || ctx.faults.clampEllipsisOnExactLastLine;
}

/** TXT2-g: the block size of a clamp container's lines, which ends after line N when content follows it (BlockLineClampData). */
export function clampedLinesHeight(ctx: Ctx, box: LayoutBox, lines: readonly PlacedLine[]): LU {
  const last = lines[lines.length - 1];
  const full = last === undefined ? ZERO : add(last.top, last.height);
  const c = box.style.lineClamp;
  const at = c < 0 ? -c : c;
  if (at === 0 || lines.length <= at || ctx.faults.clampHeightIncludesHiddenLines) return full;
  const n = lines[at - 1] as PlacedLine;
  return add(n.top, n.height);
}

/**
 * InlineLayoutAlgorithm::CreateLine: a line that overflows (LineBreaker::HandleOverflow; wider than the available width plus one
 * LayoutUnit) is truncated (truncate.ts): its pieces with their painted ranges and its ellipsis; null for a line that fits. A
 * clamped line (forced, TXT2-g) is truncated even when it fits: its ellipsis follows its content.
 */
type Truncated = { readonly pieces: readonly LinePiece[]; readonly ellipsis: LineEllipsis | null };

function truncatePieces(ctx: Ctx, box: LayoutBox, ifc: Ifc, available: LU, on: readonly number[], baseline: LU, lineWidth: LU, pieces: readonly LinePiece[], forced: boolean): Truncated | null {
  if ((!forced && lineWidth <= add(available, fromRaw(1))) || pieces.length === 0) return null;
  for (const b of on) {
    if ((ifc.firstContent[b] as number) < 0) unsupported('text-overflow', (ifc.boxes[b] as InlineBox).id, 'css-overflow-4 §3.1', `the empty inline box ${(ifc.boxes[b] as InlineBox).id} is on a truncated line of ${box.id}`);
  }
  const strut = box.strut;
  if (strut === null) throw new Error(`${box.id}: a line without a strut`);
  const sources: TruncSource[] = [];
  for (const p of pieces) {
    const t = ifc.leaves[p.leaf] as TextLeaf;
    const font = leafFontOf(t);
    // How Blink spaces the ellipsis and cuts spaced text at OffsetToFit is not proven against Chrome yet.
    if (font.letterSpacing !== 0) unsupported('text-overflow', t.id, 'css-overflow-4 §3.1', `${t.id} has letter-spacing on a truncated line of ${box.id}`);
    if (font.wordSpacing !== 0) unsupported('text-overflow', t.id, 'css-overflow-4 §3.1', `${t.id} has word-spacing on a truncated line of ${box.id}`);
    if (font.smallCaps) unsupported('text-overflow', t.id, 'css-overflow-4 §3.1', `${t.id} has small caps on a truncated line of ${box.id}`);
    sources.push({ text: t.text, font, start: p.start, end: p.visibleEnd, x: p.x, width: p.width });
  }
  const r = truncateLine(ctx, box.id, available, fontOf(strut.font), sources, ifc.shaped);
  const out: LinePiece[] = [];
  for (let k = 0; k < pieces.length; k++) {
    const p = pieces[k] as LinePiece;
    out.push({ leaf: p.leaf, start: p.start, visibleEnd: p.visibleEnd, end: p.end, x: p.x, width: p.width, top: p.top, ascent: p.ascent, descent: p.descent, shifts: p.shifts, paintEnd: r.paintEnds[k] as number, truncated: r.truncated[k] as boolean, truncatedWidth: r.truncatedWidths[k] as LU });
  }
  if (r.ellipsized < 0) return { pieces: out, ellipsis: null };
  const m = ctx.measurer.metrics(r.font);
  return { pieces: out, ellipsis: { leaf: (pieces[r.ellipsized] as LinePiece).leaf, text: r.text, font: r.font, x: r.x, width: r.width, top: sub(baseline, m.ascent), ascent: m.ascent, descent: m.descent } };
}

/**
 * One text fragment of a line of preserved text: char items [from, to), of which [from, visibleTo) show; or a preserved U+000A (nl,
 * no width). A fragment that hangs (pre-wrap spaces at a soft wrap, or at a forced break where the line would not fit with them) has
 * its own fragment and adds nothing to the width text-align distributes (css-text-3 §4.1.3).
 */
type PreservedFragment = { readonly from: number; readonly to: number; readonly visibleTo: number; readonly width: LU; readonly hangs: boolean };

/**
 * The fragments of a line of preserved text, as Blink's line breaker makes them: a text item ends at each preserved U+000A (its own
 * control item) and, in pre-wrap, after a paragraph's leading spaces; pre-wrap spaces that hang are a result of their own
 * (HandleTrailingSpaces); at a forced break or the end they hang only when the line does not fit with them (conditionally).
 * preserve-breaks spaces are collapsible, so a hanging one stays in its fragment without showing, as collapse text's does.
 */
function preservedFragments(ctx: Ctx, ifc: Ifc, adv: readonly LU[], line: Line, available: LU): PreservedFragment[] {
  const out: PreservedFragment[] = [];
  if (ifc.shaped) {
    for (const p of line.pieces) out.push({ from: p.from, to: p.to, visibleTo: p.visibleTo, width: p.hangs ? p.width : p.visibleWidth, hangs: p.hangs });
    for (let i = line.start; i < line.end; i++) if ((ifc.items[i] as Item).kind === 'nl') out.push({ from: i, to: i + 1, visibleTo: i, width: ZERO, hangs: false });
    return out.sort((a, b) => a.from - b.from);
  }
  const contentEnd = contentEndOf(ifc, line.start, line.end);
  let hangFrom = contentEnd;
  if (spacesHang(ctx, ifc)) {
    const visible = visibleEndOf(ifc, line.start, line.end);
    const last = ifc.items[line.end - 1] as Item;
    const forced = line.end === ifc.items.length || last.kind === 'nl';
    const conditional = ifc.mode === 'preserve' && forced;
    if (!(conditional && fitsAvailable(toPx(width(ctx, ifc, adv, line.start, contentEnd)), available, { noEpsilon: ctx.faults.fitWithoutEpsilon, breakInsideWord: false }))) hangFrom = visible;
  }
  const ownHang = ifc.mode !== 'preserve-breaks';
  let i = line.start;
  while (i < line.end) {
    const it = ifc.items[i] as Item;
    if (it.kind === 'nl') {
      out.push({ from: i, to: i + 1, visibleTo: i, width: ZERO, hangs: false });
      i++;
      continue;
    }
    const from = i;
    const hangs = ownHang && i >= hangFrom;
    i++;
    while (i < line.end && (ifc.items[i] as Item).kind === 'char' && (ifc.items[i] as Item).leaf === it.leaf && !fragmentStartAt(ifc, i) && !(ownHang && i === hangFrom)) i++;
    const visibleTo = hangs ? i : i < hangFrom ? i : hangFrom > from ? hangFrom : from;
    out.push({ from, to: i, visibleTo, width: width(ctx, ifc, adv, from, hangs ? i : visibleTo), hangs });
  }
  return out;
}

/**
 * Real-font fragments of one leaf on a line as one piece: the lanes compare real-font text with Chrome's client rects joined where
 * one starts at the end of the one before it on its line (text-latin-run.ts joinHyphenRects), so a line's adjacent fragments are one.
 */
function joinedFragments(ifc: Ifc, frags: readonly PreservedFragment[]): PreservedFragment[] {
  const out: PreservedFragment[] = [];
  let k = 0;
  while (k < frags.length) {
    const first = frags[k] as PreservedFragment;
    const leaf = (ifc.items[first.from] as Item).leaf;
    let width = ZERO;
    let visibleTo = first.from;
    let to = first.to;
    while (k < frags.length && (ifc.items[(frags[k] as PreservedFragment).from] as Item).leaf === leaf) {
      const f = frags[k] as PreservedFragment;
      width = add(width, f.width);
      if (f.visibleTo > f.from) visibleTo = f.visibleTo;
      to = f.to;
      k++;
    }
    out.push({ from: first.from, to, visibleTo, width, hangs: false });
  }
  return out;
}

/** A line box of preserved text (left to right, no inline boxes, checkPreservedText): its fragments placed one after another. */
function placePreservedLine(ctx: Ctx, box: LayoutBox, ifc: Ifc, adv: readonly LU[], line: Line, available: LU, top: LU): PlacedLine {
  const own = preservedFragments(ctx, ifc, adv, line, available);
  let shown = ZERO;
  for (const f of own) if (!f.hangs) shown = add(shown, f.width);
  const frags = ifc.shaped ? joinedFragments(ifc, own) : own;
  let x = alignOffset(ctx, box, sub(available, shown));
  const above = ifc.strut.above;
  const baseline = add(top, above);
  const height = add(above, ifc.strut.below);
  const pieces: LinePiece[] = [];
  for (const f of frags) {
    const first = ifc.items[f.from] as Item;
    const t = ifc.leaves[first.leaf] as TextLeaf;
    const m = fontMetricsOf(ctx, t.id, t.font);
    const pieceTop = ctx.faults.fragmentFromLineTop ? top : sub(baseline, m.ascent);
    const visibleEnd = first.at + (f.visibleTo - f.from);
    pieces.push({ leaf: first.leaf, start: first.at, visibleEnd, end: first.at + (f.to - f.from), x, width: f.width, top: pieceTop, ascent: m.ascent, descent: m.descent, shifts: [], paintEnd: visibleEnd, truncated: false, truncatedWidth: ZERO });
    x = add(x, f.width);
  }
  // TXT2-c with TXT2-f: Blink truncates a preserved line by its own items (control items, hanging spaces), which no Chrome case covers yet.
  if (truncates(ctx, box) && shown > add(available, fromRaw(1))) unsupported('text-overflow', box.id, 'css-overflow-4 §3.1', `the preserved white space of ${box.id} overflows a truncated line`);
  return { top, height, baseline, pieces, boxes: [], boxRects: [], breaks: [], breakRects: [], ellipsis: null };
}

/**
 * firstBaseline and lastBaseline: the first and last line boxes' baselines from the content-box top (CSS2 §10.8.1), or null with no
 * line boxes.
 */
export type InlineResult = { readonly height: LU; readonly placed: readonly Placed[]; readonly firstBaseline: LU | null; readonly lastBaseline: LU | null; readonly lines: number };

/** Chrome's getBoundingClientRect of a list of rects (gfx::RectF::Union): an empty accumulation takes the next rect, an empty rect adds nothing. */
function boundingOf(rects: readonly Rect[]): Rect {
  let r = rects[0] as Rect;
  for (let i = 1; i < rects.length; i++) {
    const n = rects[i] as Rect;
    if (r.width === 0 || r.height === 0) r = n;
    else if (n.width !== 0 && n.height !== 0) {
      const left = min(r.x, n.x);
      const top = min(r.y, n.y);
      r = { x: left, y: top, width: sub(max(add(r.x, r.width), add(n.x, n.width)), left), height: sub(max(add(r.y, r.height), add(n.y, n.height)), top) };
    }
  }
  return r;
}

/** A fragment for id holding its per-line rects as <id>:line<j> children, placed at its bounding rect. */
function fragmentOf(id: string, rects: readonly Rect[], origin: Point, bounding: Rect): Placed {
  const children: Placed[] = rects.map((p, j): Placed => ({ frag: { id: `${id}:line${j}`, width: p.width, height: p.height, baseline: null, children: [], outOfFlow: [], inflow: null, lines: null }, x: sub(p.x, bounding.x), y: sub(p.y, bounding.y) }));
  const frag: Frag = { id, width: bounding.width, height: bounding.height, baseline: null, children, outOfFlow: [], inflow: null, lines: null };
  return { frag, x: add(origin.x, bounding.x), y: add(origin.y, bounding.y) };
}

/** The union of a leaf's piece rects (CSSOM View getBoundingClientRect of a Range: the smallest rectangle containing them). */
function unionOf(rects: readonly Rect[]): Rect {
  const r0 = rects[0] as Rect;
  let left = r0.x;
  let top = r0.y;
  let right = add(r0.x, r0.width);
  let bottom = add(r0.y, r0.height);
  for (const p of rects) {
    left = min(left, p.x);
    top = min(top, p.y);
    right = max(right, add(p.x, p.width));
    bottom = max(bottom, add(p.y, p.height));
  }
  return { x: left, y: top, width: sub(right, left), height: sub(bottom, top) };
}

/** The fragments of the formatting context, keyed by id, in the order placeFragments reads them. */
type Fragments = { readonly placed: Map<string, Placed> };

/** The innermost inline box of a leaf (its first character's), or -1 for the root. */
function leafBox(ifc: Ifc, li: number): number {
  for (const it of ifc.items) if (it.kind === 'char' && it.leaf === li) return it.box;
  return -1;
}

/**
 * Inline box b's fragments on a line ("<box>:line<j>"): its line rect, or none when it is not on the line. TXT2-f: on a truncated
 * line a box holding a truncated text or the text the ellipsis follows reports what a culled inline does
 * (LayoutInline::CollectLineBoxRects): one rect per text item it holds in line order, each text's whole run, its truncated part
 * and the ellipsis after it. The compiler refuses on native the inline boxes Chrome gives a box fragment of their own there.
 */
export function boxLineRects(ctx: Ctx, ifc: Ifc, line: PlacedLine, b: number): Rect[] {
  const out: Rect[] = [];
  let own: Rect | null = null;
  for (let j = 0; j < line.boxes.length; j++) if ((line.boxes[j] as number) === b) own = line.boxRects[j] as Rect;
  if (own === null) return out;
  const e = line.ellipsis;
  let cut = false;
  for (const p of line.pieces) if (within(ifc.boxParent, leafBox(ifc, p.leaf), b) && (p.truncated || (e !== null && e.leaf === p.leaf))) cut = true;
  if (!cut) {
    out.push(own);
    return out;
  }
  for (const p of line.pieces) {
    if (!within(ifc.boxParent, leafBox(ifc, p.leaf), b)) continue;
    if (!(p.truncated && ctx.faults.truncateChangesBlockSize)) out.push({ x: p.x, y: p.top, width: p.width, height: add(p.ascent, p.descent) });
    if (p.truncated) out.push({ x: p.x, y: p.top, width: p.truncatedWidth, height: add(p.ascent, p.descent) });
    if (e !== null && e.leaf === p.leaf) out.push({ x: e.x, y: e.top, width: e.width, height: add(e.ascent, e.descent) });
  }
  return out;
}

/** Adds each leaf's, box's, <br>'s and atomic inline's fragment of the lines to out, keyed by id. */
function collectFragments(ctx: Ctx, ifc: Ifc, atoms: readonly AtomicLayout[], atomicLines: readonly AtomicLine[], origin: Point, startX: LU, out: Fragments): void {
  const lines = atomicLines.map((l) => l.line);
  ifc.leaves.forEach((t, li) => {
    const rects: Rect[] = [];
    for (const line of lines) {
      for (const p of line.pieces) {
        if (p.leaf !== li) continue;
        // A truncated piece keeps its full fragment, hidden for paint, before its truncated one (LineTruncator::TruncateLine); planted
        // fault truncateChangesBlockSize keeps only the truncated one.
        if (!(p.truncated && ctx.faults.truncateChangesBlockSize)) rects.push({ x: p.x, y: p.top, width: p.width, height: add(p.ascent, p.descent) });
        if (p.truncated) rects.push({ x: p.x, y: p.top, width: p.truncatedWidth, height: add(p.ascent, p.descent) });
      }
    }
    // A preserved U+000A's rect is empty, and Chrome's bounding rect of a Range skips empty rects (gfx::RectF::Union).
    if (rects.length > 0) out.placed.set(t.id, fragmentOf(t.id, rects, origin, t.whiteSpaceCollapse === 'collapse' ? unionOf(rects) : boundingOf(rects)));
  });
  ifc.boxes.forEach((b, bi) => {
    const rects: Rect[] = [];
    for (const line of lines) for (const r of boxLineRects(ctx, ifc, line, bi)) rects.push(r);
    if (rects.length === 0 && lines.length > 0) throw new Error(`${b.id} is on no line`);
    if (rects.length === 0) rects.push({ x: startX, y: ZERO, width: ZERO, height: ZERO });
    out.placed.set(b.id, fragmentOf(b.id, rects, origin, boundingOf(rects)));
  });
  ifc.brs.forEach((br, ri) => {
    for (const line of lines) {
      for (let j = 0; j < line.breaks.length; j++) {
        if ((line.breaks[j] as number) !== ri) continue;
        const r = line.breakRects[j] as Rect;
        out.placed.set(br.id, { frag: { id: br.id, width: r.width, height: r.height, baseline: null, children: [], outOfFlow: [], inflow: null, lines: null }, x: add(origin.x, r.x), y: add(origin.y, r.y) });
      }
    }
    if (!out.placed.has(br.id)) throw new Error(`${br.id} is on no line`);
  });
  ifc.atomics.forEach((a, ai) => {
    for (const line of atomicLines) {
      for (let j = 0; j < line.atomics.length; j++) {
        if ((line.atomics[j] as number) !== ai) continue;
        const r = line.atomicRects[j] as Rect;
        out.placed.set(a.id, { frag: (atoms[ai] as AtomicLayout).frag, x: add(origin.x, r.x), y: add(origin.y, r.y) });
      }
    }
    if (!out.placed.has(a.id)) throw new Error(`${a.id} is on no line`);
  });
}

/** The fragments of kids and their descendants in tree order; a leaf with no fragment is skipped. */
function placeFragments(kids: readonly InlineChild[], fragments: Fragments, out: Placed[]): void {
  for (const k of kids) {
    const p = fragments.placed.get(k.id);
    if (p !== undefined) out.push(p);
    if (k.kind === 'inline') placeFragments(k.children, fragments, out);
  }
}

/** placeFragments over a block container's children, atomic inlines included. */
function placeTopFragments(kids: readonly (InlineChild | LayoutNode)[], fragments: Fragments, out: Placed[]): void {
  for (const k of kids) {
    if (k.kind === 'control' && !isAtomicInline(k)) throw new Error(`${k.id}: a block-level control among inline content; validateLayoutInput rejects it`);
    if (k.kind === 'box' || k.kind === 'replaced' || k.kind === 'control') {
      const p = fragments.placed.get(k.id);
      if (p !== undefined) out.push(p);
    } else placeFragments([k], fragments, out);
  }
}

// CSS2 §10.8 and css-text-3 §5: lays out the formatting context in the line boxes of placeLines. Every leaf, inline box and <br>
// becomes a fragment of the container, in tree order: a leaf covers its per-line pieces (<leaf>:line<j>) with their union, and a
// leaf with nothing visible on any line has none; an inline box covers its per-line fragments (<box>:line<j>) with Chrome's
// bounding rect of them; a <br> is a zero-width fragment. With no line box at all, each inline box is an empty fragment at the
// content box's start edge (INL-P f1-empty-root).
export function layoutInline(ctx: Ctx, box: LayoutBox, available: LU, origin: Point): InlineResult {
  const ifc = buildIfc(ctx, box);
  const atoms = layoutAtomics(ctx, ifc, available);
  // Without atomic inlines the lines are placeIfcLines' own, the function the native runtime and the break vectors call.
  const columns = box.style.multicol === null ? null : multicolLines(ctx, box, ifc, available);
  const atomicLines = columns !== null ? columns.lines : atoms.length === 0 ? placeIfcLines(ctx, box, ifc, available).map((line): AtomicLine => ({ line, atomics: [], atomicRects: [] })) : placeAtomicLines(ctx, box, ifc, atoms, available);
  const lines = atomicLines.map((l) => l.line);
  const fragments: Fragments = { placed: new Map() };
  collectFragments(ctx, ifc, atoms, atomicLines, origin, directionOf(ctx, box) === 'rtl' ? available : ZERO, fragments);
  const placed: Placed[] = [];
  placeTopFragments(inlineChildren(box), fragments, placed);
  const last = lines[lines.length - 1];
  const first = lines[0];
  if (columns !== null) return { height: columns.height, placed, firstBaseline: columnBaseline(lines, true), lastBaseline: columnBaseline(lines, false), lines: lines.length };
  return { height: sub(clampedLinesHeight(ctx, box, lines), trimmedLineEnd(ctx, box, ifc, lines)), placed, firstBaseline: first === undefined ? null : first.baseline, lastBaseline: last === undefined ? null : last.baseline, lines: lines.length };
}

/** ColumnLayoutAlgorithm::PropagateBaselineFromChild: the highest first baseline of the columns, or the lowest last baseline. */
function columnBaseline(lines: readonly PlacedLine[], first: boolean): LU | null {
  let out: LU | null = null;
  for (const l of lines) {
    if (out === null || (first ? l.baseline < out : l.baseline > out)) out = l.baseline;
  }
  return out;
}

// css-sizing-3 §5.1 with css-text-3 §5: max-content breaks only at <br>s, so it is the widest forced line; min-content takes every
// boundary, so it is the widest segment. Each is measured without its hanging spaces, min-content by cached positions (R4).
export function inlineIntrinsicSize(ctx: Ctx, box: LayoutBox, kind: 'min' | 'max'): LU {
  const ifc = buildIfc(ctx, box);
  if (ifc.shaped) return shapedIntrinsicSize(ctx, box, ifc, kind);
  // css-sizing-3 §5.2: an atomic inline contributes its margin box at the same kind of size.
  const adv = ifc.atomics.map((a) => atomicContribution(ctx, a, kind));
  let widest = ZERO;
  let start = 0;
  let afterForced = false;
  for (const b of kind === 'min' ? minEndsOf(ifc) : endsOf(ifc)) {
    if (kind === 'max' && !b.forced) continue;
    const visible = intrinsicEndOf(ctx, ifc, start, b.at, kind);
    const w = kind === 'max' ? width(ctx, ifc, adv, start, visible) : cachedWidth(ctx, ifc, adv, start, visible);
    widest = max(widest, intrinsicIndented(ctx, box, start === 0, afterForced, w));
    start = b.at;
    afterForced = b.forced;
  }
  return widest;
}

/** A line or segment's intrinsic width with the indent it takes (LineBreaker's position starts at it on the indented line). */
function intrinsicIndented(ctx: Ctx, box: LayoutBox, first: boolean, afterForced: boolean, w: LU): LU {
  const on = first || ctx.faults.indentEveryLine || (ctx.faults.indentAfterBr && afterForced);
  return on ? add(w, intrinsicIndentOf(ctx, box, w)) : w;
}

/**
 * The end of what an intrinsic size measures of items [start, end): without the spaces that hang. At max-content a line ends only at
 * a forced break or the end, where pre-wrap spaces hang only if they do not fit, which they always do at an unlimited width.
 */
function intrinsicEndOf(ctx: Ctx, ifc: Ifc, start: number, end: number, kind: 'min' | 'max'): number {
  if (ifc.mode === 'collapse' || ifc.mode === 'preserve-breaks') return visibleEndOf(ifc, start, end);
  if (kind === 'max') return contentEndOf(ifc, start, end);
  return fitEndOf(ctx, ifc, start, end);
}

/** LayoutUnit::NearlyMax: the max-content available width (LineBreakerMode::kMaxContent). */
const NEARLY_MAX_RAW = 2147483646;

/**
 * Real-font intrinsic sizes. max-content is LineBreaker's widest line at an unlimited width, so lines end only at <br>s; min-content
 * is the widest segment between soft wrap opportunities by cached positions (HandleTextForFastMinContent), with the generated
 * hyphen of a segment that ends at a soft hyphen.
 */
function shapedIntrinsicSize(ctx: Ctx, box: LayoutBox, ifc: Ifc, kind: 'min' | 'max'): LU {
  let widest = ZERO;
  if (kind === 'max') {
    const lines = breakShapedLines(ctx, box, ifc, fromRaw(NEARLY_MAX_RAW), ZERO, false);
    // At max-content preserved spaces at the end of a line count, as on the Ahem path (intrinsicEndOf): LineBreaker at an unlimited
    // width keeps pre and break-spaces spaces, and pre-wrap's trailing spaces fit there, so none hangs.
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n] as Line;
      const w = spanWidth(ctx, ifc, [], line, line.start, intrinsicEndOf(ctx, ifc, line.start, line.end, 'max'));
      widest = max(widest, intrinsicIndented(ctx, box, n === 0, n > 0 && (lines[n - 1] as Line).forced, w));
    }
    return widest;
  }
  let start = 0;
  let afterForced = false;
  for (const b of minEndsOf(ifc)) {
    const visible = intrinsicEndOf(ctx, ifc, start, b.at, 'min');
    let w = cachedWidth(ctx, ifc, [], start, visible);
    const lastChar = visible > start ? (ifc.items[visible - 1] as Item) : null;
    if (lastChar !== null && lastChar.kind === 'char' && lastChar.cp === 0xad && !b.forced && !ctx.faults.softHyphenWidthMissing) {
      const t = ifc.leaves[lastChar.leaf] as TextLeaf;
      const h = ctx.measurer.measure('\u2010', fontOf(t.font));
      const hyphen = h.ok ? h : ctx.measurer.measure('-', fontOf(t.font));
      if (!hyphen.ok) unsupported('text-glyph', t.id, 'css-text-3 §6.1', hyphen.reason);
      w = add(w, hyphen.measure.width);
    }
    widest = max(widest, intrinsicIndented(ctx, box, start === 0, afterForced, w));
    start = b.at;
    afterForced = b.forced;
  }
  return widest;
}
