// Block formatting: box contents, block-level widths and heights, margin collapsing, and inline content (inline.ts).
import type { Auto, ControlBox, ControlKind, Direction, InlineChild, LayoutBox, LayoutNode, LayoutStyle, NoneValue, ReplacedLeaf, TextAlign } from './input.ts';
import type { LU } from './units.ts';
import { add, clampNegativeToZero, divInt, fromCssPx, max, min, mulInt, sub, ZERO } from './units.ts';
import type { BlockStretch, Edges, Frag, HeightBasis, MarginResolved, MinMax, OutOfFlow, Placed, Point, TextAreaLines } from './box.ts';
import {
  blockMinMaxWith,
  borderBoxFromSpecified,
  constrain,
  contentBox,
  establishesFormattingContext,
  inlineMinMaxWith,
  INDEFINITE,
  isScrollContainer,
  NO_STRETCH,
  lengthMaxWidth,
  lengthMinWidth,
  lengthWidth,
  resolveBorder,
  resolveInlineLengthWith,
  resolveMarginWith,
  resolvePaddingWith,
  specifiedBlockSizeWith,
  sumEdges,
} from './box.ts';
import { buttonContentShift, controlOf, plainBox, searchCancelButtonSize, searchDecorationInlineSize, sliderThumbShift, textEditorShift } from './controls.ts';
import { layoutFlexContainer } from './flex.ts';
import type { GridFaults } from './grid.ts';
import { gridOutOfFlow, layoutGridContainer, NO_GRID_FAULTS } from './grid.ts';
import type { Ifc, PlacedLine } from './inline.ts';
import { fontMetricsOf, layoutInline, metricsOf } from './inline.ts';
import type { MarkerAlignment, MarkerBox } from './marker.ts';
import { alignMarker, layoutMarker, markerX } from './marker.ts';
import { intrinsicContentInlineSize } from './intrinsic.ts';
import { checkControlSubtree, checkOutOfFlowSiblings, isOutOfFlow, relativeOffsetWith } from './position.ts';
import { hasAspectRatio, ratioBlockLevelInlineSize, ratioFinalBlockSize, ratioInitialBlockSize } from './ratio.ts';
import { layoutReplacedInFlow } from './replaced.ts';
import type { FloatArea } from './float.ts';
import { floatsBottom, isFloat, layoutFloat, placeFloat } from './float.ts';
import type { ClampedChild } from './line-clamp.ts';
import { clampChild } from './line-clamp.ts';
import type { TextMeasurer } from './text.ts';
import { unsupported } from './unsupported.ts';

/** Seeded engine errors, so the parity harness can prove it fails (docs/api.md §7). The product runs with NO_ENGINE_FAULTS. */
export type EngineFaults = {
  /** Line breaking accepts one more glyph advance than the line has, so every break lands one glyph late. */
  readonly breakOffByOne: boolean;
  /** Every box is laid out as if its direction were ltr: text-align start in rtl acts as left, and rtl margins and flex axes flip back. */
  readonly rtlAsLtr: boolean;
  /** Flex items keep document order: the order property is ignored. */
  readonly ignoreOrder: boolean;
  /** A flex item's baseline is measured without its top border and padding. */
  readonly baselineFromBorderTop: boolean;
  /** A scroll container flex item keeps the content-based automatic minimum size instead of 0. */
  readonly scrollMinAuto: boolean;
  /** An absolutely positioned box is laid out in flow, as if its position were static. */
  readonly absposInFlow: boolean;
  /** The containing block of an absolutely positioned box is its content box instead of its padding box (px padding only). */
  readonly cbIgnoresPadding: boolean;
  /** The static position in block flow ignores rtl: the box always starts at the parent's left content edge. */
  readonly staticPosLtr: boolean;
  /** A relative offset in block flow also moves the following siblings. */
  readonly relativeShiftsFlow: boolean;
  /** Ahem ascent and descent round exact halves up instead of down (platform rule ahem-metric-half-down off). */
  readonly metricHalfUp: boolean;
  /** Ahem advances and metrics use the computed font size instead of trunc(size x 100) / 100 (platform rule font-size-truncation off). */
  readonly untruncatedFontSize: boolean;
  /** Spec reading of Chrome deviation half-leading-floor: the top half-leading is not floored to a whole px (CSS2 §10.8.1). */
  readonly halfLeadingSpec: boolean;
  /** Spec reading of Chrome deviation min-max-end-margin: CSS 2.1 §8.3.1, the last child bottom margin collapses with the parent only when its min-height is zero; otherwise it counts toward the content height. */
  readonly minMaxEndMarginSpec: boolean;
  /** Spec reading of Chrome deviation wrap-reverse-baseline-line: the container baseline comes from the cross-start line (css-flexbox-1 §8.5). */
  readonly wrapReverseBaselineSpec: boolean;
  /** Spec reading of DPR Chrome deviation initial-line-width-unzoomed: an initial line width (device-px) is zoomed like CSS px (css-backgrounds-3 §3.3). */
  readonly initialLineWidthZoomed: boolean;
  /** A calculation's pixels and percent evaluate in the plain-percent order, pixels + float(basis * percent / 100). */
  readonly calcPercentPlainOrder: boolean;
  /** Layout-time calculations evaluate in double instead of float. */
  readonly calcDoubleEval: boolean;
  /** A negative result of a calculation in a non-negative property is kept instead of clamped to 0. */
  readonly calcNoNonNegClamp: boolean;
  /** A calculation with a percentage against an indefinite basis resolves against 0 instead of behaving as auto, 0 or none. */
  readonly calcPercentIndefiniteAsLength: boolean;
  /** clamp(MIN, VAL, MAX) is min(max(MIN, VAL), MAX), so MAX wins when MIN > MAX. */
  readonly clampMaxWins: boolean;
  /** A division by a number divides directly instead of multiplying by the float inverse Blink stores. */
  readonly divideDirect: boolean;
  /** The leaves of a calculation are not multiplied by the device zoom. */
  readonly calcLeafUnzoomed: boolean;
  /** Viewport units read the CSS viewport instead of the whole device-px window over the zoom (R6 off). */
  readonly viewportUnitsUnceiled: boolean;
  /** lh of a number line height uses the computed font size and product in float, without Blink's LayoutUnit truncation. */
  readonly lhUnsnapped: boolean;
  /** ex, ch and cap read the font at its computed size instead of the truncated instance size (platformFontSize). */
  readonly exUntruncatedFontSize: boolean;
  /** rem reads the initial 16px instead of the input's rootFontSize. */
  readonly rootFontSizeIgnored: boolean;
  /** env(safe-area-inset-*) reads 0 instead of the input's safe-area insets. */
  readonly safeAreaIgnored: boolean;
  /** env(titlebar-area-*) reads its fallback even when the input has a titlebar area. */
  readonly titlebarAreaIgnored: boolean;
  /** lh of line-height normal sums the unrounded ascent, descent and line gap instead of the rounded line spacing. */
  readonly lhNormalUnrounded: boolean;
  /** Small and dynamic viewport units read the large viewport. */
  readonly viewportSizeKindIgnored: boolean;
  /** A font size that is not absolute ignores Chrome's minimum logical font size (6px). */
  readonly minimumFontSizeIgnored: boolean;
  /** Soft wrap opportunities only after a space or U+200B, as before UAX #14 was wired (linebreak.ts bypassed). */
  readonly spaceOnlyBreaks: boolean;
  /** A line fits only at or under the available width, without Blink's one-LayoutUnit epsilon (linefit.ts noEpsilon). */
  readonly fitWithoutEpsilon: boolean;
  /** A break is allowed after '/' before a letter or digit, as ICU does (linebreak.ts breakAfterSolidus). */
  readonly breakAfterSolidus: boolean;
  /** No break between '-' and a digit, as UAX #14 LB25 does (linebreak.ts noHyphenDigitBreak). */
  readonly noHyphenDigitBreak: boolean;
  /** The line box height comes from the strut only: inline boxes add no ascent or descent (CSS2 §10.8.1). */
  readonly lineHeightIgnoresInlineBoxes: boolean;
  /** An inline box's half-leading is not floored to a whole px (Chrome deviation half-leading-floor off for inline boxes only). */
  readonly halfLeadingUnflooredPerBox: boolean;
  /** A <br> forces no break. */
  readonly brIgnored: boolean;
  /** Every inline box boundary inside text is a soft wrap opportunity. */
  readonly breakAtBoxBoundary: boolean;
  /** A leaf's content area starts at its line top instead of the baseline minus its ascent. */
  readonly fragmentFromLineTop: boolean;
  /** Shaped glyph advances are summed as floats instead of 16.16 InlineLayoutUnits (shaping.ts). */
  readonly advanceNot16_16: boolean;
  /** Shaped run, part and line widths are kept in double instead of float, through FromFloatCeil (shaping.ts). */
  readonly doubleAccumulation: boolean;
  /** A wrapped line keeps the item's glyphs at both edges instead of reshaping there (shaping_line_breaker.cc). */
  readonly noReshapeAtBreak: boolean;
  /** HarfBuzz shapes with kern off. */
  readonly kerningDropped: boolean;
  /** Shaped advances round to whole pixels (Blink's path for fonts without subpixel positioning). */
  readonly wholePixelPositions: boolean;
  /** A soft hyphen break adds no generated hyphen. */
  readonly softHyphenWidthMissing: boolean;
  /** Shaped ascent and descent round the unquantised size * units / upem halves up instead of Core Text's 16.16 value (R5). */
  readonly metricRoundingSwapped: boolean;
  /** Text outside Latin, Common and Inherited is shaped instead of refused (R4). */
  readonly latinCheckSkipped: boolean;
  /** TXT2-b: no letter spacing after the last cluster of a shaped item (ShapeResult::ApplySpacing). */
  readonly trailingSpacingDropped: boolean;
  /** TXT2-b: letter spacing after every code point of a shaped cluster instead of once per cluster. */
  readonly spacingPerCodePoint: boolean;
  /** TXT2-b: HarfBuzz keeps liga, clig and calt under nonzero letter spacing (font_features.cc). */
  readonly ligaturesKept: boolean;
  /** TXT2-b: no word spacing after a space at offset 0 of a shaped item (Blink's offset-0 rule counts from the formatting context). */
  readonly wordSpacingAtItemStart: boolean;
  /** TXT2-b: no word spacing after a no-break space in a shaped item (Character::TreatAsSpace includes it). */
  readonly wordSpacingSkipsNbsp: boolean;
  /** TXT-FONTFEAT: font-variant-numeric applies no OpenType feature (font_features.cc). */
  readonly numericFeaturesDropped: boolean;
  /** A non-integer order rounds a tie to the even integer instead of toward +infinity (Blink RoundHalfTowardsPositiveInfinity). */
  readonly orderHalfEven: boolean;
  /** order is not clamped to the int range after rounding (Blink ClampToWithNaNTo0<int>). */
  readonly orderUnclamped: boolean;
  /** A scroll container reserves a classic 15px scrollbar gutter at its inline end and block end (overflow.ts). */
  readonly gutterReserved: boolean;
  /** A scroll container's scrollable overflow leaves out its end padding after the in-flow content (overflow.ts). */
  readonly overflowIgnoresPadding: boolean;
  /** An inline-block's baseline is its first baseline instead of its last line box's (CSS2 §10.8.1). */
  readonly inlineBlockFirstBaseline: boolean;
  /** A theme leaf (an inline-block checkbox or radio) takes an empty inline-block's margin-box baseline instead of its border box's block-end edge (inline-box.ts). */
  readonly themeLeafMarginBaseline: boolean;
  /** A scroll container inline-block keeps its content baseline instead of its bottom margin edge (CSS2 §10.8.1). */
  readonly overflowBaselineIgnored: boolean;
  /** An inline-flex box's baseline is its last item's instead of the flex container's first baseline (css-flexbox-1 §8.5). */
  readonly inlineFlexLastBaseline: boolean;
  /** An inline-grid box's baseline is its last item's instead of the grid container's first baseline (css-grid-2 §11.8). */
  readonly inlineGridLastItemBaseline: boolean;
  /** An atomic inline's margins take no space: its border box is its advance and its line height contribution. */
  readonly atomicMarginExcluded: boolean;
  /** No soft wrap opportunity before or after an atomic inline (Blink line_breaker.cc allows both). */
  readonly noBreakAroundAtomic: boolean;
  /** An atomic inline with an auto width fills the available width instead of shrinking to fit (CSS2 §10.3.9). */
  readonly atomicShrinkToFitIgnored: boolean;
  /** text-overflow: the ellipsis is shaped in the truncated text's font instead of the line's (the block's) font. */
  readonly ellipsisInTextFont: boolean;
  /** text-overflow: a font without U+2026 draws one '.' instead of "..." (line_truncator.cc ComputeEllipsisText). */
  readonly noDotsFallback: boolean;
  /** text-overflow: a truncated text keeps only its truncated fragment, so its size shrinks to what is drawn. */
  readonly truncateChangesBlockSize: boolean;
  /** TXT2-c: a run of preserved spaces advances as one space. */
  readonly preservedSpaceCollapsed: boolean;
  /** TXT2-c: pre-wrap spaces before a soft wrap opportunity count toward the fit instead of hanging. */
  readonly trailingPreWrapNotHanging: boolean;
  /** TXT2-c: break-spaces spaces before a soft wrap opportunity hang, as pre-wrap spaces do. */
  readonly breakSpacesHanging: boolean;
  /** TXT2-h: text-indent indents every line, not only the first formatted line. */
  readonly indentEveryLine: boolean;
  /** TXT2-h: text-indent also indents each line after a forced break (<br>). */
  readonly indentAfterBr: boolean;
  /** TXT2-h: a percentage text-indent counts in min-content and max-content, against the line it indents. */
  readonly indentPercentInIntrinsic: boolean;
  /** TXT2-h: in rtl the indent is measured from the line-left edge instead of the line-right edge. */
  readonly indentRtlFromLeft: boolean;
  /** TXT2-a: overflow-wrap: anywhere and word-break: break-word leave min-content at its normal opportunities (css-text-3 §5.5). */
  readonly anywhereMinContentIgnored: boolean;
  /** TXT2-a: overflow-wrap: break-word breaks anywhere in min-content too (Blink applies it in content mode only). */
  readonly breakWordShrinksMinContent: boolean;
  /** TXT2-a: overflow-wrap breaks at grapheme boundaries from the start instead of only when a line overflows. */
  readonly breakAnywhereAlways: boolean;
  /** TXT2-a: an overflowing segment is broken at graphemes on the current line even though an earlier opportunity fits. */
  readonly emergencyBreakBeforeOpportunity: boolean;
  /** TXT2-a: word-break: break-word is laid out as normal. */
  readonly wordBreakBreakWordIgnored: boolean;
  /** TXT2-d, TXT-BREAK-2: word-break: break-all is laid out as normal. */
  readonly breakAllIgnored: boolean;
  /** TXT2-g: a line-clamp container's content height takes every line instead of ending after line N. */
  readonly clampHeightIncludesHiddenLines: boolean;
  /** TXT2-g: line N of a line-clamp container gets an ellipsis only when it overflows, not whenever content follows. */
  readonly clampEllipsisMissingWhenLineFits: boolean;
  /** TXT2-g: line N gets an ellipsis even when it is the last line (Blink relayouts without the clamp when nothing follows). */
  readonly clampEllipsisOnExactLastLine: boolean;
  /** CQ: an inline-size contained box contributes its content's intrinsic inline sizes. */
  readonly containedContentSized: boolean;
  /** FORM-b S4: a select's natural inline size measures only its shown option's label, not its widest option. */
  readonly menuListShownLabelOnly: boolean;
  /** CQ: an inline-size contained block joins its parent's block formatting context (margins collapse through it). */
  readonly containerJoinsFlow: boolean;
  /** TXT-TW: text-wrap-style balance and pretty lay lines out greedily, as auto does (inline.ts wrapStyleLines). */
  readonly wrapStyleGreedy: boolean;
  /** css-inline-3 §5.1: text-box-trim is ignored; every line keeps its line box's block-start and block-end edges. */
  readonly textBoxTrimIgnored: boolean;
  /** ARAT: a ratio part at or below 2^-20 is kept instead of zeroed as gfx::SizeF does, so 1 / 0.0000005 is not auto. */
  readonly ratioNoTrivialClamp: boolean;
  /** ARAT: the ratio's continued fraction runs in double instead of float. */
  readonly ratioDoubleFraction: boolean;
  /** ARAT: every ratio is LayoutUnit(part) for each part, Blink's first step without the exact, equal-parts and continued-fraction steps. */
  readonly ratioTruncatedParts: boolean;
  /** ARAT: the ratio's continued fraction stops after 8 steps instead of 16. */
  readonly ratioEightSteps: boolean;
  /** ARAT, Chrome deviation aspect-ratio-continued-fraction: a size transfers through the exact quotient of the authored parts. */
  readonly ratioExactSpec: boolean;
  /** ARAT: a size transfers through the layout ratio rounded instead of truncated. */
  readonly ratioRoundedMulDiv: boolean;
  /** FORM-search: a search field's editor and placeholder take the whole content box, as if it had no cancel button. */
  readonly searchCancelIgnored: boolean;
  /** REPL-r2a: an img that follows its image gives its natural size to every read, not only a used size with a definite width. */
  readonly runtimeFollowsReadUnguarded: boolean;
  /** REPL-r2a ruling 1(c): the device does not compare a layout that follows an image with its 0 by 0 layout (harness runMarklessLayout). */
  readonly runtimeFollowsDeviceCheckSkipped: boolean;
};

export const NO_ENGINE_FAULTS: EngineFaults = {
  runtimeFollowsReadUnguarded: false,
  runtimeFollowsDeviceCheckSkipped: false,
  breakOffByOne: false,
  rtlAsLtr: false,
  ignoreOrder: false,
  baselineFromBorderTop: false,
  scrollMinAuto: false,
  absposInFlow: false,
  cbIgnoresPadding: false,
  staticPosLtr: false,
  relativeShiftsFlow: false,
  metricHalfUp: false,
  untruncatedFontSize: false,
  halfLeadingSpec: false,
  minMaxEndMarginSpec: false,
  wrapReverseBaselineSpec: false,
  initialLineWidthZoomed: false,
  calcPercentPlainOrder: false,
  calcDoubleEval: false,
  calcNoNonNegClamp: false,
  calcPercentIndefiniteAsLength: false,
  clampMaxWins: false,
  divideDirect: false,
  calcLeafUnzoomed: false,
  viewportUnitsUnceiled: false,
  lhUnsnapped: false,
  exUntruncatedFontSize: false,
  rootFontSizeIgnored: false,
  safeAreaIgnored: false,
  titlebarAreaIgnored: false,
  lhNormalUnrounded: false,
  viewportSizeKindIgnored: false,
  minimumFontSizeIgnored: false,
  spaceOnlyBreaks: false,
  fitWithoutEpsilon: false,
  breakAfterSolidus: false,
  noHyphenDigitBreak: false,
  lineHeightIgnoresInlineBoxes: false,
  halfLeadingUnflooredPerBox: false,
  brIgnored: false,
  breakAtBoxBoundary: false,
  fragmentFromLineTop: false,
  advanceNot16_16: false,
  doubleAccumulation: false,
  noReshapeAtBreak: false,
  kerningDropped: false,
  wholePixelPositions: false,
  softHyphenWidthMissing: false,
  metricRoundingSwapped: false,
  latinCheckSkipped: false,
  trailingSpacingDropped: false,
  spacingPerCodePoint: false,
  ligaturesKept: false,
  wordSpacingAtItemStart: false,
  wordSpacingSkipsNbsp: false,
  numericFeaturesDropped: false,
  orderHalfEven: false,
  orderUnclamped: false,
  gutterReserved: false,
  overflowIgnoresPadding: false,
  inlineBlockFirstBaseline: false,
  themeLeafMarginBaseline: false,
  overflowBaselineIgnored: false,
  inlineFlexLastBaseline: false,
  inlineGridLastItemBaseline: false,
  atomicMarginExcluded: false,
  noBreakAroundAtomic: false,
  atomicShrinkToFitIgnored: false,
  ellipsisInTextFont: false,
  noDotsFallback: false,
  truncateChangesBlockSize: false,
  preservedSpaceCollapsed: false,
  trailingPreWrapNotHanging: false,
  breakSpacesHanging: false,
  indentEveryLine: false,
  indentAfterBr: false,
  indentPercentInIntrinsic: false,
  indentRtlFromLeft: false,
  anywhereMinContentIgnored: false,
  breakWordShrinksMinContent: false,
  breakAnywhereAlways: false,
  emergencyBreakBeforeOpportunity: false,
  wordBreakBreakWordIgnored: false,
  breakAllIgnored: false,
  clampHeightIncludesHiddenLines: false,
  clampEllipsisMissingWhenLineFits: false,
  clampEllipsisOnExactLastLine: false,
  containedContentSized: false,
  menuListShownLabelOnly: false,
  containerJoinsFlow: false,
  wrapStyleGreedy: false,
  textBoxTrimIgnored: false,
  ratioNoTrivialClamp: false,
  ratioDoubleFraction: false,
  ratioTruncatedParts: false,
  ratioEightSteps: false,
  ratioExactSpec: false,
  ratioRoundedMulDiv: false,
  searchCancelIgnored: false,
};

/**
 * gridFaults: seeded grid errors (grid.ts GridFaults), set only by the G-P differential test; NO_GRID_FAULTS otherwise. ifcs: each
 * inline formatting context buildIfc made under this ctx, by its block container, which nothing changes while a layout runs.
 * layouts and intrinsics: each layoutContents result and intrinsic inline size made under this ctx, by the node object, which is
 * all those read besides their arguments and this ctx's measurer, ratio, faults and lineEdges, none of which changes while a layout runs.
 * placed: the lines placeLines placed in each box, by the same reasoning.
 */
/**
 * How a layout treats a line edge that can be shaped again where the text is not safe to break: 'width' makes the layout depend on
 * the width; 'shape' shapes every such edge any width could (a plan's recording, shapeEveryUnsafeEdge) and does not; 'trust' does
 * neither, the planted fault a plan's proof must catch.
 */
export type LineEdges = 'width' | 'shape' | 'trust';

export type Ctx = { readonly measurer: TextMeasurer; readonly devicePixelRatio: number; readonly faults: EngineFaults; readonly gridFaults: GridFaults; readonly ifcs: Map<LayoutBox, Ifc>; readonly widthDependence: string[]; readonly lineEdges: LineEdges; readonly layouts: Map<LayoutBox | ControlBox, ContentsMemo[]>; readonly intrinsics: Map<LayoutBox | ControlBox, IntrinsicMemo[]>; readonly placed: Map<LayoutBox, PlacedLinesMemo[]>; readonly shared: SharedLayouts | null };

/** A ctx with nothing made under it yet. */
export function newCtx(measurer: TextMeasurer, devicePixelRatio: number, faults: EngineFaults, gridFaults: GridFaults, lineEdges: LineEdges): Ctx {
  return { measurer, devicePixelRatio, faults, gridFaults, ifcs: new Map(), widthDependence: [], lineEdges, layouts: new Map(), intrinsics: new Map(), placed: new Map(), shared: null };
}

/**
 * A layout made of a node at these arguments; why: the width dependence it noted, '' for none; sure: none was noted before it, so why
 * is the node's own first reason. A ctx with none noted yet takes only a sure memo, as one kept from an earlier layout (KeptLayouts)
 * may have been made after another reason was noted.
 */
export type ContentsMemo = { readonly args: ContentsArgs; readonly result: ContentsResult; readonly why: string; readonly sure: boolean };
/** An intrinsic inline size measured of a node, with its width dependence as ContentsMemo's. */
export type IntrinsicMemo = { readonly kind: string; readonly size: LU; readonly why: string; readonly sure: boolean };

/**
 * What a page session keeps between layouts made with one measurer, ratio and environment and no planted fault (harness
 * MarklessSession): the inline formatting contexts, layouts and intrinsic sizes made of each node, and each input box resolved for
 * that environment (environment.ts resolveEnvironment). Nodes are never changed once made, so a node object kept is laid out again
 * exactly as before; a changed node is a new object and is laid out anew.
 */
export type KeptLayouts = {
  readonly ifcs: Map<LayoutBox, Ifc>;
  readonly layouts: Map<LayoutBox | ControlBox, ContentsMemo[]>;
  readonly intrinsics: Map<LayoutBox | ControlBox, IntrinsicMemo[]>;
  readonly resolved: Map<LayoutBox | ControlBox, LayoutBox | ControlBox>;
  readonly placed: Map<LayoutBox, PlacedLinesMemo[]>;
  readonly shared: SharedLayouts;
};

/**
 * What the kept layouts of every environment with one measurer, ratio and root font size share, whatever their viewport and safe
 * area: each input box whose subtree reads neither (environment.ts boxDependencies), resolved once (resolved, by the input box),
 * and the intrinsic inline sizes of the boxes a layout reads that hold no viewport or safe-area value (free, by the box laid out:
 * those resolved boxes, and every input box of an input the environment pass leaves as it is). An intrinsic size reads only its
 * box and the ctx's measurer, ratio, faults and line edges (intrinsic.ts), so such a box measures alike in each of them.
 */
export type SharedLayouts = {
  readonly resolved: Map<LayoutBox | ControlBox, LayoutBox | ControlBox>;
  /** Whether each input box's subtree reads the viewport or the safe area, by the input box. */
  readonly readsViewport: Map<LayoutBox | ControlBox, boolean>;
  readonly free: Map<LayoutBox | ControlBox, boolean>;
  readonly intrinsics: Map<LayoutBox | ControlBox, IntrinsicMemo[]>;
};

export function newSharedLayouts(): SharedLayouts {
  return { resolved: new Map(), readsViewport: new Map(), free: new Map(), intrinsics: new Map() };
}
/** The lines placeLines placed in a box at an available width, with its width dependence as ContentsMemo's. */
export type PlacedLinesMemo = { readonly available: LU; readonly lines: PlacedLine[]; readonly why: string; readonly sure: boolean };

/** Kept layouts for one environment, sharing `shared` with the others of its measurer and root font size (null: none yet). */
export function newKeptLayouts(shared: SharedLayouts | null): KeptLayouts {
  return { ifcs: new Map(), layouts: new Map(), intrinsics: new Map(), resolved: new Map(), placed: new Map(), shared: shared === null ? newSharedLayouts() : shared };
}

/** A ctx that reads and adds to what `kept` holds; its width dependence starts empty. */
export function keptCtx(measurer: TextMeasurer, devicePixelRatio: number, kept: KeptLayouts): Ctx {
  return { measurer, devicePixelRatio, faults: NO_ENGINE_FAULTS, gridFaults: NO_GRID_FAULTS, ifcs: kept.ifcs, widthDependence: [], lineEdges: 'width', layouts: kept.layouts, intrinsics: kept.intrinsics, placed: kept.placed, shared: kept.shared };
}

/** Whether a memo with this width dependence answers under ctx. */
export function memoAnswers(ctx: Ctx, sure: boolean): boolean {
  return sure || ctx.widthDependence.length > 0;
}

function sameHeightBasis(a: HeightBasis, b: HeightBasis): boolean {
  if (a.kind === 'definite' && b.kind === 'definite') return a.value === b.value;
  return a.kind === b.kind;
}

function sameStretch(a: BlockStretch, b: BlockStretch): boolean {
  if (a.kind === 'available' && b.kind === 'available') return a.margins === b.margins && sameHeightBasis(a.basis, b.basis);
  return a.kind === b.kind;
}

function sameForced(a: LU | null, b: LU | null): boolean {
  if (a === null) return b === null;
  return b !== null && a === b;
}

function sameContentsArgs(a: ContentsArgs, b: ContentsArgs): boolean {
  return a.cbInline === b.cbInline && a.borderBoxWidth === b.borderBoxWidth && sameForced(a.forcedBorderBoxHeight, b.forcedBorderBoxHeight) && a.forcedHeightDefinite === b.forcedHeightDefinite && a.formattingContextRoot === b.formattingContextRoot && a.bfcLineOffset === b.bfcLineOffset && sameHeightBasis(a.heightBasis, b.heightBasis) && sameStretch(a.blockStretch, b.blockStretch);
}

/** The width dependence noted since there were `before` of them, '' for none. */
export function notedSince(ctx: Ctx, before: number): string {
  return ctx.widthDependence.length > before ? (ctx.widthDependence[before] as string) : '';
}

/** Notes a kept result's width dependence again, as computing it did. */
export function noteAgain(ctx: Ctx, why: string): void {
  if (why !== '' && ctx.widthDependence.length === 0) ctx.widthDependence.push(why);
}

/** css-writing-modes-4 §2.1: the box's inline base direction. */
export function directionOf(ctx: Ctx, box: LayoutNode): Direction {
  return ctx.faults.rtlAsLtr ? 'ltr' : box.style.direction;
}

export type ContentsArgs = {
  /** Inline size of the containing block, the basis for percentage padding and margins. */
  readonly cbInline: LU;
  readonly borderBoxWidth: LU;
  /** A border-box height fixed by a flex container, or null. */
  readonly forcedBorderBoxHeight: LU | null;
  /** css-flexbox-1 §9.8: whether a forced height counts as definite for the box's percentage-height children. */
  readonly forcedHeightDefinite: boolean;
  /** The containing block's block size, for this box's percentage heights. */
  readonly heightBasis: HeightBasis;
  /** True when the box establishes an independent formatting context (root, flex item, scroll container). */
  readonly formattingContextRoot: boolean;
  /** The box's border-box line-left offset in its parent's block formatting context; a formatting context root's children start at 0. */
  readonly bfcLineOffset: LU;
  /** What a block size of stretch fills: the space in block flow (stretchOf), or refused for any other box. */
  readonly blockStretch: BlockStretch;
};

export type ContentsResult = {
  readonly frag: Frag;
  /** Margins of descendants that adjoin this box's top margin (CSS2 §8.3.1); for a collapse-through box, all of them. */
  readonly escapeTop: Strut;
  /** Margins of descendants that adjoin this box's bottom margin. */
  readonly escapeBottom: Strut;
  readonly collapseThrough: boolean;
  /** The last baseline from the border-box top (INL2a, inline-block baselines), or null when the box has none. */
  readonly lastBaseline: LU | null;
  /** The id of the flex container whose last baseline would decide lastBaseline, or '' when none does (Dragon refuses that case). */
  readonly lastBaselineFlex: string;
  /**
   * The last baseline from the border-box top with Blink's default baseline algorithm (a grid item's), or null when the box has none,
   * and the id of the flex or grid container with items whose last baseline would decide it instead ('' when none; Dragon refuses
   * that case). Unlike lastBaseline, a scroll container child gives its own last baseline kept within its border box, and a flex or
   * grid child its last baseline, none when it has no items (block_layout_algorithm.cc:3602-3650, logical_box_fragment.h:61-70).
   */
  readonly defaultLastBaseline: LU | null;
  readonly defaultLastBaselineFlex: string;
};

/** css-sizing-4 §5.2: the content block size a size-contained box takes, contain-intrinsic-height or 0 for none. */
function containedHeight(s: LayoutStyle): LU {
  return s.containIntrinsicHeight.kind === 'px' ? fromCssPx(s.containIntrinsicHeight.value) : ZERO;
}

/** A set of adjoining vertical margins, kept as Blink NGMarginStrut does: the largest positive and the most negative. */
export type Strut = { readonly positive: LU; readonly negative: LU };

export const EMPTY_STRUT: Strut = { positive: ZERO, negative: ZERO };

// CSS2 §8.3.1: a margin joins a collapsed set.
function joinMargin(s: Strut, margin: LU): Strut {
  return margin < 0 ? { positive: s.positive, negative: min(s.negative, margin) } : { positive: max(s.positive, margin), negative: s.negative };
}

function joinStruts(a: Strut, b: Strut): Strut {
  return { positive: max(a.positive, b.positive), negative: min(a.negative, b.negative) };
}

// CSS2 §8.3.1: the collapsed margin is the largest positive margin plus the most negative one (Blink NGMarginStrut::Sum).
function collapsed(s: Strut): LU {
  return add(s.positive, s.negative);
}

/**
 * BII (CSS2 §9.2.1.1, Blink LayoutNG block-in-inline, measured against Chrome 145): an inline box holding only block-level boxes,
 * laid out as their block box, is three fragments of its block container's inline formatting context: an empty line at its line
 * start edge and top (or above it, at firstLine, where the blocks' top margin follows the line), the line holding the blocks (its
 * border box), and an empty line at its line start edge below the margin that collapses out of its bottom. The lines are zero-size boxes <id>:line0..2, as an inline box's fragments are.
 */
function withBlockInInlineLines(frag: Frag, firstLine: LU, end: Strut, direction: Direction): Frag {
  const start = direction === 'rtl' ? frag.width : ZERO;
  const line = (j: number, x: LU, y: LU, width: LU, height: LU): Placed => ({ frag: { id: `${frag.id}:line${j}`, width, height, baseline: null, children: [], outOfFlow: [], inflow: null, lines: null }, x, y });
  const lines = [line(0, start, firstLine, ZERO, ZERO), line(1, ZERO, ZERO, frag.width, frag.height), line(2, start, add(frag.height, collapsed(end)), ZERO, ZERO)];
  return { id: frag.id, width: frag.width, height: frag.height, baseline: frag.baseline, children: [...frag.children, ...lines], outOfFlow: frag.outOfFlow, inflow: frag.inflow, lines: frag.lines };
}

// css-align-3 §9.1 with css-overflow-3 §3: a scroll container's baseline is clamped to its border box (measured, notes/T035-slice-4a.md).
function clampScrollBaseline(box: LayoutBox, baseline: LU | null, height: LU): LU | null {
  if (baseline === null || !isScrollContainer(box.style)) return baseline;
  return min(baseline, height);
}

// CSS2 §10.6.3 and §10.7: lays out a box at a given border-box width and resolves its used height. A control box is laid out as
// its plain box, and a block button then centres its contents (controls.ts). css-contain-2 §3.2: a box with layout containment has
// no baseline for anything outside it to align to.
export function layoutContents(ctx: Ctx, node: LayoutBox | ControlBox, a: ContentsArgs): ContentsResult {
  const kept = ctx.layouts.get(node);
  if (kept !== undefined) {
    for (const m of kept) {
      if (sameContentsArgs(m.args, a) && memoAnswers(ctx, m.sure)) {
        noteAgain(ctx, m.why);
        return m.result;
      }
    }
  }
  const before = ctx.widthDependence.length;
  const r = layoutContentsOnce(ctx, node, a);
  const memo: ContentsMemo = { args: a, result: r, why: notedSince(ctx, before), sure: before === 0 };
  if (kept === undefined) ctx.layouts.set(node, [memo]);
  else kept.push(memo);
  return r;
}

function layoutContentsOnce(ctx: Ctx, node: LayoutBox | ControlBox, a: ContentsArgs): ContentsResult {
  const r = layoutOwnContents(ctx, node, a);
  if (!node.style.containLayout) return r;
  return { ...r, frag: { ...r.frag, baseline: null }, lastBaseline: null, lastBaselineFlex: '', defaultLastBaseline: null, defaultLastBaselineFlex: '' };
}

function layoutOwnContents(ctx: Ctx, node: LayoutBox | ControlBox, a: ContentsArgs): ContentsResult {
  const control = controlOf(node);
  const box = plainBox(node);
  const s = box.style;
  // Inline-size containment only changes the intrinsic inline size (intrinsic.ts), so it lays out on any box, query containers too.
  if (s.containSize === 'size' && (s.display !== 'block' || !s.containLayout)) {
    unsupported('size-containment', box.id, 'css-contain-2 §3.1', `size containment on ${box.id} (${s.display}${s.containLayout ? '' : ', without layout containment'}) is not laid out yet`);
  }
  checkOutOfFlowSiblings(ctx, box);
  // A fieldset and its legend (LayoutFieldset) and a block button lay out positioned descendants as any block container does;
  // other controls do not yet.
  if (control !== null && control.kind !== 'fieldset' && control.kind !== 'legend' && control.kind !== 'button-block' && control.kind !== 'button-flex') checkControlSubtree(ctx, box);
  const pad = resolvePaddingWith(s, a.cbInline, ctx.faults);
  const bor = resolveBorder(s, ctx.devicePixelRatio);
  const hbp = sumEdges(bor.left, bor.right, pad.left, pad.right);
  const vbp = sumEdges(bor.top, bor.bottom, pad.top, pad.bottom);
  const contentWidth = contentBox(a.borderBoxWidth, hbp);
  const minMax = blockMinMaxWith(box, a.heightBasis, vbp, ctx.faults, a.blockStretch);
  const specified = a.forcedBorderBoxHeight === null ? specifiedBlockSizeWith(box, a.heightBasis, vbp, ctx.faults, a.blockStretch) : null;
  // css-sizing-4 §5.1: an auto height comes from the ratio; it is definite for the children before content (ratio.ts).
  const fromRatio = a.forcedBorderBoxHeight === null && specified === null ? ratioInitialBlockSize(box, ctx.faults, a.borderBoxWidth, hbp, vbp) : null;
  const fixedBorderBox = a.forcedBorderBoxHeight !== null
    ? a.forcedBorderBoxHeight
    : specified !== null ? constrain(specified, minMax) : fromRatio === null ? null : constrain(fromRatio, minMax);
  // BII: a block inside an inline box has the inline box's block container as its containing block (CSS2 §10.1 item 2), so the
  // box Dragon wraps it in passes that basis through.
  const childBasis: HeightBasis = fixedBorderBox === null
    ? box.boxType === 'block-in-inline' ? a.heightBasis : INDEFINITE
    : a.forcedBorderBoxHeight !== null && !a.forcedHeightDefinite ? { kind: 'flex-dependent' } : { kind: 'definite', value: contentBox(fixedBorderBox, vbp) };

  if (control !== null && control.kind === 'fieldset') return layoutFieldset(ctx, box, a, pad, bor, minMax, fixedBorderBox, childBasis);

  if (s.display === 'flex') {
    if (control !== null && control.kind === 'button-block') throw new Error(`${box.id} is a block button with display flex; validateLayoutInput rejects this input`);
    const r = layoutFlexContainer(ctx, box, {
      pad,
      bor,
      contentWidth,
      definiteInnerHeight: fixedBorderBox === null ? null : contentBox(fixedBorderBox, vbp),
      innerHeightMinMax: {
        min: contentBox(minMax.min, vbp),
        max: minMax.max === null ? null : contentBox(minMax.max, vbp),
      },
      childBasis,
      sizeIsFlexDependent: a.forcedBorderBoxHeight !== null && !a.forcedHeightDefinite,
    });
    const height = fromRatio !== null ? ratioFinalBlockSize(box, fromRatio, add(r.contentHeight, vbp), minMax) : fixedBorderBox !== null ? fixedBorderBox : constrain(add(r.contentHeight, vbp), minMax);
    const frag: Frag = { id: box.id, width: a.borderBoxWidth, height, baseline: clampScrollBaseline(box, r.baseline, height), children: r.placed, outOfFlow: r.outOfFlow, inflow: null, lines: null };
    return { frag, escapeTop: EMPTY_STRUT, escapeBottom: EMPTY_STRUT, collapseThrough: false, lastBaseline: null, lastBaselineFlex: box.id, defaultLastBaseline: null, defaultLastBaselineFlex: frag.baseline === null ? '' : box.id };
  }

  if (s.display === 'grid') {
    const r = layoutGridContainer(ctx, box, {
      pad,
      bor,
      contentWidth,
      definiteInnerHeight: fixedBorderBox === null ? null : contentBox(fixedBorderBox, vbp),
      innerHeightMinMax: {
        min: contentBox(minMax.min, vbp),
        max: minMax.max === null ? null : contentBox(minMax.max, vbp),
      },
    });
    const height = fromRatio !== null ? ratioFinalBlockSize(box, fromRatio, add(r.contentHeight, vbp), minMax) : fixedBorderBox !== null ? fixedBorderBox : constrain(add(r.contentHeight, vbp), minMax);
    const outOfFlow = gridOutOfFlow(ctx, box, r.outOfFlow, a.borderBoxWidth, height, pad, bor);
    const frag: Frag = { id: box.id, width: a.borderBoxWidth, height, baseline: clampScrollBaseline(box, r.baseline, height), children: r.placed, outOfFlow, inflow: isScrollContainer(s) ? r.inflow : null, lines: null };
    // A grid container's last baseline is not modelled: an inline-block whose last line box would come from it is refused, as for flex.
    return { frag, escapeTop: EMPTY_STRUT, escapeBottom: EMPTY_STRUT, collapseThrough: false, lastBaseline: null, lastBaselineFlex: box.id, defaultLastBaseline: null, defaultLastBaselineFlex: frag.baseline === null ? '' : box.id };
  }

  const canCollapseTop = !a.formattingContextRoot && bor.top === 0 && pad.top === 0;
  const marker = box.marker === null ? null : layoutMarker(ctx, box.marker);
  // FORM-b: a search field's cancel button takes the inline end of its content box from its editor and placeholder.
  const flowWidth = control !== null && control.kind === 'text-field' && control.cancelButton !== null && !ctx.faults.searchCancelIgnored ? clampNegativeToZero(sub(contentWidth, searchDecorationInlineSize(control, control.cancelButton))) : contentWidth;
  const flow = layoutBlockFlow(ctx, box, {
    contentWidth: flowWidth,
    borderBoxWidth: a.borderBoxWidth,
    bfcLineOffset: a.formattingContextRoot ? ZERO : a.bfcLineOffset,
    origin: { x: add(bor.left, pad.left), y: add(bor.top, pad.top) },
    canCollapseTop,
    keepsEndMargin: a.formattingContextRoot || bor.bottom !== 0 || pad.bottom !== 0,
    childBasis,
    marker,
  });
  const r = marker === null ? flow : { ...flow, placed: [...flow.placed, markerPlaced(marker, flow.markerY, a.borderBoxWidth, directionOf(ctx, box))] };
  // CSS2 §10.6.3: the end margins count toward the height unless they can adjoin this box's bottom margin. Under the planted
  // spec reading of min-max-end-margin (CSS 2.1 §8.3.1), a non-zero min-height also keeps them from adjoining.
  const specNoCollapse = ctx.faults.minMaxEndMarginSpec && minMax.min > vbp;
  const bottomAdjoins = !a.formattingContextRoot && bor.bottom === 0 && pad.bottom === 0 && fixedBorderBox === null && !specNoCollapse;
  const flowEnd = bottomAdjoins ? r.cursor : add(r.cursor, collapsed(r.endStrut));
  // CSS2 §10.6.7: a formatting context root's auto height reaches the bottom margin edge of its lowest float.
  const floatEnd = a.formattingContextRoot ? floatsBottom(ctx, box, r.placed, contentWidth) : null;
  const withFloats = floatEnd === null ? flowEnd : max(flowEnd, sub(floatEnd, add(bor.top, pad.top)));
  // css-contain-2 §3.1: under size containment the content height is contain-intrinsic-height (none is 0), whatever the contents.
  // FORM-b: an empty inner editor or select inner element holds one empty line, its strut's (Blink's has-line-if-empty).
  const empty = control !== null && (control.kind === 'text-editor' || control.kind === 'select-inner') && onlyEmptyTexts(box.children) && box.strut !== null ? metricsOf(ctx, box.id, box.strut.font, box.strut.lineHeight, false) : null;
  // A textarea's editor ends a value ending in a preserved line feed with one more, empty line (Blink's placeholder <br>).
  const last = control !== null && control.kind === 'text-editor' && box.strut !== null ? box.children[box.children.length - 1] : undefined;
  const trailing = last !== undefined && last.kind === 'text' && last.whiteSpaceCollapse !== 'collapse' && endsInLineFeed(last.text) && box.strut !== null ? metricsOf(ctx, box.id, box.strut.font, box.strut.lineHeight, false) : null;
  const flowIntrinsic = s.containSize === 'size' ? containedHeight(s) : empty !== null ? add(empty.above, empty.below) : trailing !== null ? add(withFloats, add(trailing.above, trailing.below)) : withFloats;
  // unpositioned_list_marker.cc AddToBoxWithoutLineBoxes: content without a baseline grows to hold the marker, top-aligned.
  const intrinsic = marker !== null && r.markerY === null ? max(flowIntrinsic, sub(marker.height, add(bor.top, pad.top))) : flowIntrinsic;
  // Blink: with a definite initial block size the end margins neither escape nor count toward the content height.
  const height = fromRatio !== null
    ? ratioFinalBlockSize(box, fromRatio, add(a.formattingContextRoot || bor.bottom !== 0 || pad.bottom !== 0 ? intrinsic : r.cursor, vbp), minMax)
    : fixedBorderBox !== null ? fixedBorderBox : constrain(add(intrinsic, vbp), minMax);
  if (control !== null && control.kind === 'text-field') return layoutTextField(ctx, box, control, r.placed, add(bor.top, pad.top), a.borderBoxWidth, fixedBorderBox, minMax, vbp);
  if (control !== null && control.kind === 'text-area') {
    const lines = metricsOf(ctx, box.id, control.font, control.lineHeight, false);
    const pitch = add(lines.above, lines.below);
    return layoutTextArea(box, r.placed, add(bor.top, pad.top), a.borderBoxWidth, fixedBorderBox !== null ? fixedBorderBox : constrain(add(add(mulInt(pitch, control.rows), fromCssPx(control.scrollbarBlock)), vbp), minMax), { pitch, above: lines.above, insets: pad });
  }
  if (control !== null && control.kind === 'button-block') {
    // block_layout_algorithm.cc:1442 AlignBlockContent: the in-flow contents, their baseline and the static positions move down.
    const shift = buttonContentShift(contentBox(height, vbp), intrinsic);
    const placed = r.placed.map((p): Placed => ({ frag: p.frag, x: p.x, y: add(p.y, shift) }));
    const outOfFlow = r.outOfFlow.map((o): OutOfFlow => ({ box: o.box, x: o.x, y: { offset: add(o.y.offset, shift), edge: o.y.edge }, area: o.area }));
    const moved = clampScrollBaseline(box, r.baseline === null ? null : add(r.baseline, shift), height);
    const shifted = (b: LU | null): LU | null => (b === null ? null : add(b, shift));
    return { frag: { id: box.id, width: a.borderBoxWidth, height, baseline: moved, children: placed, outOfFlow, inflow: null, lines: null }, escapeTop: EMPTY_STRUT, escapeBottom: EMPTY_STRUT, collapseThrough: false, lastBaseline: shifted(r.lastBaseline), lastBaselineFlex: r.lastBaselineFlex, defaultLastBaseline: shifted(r.defaultLastBaseline), defaultLastBaselineFlex: r.defaultLastBaselineFlex };
  }
  const baseline = clampScrollBaseline(box, empty === null ? r.baseline : add(add(bor.top, pad.top), empty.above), height);
  const collapseThrough = !a.formattingContextRoot && !r.hasContent && height === 0 && vbp === 0;
  if (collapseThrough) {
    return { frag: { id: box.id, width: a.borderBoxWidth, height, baseline, children: r.placed, outOfFlow: r.outOfFlow, inflow: null, lines: null }, escapeTop: joinStruts(r.escapeTop, r.endStrut), escapeBottom: EMPTY_STRUT, collapseThrough, lastBaseline: r.lastBaseline, lastBaselineFlex: r.lastBaselineFlex, defaultLastBaseline: r.defaultLastBaseline, defaultLastBaselineFlex: r.defaultLastBaselineFlex };
  }
  // Chrome deviation min-max-end-margin: when min-height or max-height changes the height, the end margins neither escape nor count.
  const escapeBottom = bottomAdjoins && (height === add(intrinsic, vbp) || ctx.faults.minMaxEndMarginSpec) ? r.endStrut : EMPTY_STRUT;
  return { frag: { id: box.id, width: a.borderBoxWidth, height, baseline, children: r.placed, outOfFlow: r.outOfFlow, inflow: null, lines: null }, escapeTop: r.escapeTop, escapeBottom, collapseThrough, lastBaseline: r.lastBaseline, lastBaselineFlex: r.lastBaselineFlex, defaultLastBaseline: r.defaultLastBaseline, defaultLastBaselineFlex: r.defaultLastBaselineFlex };
}

/** Whether a box holds nothing but empty text leaves (an edited textarea's empty editor keeps its leaf). */
function onlyEmptyTexts(children: LayoutBox['children']): boolean {
  for (const k of children) if (k.kind !== 'text' || k.text !== '') return false;
  return true;
}

function endsInLineFeed(text: string): boolean {
  let last = '';
  for (const ch of text) last = ch;
  return last === '\n';
}

/**
 * FORM-b: a text field's contents after its block flow laid out its placeholder (if any) and editor, each from the content box
 * top. Its auto content height is the editor's; the editor is centred in the content box unsafely (controls.ts), and the
 * placeholder is moved so that its baseline meets the editor's. The field's baseline is the editor's line's, moved with it. A
 * search field centres its decoration container (the editor beside the cancel button, as tall as the taller) instead, and the
 * editor in it (align-items: center).
 */
function layoutTextField(ctx: Ctx, box: LayoutBox, field: Extract<ControlKind, { kind: 'text-field' }>, flow: readonly Placed[], contentTop: LU, width: LU, fixedBorderBox: LU | null, minMax: MinMax, vbp: LU): ContentsResult {
  let editorId = '';
  let editorNormal = false;
  for (const k of box.children) {
    if (k.kind === 'control' && k.control.kind === 'text-editor') {
      editorId = k.id;
      editorNormal = k.strut !== null && k.strut.lineHeight.kind === 'normal' && field.lineHeight.kind !== 'normal';
    }
  }
  // FORM-text-font: an editor that took line-height normal (environment.ts editorLineHeightIsNormal) in a face with a line gap is not
  // measured against Chrome; the compiler refuses the same case (project.ts checkTextFieldLineGap).
  if (editorNormal && fontMetricsOf(ctx, box.id, field.font).lineGap !== 0) unsupported('text-field-line-height', box.id, 'css-ui-4 §6', `${box.id} takes line-height normal in its field in a face with a line gap, which Chrome's field height is not measured for; give it a line height of at least its font size + 1px`);
  const editor = flow.find((p) => p.frag.id === editorId);
  if (editor === undefined) throw new Error(`${box.id} is a text field without an inner editor; validateLayoutInput rejects this input`);
  const height = fixedBorderBox !== null ? fixedBorderBox : constrain(add(editor.frag.height, vbp), minMax);
  const side = field.cancelButton !== null ? fromCssPx(searchCancelButtonSize(field)) : ZERO;
  const container = field.cancelButton !== null ? max(editor.frag.height, side) : editor.frag.height;
  const containerY = add(contentTop, textEditorShift(contentBox(height, vbp), container));
  const editorY = add(containerY, divInt(sub(container, editor.frag.height), 2));
  let cancelId = '';
  for (const k of box.children) if (k.kind === 'box' && k.boxType === 'anonymous') cancelId = k.id;
  const placed = flow.map((p): Placed => {
    if (p === editor) return { frag: p.frag, x: p.x, y: editorY };
    // The cancel button follows the editor in the decoration container, after its inline-start margin, centred (align-items: center).
    if (field.cancelButton !== null && p.frag.id === cancelId) {
      const frag: Frag = { id: p.frag.id, width: side, height: side, baseline: null, children: [], outOfFlow: [], inflow: null, lines: null };
      return { frag, x: add(add(editor.x, editor.frag.width), fromCssPx(field.cancelButton.marginStart)), y: add(containerY, divInt(sub(container, side), 2)) };
    }
    // The placeholder's baseline meets the editor's (Chrome 145: a 4px Ahem placeholder in a 10px editor sits 5px down, one clipped
    // to 2px 6px down, since its clipped baseline is 2px); with no baseline on either it starts at the editor's top.
    return { frag: p.frag, x: editor.x, y: editor.frag.baseline === null || p.frag.baseline === null ? editorY : add(editorY, sub(editor.frag.baseline, p.frag.baseline)) };
  });
  const baseline = editor.frag.baseline === null ? null : add(editorY, editor.frag.baseline);
  return { frag: { id: box.id, width, height, baseline: clampScrollBaseline(box, baseline, height), children: placed, outOfFlow: [], inflow: null, lines: null }, escapeTop: EMPTY_STRUT, escapeBottom: EMPTY_STRUT, collapseThrough: false, lastBaseline: baseline, lastBaselineFlex: '', defaultLastBaseline: baseline, defaultLastBaselineFlex: '' };
}

/**
 * FORM-b: a textarea's contents after its block flow laid out its placeholder (if any) and editor: both start at the content box
 * top (Chrome 145: a placeholder with a smaller font or line height than the editor's is not moved down to its baseline). height
 * is its border box block size, rows x its line height plus borders and padding when auto. Its baseline is the editor's first.
 */
function layoutTextArea(box: LayoutBox, flow: readonly Placed[], contentTop: LU, width: LU, height: LU, lines: TextAreaLines): ContentsResult {
  let editorId = '';
  for (const k of box.children) if (k.kind === 'control' && k.control.kind === 'text-editor') editorId = k.id;
  const editor = flow.find((p) => p.frag.id === editorId);
  if (editor === undefined) throw new Error(`${box.id} is a textarea without an inner editor; validateLayoutInput rejects this input`);
  // block_layout_algorithm.cc FinishTextControlPlaceholder: a part sits at the editor's inline start, its margins ignored.
  const rtl = box.style.direction === 'rtl';
  const placed = flow.map((p): Placed => ({ frag: p.frag, x: p === editor || !rtl ? editor.x : sub(add(editor.x, editor.frag.width), p.frag.width), y: contentTop }));
  const baseline = editor.frag.baseline === null ? null : add(contentTop, editor.frag.baseline);
  return { frag: { id: box.id, width, height, baseline: clampScrollBaseline(box, baseline, height), children: placed, outOfFlow: [], inflow: null, lines }, escapeTop: EMPTY_STRUT, escapeBottom: EMPTY_STRUT, collapseThrough: false, lastBaseline: baseline, lastBaselineFlex: '', defaultLastBaseline: baseline, defaultLastBaselineFlex: '' };
}

// HTML §15.3.13 with Blink's FieldsetLayoutAlgorithm (fieldset_layout_algorithm.cc at 145.0.7632.6, Layout, LayoutChildren,
// LayoutLegend, LayoutFieldsetContent): the rendered legend is laid out at its fit-content width in what would be the content box,
// centred over the block-start border when that is the thicker, and the other contents flow below it in an anonymous new
// formatting context that carries the fieldset's padding and fills its inline size.
function layoutFieldset(ctx: Ctx, box: LayoutBox, a: ContentsArgs, pad: Edges, bor: Edges, minMax: MinMax, fixedBorderBox: LU | null, childBasis: HeightBasis): ContentsResult {
  const direction = directionOf(ctx, box);
  const rtl = direction === 'rtl';
  const contentWidth = contentBox(a.borderBoxWidth, sumEdges(bor.left, bor.right, pad.left, pad.right));
  const placed: Placed[] = [];
  const rest: (LayoutBox | ControlBox | ReplacedLeaf | InlineChild)[] = [];
  let legend: ControlBox | null = null;
  for (const k of box.children) {
    if (legend === null && k.kind === 'control' && k.control.kind === 'legend') legend = k;
    else rest.push(k);
  }
  let intrinsic = bor.top;
  if (legend !== null) {
    // The legend is sized, and aligned, in what would be the fieldset's content box (measured against Chrome 145).
    const container: InlineContainer = { bfcLineOffset: ZERO, borderBoxWidth: a.borderBoxWidth, lineLeft: add(bor.left, pad.left), newFormattingContext: true, textAlign: 'start' };
    const inline = blockLevelInlineSize(ctx, legend, contentWidth, direction, container);
    const c = layoutContents(ctx, legend, {
      cbInline: contentWidth,
      borderBoxWidth: inline.borderBoxWidth,
      forcedBorderBoxHeight: null,
      forcedHeightDefinite: false,
      heightBasis: childBasis,
      formattingContextRoot: true,
      bfcLineOffset: ZERO,
      blockStretch: NO_STRETCH,
    });
    // The legend's block-start margin moves nothing; its block-end margin pushes the contents down.
    const spaceLeft = sub(bor.top, c.frag.height);
    const blockOffset = spaceLeft > 0 ? divInt(spaceLeft, 2) : ZERO;
    const marginEnd = add(add(blockOffset, c.frag.height), inline.marginBottom);
    if (marginEnd > bor.top) intrinsic = marginEnd;
    const ls = legend.style;
    const start = resolveMarginWith(rtl ? ls.marginRight : ls.marginLeft, contentWidth, ctx.faults);
    const end = resolveMarginWith(rtl ? ls.marginLeft : ls.marginRight, contentWidth, ctx.faults);
    let inlineStart = add(add(rtl ? bor.right : bor.left, rtl ? pad.right : pad.left), start.value);
    const free = sub(contentWidth, c.frag.width);
    if (free > 0) {
      const align = legendAlignment(start.auto, end.auto, ls.textAlign, rtl);
      if (align === 'center') inlineStart = add(inlineStart, divInt(free, 2));
      else if (align === 'end') inlineStart = add(inlineStart, sub(free, end.value));
    }
    const x = rtl ? sub(sub(a.borderBoxWidth, inlineStart), c.frag.width) : inlineStart;
    const offset = relativeOffsetWith(legend, contentWidth, childBasis, direction, ctx.faults);
    placed.push({ frag: c.frag, x: add(x, offset.dx), y: add(blockOffset, offset.dy) });
  }
  const legendSize = sub(intrinsic, bor.top);
  const padBlock = add(pad.top, pad.bottom);
  // The contents' padding box is fixed when the fieldset's height is: what the borders and the legend leave, at least the padding.
  const fixedPadding = fixedBorderBox === null ? null : max(sub(sub(fixedBorderBox, add(bor.top, bor.bottom)), legendSize), padBlock);
  const contents: LayoutBox = { kind: 'box', id: box.id, boxType: box.boxType, style: box.style, strut: box.strut, marker: null, children: rest };
  const top = add(intrinsic, pad.top);
  const flow = layoutBlockFlow(ctx, contents, {
    contentWidth,
    borderBoxWidth: a.borderBoxWidth,
    bfcLineOffset: ZERO,
    origin: { x: add(bor.left, pad.left), y: top },
    canCollapseTop: false,
    keepsEndMargin: true,
    childBasis: fixedPadding === null ? INDEFINITE : childBasis.kind === 'flex-dependent' ? childBasis : { kind: 'definite', value: contentBox(fixedPadding, padBlock) },
    marker: null,
  });
  const flowEnd = add(flow.cursor, collapsed(flow.endStrut));
  const floatEnd = floatsBottom(ctx, contents, flow.placed, contentWidth);
  const contentHeight = floatEnd === null ? flowEnd : max(flowEnd, sub(floatEnd, top));
  const paddingBox = fixedPadding === null ? add(contentHeight, padBlock) : fixedPadding;
  const sized = fixedBorderBox !== null ? fixedBorderBox : constrain(add(add(intrinsic, paddingBox), bor.bottom), minMax);
  const height = legend === null ? sized : max(sized, add(add(add(bor.top, bor.bottom), padBlock), legendSize));
  for (const p of flow.placed) placed.push(p);
  const frag: Frag = { id: box.id, width: a.borderBoxWidth, height, baseline: flow.baseline, children: placed, outOfFlow: flow.outOfFlow, inflow: null, lines: null };
  return { frag, escapeTop: EMPTY_STRUT, escapeBottom: EMPTY_STRUT, collapseThrough: false, lastBaseline: flow.lastBaseline, lastBaselineFlex: flow.lastBaselineFlex, defaultLastBaseline: flow.defaultLastBaseline, defaultLastBaselineFlex: flow.defaultLastBaselineFlex };
}

// fieldset_layout_algorithm.cc ComputeLegendBlockAlignment: auto inline margins align the legend, else its text-align does.
function legendAlignment(startAuto: boolean, endAuto: boolean, textAlign: TextAlign, rtl: boolean): 'start' | 'center' | 'end' {
  if (startAuto) return endAuto ? 'center' : 'end';
  if (endAuto) return 'start';
  if (textAlign === 'center') return 'center';
  if (textAlign === 'left') return rtl ? 'end' : 'start';
  if (textAlign === 'right') return rtl ? 'start' : 'end';
  return 'start';
}

export type BlockLevelResult = {
  readonly frag: Frag;
  readonly marginLeft: LU;
  readonly marginTop: LU;
  readonly marginBottom: LU;
  readonly contents: ContentsResult;
};

/** The used border-box width and margins of a block-level box, and where it sits in its container. */
export type BlockLevelInline = {
  readonly borderBoxWidth: LU;
  /** The border-box x relative to the container's border box. */
  readonly x: LU;
  /** The border box's line-left offset in the block formatting context, which its own in-flow children start from. */
  readonly bfcLineOffset: LU;
  readonly marginTop: LU;
  readonly marginBottom: LU;
};

/** The container a block-level box is placed in, as Blink's BlockLayoutAlgorithm sees it. */
export type InlineContainer = {
  /** The container's border-box line-left offset in its block formatting context (ContainerBfcOffset().line_offset). */
  readonly bfcLineOffset: LU;
  /** The container's border-box width (container_builder_.InlineSize()). */
  readonly borderBoxWidth: LU;
  /** The container's left border and padding (BorderScrollbarPadding().LineLeft()). */
  readonly lineLeft: LU;
  /** Whether the box establishes a new formatting context, which Blink places in a layout opportunity (LayoutNewFormattingContext). */
  readonly newFormattingContext: boolean;
  /** The container's text-align, whose -webkit-center also centres a block-level box with no auto margin. */
  readonly textAlign: TextAlign;
};

const AUTO: Auto = { kind: 'auto' };
const NONE: NoneValue = { kind: 'none' };

// CSS2 §10.3.3: block-level, non-replaced width and horizontal margins in normal flow. The containing block's direction decides
// which margin is the start margin; when over-constrained the end margin is ignored (margin-left in rtl). Every step is Blink's
// LayoutUnit arithmetic in Blink's order, so a saturated sum lands where Chrome's does (block_layout_algorithm.cc and
// length_utils.cc at 145.0.7632.6: ComputeChildData 3283-3304, the in-flow line offset 2799-2804, LayoutNewFormattingContext
// 2054-2169, LogicalFromBfcLineOffset 197-213, ResolveInlineAutoMargins 1555-1574, the stretch size 46-65; and
// writing_mode_converter.cc SlowToPhysical 71-79).
export function blockLevelInlineSize(ctx: Ctx, node: LayoutBox | ControlBox, cbInline: LU, cbDirection: Direction, container: InlineContainer): BlockLevelInline {
  const box = plainBox(node);
  const s = box.style;
  const pad = resolvePaddingWith(s, cbInline, ctx.faults);
  const bor = resolveBorder(s, ctx.devicePixelRatio);
  const hbp = sumEdges(bor.left, bor.right, pad.left, pad.right);
  const m = inlineMargins(ctx, s, cbInline, cbDirection, container);
  const stretched = max(hbp, sub(sub(m.available, m.start.value), m.end.value));
  // css-sizing-3 §3.2: min-content and max-content are the box's own content sizes plus its border and padding, fit-content is
  // min(max-content, max(min-content, the stretch size)); width, min-width and max-width resolve them alike (Blink
  // ResolveInlineLengthInternal, length_utils.cc at 145.0.7632.6).
  const keyword = (k: string): LU | null => {
    if (k !== 'min-content' && k !== 'max-content' && k !== 'fit-content' && k !== 'stretch') return null;
    if (hasAspectRatio(s, ctx.faults)) return unsupported('intrinsic-size-keyword', box.id, 'css-sizing-4 §5.1', `${k} with an aspect-ratio`);
    // css-sizing-4 §3.1: stretch fills the space the margins leave (auto margins as 0), whatever box-sizing says.
    if (k === 'stretch') return stretched;
    const minC = add(intrinsicContentInlineSize(ctx, node, 'min'), hbp);
    if (k === 'min-content') return minC;
    const maxC = add(intrinsicContentInlineSize(ctx, node, 'max'), hbp);
    if (k === 'max-content') return maxC;
    return min(maxC, max(minC, stretched));
  };
  const keywordWidth = keyword(s.width.kind);
  const keywordMin = keyword(s.minWidth.kind);
  const keywordMax = keyword(s.maxWidth.kind);
  const specified = keywordWidth !== null ? null : resolveInlineLengthWith(lengthWidth(box.id, s.width), cbInline, ctx.faults);
  // A block or flex button's or range's auto width fits its content (block_layout_algorithm.cc:3341-3352: a form control is never
  // stretched by its block container), measured in Chrome 145 (controls-button-block.html, controls-button-flex-block.html, controls-range-block.html).
  const fits = node.kind === 'control' && (node.control.kind === 'button-block' || node.control.kind === 'button-flex' || node.control.kind === 'range' || node.control.kind === 'text-field' || node.control.kind === 'text-area' || node.control.kind === 'select-menulist' || node.control.kind === 'legend');
  const auto = (): LU => (fits ? min(add(intrinsicContentInlineSize(ctx, node, 'max'), hbp), max(add(intrinsicContentInlineSize(ctx, node, 'min'), hbp), stretched)) : stretched);
  const raw = keywordWidth !== null ? keywordWidth : specified === null ? auto() : borderBoxFromSpecified(specified, hbp, s.boxSizing);
  const lengths = inlineMinMaxWith(s, keywordMin !== null ? AUTO : lengthMinWidth(box.id, s.minWidth), keywordMax !== null ? NONE : lengthMaxWidth(box.id, s.maxWidth), cbInline, hbp, ctx.faults);
  const mm: MinMax = { min: keywordMin !== null ? keywordMin : lengths.min, max: keywordMax !== null ? keywordMax : lengths.max };
  const width = keywordWidth === null && specified === null && hasAspectRatio(s, ctx.faults) ? ratioBlockLevelInlineSize(ctx, box, cbInline, raw) : max(constrain(raw, mm), hbp);
  return placeWithMargins(m, container, width);
}

/** Where a block-level box of a used border-box width sits (CSS2 §10.3.3, and §10.3.4 for a replaced box), in Blink's order. */
export function placeBlockLevel(ctx: Ctx, s: LayoutStyle, cbInline: LU, cbDirection: Direction, container: InlineContainer, width: LU): BlockLevelInline {
  return placeWithMargins(inlineMargins(ctx, s, cbInline, cbDirection, container), container, width);
}

type InlineMargins = {
  readonly rtl: boolean;
  readonly cbInline: LU;
  readonly start: MarginResolved;
  readonly end: MarginResolved;
  readonly lineLeftMargin: LU;
  readonly lineRightMargin: LU;
  readonly origin: LU;
  /** The inline size the box and its margins share: the containing block's, or a new formatting context's layout opportunity. */
  readonly available: LU;
  readonly lineLeftOffset: LU;
  readonly lineRightOffset: LU;
  readonly marginTop: LU;
  readonly marginBottom: LU;
};

function inlineMargins(ctx: Ctx, s: LayoutStyle, cbInline: LU, cbDirection: Direction, container: InlineContainer): InlineMargins {
  const ml = resolveMarginWith(s.marginLeft, cbInline, ctx.faults);
  const mr = resolveMarginWith(s.marginRight, cbInline, ctx.faults);
  const mt = resolveMarginWith(s.marginTop, cbInline, ctx.faults);
  const mb = resolveMarginWith(s.marginBottom, cbInline, ctx.faults);
  const rtl = cbDirection === 'rtl';
  const start = rtl ? mr : ml;
  const end = rtl ? ml : mr;
  const inlineSum = add(start.value, end.value);
  const origin = add(container.bfcLineOffset, container.lineLeft);
  // The line-left and line-right margins of BoxStrut::LineLeft and LineRight.
  const lineLeftMargin = rtl ? end.value : start.value;
  const lineRightMargin = rtl ? start.value : end.value;
  let available = cbInline;
  let lineLeftOffset = ZERO;
  let lineRightOffset = ZERO;
  if (container.newFormattingContext) {
    // With no floats the opportunity is the content box, adjusted by the margins.
    lineLeftOffset = add(origin, lineLeftMargin);
    lineRightOffset = sub(add(origin, cbInline), lineRightMargin);
    const opportunity = clampNegativeToZero(sub(lineRightOffset, lineLeftOffset));
    available = clampNegativeToZero(add(opportunity, inlineSum));
  }
  return { rtl, cbInline, start, end, lineLeftMargin, lineRightMargin, origin, available, lineLeftOffset, lineRightOffset, marginTop: mt.value, marginBottom: mb.value };
}

function placeWithMargins(m: InlineMargins, container: InlineContainer, width: LU): BlockLevelInline {
  const rtl = m.rtl;
  const available = m.available;
  const inlineSum = add(m.start.value, m.end.value);
  // Blink ResolveInlineAutoMargins: both auto centre with LayoutUnit / 2 on the start side, clamped at zero; a lone auto start
  // margin takes the free space; a lone auto end margin takes the rest.
  let usedStart = m.start.value;
  let usedEnd = m.end.value;
  const free = sub(available, add(width, inlineSum));
  if (m.start.auto && m.end.auto) {
    usedStart = clampNegativeToZero(divInt(free, 2));
    usedEnd = sub(sub(available, width), usedStart);
  } else if (m.start.auto) {
    usedStart = clampNegativeToZero(free);
  } else if (m.end.auto) {
    usedEnd = sub(sub(available, width), usedStart);
  }
  // Blink WebkitTextAlignAndJustifySelfOffset: with no auto margin, -webkit-center takes half the free space, clamped at zero. With
  // no floats the layout opportunity is the containing block, so both placements measure the space against cbInline.
  const webkit = !m.start.auto && !m.end.auto && container.textAlign === '-webkit-center' ? divInt(clampNegativeToZero(sub(m.cbInline, add(width, inlineSum))), 2) : ZERO;
  let bfcLineOffset: LU;
  if (container.newFormattingContext) {
    bfcLineOffset = rtl
      ? sub(sub(sub(m.lineRightOffset, webkit), sub(usedStart, m.lineRightMargin)), width)
      : add(add(m.lineLeftOffset, sub(usedStart, m.lineLeftMargin)), webkit);
  } else {
    const additional = rtl ? sub(sub(sub(m.cbInline, webkit), width), add(usedStart, usedEnd)) : webkit;
    bfcLineOffset = add(add(m.origin, additional), rtl ? usedEnd : usedStart);
  }
  const relative = sub(bfcLineOffset, container.bfcLineOffset);
  const x = rtl ? sub(sub(container.borderBoxWidth, sub(sub(container.borderBoxWidth, relative), width)), width) : relative;
  return { borderBoxWidth: width, x, bfcLineOffset, marginTop: m.marginTop, marginBottom: m.marginBottom };
}

type FlowArgs = {
  readonly contentWidth: LU;
  readonly borderBoxWidth: LU;
  /** The box's border-box line-left offset in the block formatting context its in-flow children are placed in. */
  readonly bfcLineOffset: LU;
  readonly origin: Point;
  readonly canCollapseTop: boolean;
  /** Whether the box has a bottom border or padding or is a formatting context root: its children's end margins count for stretch. */
  readonly keepsEndMargin: boolean;
  readonly childBasis: HeightBasis;
  /** The list item's outside marker (T151 R14), placed against the first baseline of the content, or null. */
  readonly marker: MarkerBox | null;
};

/**
 * css-sizing-4 §3.1: a block-level child's stretch fills its containing block's block size less its margins, as a percentage of it
 * resolves; a start or end margin counts only where the container has a border or padding on that side or is a formatting context
 * root, since otherwise it may collapse with the container's (Blink ResolveBlockLengthInternal kStretch; measured: margins of
 * a child that cannot adjoin its container's are still left out on a side with no border or padding).
 */
function stretchOf(a: FlowArgs, inline: BlockLevelInline): BlockStretch {
  const top = a.canCollapseTop ? ZERO : inline.marginTop;
  const bottom = a.keepsEndMargin ? inline.marginBottom : ZERO;
  return { kind: 'available', basis: a.childBasis, margins: add(top, bottom) };
}

type FlowResult = {
  /** Bottom border edge of the last in-flow box with content, relative to the content box top. */
  readonly cursor: LU;
  readonly placed: readonly Placed[];
  readonly escapeTop: Strut;
  /** Margins after the last in-flow content, not yet resolved. */
  readonly endStrut: Strut;
  readonly hasContent: boolean;
  /** The first baseline relative to the border-box top, or null. */
  readonly baseline: LU | null;
  readonly outOfFlow: readonly OutOfFlow[];
  /** The last baseline relative to the border-box top, and the flex container that would decide it instead (ContentsResult). */
  readonly lastBaseline: LU | null;
  readonly lastBaselineFlex: string;
  readonly defaultLastBaseline: LU | null;
  readonly defaultLastBaselineFlex: string;
  /** The marker's y from the border-box top when content gave it a baseline, or null (none, or no line boxes: Blink puts it at 0). */
  readonly markerY: LU | null;
};

/** The marker's fragment as a child of the list item, at its InlineOffset and its aligned (or top) block offset. */
// A text marker's box holds its text fragment, which holds its one line ("<text>:line0"), as a text leaf's rects do (inline.ts fragmentOf).
function markerPlaced(marker: MarkerBox, y: LU | null, borderBoxWidth: LU, direction: Direction): Placed {
  const t = marker.text;
  const children: Placed[] = [];
  if (t !== null) {
    const line: Placed = { frag: { id: `${t.id}:line0`, width: marker.width, height: t.height, baseline: null, children: [], outOfFlow: [], inflow: null, lines: null }, x: ZERO, y: ZERO };
    children.push({ frag: { id: t.id, width: marker.width, height: t.height, baseline: null, children: [line], outOfFlow: [], inflow: null, lines: null }, x: ZERO, y: t.top });
  }
  return { frag: { id: marker.id, width: marker.width, height: marker.height, baseline: null, children, outOfFlow: [], inflow: null, lines: null }, x: markerX(marker, borderBoxWidth, direction), y: y === null ? ZERO : y };
}

// CSS2 §9.4.1 and §8.3.1: stacks block-level children, collapsing adjoining vertical margins. css-align-3 §9.1: the first
// baseline is the first line box's, or the first in-flow child's that has one.
// Blink stops propagating baselines past a line-clamp container's clamp point (block_layout_algorithm.cc 3575 and 3618,
// IsPastClampPoint), which the flow here does not model: a clamp container that has a last baseline reports it as unmodelled.
const clampsLines = (box: LayoutBox, last: LU | null): boolean => box.style.lineClamp > 0 && last !== null;

function layoutBlockFlow(ctx: Ctx, box: LayoutBox, a: FlowArgs): FlowResult {
  const kids = box.children;
  if (box.style.multicol !== null && ((box.strut === null && kids.length > 0) || a.marker !== null)) {
    unsupported('multicol', box.id, 'css-multicol-1 §3', `the multi-column container ${box.id} ${a.marker !== null ? 'is a list item' : 'holds block-level boxes'}, which is not yet proven against Chrome`);
  }
  if (box.strut !== null) {
    // CSS2 §9.2.1.1: the compiler wraps inline content beside block boxes in anonymous boxes; validateLayoutInput rejects anything else.
    const r = layoutInline(ctx, box, a.contentWidth, a.origin);
    // CSS2 §9.4.2: a formatting context with no line boxes (only empty inline boxes) is empty, so margins collapse through it.
    const last = r.lastBaseline === null ? null : add(a.origin.y, r.lastBaseline);
    const first = r.firstBaseline === null ? null : add(a.origin.y, r.firstBaseline);
    if (a.marker !== null && first === null) return markerLineFlow(a.marker, a.origin.y, r.placed);
    const markerY = a.marker === null || first === null ? null : inlineMarkerY(box, a.marker, a.origin.y, first);
    return { cursor: r.height, placed: r.placed, escapeTop: EMPTY_STRUT, endStrut: EMPTY_STRUT, hasContent: r.lines > 0, baseline: first, outOfFlow: [], lastBaseline: last, lastBaselineFlex: '', defaultLastBaseline: clampsLines(box, last) ? null : last, defaultLastBaselineFlex: clampsLines(box, last) ? box.id : '', markerY };
  }
  if (kids.some((k) => k.kind !== 'box' && k.kind !== 'control' && k.kind !== 'replaced')) throw new Error(`${box.id}: inline content without a strut (validateLayoutInput rejects it)`);
  // css-inline-3 §5.1: text-box-trim reaches the first and last lines of block children (BoxFragmentBuilder::SetInitialTextBoxTrim),
  // which the engine does not trim; the compiler refuses it (analysis/text-box.ts).
  if (box.style.textBoxTrim !== null && kids.length > 0) unsupported('text-box-trim', box.id, 'css-inline-3 §5.1', `text-box-trim on ${box.id}, which holds block-level boxes, is not yet proven against Chrome`);
  const direction = directionOf(ctx, box);
  const placed: Placed[] = [];
  let strut = EMPTY_STRUT;
  let cursor = ZERO;
  let seen = false;
  let escapeTop = EMPTY_STRUT;
  // BII: whether the box's in-flow content is inline boxes of blocks only, so that it is their inline formatting context itself
  // rather than holding them in an anonymous block box (CSS2 §9.2.1.1).
  const ownLines = !kids.some((k) => k.kind !== 'box' || (k.boxType !== 'block-in-inline' && !isOutOfFlow(ctx, k) && !isFloat(ctx, k)));
  let baseline: LU | null = null;
  let lastBaseline: LU | null = null;
  let lastBaselineFlex = '';
  let defaultLastBaseline: LU | null = null;
  let defaultLastBaselineFlex = '';
  let markerY: LU | null = null;
  let inflow = false;
  const outOfFlow: OutOfFlow[] = [];
  const floats: FloatArea[] = [];
  // TXT2-g: a line-clamp container counts the lines of its block children in order (BlockLineClampData::UpdateAfterLayout).
  let clampLeft = box.style.lineClamp > 0 ? box.style.lineClamp : 0;
  let clampedCursor: LU | null = null;
  for (let k = 0; k < kids.length; k++) {
    const child = kids[k] as LayoutBox['children'][number];
    if (child.kind !== 'box' && child.kind !== 'control' && child.kind !== 'replaced') continue;
    let kid = child;
    if (kid.kind === 'box' && isOutOfFlow(ctx, kid)) {
      // CSS2 §10.3.7 static position (Blink HandleOutOfFlowPositioned): the parent's content start edge in its direction, at the
      // flow position, which includes the pending margins once the parent's block offset is fixed (measured).
      const rtl = direction === 'rtl' && !ctx.faults.staticPosLtr;
      const sy = !seen && a.canCollapseTop ? ZERO : add(cursor, collapsed(strut));
      outOfFlow.push({
        box: kid,
        x: rtl ? { offset: add(a.origin.x, a.contentWidth), edge: 'far' } : { offset: a.origin.x, edge: 'near' },
        y: { offset: add(a.origin.y, sy), edge: 'near' },
        area: null,
      });
      continue;
    }
    if (isFloat(ctx, kid)) {
      if (kid.kind === 'control') unsupported('float', kid.id, 'CSS2 §9.5', `a floated form control ${kid.id}`);
      // CSS2 §9.5.1 rule 4 with Blink's float origin: the float's top is the flow position with the pending margins once the parent's
      // block offset is fixed, as the static position above. Later boxes keep their flow: the compiler refuses content after a float.
      const top = !seen && a.canCollapseTop ? ZERO : add(cursor, collapsed(strut));
      const f = layoutFloat(ctx, kid, a.contentWidth, a.childBasis);
      const area = placeFloat(floats, kid.style.float, add(add(f.marginLeft, f.frag.width), f.marginRight), add(add(f.marginTop, f.frag.height), f.marginBottom), top, a.contentWidth);
      floats.push(area);
      placed.push({ frag: f.frag, x: add(add(a.origin.x, area.x), f.marginLeft), y: add(add(a.origin.y, area.y), f.marginTop) });
      continue;
    }
    inflow = true;
    let inline: BlockLevelInline;
    let c: ContentsResult;
    // A replaced box is not a block container, so Blink places it as a new formatting context (LayoutBox::CreatesNewFormattingContext);
    // so does a form control, which LayoutBox::ShouldBeConsideredAsReplaced (a text field; a range is a flex container), a block
    // button, whose UA align-content is not normal (layout_block_flow_hot.cc:38-45, LayoutBlockFlow::CreatesNewFormattingContext),
    // and a fieldset (LayoutFieldset). css-multicol-1 §2: a multi-column container establishes one too.
    const newFormattingContext = kid.kind === 'replaced' || establishesFormattingContext(kid.style, ctx.faults) || (kid.kind === 'control' && (kid.control.kind === 'button-block' || kid.control.kind === 'text-field' || kid.control.kind === 'fieldset')) || kid.style.multicol !== null;
    const container: InlineContainer = { bfcLineOffset: a.bfcLineOffset, borderBoxWidth: a.borderBoxWidth, lineLeft: a.origin.x, newFormattingContext, textAlign: box.style.textAlign };
    if (kid.kind === 'replaced') {
      // CSS 2.2 §10.3.4 and §10.6.2: a block-level replaced box sizes itself and never collapses through (replaced.ts).
      const frag = layoutReplacedInFlow(ctx, kid, a.contentWidth, a.childBasis);
      inline = placeBlockLevel(ctx, kid.style, a.contentWidth, direction, container, frag.width);
      // A replaced box has no line boxes, so it gives an inline-block no last baseline (CSS2 §10.8.1).
      c = { frag, escapeTop: EMPTY_STRUT, escapeBottom: EMPTY_STRUT, collapseThrough: false, lastBaseline: null, lastBaselineFlex: '', defaultLastBaseline: null, defaultLastBaselineFlex: '' };
    } else {
      inline = blockLevelInlineSize(ctx, kid, a.contentWidth, direction, container);
      if (clampLeft > 0 && kid.kind === 'control') unsupported('line-clamp', kid.id, 'css-overflow-4 §4.2', `${kid.id} in the line-clamp container ${box.id} is a form control, not a block container of inline content`);
      const clamp: ClampedChild | null = clampLeft > 0 && kid.kind === 'box' ? clampChild(ctx, box, kid, inline.borderBoxWidth, a.contentWidth, clampLeft, kids.slice(k + 1)) : null;
      if (clamp !== null) {
        clampLeft = clamp.left;
        kid = clamp.kid;
      }
      c = layoutContents(ctx, kid, {
        cbInline: a.contentWidth,
        borderBoxWidth: inline.borderBoxWidth,
        forcedBorderBoxHeight: null,
        forcedHeightDefinite: false,
        heightBasis: a.childBasis,
        formattingContextRoot: newFormattingContext,
        bfcLineOffset: inline.bfcLineOffset,
        blockStretch: stretchOf(a, inline),
      });
    }
    // BII: where the box is the blocks' inline formatting context and its top is fixed (a box before, or a border, padding or new
    // formatting context), the empty line before the blocks sits past the margins pending before it but above the blocks' own top
    // margin. Otherwise the line is in an anonymous block box whose top the blocks' margin collapses through, so it sits at their
    // top (measured against Chrome 145).
    const lineStart = ownLines && (seen || !a.canCollapseTop) ? add(cursor, collapsed(strut)) : null;
    const before = joinStruts(joinMargin(strut, inline.marginTop), c.escapeTop);
    let y: LU;
    if (c.collapseThrough) {
      // CSS2 §8.3.1: a collapse-through box sits where it would with a non-zero bottom border, or at the parent's top.
      y = !seen && a.canCollapseTop ? ZERO : add(cursor, collapsed(before));
      strut = joinMargin(before, inline.marginBottom);
    } else {
      if (!seen && a.canCollapseTop) {
        escapeTop = before;
        y = ZERO;
      } else {
        y = add(cursor, collapsed(before));
      }
      // block_layout_algorithm.cc PositionOrPropagateListMarker: the first child with a baseline aligns the marker, and moves down
      // when the marker's ascent is the taller (unpositioned_list_marker.cc AddToBox); a child without one passes it on.
      if (a.marker !== null && markerY === null && c.frag.baseline !== null) {
        const top = add(a.origin.y, y);
        const aligned: MarkerAlignment = alignMarker(a.marker, top, add(top, c.frag.baseline));
        markerY = aligned.y;
        y = add(y, aligned.push);
      }
      cursor = add(y, c.frag.height);
      seen = true;
      // The clamp container's content ends at the bottom of the child that clamped, its margins left out (FinishLayout, legacy).
      if (kid.kind === 'box' && kid.style.lineClamp < 0 && clampedCursor === null && !ctx.faults.clampHeightIncludesHiddenLines) clampedCursor = cursor;
      strut = joinStruts(joinMargin(EMPTY_STRUT, inline.marginBottom), c.escapeBottom);
    }
    const thumb = kid.kind === 'control' ? kid.control : null;
    // block_layout_algorithm.cc:2652-2654: a slider thumb moves along the inline axis by its input's value (controls.ts).
    const thumbShift = thumb !== null && thumb.kind === 'slider-thumb' ? sliderThumbShift(thumb.ratio, a.contentWidth, c.frag.width, direction) : ZERO;
    const at: Placed = { frag: c.frag, x: add(inline.x, thumbShift), y: add(a.origin.y, y) };
    if (baseline === null && c.frag.baseline !== null) baseline = add(at.y, c.frag.baseline);
    // Blink's last baseline (block_layout_algorithm.cc:3622-3647, measured in notes/T059-inl2.md): the last in-flow child with
    // one; a scroll container child gives its bottom margin edge, and a flex child's last baseline is not modelled.
    if (isScrollContainer(kid.style)) {
      lastBaseline = add(add(at.y, c.frag.height), inline.marginBottom);
      lastBaselineFlex = '';
    } else if (c.lastBaselineFlex !== '') {
      lastBaseline = null;
      lastBaselineFlex = c.lastBaselineFlex;
    } else if (c.lastBaseline !== null) {
      lastBaseline = add(at.y, c.lastBaseline);
      lastBaselineFlex = '';
    }
    // The default algorithm takes each child's own last baseline; a child with none leaves the previous one standing.
    if (c.defaultLastBaselineFlex !== '') {
      defaultLastBaseline = null;
      defaultLastBaselineFlex = c.defaultLastBaselineFlex;
    } else if (c.defaultLastBaseline !== null) {
      const own = isScrollContainer(kid.style) ? max(ZERO, min(c.defaultLastBaseline, c.frag.height)) : c.defaultLastBaseline;
      defaultLastBaseline = add(at.y, own);
      defaultLastBaselineFlex = '';
    }
    // CSS2 §9.4.3: a relative offset moves the box after layout; the flow, margins and baselines keep its in-flow position.
    const offset = relativeOffsetWith(kid, a.contentWidth, a.childBasis, direction, ctx.faults);
    const firstLine = lineStart === null || c.collapseThrough ? ZERO : sub(lineStart, y);
    const frag = kid.kind === 'box' && kid.boxType === 'block-in-inline' ? withBlockInInlineLines(at.frag, firstLine, c.escapeBottom, direction) : at.frag;
    placed.push({ frag, x: add(at.x, offset.dx), y: add(at.y, offset.dy) });
    if (ctx.faults.relativeShiftsFlow && !c.collapseThrough) cursor = add(cursor, offset.dy);
  }
  if (clampsLines(box, defaultLastBaseline)) {
    defaultLastBaseline = null;
    defaultLastBaselineFlex = box.id;
  }
  // An item with no in-flow children still has a line for its marker (inline_node.cc kListMarker, line_breaker.cc forces it).
  if (a.marker !== null && !inflow) {
    const f = markerLineFlow(a.marker, a.origin.y, placed);
    return { cursor: f.cursor, placed, escapeTop: strut, endStrut: EMPTY_STRUT, hasContent: true, baseline: f.baseline, outOfFlow, lastBaseline: f.lastBaseline, lastBaselineFlex: '', defaultLastBaseline: f.defaultLastBaseline, defaultLastBaselineFlex: '', markerY: f.markerY };
  }
  if (!seen && a.canCollapseTop) return { cursor: ZERO, placed, escapeTop: strut, endStrut: EMPTY_STRUT, hasContent: false, baseline, outOfFlow, lastBaseline, lastBaselineFlex, defaultLastBaseline, defaultLastBaselineFlex, markerY };
  if (clampedCursor !== null) return { cursor: clampedCursor, placed, escapeTop, endStrut: EMPTY_STRUT, hasContent: seen, baseline, outOfFlow, lastBaseline, lastBaselineFlex, defaultLastBaseline, defaultLastBaselineFlex, markerY };
  return { cursor, placed, escapeTop, endStrut: strut, hasContent: seen, baseline, outOfFlow, lastBaseline, lastBaselineFlex, defaultLastBaseline, defaultLastBaselineFlex, markerY };
}

/**
 * A list item whose content makes no line box: the line its marker forces holds only the marker, so the item is one marker line
 * tall and the marker sits at the content top (family6 empty-item: padding-top 5 puts it at y 5).
 */
function markerLineFlow(marker: MarkerBox, contentTop: LU, placed: readonly Placed[]): FlowResult {
  const baseline = add(contentTop, marker.ascent);
  return { cursor: marker.height, placed, escapeTop: EMPTY_STRUT, endStrut: EMPTY_STRUT, hasContent: true, baseline, outOfFlow: [], lastBaseline: baseline, lastBaselineFlex: '', defaultLastBaseline: baseline, defaultLastBaselineFlex: '', markerY: contentTop };
}

/** The marker's y against an item's own first line. The strut is on every line, so the line's ascent is never below the marker's. */
function inlineMarkerY(box: LayoutBox, marker: MarkerBox, contentTop: LU, first: LU): LU {
  const aligned: MarkerAlignment = alignMarker(marker, contentTop, first);
  if (aligned.push !== ZERO) throw new Error(`${box.id}: the first line's ascent is below its marker's, which shares the strut's font and line height`);
  return aligned.y;
}

export type { Edges };
