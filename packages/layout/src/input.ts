// The engine input. Every field is required and set by the compiler; the engine has no defaults.

export type Px = { readonly kind: 'px'; readonly value: number };
/** A CSS percentage where 100 means the whole basis. */
export type Percent = { readonly kind: 'percent'; readonly value: number };
export type Auto = { readonly kind: 'auto' };
export type NoneValue = { readonly kind: 'none' };
export type ContentValue = { readonly kind: 'content' };
export type NormalValue = { readonly kind: 'normal' };
export type NumberValue = { readonly kind: 'number'; readonly value: number };

/** Which viewport a viewport unit reads (css-values-4 §6.1.2.1): plain vw, vh, vi, vb, vmin and vmax read the large one in Blink. */
export type ViewportSize = 'small' | 'large' | 'dynamic';
/** A viewport-percentage length (css-values-4 §6.1.2); the compiler maps vi and vb to width and height (horizontal writing mode). */
export type ViewportLength = { readonly kind: 'viewport'; readonly value: number; readonly axis: 'width' | 'height' | 'min' | 'max'; readonly size: ViewportSize };
/**
 * A font-relative length: value * float(fontSize * zoom) (Blink css_length_resolver.cc kEms). fontSize is the specified font size
 * expression of the element whose em it reads: its own, or its parent's inside font-size (css-values-4 §6.1.1).
 */
export type EmLength = { readonly kind: 'em'; readonly value: number; readonly fontSize: CalcExpr };
/** rem: value * float(rootFontSize * zoom), the root's specified font size from the input (css-values-4 §6.1.1). */
export type RootFontLength = { readonly kind: 'rem'; readonly value: number };
/**
 * ex, ch or cap of a font (css-values-4 §6.1.1): value * metric / fontZoom * zoom in float, the metric read from the font instance
 * at the font's computed size (Blink CSSToLengthConversionData::FontSizes). font is the element's, or its parent's inside font-size.
 */
export type FontMetricLength = { readonly kind: 'font-metric'; readonly value: number; readonly metric: 'ex' | 'ch' | 'cap'; readonly font: FontSpec };
/**
 * lh or rlh (css-values-4 §6.1.1): value * the computed line height of font and lineHeight / fontZoom * zoom in float (Blink
 * LineHeightSize::Lh). The element's own line height, its parent's inside font-size and line-height, or the root's for rlh.
 */
export type LineHeightLength = { readonly kind: 'lh'; readonly value: number; readonly font: FontSpec; readonly lineHeight: LineHeightValue };
export type SafeAreaSide = 'top' | 'right' | 'bottom' | 'left';
/**
 * env(safe-area-inset-<side>) (css-env-1 §3): value * the inset in CSS px from the input. Blink substitutes the inset as a px token
 * before parsing, so the leaf is a px literal at resolution; value is 1, or the number the compiler folded into it.
 */
export type EnvLength = { readonly kind: 'env'; readonly value: number; readonly side: SafeAreaSide };
export type TitlebarAreaName = 'x' | 'y' | 'width' | 'height';
/**
 * env(titlebar-area-<name>, <fallback>) (Window Controls Overlay): value * the input's titlebar area field in CSS px, or value *
 * fallback (px, folded at build time) when the input has no titlebar area, as Chrome substitutes the fallback for an undefined name.
 */
export type TitlebarAreaLength = { readonly kind: 'titlebar-area'; readonly value: number; readonly name: TitlebarAreaName; readonly fallback: number };
/** font-size: <percentage> (Blink StyleBuilderConverterBase::ConvertFontSize): float(value * parent / 100) of the parent's specified size. */
export type FontPercent = { readonly kind: 'font-percent'; readonly value: number; readonly parent: CalcExpr };
/**
 * font-size: a math function with a percentage: its percentages are of the parent's specified size (Blink ComputeFontSize,
 * ToCalcValue(...)->Evaluate(parent)). A math function without one is the plain expression.
 */
export type FontCalc = { readonly kind: 'font-calc'; readonly expr: CalcExpr; readonly parent: CalcExpr };
/** Terms added left to right; a subtracted term arrives negated. */
export type CalcSum = { readonly kind: 'sum'; readonly terms: readonly CalcExpr[] };
/** Factors multiplied left to right. */
export type CalcProduct = { readonly kind: 'product'; readonly terms: readonly CalcExpr[] };
/** 1 / term: a division by term is a product with its inverse (Blink CSSMathExpressionOperation::CreateArithmeticOperation). */
export type CalcInvert = { readonly kind: 'invert'; readonly term: CalcExpr };
export type CalcMin = { readonly kind: 'min'; readonly terms: readonly CalcExpr[] };
export type CalcMax = { readonly kind: 'max'; readonly terms: readonly CalcExpr[] };
export type CalcClamp = { readonly kind: 'clamp'; readonly min: CalcExpr; readonly value: CalcExpr; readonly max: CalcExpr };
/** Blink PixelsAndPercent in zoomed px, written only by the environment pass (environment.ts): pixels + percent / 100 * basis in float. */
export type PixelsAndPercent = {
  readonly kind: 'pixels-and-percent';
  readonly pixels: number;
  readonly percent: number;
  readonly explicitPixels: boolean;
  readonly explicitPercent: boolean;
};
/**
 * A css-values-4 §10 calculation. The compiler writes the tree after Blink's parse-time simplification, with CSS-level leaves;
 * the environment pass rewrites it into Blink's CalculationExpression shape (numbers and pixels-and-percent leaves) in zoomed px.
 */
export type CalcExpr =
  | Px
  | Percent
  | NumberValue
  | ViewportLength
  | EmLength
  | RootFontLength
  | FontMetricLength
  | LineHeightLength
  | EnvLength
  | TitlebarAreaLength
  | FontPercent
  | FontCalc
  | CalcSum
  | CalcProduct
  | CalcInvert
  | CalcMin
  | CalcMax
  | CalcClamp
  | PixelsAndPercent;
/** A math function in a length property; non-negative clamps the result to 0 (Blink CalculationValue::Evaluate). */
export type LengthCalc = { readonly kind: 'calc'; readonly expr: CalcExpr; readonly range: 'all' | 'non-negative' };

export type SizeValue = Px | Percent | Auto | LengthCalc;
export type MinSizeValue = Px | Percent | Auto | LengthCalc;
export type MaxSizeValue = Px | Percent | NoneValue | LengthCalc;
/** css-sizing-3 §3.2 fit-content: min(max-content, max(min-content, the stretch size)). */
export type FitContent = { readonly kind: 'fit-content' };
/** css-sizing-4 §3.1 stretch (Chrome's -webkit-fill-available computes to it): the size that fills the available space. */
export type Stretch = { readonly kind: 'stretch' };
/** css-sizing-3 §3.2 and css-sizing-4 §3.1: the keywords of an inline size, read only on a block-level box in block flow. */
export type SizeKeyword = MinContent | MaxContent | FitContent | Stretch;
export type InlineSizeValue = SizeValue | SizeKeyword;
export type MaxInlineSizeValue = MaxSizeValue | SizeKeyword;
/**
 * css-sizing-4 §3.1: height, min-height and max-height also take stretch, read only on a block-level box in block flow; height also
 * takes min-content, max-content and fit-content, read only on an absolutely positioned box (css-sizing-3 §3.2: the content's block size).
 */
export type BlockSizeValue = SizeValue | Stretch | MinContent | MaxContent | FitContent;
export type MinBlockSizeValue = MinSizeValue | Stretch;
export type MaxBlockSizeValue = MaxSizeValue | Stretch;
export type MarginValue = Px | Percent | Auto | LengthCalc;
export type PaddingValue = Px | Percent | LengthCalc;
/**
 * R5 (Chrome deviation initial-line-width-unzoomed, chrome-deviations-dpr.ts): an initial line width in device px. Blink stores
 * the initial border width 3 in zoomed px without ZoomedComputedPixels, so it stays 3 device px at every pixel ratio. The compiler
 * writes it only for a border width that is its initial value (no width declared, or a shorthand that omits it).
 */
export type DevicePx = { readonly kind: 'device-px'; readonly value: number };
/** The computed border width before device-pixel snapping, which the engine applies for the environment: CSS px, R5 device px, or a calculation without a percentage. */
export type BorderWidthValue = Px | DevicePx | LengthCalc;
export type FlexBasisValue = Px | Percent | Auto | ContentValue | LengthCalc;
export type GapValue = Px | Percent | NormalValue | LengthCalc;
/** CSS2 §9.3.2 box offsets (css-position-3 inset properties). */
export type InsetValue = Px | Percent | Auto | LengthCalc;
/** A calculated line height: line-height is non-negative (CSS2 §10.8.1), so its calculation is clamped to 0. */
export type LineHeightCalc = { readonly kind: 'calc'; readonly expr: CalcExpr; readonly range: 'non-negative' };
/** line-height (CSS2 §10.8.1): a percentage is of the element's computed font size, truncated to a whole percent (Blink ConvertLineHeight). */
export type LineHeightValue = NormalValue | NumberValue | Px | Percent | LineHeightCalc;
/**
 * css-sizing-4 §5.1 aspect-ratio: width and height are the authored <ratio> parts, finite and non-negative, which the engine
 * converts to Blink's layout ratio as StyleAspectRatio does (gfx::SizeF, then LayoutRatioFromSizeF; units.ts layoutRatio). ratio is
 * `<ratio>`; auto-ratio is `auto && <ratio>`, which sizes the content box whatever box-sizing says. A ratio the conversion leaves
 * degenerate lays out as auto.
 */
export type AspectRatioValue =
  | Auto
  | { readonly kind: 'ratio'; readonly width: number; readonly height: number }
  | { readonly kind: 'auto-ratio'; readonly width: number; readonly height: number };

/**
 * css-inline-3 §5.1-§5.2: which edges of a block container's inline content text-box-trim trims (the block-start edge of its first
 * line, the block-end edge of its last line), and whether text-box-edge's under edge is alphabetic (the baseline) rather than text
 * (the font's descent). The over edge is text: the font's ascent (auto and text; cap and ex are refused by the compiler).
 */
export type TextBoxTrim = { readonly start: boolean; readonly end: boolean; readonly alphabetic: boolean };

/**
 * display: none subtrees generate no boxes (CSS2 §9.2.4); the compiler omits them from the layout input. inline is the display of an
 * InlineBox only (CSS2 §9.2.2); a LayoutBox is block, flex or grid, or inline-block, inline-flex or inline-grid for an atomic inline
 * among a block container's inline-level children (CSS2 §9.2.4, css-display-3 §2.4).
 */
/**
 * css-multicol-1 §3: column-count (0 for auto) and column-width (auto or a px length), not both auto. The engine balances the
 * columns (column-fill: balance) of a container that holds one inline formatting context, with the gap from columnGap.
 */
export type MulticolStyle = { readonly count: number; readonly width: Px | Auto };

export type Display = 'block' | 'flex' | 'grid' | 'inline' | 'inline-block' | 'inline-flex' | 'inline-grid';
/**
 * CSS2 §9.3.1: relative offsets a box after layout; absolute takes it out of flow (§10.3.7, §10.6.4), and so does fixed, whose
 * containing block is the viewport (§10.1 item 3, POSX-f). sticky offsets an in-flow box to keep it inside the viewport less its
 * insets, at scroll offset 0, without leaving its containing block (css-position-3 §3.4, POSX-s; layout.ts stickyOffset).
 */
export type Position = 'static' | 'relative' | 'absolute' | 'fixed' | 'sticky';
/**
 * CSS2 §9.5: a float leaves the flow and is shifted to the left or right of its containing block (FLT). The compiler computes none
 * for an absolutely positioned box (§9.7) and on the root; a flex or grid item ignores it. inline-start and inline-end are refused.
 */
export type Float = 'none' | 'left' | 'right';
/**
 * css-overflow-3 §3: hidden, auto and scroll make a scroll container; clip clips without one. The validator requires a §3.1
 * computed pair: both axes in visible and clip, or both in hidden, auto and scroll.
 */
export type Overflow = 'visible' | 'hidden' | 'clip' | 'auto' | 'scroll';
export type Direction = 'ltr' | 'rtl';
/** css-contain-2 §3.1: the axes size containment applies in. */
export type ContainSize = 'none' | 'inline-size' | 'size';
export type BoxSizing = 'content-box' | 'border-box';
export type FlexDirection = 'row' | 'row-reverse' | 'column' | 'column-reverse';
export type FlexWrap = 'nowrap' | 'wrap' | 'wrap-reverse';
export type JustifyContent =
  | 'normal'
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'space-between'
  | 'space-around'
  | 'space-evenly'
  | 'stretch'
  | 'start'
  | 'end'
  | 'left'
  | 'right';
/** css-align-3 §4.2: baseline is first baseline; last baseline aligns grid items only (the compiler refuses it on a flex item). */
export type AlignItems =
  | 'normal'
  | 'stretch'
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'baseline'
  | 'last baseline'
  | 'start'
  | 'end'
  | 'self-start'
  | 'self-end';
export type AlignSelf = 'auto' | AlignItems;
export type AlignContent =
  | 'normal'
  | 'stretch'
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'space-between'
  | 'space-around'
  | 'space-evenly'
  | 'baseline'
  | 'start'
  | 'end';
/** -webkit-center is <center>'s UA value: lines centre as center does, and block children with no auto margin centre too. */
export type TextAlign = 'start' | 'end' | 'left' | 'right' | 'center' | 'justify' | '-webkit-center';
/** css-overflow-4 §3.1 text-overflow: an ellipsis on each overflowing line of a block container whose overflow is not visible. */
export type TextOverflow = 'clip' | 'ellipsis';
/**
 * css-text-4 §5.1 text-wrap-style of a block container, which Blink reads from the block's own style (inline_layout_algorithm.cc
 * LineBreakStrategy): auto breaks greedily (stable is auto); balance and pretty run Blink's own line-breaking passes (inline.ts
 * wrapStyleLines), whose penalties read the block's effective zoom (ScoreLineBreaker::SetupParameters). zoom is 1 in the compiler's
 * input; the environment pass multiplies it by the block's effective zoom (the device pixel ratio times its zoom chain).
 */
export type TextWrapStyle =
  | Auto
  | { readonly kind: 'balance'; readonly zoom: number }
  | { readonly kind: 'pretty'; readonly zoom: number };
/**
 * css-text-3 §8.1 text-indent: <length-percentage>, negative allowed, on the first formatted line of a block container. A percentage
 * is of the line's available inline size, and of nothing (0) at min-content and max-content (Blink LineBreaker::ComputeTextIndent).
 */
export type TextIndentValue = Px | Percent | LengthCalc;
/** CSS2 §10.8.1 vertical-align keywords. */
export type VerticalAlignKeyword = 'baseline' | 'sub' | 'super' | 'text-top' | 'text-bottom' | 'middle' | 'top' | 'bottom';
/** A vertical-align keyword value. */
export type VerticalAlignKeywordValue = { readonly kind: 'keyword'; readonly value: VerticalAlignKeyword };
/** CSS2 §10.8.1 vertical-align: a keyword, a length, or a percentage of the element's own line-height. The compiler writes baseline. */
export type VerticalAlignValue = VerticalAlignKeywordValue | Px | Percent | LengthCalc;

/** css-grid-2 §7.2.1 <flex>: a fraction of the leftover space. */
export type Fr = { readonly kind: 'fr'; readonly value: number };
export type MinContent = { readonly kind: 'min-content' };
export type MaxContent = { readonly kind: 'max-content' };
/**
 * css-grid-2 §7.2.1 <track-breadth>; a % breadth resolves against the grid container's content box in its axis. A math function
 * or a viewport length is a non-negative LengthCalc, which the environment pass leaves as px or a calculation with a percentage.
 */
export type TrackBreadth = Px | Percent | Fr | Auto | MinContent | MaxContent | LengthCalc;
/**
 * css-grid-2 §7.2.1 <track-size>, as Blink's GridTrackSize keeps it: a single breadth, minmax(min, max), or fit-content(limit).
 * A flexible breadth is never a minimum: the compiler writes minmax(auto, <flex>) as the <flex> breadth.
 */
export type TrackSize =
  | { readonly kind: 'breadth'; readonly breadth: TrackBreadth }
  | { readonly kind: 'minmax'; readonly min: TrackBreadth; readonly max: TrackBreadth }
  | { readonly kind: 'fit-content'; readonly limit: Px | Percent | LengthCalc };
/**
 * One repeater of a track list (Blink GridTrackRepeater): a track written on its own is a repeater of count 1 with one size;
 * repeat(n, sizes) keeps its count unexpanded, since Chrome sizes each size of a repeater as one set of n tracks.
 */
export type TrackRepeater = { readonly count: number; readonly sizes: readonly TrackSize[] };
/**
 * The automatic repeater of a track list (css-grid-2 §7.2.3.2, Blink GridTrackRepeater kAutoFill and kAutoFit), at most one per
 * axis. It stands before template[index] (at the end when index is the template's length); the engine computes its repetitions
 * from the container's available size. lineNames are the axis's line names, by the ids its items' GridLine positions carry.
 */
export type GridAutoRepeat = {
  readonly type: 'auto-fill' | 'auto-fit';
  readonly index: number;
  readonly sizes: readonly TrackSize[];
  readonly lineNames: readonly GridLineName[];
};
/**
 * One line name of an axis with an automatic repeater, as Blink's GridNamedLineCollection reads it, each list ascending.
 * explicit: the template's lines with the name, counting the automatic repeater as one track; repeat: the lines with the name
 * inside one repetition (0 to its track count); implicit: the lines grid-template-areas names (css-grid-2 §7.3).
 */
export type GridLineName = { readonly explicit: readonly number[]; readonly repeat: readonly number[]; readonly implicit: readonly number[] };
/**
 * A grid-*-start or grid-*-end value (Blink GridPosition) that the engine resolves, with names as GridLineName ids: auto;
 * <integer>; <integer> <name>; span <integer>; span <integer> <name>; or a lone <name>, which reads the side's implicit
 * <name>-start or <name>-end id first.
 */
export type GridLine =
  | { readonly kind: 'auto' }
  | { readonly kind: 'line'; readonly n: number }
  | { readonly kind: 'named-line'; readonly n: number; readonly name: number }
  | { readonly kind: 'span'; readonly n: number }
  | { readonly kind: 'named-span'; readonly n: number; readonly name: number }
  | { readonly kind: 'area'; readonly implicitName: number; readonly name: number };
/**
 * An item's lines in one axis (Blink GridLineResolver::ResolveGridPositionsFromStyle): resolved by the compiler as definite lines,
 * 0-based from the explicit grid's start line and negative before it, or an automatic position of span lines; or, in an axis with
 * an automatic repeater, whose explicit grid the engine sizes, the start and end positions the engine resolves. An absolutely
 * positioned child also takes start-line or end-line when only that side is not auto (css-grid-2 §9.1: an auto line is the
 * padding edge); its auto span means both lines are auto, and its lines resolve as GridPlacement::ResolveOutOfFlowItemGridLines.
 */
export type GridSpan =
  | { readonly kind: 'definite'; readonly start: number; readonly end: number }
  | { readonly kind: 'auto'; readonly span: number }
  | { readonly kind: 'lines'; readonly start: GridLine; readonly end: GridLine }
  | { readonly kind: 'start-line'; readonly line: number }
  | { readonly kind: 'end-line'; readonly line: number };
/**
 * css-align-3 §6.1 self positions in a grid container, and §4.2 baseline alignment (baseline is first baseline); normal and stretch
 * stretch an auto size.
 */
export type GridSelfAlign =
  | 'normal'
  | 'stretch'
  | 'start'
  | 'end'
  | 'center'
  | 'self-start'
  | 'self-end'
  | 'flex-start'
  | 'flex-end'
  | 'left'
  | 'right'
  | 'baseline'
  | 'last baseline';
/**
 * A grid container's own grid properties (css-grid-2 §7). The explicit track counts are the larger of the template's and the
 * template areas' (css-grid-2 §7.1), not counting an automatic repeater, whose tracks the engine adds; tracks beyond the
 * template are sized by the automatic tracks. autoColumns and autoRows
 * are never empty (the initial value is one auto track). justifyItems is the computed value with legacy already resolved.
 */
export type GridContainerStyle = {
  readonly templateColumns: readonly TrackRepeater[];
  readonly templateRows: readonly TrackRepeater[];
  readonly autoColumns: readonly TrackSize[];
  readonly autoRows: readonly TrackSize[];
  readonly explicitColumnCount: number;
  readonly explicitRowCount: number;
  readonly autoRepeatColumns: GridAutoRepeat | null;
  readonly autoRepeatRows: GridAutoRepeat | null;
  readonly autoFlow: 'row' | 'column';
  readonly dense: boolean;
  readonly justifyItems: GridSelfAlign;
};
/** A grid item's placement and justify-self (auto takes the container's justify-items); align-self is LayoutStyle.alignSelf. */
export type GridItemStyle = {
  readonly column: GridSpan;
  readonly row: GridSpan;
  readonly justifySelf: 'auto' | GridSelfAlign;
};

/** css-anchor-position-1 §3.1.2: one physical track of the position-area grid: before the anchor, the anchor's own, or after it. */
export type AreaTrack = 'start' | 'center' | 'end';

/**
 * css-anchor-position-1 §3.1: the physical region of the position-area grid, the rows (top to bottom) and the columns (left to
 * right) it spans; the compiler resolves the logical keywords against the containing block (Blink PositionArea::ToPhysical).
 */
export type PositionArea = { readonly rowStart: AreaTrack; readonly rowEnd: AreaTrack; readonly columnStart: AreaTrack; readonly columnEnd: AreaTrack };

/** css-anchor-position-1 §3.2: anchor() in an inset, a position along the anchor box in its physical axis (0 the top or left edge, 1 the bottom or right). */
export type AnchorEdge = { readonly anchor: string; readonly fraction: number };

/** css-anchor-position-1 §5.1: anchor-size(), the anchor box's width or height. */
export type AnchorSizeRef = { readonly anchor: string; readonly axis: 'width' | 'height' };

/** The self-alignment an anchored box takes in one axis: normal (the position-area's default, §4.1) or anchor-center (§4.2). */
export type AnchorSelfAlign = 'normal' | 'anchor-center';

/**
 * css-anchor-position-1 §6: one position option, the accepted @position-try properties in physical terms. An inset, margin or size
 * whose anchor field is not null is that anchor() or anchor-size(); otherwise its value is the length.
 */
export type AnchorOption = {
  readonly area: PositionArea | null;
  readonly top: InsetValue;
  readonly right: InsetValue;
  readonly bottom: InsetValue;
  readonly left: InsetValue;
  readonly topAnchor: AnchorEdge | null;
  readonly rightAnchor: AnchorEdge | null;
  readonly bottomAnchor: AnchorEdge | null;
  readonly leftAnchor: AnchorEdge | null;
  readonly marginTop: MarginValue;
  readonly marginRight: MarginValue;
  readonly marginBottom: MarginValue;
  readonly marginLeft: MarginValue;
  readonly width: InlineSizeValue;
  readonly height: BlockSizeValue;
  readonly minWidth: InlineSizeValue;
  readonly minHeight: MinBlockSizeValue;
  readonly maxWidth: MaxInlineSizeValue;
  readonly maxHeight: MaxBlockSizeValue;
  readonly widthAnchor: AnchorSizeRef | null;
  readonly heightAnchor: AnchorSizeRef | null;
  readonly minWidthAnchor: AnchorSizeRef | null;
  readonly minHeightAnchor: AnchorSizeRef | null;
  readonly maxWidthAnchor: AnchorSizeRef | null;
  readonly maxHeightAnchor: AnchorSizeRef | null;
  readonly justifySelf: AnchorSelfAlign;
  readonly alignSelf: AnchorSelfAlign;
};

/**
 * css-anchor-position-1 on an absolutely positioned box: its default anchor box (the target anchor element the compiler found, §2.3),
 * null when it has none, and its position options, the base style first and then each position-try-fallbacks entry (§6.1), tried in
 * position-try-order (§6.2, physical).
 */
export type AnchorStyle = { readonly anchor: string | null; readonly options: readonly AnchorOption[]; readonly order: 'normal' | 'most-width' | 'most-height' };

export type LayoutStyle = {
  readonly display: Display;
  readonly position: Position;
  readonly float: Float;
  readonly top: InsetValue;
  readonly right: InsetValue;
  readonly bottom: InsetValue;
  readonly left: InsetValue;
  readonly overflowX: Overflow;
  readonly overflowY: Overflow;
  readonly direction: Direction;
  readonly boxSizing: BoxSizing;
  readonly width: InlineSizeValue;
  readonly height: BlockSizeValue;
  readonly minWidth: InlineSizeValue;
  readonly minHeight: MinBlockSizeValue;
  readonly maxWidth: MaxInlineSizeValue;
  readonly maxHeight: MaxBlockSizeValue;
  readonly marginTop: MarginValue;
  readonly marginRight: MarginValue;
  readonly marginBottom: MarginValue;
  readonly marginLeft: MarginValue;
  readonly paddingTop: PaddingValue;
  readonly paddingRight: PaddingValue;
  readonly paddingBottom: PaddingValue;
  readonly paddingLeft: PaddingValue;
  readonly borderTopWidth: BorderWidthValue;
  readonly borderRightWidth: BorderWidthValue;
  readonly borderBottomWidth: BorderWidthValue;
  readonly borderLeftWidth: BorderWidthValue;
  readonly flexDirection: FlexDirection;
  readonly flexWrap: FlexWrap;
  readonly flexGrow: number;
  readonly flexShrink: number;
  readonly flexBasis: FlexBasisValue;
  readonly order: number;
  readonly justifyContent: JustifyContent;
  readonly alignItems: AlignItems;
  readonly alignSelf: AlignSelf;
  readonly alignContent: AlignContent;
  readonly rowGap: GapValue;
  readonly columnGap: GapValue;
  readonly textAlign: TextAlign;
  readonly aspectRatio: AspectRatioValue;
  readonly verticalAlign: VerticalAlignValue;
  readonly textOverflow: TextOverflow;
  readonly textIndent: TextIndentValue;
  /**
   * css-overflow-4 §4.2 -webkit-line-clamp on a block container (the compiler's display: -webkit-box line-clamp pattern, which
   * Chrome computes to flow-root): its content ends after line N and line N ends in an ellipsis when content follows; 0 is none.
   */
  readonly lineClamp: number;
  /**
   * css-contain-2 §3.2 layout containment (contain: layout, content or strict; Blink applies it to every box here but an inline box):
   * the box is an independent formatting context and the containing block of its absolutely positioned descendants, and has no
   * baseline for anything outside it to align to (Blink LayoutBox::ShouldApplyLayoutContainment).
   */
  readonly containLayout: boolean;
  /**
   * css-contain-2 §3.4 paint containment (contain: paint, content or strict): an independent formatting context and the containing
   * block of its absolutely positioned descendants, keeping its baseline. Its clip arrives as overflow clip on both axes.
   */
  readonly containPaint: boolean;
  /**
   * css-contain-2 §3.1 size containment: size in both axes, inline-size in the inline axis only (also container-type: inline-size,
   * whose query container css-conditional-5 §2.1 makes an independent formatting context). Never on an inline box. The box sizes as if it had no
   * contents, its content size being containIntrinsicWidth and containIntrinsicHeight (css-sizing-4 §5.2; none is 0), and then lays
   * its contents out inside that size.
   */
  readonly containSize: ContainSize;
  readonly containIntrinsicWidth: Px | NoneValue;
  readonly containIntrinsicHeight: Px | NoneValue;
  readonly textWrapStyle: TextWrapStyle;
  /** css-multicol-1 §3 on a block container: its columns; null when column-count and column-width are both auto. */
  readonly multicol: MulticolStyle | null;
  /** css-inline-3 §5.1 text-box-trim with text-box-edge on a block container whose children are inline-level; null for none. */
  readonly textBoxTrim: TextBoxTrim | null;
  /** Written for display: grid only; null otherwise. */
  readonly grid: GridContainerStyle | null;
  /** Written for the children of a grid container only (absolutely positioned ones too); null otherwise. */
  readonly gridItem: GridItemStyle | null;
  /** css-anchor-position-1: written for an absolutely positioned box placed against an anchor; null otherwise. */
  readonly anchor: AnchorStyle | null;
  /**
   * ZOOM (css-viewport-1 §5): the zoom of each element from the root down to this one that is not 1, root first; an anonymous box
   * takes its parent's. Its lengths and its text's font sizes and spacings are CSS px at zoom 1, which the environment pass
   * multiplies by Blink's effective zoom (units.ts effectiveZoom).
   */
  readonly zoom: readonly number[];
};

/**
 * The font a measurer reads: the face and the computed font size in zoomed px. family names the bundled face (text.ts
 * AHEM_FACE_ID for the bundled Ahem, else sha256:<hex> of its bytes, as the font manifest names a face).
 */
/**
 * A text item's font as the measurer reads it: the face, the computed size and the used letter-spacing in px (css-text-3 §8.2,
 * 0 for normal), which Blink keeps in the FontDescription and adds after every cluster (ShapeResult::ApplySpacing).
 */
export type TextFont = { readonly family: string; readonly size: number; readonly letterSpacing: number; readonly wordSpacing: number; readonly smallCaps: boolean; readonly variantNumeric: VariantNumeric };

/** css-fonts-4 §6.7 font-variant-numeric as Blink's FontVariantNumeric holds it, one field per keyword group; normal is all normal. */
export type VariantNumeric = {
  readonly figure: 'normal' | 'lining-nums' | 'oldstyle-nums';
  readonly spacing: 'normal' | 'proportional-nums' | 'tabular-nums';
  readonly fraction: 'normal' | 'diagonal-fractions' | 'stacked-fractions';
  readonly ordinal: boolean;
  readonly slashedZero: boolean;
};


/**
 * A text run's font (css-fonts-4 §2). specifiedSize is the specified font size (css-fonts-4 §2.5) as an expression in CSS px at
 * zoom 1: a px leaf, a rem leaf for the root's size, an em leaf over the parent's expression, a font-percent or font-calc of the
 * parent's, or any length calculation. absoluteSize is Blink FontDescription::IsAbsoluteSize: false for a size derived through em
 * or % from a keyword size, which Chrome's minimum logical font size (6px) applies to. size is the computed size in px: the
 * compiler writes it at its reference environment (text scale 1, DPR 1) and the environment pass rewrites it from specifiedSize.
 */
export type FontSpec = { readonly family: string; readonly size: number; readonly specifiedSize: CalcExpr; readonly absoluteSize: boolean };

/**
 * css-text-4 §3.1 white-space-collapse; the compiler has already applied phase I (resolve.ts). collapse text arrives collapsed;
 * preserve and break-spaces text arrives as authored, and preserve-breaks text with its spaces collapsed, each U+000A a forced break.
 */
export type WhiteSpaceCollapse = 'collapse' | 'preserve' | 'preserve-breaks' | 'break-spaces';
/** css-text-4 §5.1 text-wrap-mode. */
export type TextWrapMode = 'wrap' | 'nowrap';
/** css-text-3 §5.5 overflow-wrap (word-wrap is its alias). */
export type OverflowWrap = 'normal' | 'break-word' | 'anywhere';
/** css-text-3 §5.2 word-break; auto-phrase, and break-all over anything but ASCII letters, digits and spaces, are refused (code word-break, TXT2-d). */
export type WordBreak = 'normal' | 'break-all' | 'keep-all' | 'break-word' | 'auto-phrase';

/** A text run with every inherited text property written on it by the compiler (goal.md principle 3). */
export type TextLeaf = {
  readonly kind: 'text';
  readonly id: string;
  /** Text after white-space phase I (css-text-3 §4.1.1): collapse text holds no tabs, segment breaks or doubled spaces. */
  readonly text: string;
  readonly font: FontSpec;
  readonly lineHeight: LineHeightValue;
  readonly whiteSpaceCollapse: WhiteSpaceCollapse;
  readonly textWrapMode: TextWrapMode;
  /**
   * css-text-3 §8.2 letter-spacing as a length expression in CSS px at zoom 1 (normal is px 0); the environment pass resolves it
   * to zoomed px (Blink StyleBuilderConverter::ConvertSpacing, a Length::Fixed), which layout reads.
   */
  readonly letterSpacing: CalcExpr;
  /** css-text-3 §8.1 word-spacing as letterSpacing is held (normal is px 0); Blink adds it after every space (ShapeResult::ApplySpacing). */
  readonly wordSpacing: CalcExpr;
  readonly overflowWrap: OverflowWrap;
  readonly wordBreak: WordBreak;
  /**
   * css-fonts-4 §6.5 font-variant-caps: small-caps over a face without smcp, with font-synthesis-small-caps auto: Blink draws each
   * run of lowercase letters uppercased at 70% of the font size, rounded (HarfBuzzShaper::ShapeSegment, SmallCapsFontData).
   */
  readonly smallCaps: boolean;
  /** css-fonts-4 §6.7 font-variant-numeric, which the shaper applies as OpenType features (shaping.ts numericFeatures). */
  readonly variantNumeric: VariantNumeric;
};

/**
 * element: the box of an authored element. anonymous: a box the compiler generated (CSS2 §9.2.1.1, css-flexbox-1 §4).
 * block-in-inline: an inline box the compiler lays out as the block box of the block-level boxes it alone holds (package BII), a
 * block box that also places its three line fragments (block.ts withBlockInInlineLines).
 */
export type BoxType = 'element' | 'anonymous' | 'block-in-inline';

/** css-images-3 §5.5 object-fit. */
export type ObjectFit = 'fill' | 'contain' | 'cover' | 'none' | 'scale-down';
/** One object-position axis as an offset from the left or top edge of the content box; the compiler refuses calculations. */
export type ObjectPositionValue = Px | Percent;
/**
 * The natural dimensions of a replaced element in CSS px: an image's size (its ratio is the size's), none (an iframe), or runtime:
 * an img whose src the app sets while it runs, whose size the build does not know, so a layout that reads it is refused
 * (runtime-image-size) and paint takes the decoded image's size on the device (paint.ts runtimeImagePaint); or followed: such an img
 * whose height follows its image (REPL-r2a), at the size the device gives, 0 by 0 while it loads, read only by replacedSize's guard.
 */
export type NaturalSizeValue = { readonly kind: 'image'; readonly width: number; readonly height: number } | { readonly kind: 'none' } | { readonly kind: 'runtime' } | { readonly kind: 'followed'; readonly width: number; readonly height: number };

/**
 * A block-level replaced element (CSS 2.2 §10.3.4, §10.6.2; css-sizing-4 §5): a leaf box whose content is an image or a
 * foreign view. defaultWidth and defaultHeight are the default object size (CSS 2.2 §10.3.2, 300x150 CSS px), which sizes a box
 * with no natural size and no ratio.
 */
export type ReplacedLeaf = {
  readonly kind: 'replaced';
  readonly id: string;
  readonly style: LayoutStyle;
  readonly natural: NaturalSizeValue;
  readonly defaultWidth: number;
  readonly defaultHeight: number;
  readonly objectFit: ObjectFit;
  readonly objectPositionX: ObjectPositionValue;
  readonly objectPositionY: ObjectPositionValue;
};

/** A search field's cancel button: its inline start and end margins in CSS px (zoomed by the environment pass). */
export type CancelButton = { readonly marginStart: number; readonly marginEnd: number };

/**
 * What a form control's box does beyond a plain box (FORM-a, Blink 145):
 * - range: the input[type=range] flex container, whose intrinsic content inline size is defaultInlineSize CSS px (the compiler
 *   writes 129, Chrome's measured default track length; the engine zooms it like a px length);
 * - slider-thumb: the thumb, which its block container's layout moves along the inline axis by ratio x (content width - thumb
 *   width), ratio being the input's (value - min) / (max - min) in [0, 1] (AdjustSliderThumbInlineOffset);
 * - button-block: a button laid out as a block container, whose in-flow contents are centred safely in the block axis
 *   (AlignBlockContent): block-level (display block), or inline-block, an atomic inline among inline content (RF-INL);
 * - button-flex: a display: flex button in block flow, the plain flex container it is except that its auto width fits its content
 *   as a block button's does (Blink never stretches a form control in its block container);
 * - text-field (FORM-b): a single-line text field, a block container of its placeholder (if any) and its inner editor. Its intrinsic
 *   content inline size is size x the advance of 0 in its font, rounded up to a whole px, read only when avgChar is ahem; its auto
 *   content height is the editor's, which it centres unsafely in the block axis, and the placeholder's baseline is put on the
 *   editor's. font and lineHeight are the input's own, which decide the editor's line height (environment.ts
 *   editorLineHeightIsNormal). cancelButton: a search field's, which takes the inline end of the editor's line and is centred with
 *   the editor (controls.ts searchCancelButtonSize); null for any other field;
 * - text-area (FORM-b): a textarea, a block container of its placeholder (if any) and its inner editor, both at its content box
 *   start. Its intrinsic content inline size is cols x the advance of 0, rounded up to a whole px, and its auto content height is
 *   rows x its line height, whatever its text; font and lineHeight are the textarea's own; avgChar as a text-field's, the cols width
 *   read only when it is ahem. scrollbarInline and scrollbarBlock are
 *   the platform's scrollbar thickness in DIP that Chrome adds to that inline size (overflow-y not hidden or clip) and to that
 *   height (overflow-x scroll), 0 where it adds none. The environment pass (environment.ts, which runs once per layout) turns
 *   them into trunc(thickness x the device scale) device px, whatever the zoom: in a resolved tree they are device px, not DIP;
 * - text-editor: the inner editor, a block container holding the value's text;
 * - text-placeholder: the placeholder, a block container holding the placeholder text, out of the field's flow;
 * - fieldset: a block fieldset, whose rendered legend sits in its block-start border and whose other contents flow in an anonymous
 *   new formatting context that carries its padding (HTML §15.3.13, FieldsetLayoutAlgorithm);
 * - legend: a fieldset's rendered legend, its first in-flow legend child, sized to fit its content;
 * - theme-leaf: an inline-block themed checkbox or radio (FORM-checkbox), an empty atomic inline whose baseline is its border box's
 *   block-end edge, as Chrome 145 places a leaf theme part on its line (controls-checkbox-inline), not its margin box's;
 * - select-menulist (FORM-b): a single select, a flex row container of its inner element. font and lineHeight are the select's
 *   own: while its line height is normal, the inner element's is the primary font's ascent + descent (environment.ts).
 *   arrowWidth is the platform's menulist arrow width in DIP when the select has an effective appearance (menulist-button), which
 *   gives its inner element the internal margins and paddings and its drop-down arrow (controls.ts), and 0 for appearance: none.
 *   options holds every option's label in tree order as a text leaf in the inner element's text style: the widest decides the
 *   select's min- and max-content inline size (intrinsic.ts menuListNaturalInlineSize), measured on the device as the shown label is;
 * - select-inner: the inner element, a block container holding the shown option's label; empty, it still holds one line.
 */
/**
 * Where a text field's average character width is proven: ahem when its first listed family is Ahem, whose advance of 0 is Chrome's
 * average (both 1em); unmeasured otherwise, which the compiler accepts only where the field's used width never reads its intrinsic
 * width, and the engine refuses to read (text-field-avg-char).
 */
export type TextFieldAvgChar = 'ahem' | 'unmeasured';

export type ControlKind =
  | { readonly kind: 'range'; readonly defaultInlineSize: number }
  | { readonly kind: 'slider-thumb'; readonly ratio: number }
  | { readonly kind: 'button-block' }
  | { readonly kind: 'button-flex' }
  | { readonly kind: 'text-field'; readonly size: number; readonly font: FontSpec; readonly lineHeight: LineHeightValue; readonly avgChar: TextFieldAvgChar; readonly cancelButton: CancelButton | null }
  | { readonly kind: 'text-area'; readonly cols: number; readonly rows: number; readonly font: FontSpec; readonly lineHeight: LineHeightValue; readonly avgChar: TextFieldAvgChar; readonly scrollbarInline: number; readonly scrollbarBlock: number }
  | { readonly kind: 'text-editor' }
  | { readonly kind: 'text-placeholder' }
  | { readonly kind: 'fieldset' }
  | { readonly kind: 'legend' }
  | { readonly kind: 'theme-leaf' }
  | { readonly kind: 'select-menulist'; readonly font: FontSpec; readonly lineHeight: LineHeightValue; readonly arrowWidth: number; readonly options: readonly TextLeaf[] }
  | { readonly kind: 'select-inner' };

/** A form control's box: a box with the same fields as LayoutBox plus its control facts. */
export type ControlBox = {
  readonly kind: 'control';
  readonly id: string;
  readonly boxType: BoxType;
  readonly style: LayoutStyle;
  readonly control: ControlKind;
  readonly strut: LineStrut | null;
  readonly children: readonly (LayoutBox | ControlBox | ReplacedLeaf | InlineChild)[];
};

/** A box-level child: an element or anonymous box, a form control's box, or a replaced leaf. */
export type LayoutNode = LayoutBox | ControlBox | ReplacedLeaf;

/**
 * An inline box (CSS2 §9.2.2): an element with display inline inside an inline formatting context. Its font and line-height are
 * the element's own, which its box contributes to every line it is on (CSS2 §10.8.1); its style's display is inline.
 */
export type InlineBox = {
  readonly kind: 'inline';
  readonly id: string;
  readonly style: LayoutStyle;
  readonly font: FontSpec;
  readonly lineHeight: LineHeightValue;
  readonly children: readonly InlineChild[];
};

/** A <br> element: a forced line break (UAX #14 class BK). Its font and line-height are its own; Blink ignores them (INL-P). */
export type LineBreak = { readonly kind: 'br'; readonly id: string; readonly font: FontSpec; readonly lineHeight: LineHeightValue };

/** The inline-level content of an inline formatting context. */
export type InlineChild = TextLeaf | InlineBox | LineBreak;

/** The strut of a block container with inline content (CSS2 §10.8.1): the container's own font and line-height. */
export type LineStrut = { readonly font: FontSpec; readonly lineHeight: LineHeightValue };

/** css-lists-3 §3: the symbol of an outside disc, circle or square marker (Blink list_marker.cc kSymbol). */
export type MarkerSymbol = 'disc' | 'circle' | 'square';
/** A marker drawn as a symbol (no glyph) or as its counter text. */
export type MarkerKind = 'symbol' | 'text';

/**
 * css-lists-3 §3 and T151 R14: a list item's outside ::marker box, an inline-block with its own line of font and lineHeight (the list
 * item's). A symbol marker has no glyph: its width comes from the font's ascent (list_marker.cc WidthOfSymbol). A text marker is
 * its compile-time counter text, trailing space included. id names the marker's rect in the layout result: "<list item>::marker".
 */
export type ListMarker = {
  readonly id: string;
  readonly kind: MarkerKind;
  readonly symbol: MarkerSymbol | null;
  readonly text: string | null;
  readonly font: FontSpec;
  readonly lineHeight: LineHeightValue;
};

/**
 * Children are either all boxes, control boxes and replaced leaves or all inline-level (text leaves, inline boxes and line breaks):
 * the compiler wraps mixed content in anonymous boxes. strut is the box's font and line-height when its children are inline-level,
 * else null.
 */
export type LayoutBox = {
  readonly kind: 'box';
  readonly id: string;
  readonly boxType: BoxType;
  readonly style: LayoutStyle;
  readonly strut: LineStrut | null;
  /** The outside list marker of a list item (T151 R14), or null. */
  readonly marker: ListMarker | null;
  readonly children: readonly (LayoutBox | ControlBox | ReplacedLeaf | InlineChild)[];
};

/** The initial containing block in CSS px. */
export type Viewport = { readonly width: number; readonly height: number };

/** The small, large and dynamic viewports viewport units read (css-values-4 §6.1.2.1), in CSS px before the device ceil (R6). */
export type ViewportUnitSizes = { readonly small: Viewport; readonly large: Viewport; readonly dynamic: Viewport };

/** The safe-area insets env(safe-area-inset-*) reads (css-env-1 §3), in CSS px. */
export type SafeAreaInsets = { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };

/** The area env(titlebar-area-*) reads beside the window controls, in CSS px from the viewport's top left. */
export type TitlebarArea = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

export type LayoutInput = {
  readonly viewport: Viewport;
  /** Device pixels per CSS px in the target environment; border widths snap to whole device px (css-values-4 §6.1). */
  readonly devicePixelRatio: number;
  readonly viewportUnits: ViewportUnitSizes;
  readonly safeArea: SafeAreaInsets;
  /** The host's titlebar area, or null when it has none (a browser tab, a phone, full screen), where each name takes its fallback. */
  readonly titlebarArea: TitlebarArea | null;
  /** The root element's specified font size in CSS px, after the host's text scale; rem leaves read it. */
  readonly rootFontSize: number;
  readonly root: LayoutBox;
};
