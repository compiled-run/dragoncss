// The environment pass: the input with every length resolved for its device environment, as Blink's style resolution leaves it
// (css_length_resolver.cc, css_math_expression_node.cc and css_math_function_value.cc at 145.0.7632.6). It runs once per layout
// (layout.ts resolvedInput) at every device pixel ratio.
//
// Device zoom (vectors/README.md, Device pixel ratios): at DPR N every CSS length and font size is multiplied by N, the font rules
// apply to the zoomed size, and the engine lays out in zoomed px, where borders snap to whole px. An initial line width (R5) is
// already in device px. At DPR 1 nothing is zoomed.
//
// Calculations: a calculation with no percentage is evaluated in double and stored as a float px (Length::Fixed); one whose only
// dimension is a percentage becomes a percentage; any other becomes Blink PixelsAndPercent when its sums and products allow it, and
// otherwise a CalculationExpression tree with pixels-and-percent leaves, both evaluated in float at layout (calc.ts).
//
// Fonts (V2): a text run's specified font size is an expression at zoom 1 (StyleResolverState::FontSizeConversionData), its
// computed size is specified * zoom with Chrome's minimum logical size, and font-relative leaves read the environment's root font
// size, the font's metrics from the measurer, and the line height, each unzoomed by the font's zoom and zoomed by the conversion
// zoom as CSSToLengthConversionData does. Every environment input is explicit in the LayoutInput.
import type {
  AnchorOption,
  BlockSizeValue,
  MaxBlockSizeValue,
  MinBlockSizeValue,
  BorderWidthValue,
  CalcExpr,
  ControlBox,
  ControlKind,
  Direction,
  FlexBasisValue,
  FontSpec,
  GapValue,
  GridAutoRepeat,
  GridContainerStyle,
  InsetValue,
  InlineChild,
  LayoutBox,
  LayoutInput,
  LayoutStyle,
  LengthCalc,
  LineHeightCalc,
  LineHeightValue,
  LineStrut,
  ListMarker,
  MarginValue,
  MaxInlineSizeValue,
  MaxSizeValue,
  InlineSizeValue,
  MinSizeValue,
  MulticolStyle,
  PaddingValue,
  Percent,
  PixelsAndPercent,
  Px,
  ReplacedLeaf,
  SafeAreaInsets,
  TitlebarArea,
  TitlebarAreaLength,
  SizeValue,
  TextLeaf,
  TextWrapStyle,
  TrackBreadth,
  TrackRepeater,
  TrackSize,
  VerticalAlignValue,
  ViewportLength,
} from './input.ts';
import type { EngineFaults, SharedLayouts } from './block.ts';
import { calcHasPercent, evaluateCalc, resolveCalc } from './calc.ts';
import { menuListInnerInsets, textAreaScrollbar, zoomTrackLength } from './controls.ts';
import type { FontLengths, TextMeasurer } from './text.ts';
import { AHEM_FONT_DATA, ahemMeasurerWith, NORMAL_NUMERIC } from './text.ts';
import { unsupported } from './unsupported.ts';
import {
  clampLengthFloat,
  clampNonNegativeDouble,
  calcEvaluateFloat,
  computedFontSize,
  effectiveZoom,
  cssLengthFixed,
  doubleAdd,
  doubleDiv,
  doubleInvert,
  doubleMaxStep,
  doubleMinStep,
  doubleMul,
  emLeafPx,
  float32,
  floatAdd,
  floatDiv,
  floatMax,
  floatMin,
  floatMul,
  inCssLengthRange,
  fontPercentSize,
  lineHeightNumberPx,
  lineHeightPercentPx,
  metricLeafPx,
  orderInteger,
  specifiedFontSize,
  fontMetricPx,
  platformFontSize,
  fromCssPx,
  toFloat,
  toPx,
  add,
  unzoomMetric,
  viewportLeafPx,
  viewportUnitBase,
  zoomCssPx,
  zoomViewportPx,
  truncPxToInt,
} from './units.ts';

/** The viewport size viewport units of one kind read, in CSS px after R6. */
type ViewportBase = { readonly width: number; readonly height: number };

/**
 * What a length resolves against: the conversion zoom (1 inside font-size), the element's zoom that font metrics are unzoomed by,
 * the viewport sizes viewport units read (R6), the safe-area insets, the root font size, the measurer and the planted faults.
 */
type Env = {
  readonly zoom: number;
  readonly fontZoom: number;
  /** The device pixel ratio, the root's effective zoom. */
  readonly device: number;
  readonly small: ViewportBase;
  readonly large: ViewportBase;
  readonly dynamic: ViewportBase;
  readonly safeArea: SafeAreaInsets;
  readonly titlebarArea: TitlebarArea | null;
  readonly rootFontSize: number;
  readonly measurer: TextMeasurer;
  readonly faults: EngineFaults;
  /** The node being resolved, which a refusal names. */
  readonly node: string;
  /** Each box already resolved in this environment (block.ts KeptLayouts), or null to resolve every box. */
  readonly resolved: Map<LayoutBox | ControlBox, LayoutBox | ControlBox> | null;
  /** What this environment shares with others of another viewport or safe area (block.ts SharedLayouts), or null. */
  readonly shared: SharedLayouts | null;
};

/** Blink's initial font size (medium), which planted fault rootFontSizeIgnored reads for rem. */
const INITIAL_FONT_SIZE = 16;

/** R6, planted fault viewportUnitsUnceiled: viewport units read the CSS viewport instead of the whole device px window over z. */
function viewportBase(width: number, height: number, z: number, faults: EngineFaults): ViewportBase {
  if (faults.viewportUnitsUnceiled) return { width, height };
  return { width: viewportUnitBase(width, z), height: viewportUnitBase(height, z) };
}

/**
 * The input resolved for its environment with the reference Ahem measurer and the planted font rules (layout.ts zoomInput), for
 * an Ahem input or a planted-fault one; any other input resolves with its layout's measurer (layout.ts resolvedInput).
 */
export function applyEnvironment(input: LayoutInput, faults: EngineFaults): LayoutInput {
  return resolveEnvironment(input, faults, ahemMeasurerWith({ metricHalfUp: faults.metricHalfUp, untruncatedFontSize: faults.untruncatedFontSize }));
}

/** The input resolved for its environment with the measurer's font metrics, in zoomed px with devicePixelRatio 1. */
export function resolveEnvironment(input: LayoutInput, faults: EngineFaults, measurer: TextMeasurer): LayoutInput {
  return resolveEnvironmentKept(input, faults, measurer, null, null);
}

/**
 * resolveEnvironment, reading and adding to `resolved`, which holds boxes resolved in this same environment, and to `shared`, which
 * holds what environments of another viewport or safe area share.
 */
export function resolveEnvironmentKept(input: LayoutInput, faults: EngineFaults, measurer: TextMeasurer, resolved: Map<LayoutBox | ControlBox, LayoutBox | ControlBox> | null, shared: SharedLayouts | null): LayoutInput {
  const z = input.devicePixelRatio;
  if (z === 1 && !boxNeedsEnvironment(input.root, faults)) {
    // No box reads the environment, so each is laid out as it is, alike in every viewport.
    if (shared !== null) markFree(input.root, shared);
    return input;
  }
  const u = input.viewportUnits;
  const large = viewportBase(u.large.width, u.large.height, z, faults);
  const env: Env = {
    zoom: z,
    fontZoom: z,
    device: z,
    small: faults.viewportSizeKindIgnored ? large : viewportBase(u.small.width, u.small.height, z, faults),
    large,
    dynamic: faults.viewportSizeKindIgnored ? large : viewportBase(u.dynamic.width, u.dynamic.height, z, faults),
    safeArea: input.safeArea,
    titlebarArea: input.titlebarArea,
    rootFontSize: faults.rootFontSizeIgnored ? INITIAL_FONT_SIZE : input.rootFontSize,
    measurer,
    faults,
    node: input.root.id,
    resolved,
    shared,
  };
  const viewport = z === 1 ? input.viewport : { width: zoomViewportPx(input.viewport.width, z), height: zoomViewportPx(input.viewport.height, z) };
  return { viewport, devicePixelRatio: 1, viewportUnits: input.viewportUnits, safeArea: input.safeArea, titlebarArea: input.titlebarArea, rootFontSize: input.rootFontSize, root: resolveBox(input.root, env) };
}

/**
 * Whether a box or its descendants hold anything to resolve at DPR 1: a calculation, a px length outside the CSS length range, or a text run whose font size or line
 * height is not already its computed px value; the pass returns such an input itself.
 */
function boxNeedsEnvironment(b: LayoutBox | ControlBox, faults: EngineFaults): boolean {
  // FORM-b: a text field's editor line height is decided by the pass (editorLineHeightIsNormal).
  if (b.kind === 'control' && (b.control.kind === 'text-field' || b.control.kind === 'select-menulist')) return true;
  // A textarea's own font and line height, which size it, are resolved by the pass like a strut's.
  if (b.kind === 'control' && b.control.kind === 'text-area') return true;
  if (styleNeedsEnvironment(b.style)) return true;
  if (b.strut !== null && fontNeedsEnvironment(b.strut.font, b.strut.lineHeight, faults)) return true;
  if (b.kind === 'box' && b.marker !== null && fontNeedsEnvironment(b.marker.font, b.marker.lineHeight, faults)) return true;
  if (resolveOrder(b.style.order, faults) !== b.style.order) return true;
  for (const c of b.children) {
    if (c.kind === 'box' || c.kind === 'control') {
      if (boxNeedsEnvironment(c, faults)) return true;
      continue;
    }
    if (c.kind === 'replaced') {
      if (styleNeedsEnvironment(c.style) || resolveOrder(c.style.order, faults) !== c.style.order) return true;
      const x = c.objectPositionX;
      const y = c.objectPositionY;
      if ((x.kind === 'px' && !inCssLengthRange(x.value)) || (y.kind === 'px' && !inCssLengthRange(y.value))) return true;
      continue;
    }
    if (inlineNeedsEnvironment(c, faults)) return true;
  }
  return false;
}

/** Whether an inline-level child or its descendants hold a font or line height to resolve, or an inline box a calculation. */
function inlineNeedsEnvironment(c: InlineChild, faults: EngineFaults): boolean {
  if (fontNeedsEnvironment(c.font, c.lineHeight, faults)) return true;
  if (c.kind === 'text' && (c.letterSpacing.kind !== 'px' || !inCssLengthRange(c.letterSpacing.value))) return true;
  if (c.kind === 'text' && (c.wordSpacing.kind !== 'px' || !inCssLengthRange(c.wordSpacing.value))) return true;
  if (c.kind !== 'inline') return false;
  if (styleNeedsEnvironment(c.style)) return true;
  for (const k of c.children) if (inlineNeedsEnvironment(k, faults)) return true;
  return false;
}

/** Whether a font's size or a line height is not already its computed px value at DPR 1. */
function fontNeedsEnvironment(f: FontSpec, lineHeight: LineHeightValue, faults: EngineFaults): boolean {
  if (f.specifiedSize.kind !== 'px' || f.specifiedSize.value !== f.size) return true;
  if (computedFontSize(f.size, f.absoluteSize, 1, faults.minimumFontSizeIgnored) !== f.size) return true;
  return lineHeight.kind === 'percent' || lineHeight.kind === 'calc' || (lineHeight.kind === 'px' && !inCssLengthRange(lineHeight.value));
}

/** Whether any length of a style is a calculation, or a px length outside the CSS length range (clamped by the pass). */
function styleNeedsEnvironment(s: LayoutStyle): boolean {
  if (s.zoom.length > 0) return true;
  const kinds = [
    s.top.kind, s.right.kind, s.bottom.kind, s.left.kind, s.width.kind, s.height.kind, s.minWidth.kind, s.minHeight.kind, s.maxWidth.kind,
    s.maxHeight.kind, s.marginTop.kind, s.marginRight.kind, s.marginBottom.kind, s.marginLeft.kind, s.paddingTop.kind, s.paddingRight.kind,
    s.paddingBottom.kind, s.paddingLeft.kind, s.borderTopWidth.kind, s.borderRightWidth.kind, s.borderBottomWidth.kind,
    s.borderLeftWidth.kind, s.flexBasis.kind, s.rowGap.kind, s.columnGap.kind, s.verticalAlign.kind, s.textIndent.kind,
  ];
  for (const k of kinds) if (k === 'calc') return true;
  const lengths = [
    s.top, s.right, s.bottom, s.left, s.width, s.height, s.minWidth, s.minHeight, s.maxWidth, s.maxHeight, s.marginTop, s.marginRight,
    s.marginBottom, s.marginLeft, s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft, s.flexBasis, s.rowGap, s.columnGap, s.textIndent,
  ];
  for (const v of lengths) if (v.kind === 'px' && !inCssLengthRange(v.value)) return true;
  for (const v of [s.containIntrinsicWidth, s.containIntrinsicHeight]) if (v.kind === 'px' && !inCssLengthRange(v.value)) return true;
  const m = s.multicol;
  if (m !== null && m.width.kind === 'px' && !inCssLengthRange(m.width.value)) return true;
  if (s.anchor !== null) for (const o of s.anchor.options) for (const v of anchorOptionLengths(o)) if (v.kind === 'calc' || (v.kind === 'px' && !inCssLengthRange(v.value))) return true;
  return gridNeedsEnvironment(s.grid);
}

/** The environment of an element at its effective zoom, which its lengths and font take (input.ts LayoutStyle.zoom). */
function atElement(parent: Env, id: string, s: LayoutStyle): Env {
  const zoom = effectiveZoom(parent.device, s.zoom);
  return { ...parent, node: id, zoom, fontZoom: zoom };
}

function resolveBox(b: LayoutBox, parent: Env): LayoutBox {
  const kept = parent.resolved === null ? undefined : parent.resolved.get(b);
  if (kept !== undefined && kept.kind === 'box') return kept;
  const shared = sharedResolved(b, parent);
  if (shared !== undefined && shared.kind === 'box') return shared;
  const env = atElement(parent, b.id, b.style);
  const r: LayoutBox = { kind: 'box', id: b.id, boxType: b.boxType, style: resolveStyle(b.style, env), strut: resolveStrutOf(b, env), marker: b.marker === null ? null : resolveMarker(b.marker, env), children: resolveChildren(b.children, env) };
  keepResolved(b, r, parent);
  return r;
}

/** The box resolved for `b` in an environment of another viewport or safe area, when `b`'s subtree reads neither; it is kept here too. */
function sharedResolved(b: LayoutBox | ControlBox, env: Env): LayoutBox | ControlBox | undefined {
  if (env.shared === null) return undefined;
  const had = env.shared.resolved.get(b);
  if (had !== undefined && env.resolved !== null) env.resolved.set(b, had);
  return had;
}

/** Keeps `r`, resolved for `b`, in this environment, and for every viewport and safe area when `b`'s subtree reads neither. */
function keepResolved(b: LayoutBox | ControlBox, r: LayoutBox | ControlBox, env: Env): void {
  if (env.resolved !== null) env.resolved.set(b, r);
  if (env.shared === null || boxReadsViewport(b, env.shared)) return;
  env.shared.resolved.set(b, r);
  markFree(r, env.shared);
}

/** Marks a box laid out and its descendants as holding no viewport or safe-area value. */
function markFree(b: LayoutBox | ControlBox, shared: SharedLayouts): void {
  if (shared.free.has(b)) return;
  shared.free.set(b, true);
  for (const c of b.children) if (c.kind === 'box' || c.kind === 'control') markFree(c, shared);
}

/** Whether an input box's subtree reads the viewport or the safe area (boxDependencies), each box answered once. */
function boxReadsViewport(b: LayoutBox | ControlBox, shared: SharedLayouts): boolean {
  const had = shared.readsViewport.get(b);
  if (had !== undefined) return had;
  const out = noDependencies();
  styleDependencies(b.style, out);
  if (b.strut !== null) fontDependencies(b.strut.font, b.strut.lineHeight, out);
  if (b.kind === 'box' && b.marker !== null) fontDependencies(b.marker.font, b.marker.lineHeight, out);
  let reads = false;
  for (const c of b.children) {
    if (c.kind === 'box' || c.kind === 'control') {
      if (boxReadsViewport(c, shared)) reads = true;
    } else if (c.kind === 'replaced') styleDependencies(c.style, out);
    else inlineDependencies(c, out);
  }
  if (out.small || out.large || out.dynamic || out.safeArea || out.titlebarArea) reads = true;
  shared.readsViewport.set(b, reads);
  return reads;
}

function resolveStrutOf(b: LayoutBox | ControlBox, env: Env): LineStrut | null {
  return b.strut === null ? null : resolveStrut(b.strut, env);
}

function resolveChildren(children: readonly (LayoutBox | ControlBox | ReplacedLeaf | InlineChild)[], env: Env): (LayoutBox | ControlBox | ReplacedLeaf | InlineChild)[] {
  return children.map((c): LayoutBox | ControlBox | ReplacedLeaf | InlineChild => (c.kind === 'box' ? resolveBox(c, env) : c.kind === 'control' ? resolveControl(c, env) : c.kind === 'replaced' ? resolveReplaced(c, env) : resolveInline(c, env)));
}

/** A control box in zoomed px: a range's default track length is zoomed in float as Blink does (controls.ts zoomTrackLength). */
function resolveControl(b: ControlBox, parent: Env): ControlBox {
  const kept = parent.resolved === null ? undefined : parent.resolved.get(b);
  if (kept !== undefined && kept.kind === 'control') return kept;
  const shared = sharedResolved(b, parent);
  if (shared !== undefined && shared.kind === 'control') return shared;
  const r = resolveControlOnce(b, parent);
  keepResolved(b, r, parent);
  return r;
}

function resolveControlOnce(b: ControlBox, parent: Env): ControlBox {
  const env = atElement(parent, b.id, b.style);
  const c = b.control;
  const style = resolveStyle(b.style, env);
  if (c.kind === 'text-field') {
    // FORM-b: the field's own font and line height (a strut's), and its editor's line height, which needs the font's metrics.
    const own = resolveStrut({ font: c.font, lineHeight: c.lineHeight }, env);
    const normal = editorLineHeightIsNormal(c, style, env);
    const children = normal ? b.children.map((k) => (k.kind === 'control' && k.control.kind === 'text-editor' ? withNormalLineHeight(k) : k)) : b.children;
    return { kind: 'control', id: b.id, boxType: b.boxType, style, control: { kind: 'text-field', size: c.size, font: own.font, lineHeight: own.lineHeight, avgChar: c.avgChar, cancelButton: c.cancelButton === null ? null : { marginStart: zoomCssPx(c.cancelButton.marginStart, env.zoom), marginEnd: zoomCssPx(c.cancelButton.marginEnd, env.zoom) } }, strut: resolveStrutOf(b, env), children: resolveChildren(children, env) };
  }
  if (c.kind === 'text-area') {
    const own = resolveStrut({ font: c.font, lineHeight: c.lineHeight }, env);
    return { kind: 'control', id: b.id, boxType: b.boxType, style, control: { kind: 'text-area', cols: c.cols, rows: c.rows, font: own.font, lineHeight: own.lineHeight, avgChar: c.avgChar, scrollbarInline: textAreaScrollbar(c.scrollbarInline, env.device), scrollbarBlock: textAreaScrollbar(c.scrollbarBlock, env.device) }, strut: resolveStrutOf(b, env), children: resolveChildren(b.children, env) };
  }
  if (c.kind === 'select-menulist') {
    const own = resolveStrut({ font: c.font, lineHeight: c.lineHeight }, env);
    const children = resolveChildren(b.children, env);
    const lh = own.lineHeight.kind === 'normal' ? menuListLineHeight(own.font, env) : null;
    const lined = lh === null ? children : children.map((k) => (k.kind === 'control' && k.control.kind === 'select-inner' ? withLineHeight(k, lh) : k));
    const inset = c.arrowWidth > 0 ? lined.map((k) => (k.kind === 'control' && k.control.kind === 'select-inner' ? withInternalPadding(k, c.arrowWidth, style.direction, env) : k)) : lined;
    return { kind: 'control', id: b.id, boxType: b.boxType, style, control: { kind: 'select-menulist', font: own.font, lineHeight: own.lineHeight, arrowWidth: c.arrowWidth, options: c.options.map((o) => resolveText(o, env)) }, strut: resolveStrutOf(b, env), children: inset };
  }
  const control: ControlKind = c.kind === 'range' ? { kind: 'range', defaultInlineSize: zoomTrackLength(c.defaultInlineSize, env.zoom) } : c;
  return { kind: 'control', id: b.id, boxType: b.boxType, style, control, strut: resolveStrutOf(b, env), children: resolveChildren(b.children, env) };
}

/**
 * FORM-b: a single-line field's inner editor takes line-height normal when the field's computed font size is at least its
 * computed line height in whole px, or when the field's height is a percentage or a fixed length above that line height;
 * otherwise it inherits the field's (text_control_inner_elements.cc:131-216 TextControlInnerEditorElement::
 * CustomStyleForLayoutObject, where ComputedLineHeight is an int). Probed in Chrome 145 (Ahem 10px: line-height 4px gives a 10px
 * editor, 30px a 30px one, 12px with height 13px a 10px one, with min-height 20px a 12px one). style is the field's resolved
 * style, whose fixed height is in zoomed px.
 */
function editorLineHeightIsNormal(c: Extract<ControlKind, { kind: 'text-field' }>, style: LayoutStyle, env: Env): boolean {
  if (c.lineHeight.kind === 'normal') return false;
  const lh = truncPxToInt(computedLineHeightPx(c.lineHeight, c.font, env));
  if (computedSize(c.font, env) >= lh) return true;
  const h = style.height;
  return h.kind === 'percent' || (h.kind === 'calc' && calcHasPercent(h.expr)) || (h.kind === 'px' && h.value > lh);
}

/** FORM-b: while a select's line height is normal its inner element's is the font's ascent + descent (menu_list_inner_element.cc:45-55). */
function menuListLineHeight(font: FontSpec, env: Env): LineHeightValue {
  refuseUnknownFace(env.measurer, font, env);
  const m = env.measurer.metrics({ family: font.family, size: font.size, letterSpacing: 0, wordSpacing: 0, smallCaps: false, variantNumeric: NORMAL_NUMERIC });
  return { kind: 'px', value: toPx(add(m.ascent, m.descent)) };
}

/** FORM-b: a menulist-button select's inner element with the theme's internal margins and paddings (menu_list_inner_element.cc:57-85), in zoomed px. */
function withInternalPadding(e: ControlBox, arrowWidth: number, direction: Direction, env: Env): ControlBox {
  const i = menuListInnerInsets(arrowWidth, env.zoom, env.device);
  const ltr = direction === 'ltr';
  const style: LayoutStyle = { ...e.style, marginLeft: { kind: 'px', value: ltr ? i.start : i.end }, marginRight: { kind: 'px', value: ltr ? i.end : i.start }, paddingTop: { kind: 'px', value: i.top }, paddingBottom: { kind: 'px', value: i.bottom } };
  return { ...e, style };
}

/** A resolved box whose strut and text take a resolved line height. */
function withLineHeight(e: ControlBox, lineHeight: LineHeightValue): ControlBox {
  const strut: LineStrut | null = e.strut === null ? null : { font: e.strut.font, lineHeight };
  return { ...e, strut, children: e.children.map((k) => withNormalLeaf(k, lineHeight)) };
}

/** An inner editor whose strut and text take line-height normal (editorLineHeightIsNormal). */
function withNormalLineHeight(e: ControlBox): ControlBox {
  const normal: LineHeightValue = { kind: 'normal' };
  const children = e.children.map((k) => withNormalLeaf(k, normal));
  const strut: LineStrut | null = e.strut === null ? null : { font: e.strut.font, lineHeight: normal };
  return { ...e, strut, children };
}

/** A child of an inner editor, a text leaf taking line-height normal. */
function withNormalLeaf(k: LayoutBox | ControlBox | ReplacedLeaf | InlineChild, normal: LineHeightValue): LayoutBox | ControlBox | ReplacedLeaf | InlineChild {
  if (k.kind !== 'text') return k;
  return withNormalText(k, normal);
}

function withNormalText(t: TextLeaf, normal: LineHeightValue): TextLeaf {
  return { ...t, lineHeight: normal };
}

function resolveInline(c: InlineChild, parent: Env): InlineChild {
  if (c.kind === 'text') return resolveText(c, parent);
  const env = c.kind === 'inline' ? atElement(parent, c.id, c.style) : { ...parent, node: c.id };
  const size = computedSize(c.font, env);
  const font: FontSpec = { family: c.font.family, size, specifiedSize: { kind: 'px', value: size }, absoluteSize: true };
  const lineHeight = resolveLineHeightValue(c.lineHeight, size, env);
  if (c.kind === 'br') return { kind: 'br', id: c.id, font, lineHeight };
  return { kind: 'inline', id: c.id, style: resolveStyle(c.style, env), font, lineHeight, children: c.children.map((k) => resolveInline(k, env)) };
}

/** A strut at its computed font size, as a text run's (resolveText). */
function resolveStrut(s: LineStrut, env: Env): LineStrut {
  const size = computedSize(s.font, env);
  return { font: { family: s.font.family, size, specifiedSize: { kind: 'px', value: size }, absoluteSize: true }, lineHeight: resolveLineHeightValue(s.lineHeight, size, env) };
}

/** A list marker at its computed font size, as a strut's. */
function resolveMarker(m: ListMarker, env: Env): ListMarker {
  const s = resolveStrut({ font: m.font, lineHeight: m.lineHeight }, env);
  return { id: m.id, kind: m.kind, symbol: m.symbol, text: m.text, font: s.font, lineHeight: s.lineHeight };
}

/** A replaced leaf in zoomed px: its style, natural size, default object size (Blink ComputeDefaultNaturalSize scales it by the zoom) and px object-position. */
function resolveReplaced(r: ReplacedLeaf, parent: Env): ReplacedLeaf {
  const env = atElement(parent, r.id, r.style);
  const z = env.zoom;
  const natural: ReplacedLeaf['natural'] = r.natural.kind === 'image' ? { kind: 'image', width: zoomCssPx(r.natural.width, z), height: zoomCssPx(r.natural.height, z) } : r.natural.kind === 'runtime' ? { kind: 'runtime' } : r.natural.kind === 'followed' ? { kind: 'followed', width: zoomCssPx(r.natural.width, z), height: zoomCssPx(r.natural.height, z) } : { kind: 'none' };
  const position = (v: ReplacedLeaf['objectPositionX']): ReplacedLeaf['objectPositionX'] => (v.kind === 'px' ? lengthPx(v, z) : v);
  return {
    kind: 'replaced',
    id: r.id,
    style: resolveStyle(r.style, env),
    natural,
    defaultWidth: zoomCssPx(r.defaultWidth, z),
    defaultHeight: zoomCssPx(r.defaultHeight, z),
    objectFit: r.objectFit,
    objectPositionX: position(r.objectPositionX),
    objectPositionY: position(r.objectPositionY),
  };
}

/**
 * A text run at its computed font size, which the pass writes back as an absolute px size so a resolved input resolves to itself,
 * with a percentage or calculated line height as px at the zoom (Blink ConvertLineHeight).
 */
function resolveText(t: TextLeaf, parent: Env): TextLeaf {
  const env: Env = { ...parent, node: t.id };
  const size = computedSize(t.font, env);
  const font: FontSpec = { family: t.font.family, size, specifiedSize: { kind: 'px', value: size }, absoluteSize: true };
  return {
    kind: 'text', id: t.id, text: t.text, font, lineHeight: resolveLineHeightValue(t.lineHeight, size, env), whiteSpaceCollapse: t.whiteSpaceCollapse, textWrapMode: t.textWrapMode,
    letterSpacing: resolveSpacing('letter-spacing', t.letterSpacing, env),
    wordSpacing: resolveSpacing('word-spacing', t.wordSpacing, env), overflowWrap: t.overflowWrap, wordBreak: t.wordBreak,
    smallCaps: t.smallCaps, variantNumeric: t.variantNumeric,
  };
}

/**
 * letter-spacing or word-spacing in zoomed px (StyleBuilderConverter::ConvertSpacing through ConvertToLength): a px length zoomed and
 * clamped, a calculation without a percentage Length::Fixed of its double value. A percentage is of the font size
 * (FontDescription::LetterSpacing and WordSpacing), which is not ported yet.
 */
function resolveSpacing(property: 'letter-spacing' | 'word-spacing', e: CalcExpr, env: Env): Px {
  if (e.kind === 'px') return lengthPx(e, env.zoom);
  if (calcHasPercent(e)) unsupported(property, env.node, property === 'letter-spacing' ? 'css-text-3 §8.2' : 'css-text-3 §8.1', `a percentage ${property} on ${env.node} (relative to the font size) is not laid out yet`);
  return { kind: 'px', value: cssLengthFixed(lengthDouble({ kind: 'calc', expr: e, range: 'all' }, env)) };
}

function resolveStyle(s: LayoutStyle, env: Env): LayoutStyle {
  return {
    ...s,
    top: resolveInset(s.top, env),
    right: resolveInset(s.right, env),
    bottom: resolveInset(s.bottom, env),
    left: resolveInset(s.left, env),
    width: resolveInlineSize(s.width, env),
    height: resolveBlockSize(s.height, env),
    minWidth: resolveInlineSize(s.minWidth, env),
    minHeight: resolveMinBlock(s.minHeight, env),
    maxWidth: resolveMaxInline(s.maxWidth, env),
    maxHeight: resolveMaxBlock(s.maxHeight, env),
    marginTop: envMargin(s.marginTop, env),
    marginRight: envMargin(s.marginRight, env),
    marginBottom: envMargin(s.marginBottom, env),
    marginLeft: envMargin(s.marginLeft, env),
    paddingTop: envPadding(s.paddingTop, env),
    paddingRight: envPadding(s.paddingRight, env),
    paddingBottom: envPadding(s.paddingBottom, env),
    paddingLeft: envPadding(s.paddingLeft, env),
    borderTopWidth: resolveBorderWidth(s.borderTopWidth, env),
    borderRightWidth: resolveBorderWidth(s.borderRightWidth, env),
    borderBottomWidth: resolveBorderWidth(s.borderBottomWidth, env),
    borderLeftWidth: resolveBorderWidth(s.borderLeftWidth, env),
    flexBasis: resolveBasis(s.flexBasis, env),
    order: resolveOrder(s.order, env.faults),
    rowGap: resolveGap(s.rowGap, env),
    columnGap: resolveGap(s.columnGap, env),
    verticalAlign: resolveVerticalAlign(s.verticalAlign, env),
    textIndent: envPadding(s.textIndent, env),
    containIntrinsicWidth: s.containIntrinsicWidth.kind === 'px' ? lengthPx(s.containIntrinsicWidth, env.zoom) : s.containIntrinsicWidth,
    containIntrinsicHeight: s.containIntrinsicHeight.kind === 'px' ? lengthPx(s.containIntrinsicHeight, env.zoom) : s.containIntrinsicHeight,
    textWrapStyle: resolveTextWrapStyle(s.textWrapStyle, env),
    multicol: s.multicol === null ? null : resolveMulticol(s.multicol, env),
    grid: s.grid === null ? null : resolveGrid(s.grid, env),
    anchor: s.anchor === null ? null : { anchor: s.anchor.anchor, options: s.anchor.options.map((o) => resolveAnchorOption(o, env)), order: s.anchor.order },
    zoom: [],
  };
}

/** A position option's lengths at the element's environment, as its style's (css-anchor-position-1 §6). */
function resolveAnchorOption(o: AnchorOption, env: Env): AnchorOption {
  return {
    ...o,
    top: resolveInset(o.top, env),
    right: resolveInset(o.right, env),
    bottom: resolveInset(o.bottom, env),
    left: resolveInset(o.left, env),
    marginTop: envMargin(o.marginTop, env),
    marginRight: envMargin(o.marginRight, env),
    marginBottom: envMargin(o.marginBottom, env),
    marginLeft: envMargin(o.marginLeft, env),
    width: resolveInlineSize(o.width, env),
    height: resolveBlockSize(o.height, env),
    minWidth: resolveInlineSize(o.minWidth, env),
    minHeight: resolveMinBlock(o.minHeight, env),
    maxWidth: resolveMaxInline(o.maxWidth, env),
    maxHeight: resolveMaxBlock(o.maxHeight, env),
  };
}

/** The lengths of a position option, for the checks a style's lengths take. */
function anchorOptionLengths(o: AnchorOption): (InsetValue | MarginValue | InlineSizeValue | BlockSizeValue | MaxInlineSizeValue | MaxBlockSizeValue)[] {
  return [o.top, o.right, o.bottom, o.left, o.marginTop, o.marginRight, o.marginBottom, o.marginLeft, o.width, o.height, o.minWidth, o.minHeight, o.maxWidth, o.maxHeight];
}

/** text-wrap-style balance and pretty at the block's effective zoom, a float: the device pixel ratio (ComputedStyle::EffectiveZoom). */
function resolveTextWrapStyle(v: TextWrapStyle, env: Env): TextWrapStyle {
  if (v.kind === 'balance') return { kind: 'balance', zoom: Math.fround(v.zoom * env.zoom) };
  if (v.kind === 'pretty') return { kind: 'pretty', zoom: Math.fround(v.zoom * env.zoom) };
  return v;
}

function resolveVerticalAlign(v: VerticalAlignValue, env: Env): VerticalAlignValue {
  if (v.kind === 'px') return zoomPx(v, env.zoom);
  if (v.kind === 'calc') return resolveLengthCalc(v, env);
  return v;
}

/**
 * Grid track sizes: px breadths and fit-content limits are zoomed, and a calculation resolves as a length does (Blink
 * ConvertGridTrackBreadth through ConvertLength): to px without a percentage, else a calculation; %, fr and the keywords stay.
 */
function resolveGrid(g: GridContainerStyle, env: Env): GridContainerStyle {
  const repeaters = (rs: readonly TrackRepeater[]): TrackRepeater[] => rs.map((r): TrackRepeater => ({ count: r.count, sizes: r.sizes.map((t) => resolveTrack(t, env)) }));
  return {
    ...g,
    templateColumns: repeaters(g.templateColumns),
    templateRows: repeaters(g.templateRows),
    autoColumns: g.autoColumns.map((t) => resolveTrack(t, env)),
    autoRows: g.autoRows.map((t) => resolveTrack(t, env)),
    autoRepeatColumns: resolveAutoRepeat(g.autoRepeatColumns, env),
    autoRepeatRows: resolveAutoRepeat(g.autoRepeatRows, env),
  };
}

function resolveAutoRepeat(r: GridAutoRepeat | null, env: Env): GridAutoRepeat | null {
  if (r === null) return null;
  return { type: r.type, index: r.index, sizes: r.sizes.map((t) => resolveTrack(t, env)), lineNames: r.lineNames };
}

function resolveTrack(t: TrackSize, env: Env): TrackSize {
  if (t.kind === 'breadth') return { kind: 'breadth', breadth: resolveBreadth(t.breadth, env) };
  if (t.kind === 'minmax') return { kind: 'minmax', min: resolveBreadth(t.min, env), max: resolveBreadth(t.max, env) };
  if (t.limit.kind === 'px') return { kind: 'fit-content', limit: lengthPx(t.limit, env.zoom) };
  if (t.limit.kind === 'calc') return { kind: 'fit-content', limit: resolveLengthCalc(t.limit, env) };
  return t;
}

/** A px track breadth is a length: zoomed, then clamped to the CSS length range. */
function resolveBreadth(b: TrackBreadth, env: Env): TrackBreadth {
  if (b.kind === 'px') return lengthPx(b, env.zoom);
  if (b.kind === 'calc') return resolveLengthCalc(b, env);
  return b;
}

/** A calculation, or a px breadth outside the CSS length range. */
function breadthNeedsEnvironment(b: TrackBreadth): boolean {
  return b.kind === 'calc' || (b.kind === 'px' && !inCssLengthRange(b.value));
}

function trackNeedsEnvironment(t: TrackSize): boolean {
  if (t.kind === 'breadth') return breadthNeedsEnvironment(t.breadth);
  if (t.kind === 'minmax') return breadthNeedsEnvironment(t.min) || breadthNeedsEnvironment(t.max);
  return t.limit.kind === 'calc' || (t.limit.kind === 'px' && !inCssLengthRange(t.limit.value));
}

function tracksNeedEnvironment(ts: readonly TrackSize[]): boolean {
  for (const t of ts) if (trackNeedsEnvironment(t)) return true;
  return false;
}

/** Whether a grid container holds a calculated track size or fit-content() limit, or a px one outside the CSS length range. */
function gridNeedsEnvironment(g: GridContainerStyle | null): boolean {
  if (g === null) return false;
  for (const r of g.templateColumns) if (tracksNeedEnvironment(r.sizes)) return true;
  for (const r of g.templateRows) if (tracksNeedEnvironment(r.sizes)) return true;
  if (g.autoRepeatColumns !== null && tracksNeedEnvironment(g.autoRepeatColumns.sizes)) return true;
  if (g.autoRepeatRows !== null && tracksNeedEnvironment(g.autoRepeatRows.sizes)) return true;
  return tracksNeedEnvironment(g.autoColumns) || tracksNeedEnvironment(g.autoRows);
}

/** order: a math function's number rounded half toward +infinity and clamped to int; an integer in range is itself. */
function resolveOrder(order: number, faults: EngineFaults): number {
  return orderInteger(order, faults.orderHalfEven, faults.orderUnclamped);
}

function zoomPx(v: Px, z: number): Px {
  if (z === 1) return v;
  return { kind: 'px', value: zoomCssPx(v.value, z) };
}

/** Blink ConvertToLength: a px length zoomed, then clamped to the CSS length range (ClampToCSSLengthRange) when outside it. */
function lengthPx(v: Px, z: number): Px {
  const zoomed = zoomPx(v, z);
  return inCssLengthRange(zoomed.value) ? zoomed : { kind: 'px', value: cssLengthFixed(zoomed.value) };
}

/** R5: a device-px initial line width keeps its value at every zoom; the planted spec reading zooms it like CSS px. */
function resolveBorderWidth(v: BorderWidthValue, env: Env): BorderWidthValue {
  if (v.kind === 'px') return zoomPx(v, env.zoom);
  if (v.kind === 'calc') return { kind: 'px', value: borderCalcPx(v, env) };
  if (env.faults.initialLineWidthZoomed && env.zoom !== 1) return { kind: 'device-px', value: zoomCssPx(v.value, env.zoom) };
  return v;
}

function resolveSize(v: SizeValue, env: Env): SizeValue {
  if (v.kind === 'px') return lengthPx(v, env.zoom);
  if (v.kind === 'calc') return resolveLengthCalc(v, env);
  return v;
}

function resolveMax(v: MaxSizeValue, env: Env): MaxSizeValue {
  if (v.kind === 'px') return lengthPx(v, env.zoom);
  if (v.kind === 'calc') return resolveLengthCalc(v, env);
  return v;
}

/** An inline size: lengths as resolveSize; the intrinsic size keywords are resolved in layout. */
function resolveBlockSize(v: BlockSizeValue, env: Env): BlockSizeValue {
  if (v.kind === 'px') return lengthPx(v, env.zoom);
  if (v.kind === 'calc') return resolveLengthCalc(v, env);
  return v;
}

function resolveMinBlock(v: MinBlockSizeValue, env: Env): MinBlockSizeValue {
  if (v.kind === 'px') return lengthPx(v, env.zoom);
  if (v.kind === 'calc') return resolveLengthCalc(v, env);
  return v;
}

function resolveMaxBlock(v: MaxBlockSizeValue, env: Env): MaxBlockSizeValue {
  if (v.kind === 'px') return lengthPx(v, env.zoom);
  if (v.kind === 'calc') return resolveLengthCalc(v, env);
  return v;
}

function resolveInlineSize(v: InlineSizeValue, env: Env): InlineSizeValue {
  if (v.kind === 'px') return lengthPx(v, env.zoom);
  if (v.kind === 'calc') return resolveLengthCalc(v, env);
  return v;
}

function resolveMaxInline(v: MaxInlineSizeValue, env: Env): MaxInlineSizeValue {
  if (v.kind === 'px') return lengthPx(v, env.zoom);
  if (v.kind === 'calc') return resolveLengthCalc(v, env);
  return v;
}

function envMargin(v: MarginValue, env: Env): MarginValue {
  if (v.kind === 'px') return lengthPx(v, env.zoom);
  if (v.kind === 'calc') return resolveLengthCalc(v, env);
  return v;
}

function resolveInset(v: InsetValue, env: Env): InsetValue {
  if (v.kind === 'px') return lengthPx(v, env.zoom);
  if (v.kind === 'calc') return resolveLengthCalc(v, env);
  return v;
}

function envPadding(v: PaddingValue, env: Env): PaddingValue {
  if (v.kind === 'px') return lengthPx(v, env.zoom);
  if (v.kind === 'calc') return resolveLengthCalc(v, env);
  return v;
}

function resolveBasis(v: FlexBasisValue, env: Env): FlexBasisValue {
  if (v.kind === 'px') return lengthPx(v, env.zoom);
  if (v.kind === 'calc') return resolveLengthCalc(v, env);
  return v;
}

/** css-multicol-1 §3.1: a px column-width zooms as a length; column-count is a number. */
function resolveMulticol(m: MulticolStyle, env: Env): MulticolStyle {
  const w = m.width;
  return { count: m.count, width: w.kind === 'px' ? lengthPx(w, env.zoom) : w };
}

function resolveGap(v: GapValue, env: Env): GapValue {
  if (v.kind === 'px') return lengthPx(v, env.zoom);
  if (v.kind === 'calc') return resolveLengthCalc(v, env);
  return v;
}

// ---------------------------------------------------------------- fonts and line heights

/** The environment at another conversion zoom (1 inside font-size, the element's zoom for line-height); the font zoom is kept. */
function atZoom(env: Env, zoom: number): Env {
  return zoom === env.zoom ? env : { ...env, zoom };
}

/**
 * A specified font size in CSS px at zoom 1 (StyleBuilderConverter::ConvertFontSize over FontSizeConversionData): a percentage of
 * the parent's, a math function with a percentage evaluated against the parent's, or a length computed in double and stored as
 * a float, a math function clamped to its non-negative range first.
 */
function specifiedSize(e: CalcExpr, env: Env): number {
  const fenv = atZoom(env, 1);
  if (e.kind === 'font-percent') return fontPercentSize(e.value, specifiedSize(e.parent, env));
  if (e.kind === 'font-calc') {
    const v = evaluateCalc(calcValue({ kind: 'calc', expr: e.expr, range: 'non-negative' }, fenv).expr, specifiedSize(e.parent, env), env.faults);
    return specifiedFontSize(calcEvaluateFloat(v, !env.faults.calcNoNonNegClamp));
  }
  return specifiedFontSize(clampLengthFloat(clampNonNegativeDouble(computeDouble(e, fenv))));
}

/** A font's computed size in zoomed px (FontBuilder::GetComputedSizeFromSpecifiedSize at the element's zoom). */
function computedSize(font: FontSpec, env: Env): number {
  return computedFontSize(specifiedSize(font.specifiedSize, env), font.absoluteSize, env.fontZoom, env.faults.minimumFontSizeIgnored);
}

/** The float metrics of a font at its computed size; planted fault exUntruncatedFontSize reads the untruncated size. */
function fontLengths(font: FontSpec, env: Env): FontLengths {
  const size = computedSize(font, env);
  const m = env.faults.exUntruncatedFontSize ? ahemMeasurerWith({ metricHalfUp: env.faults.metricHalfUp, untruncatedFontSize: true }) : env.measurer;
  refuseUnknownFace(m, font, env);
  return m.lengths({ family: font.family, size, letterSpacing: 0, wordSpacing: 0, smallCaps: false, variantNumeric: NORMAL_NUMERIC });
}

/** A face the measurer does not hold is refused with text-glyph, at the node whose font or length names it. */
function refuseUnknownFace(m: TextMeasurer, font: FontSpec, env: Env): void {
  if (!m.hasFace(font.family)) unsupported('text-glyph', env.node, 'css-fonts-4 §5', `${env.node} names the face ${font.family}, which the measurer does not hold`);
}

/** ex, ch or cap in zoomed px at the conversion zoom (CSSToLengthConversionData::FontSizes); no x-height is em / 2, unzoomed. */
function fontMetricPxAt(metric: 'ex' | 'ch' | 'cap', font: FontSpec, env: Env, zoom: number): number {
  const lengths = fontLengths(font, env);
  if (metric === 'ex' && !(lengths.xHeight > 0)) return floatDiv(specifiedSize(font.specifiedSize, env), 2);
  const m = metric === 'ex' ? lengths.xHeight : metric === 'ch' ? lengths.zeroWidth : lengths.capHeight;
  return unzoomMetric(m, env.fontZoom, zoom);
}

/**
 * ComputedStyle::ComputedLineHeight in zoomed px: normal is the font's rounded line spacing (planted fault lhNormalUnrounded sums
 * the float metrics); a number is a percent of LayoutUnit(computed size); a percentage, px or calculation is its stored float
 * (StyleBuilderConverter::ConvertLineHeight at the element's zoom).
 */
function computedLineHeightPx(lh: LineHeightValue, font: FontSpec, env: Env): number {
  const size = computedSize(font, env);
  switch (lh.kind) {
    case 'normal': {
      if (env.faults.lhNormalUnrounded) {
        const i = platformFontSize(size);
        const d = AHEM_FONT_DATA;
        return floatAdd(floatAdd(fontMetricPx(i, d.unitsPerEm, d.ascent), fontMetricPx(i, d.unitsPerEm, d.descent)), fontMetricPx(i, d.unitsPerEm, d.lineGap));
      }
      refuseUnknownFace(env.measurer, font, env);
      const m = env.measurer.metrics({ family: font.family, size, letterSpacing: 0, wordSpacing: 0, smallCaps: false, variantNumeric: NORMAL_NUMERIC });
      return toPx(add(add(m.ascent, m.descent), m.lineGap));
    }
    case 'number':
      return lineHeightNumberPx(size, lh.value, env.faults.lhUnsnapped);
    case 'percent':
      return lineHeightPercentPx(size, lh.value);
    case 'px':
      return cssLengthFixed(zoomCssPx(lh.value, env.fontZoom));
    case 'calc':
      return lineHeightCalcPx(lh, size, atZoom(env, env.fontZoom));
  }
}

/**
 * A calculated line height at the element's zoom: without a percentage, Length::Fixed of its double value; with one,
 * ValueForLength of its CalculationValue against LayoutUnit(computed size), which truncates to LU.
 */
function lineHeightCalcPx(lh: LineHeightCalc, computedFontSize: number, env: Env): number {
  const c: LengthCalc = { kind: 'calc', expr: lh.expr, range: 'non-negative' };
  if (!calcHasPercent(c.expr)) return cssLengthFixed(lengthDouble(c, env));
  return toFloat(resolveCalc(calcValue(c, env), fromCssPx(computedFontSize), env.faults));
}

/** A text run's line height at the zoom: normal and numbers stay, as layout resolves them (R3); the rest become zoomed px. */
function resolveLineHeightValue(v: LineHeightValue, computedFontSize: number, env: Env): LineHeightValue {
  if (v.kind === 'px') return lengthPx(v, env.fontZoom);
  if (v.kind === 'percent') return { kind: 'px', value: lineHeightPercentPx(computedFontSize, v.value) };
  if (v.kind === 'calc') return { kind: 'px', value: lineHeightCalcPx(v, computedFontSize, atZoom(env, env.fontZoom)) };
  return v;
}

// ---------------------------------------------------------------- leaves (CSSLengthResolver::ZoomedComputedPixels)

/** The zoom a calculation leaf is multiplied by; planted fault calcLeafUnzoomed leaves calculation leaves in CSS px. */
function leafZoom(env: Env): number {
  return env.faults.calcLeafUnzoomed ? 1 : env.zoom;
}

function viewportAxisBase(v: ViewportLength, env: Env): number {
  const b = v.size === 'small' ? env.small : v.size === 'dynamic' ? env.dynamic : env.large;
  if (v.axis === 'width') return b.width;
  if (v.axis === 'height') return b.height;
  if (v.axis === 'min') return floatMin(b.width, b.height);
  return floatMax(b.width, b.height);
}

/** The inset env(safe-area-inset-<side>) substitutes; planted fault safeAreaIgnored reads 0. */
function safeAreaInset(side: 'top' | 'right' | 'bottom' | 'left', env: Env): number {
  if (env.faults.safeAreaIgnored) return 0;
  if (side === 'top') return env.safeArea.top;
  if (side === 'right') return env.safeArea.right;
  if (side === 'bottom') return env.safeArea.bottom;
  return env.safeArea.left;
}

/** The px env(titlebar-area-<name>, <fallback>) substitutes: the input's area, or the fallback without one; planted fault titlebarAreaIgnored always reads the fallback. */
function titlebarAreaPx(e: TitlebarAreaLength, env: Env): number {
  const a = env.titlebarArea;
  if (a === null || env.faults.titlebarAreaIgnored) return e.fallback;
  if (e.name === 'x') return a.x;
  if (e.name === 'y') return a.y;
  if (e.name === 'width') return a.width;
  return a.height;
}

/** A length leaf in zoomed px, in double; null for a percentage or a number. em and rem read specified font sizes at zoom 1. */
function leafPx(e: CalcExpr, env: Env): number | null {
  const z = leafZoom(env);
  switch (e.kind) {
    case 'px':
      return zoomCssPx(e.value, z);
    case 'viewport':
      return viewportLeafPx(e.value, viewportAxisBase(e, env), z);
    case 'em':
      return emLeafPx(e.value, specifiedSize(e.fontSize, env), z);
    case 'rem':
      return emLeafPx(e.value, specifiedFontSize(env.rootFontSize), z);
    case 'font-metric':
      return metricLeafPx(e.value, fontMetricPxAt(e.metric, e.font, env, z));
    case 'lh':
      return metricLeafPx(e.value, unzoomMetric(computedLineHeightPx(e.lineHeight, e.font, env), env.fontZoom, z));
    case 'env':
      return zoomCssPx(e.value * safeAreaInset(e.side, env), z);
    case 'titlebar-area':
      return zoomCssPx(e.value * titlebarAreaPx(e, env), z);
    case 'font-percent':
    case 'font-calc':
      throw new Error(`a ${e.kind} node is a font size; it resolves only as a specified font size`);
    default:
      return null;
  }
}

// ---------------------------------------------------------------- the compute-time double path

function nanIn(values: readonly number[]): number | null {
  for (const v of values) if (Number.isNaN(v)) return v;
  return null;
}

/** A divisor kept as the inverse of a number (planted fault divideDirect divides by it instead). */
function invertedNumber(e: CalcExpr): number | null {
  if (e.kind === 'invert' && e.term.kind === 'number') return e.term.value;
  return null;
}

/** CSSMathExpressionNode::ComputeDouble: lengths in zoomed px, percentages and numbers as their values, operators in double. */
function computeDouble(e: CalcExpr, env: Env): number {
  switch (e.kind) {
    case 'px':
    case 'viewport':
    case 'em':
    case 'rem':
    case 'font-metric':
    case 'lh':
    case 'env':
    case 'titlebar-area':
    case 'font-percent':
    case 'font-calc':
      return leafPx(e, env) as number;
    case 'percent':
    case 'number':
      return e.value;
    case 'pixels-and-percent':
      return e.pixels;
    case 'sum': {
      let total = computeDouble(e.terms[0] as CalcExpr, env);
      for (let i = 1; i < e.terms.length; i++) total = doubleAdd(total, computeDouble(e.terms[i] as CalcExpr, env));
      return total;
    }
    case 'product': {
      let total = computeDouble(e.terms[0] as CalcExpr, env);
      for (let i = 1; i < e.terms.length; i++) {
        const t = e.terms[i] as CalcExpr;
        const divisor = invertedNumber(t);
        total = env.faults.divideDirect && divisor !== null ? doubleDiv(total, divisor) : doubleMul(total, computeDouble(t, env));
      }
      return total;
    }
    case 'invert':
      return doubleInvert(computeDouble(e.term, env));
    case 'min': {
      const values = e.terms.map((t) => computeDouble(t, env));
      const nan = nanIn(values);
      if (nan !== null) return nan;
      let m = values[0] as number;
      for (const v of values) m = doubleMinStep(m, v);
      return m;
    }
    case 'max': {
      const values = e.terms.map((t) => computeDouble(t, env));
      const nan = nanIn(values);
      if (nan !== null) return nan;
      let m = values[0] as number;
      for (const v of values) m = doubleMaxStep(m, v);
      return m;
    }
    case 'clamp': {
      const lo = computeDouble(e.min, env);
      const v = computeDouble(e.value, env);
      const hi = computeDouble(e.max, env);
      const nan = nanIn([lo, v, hi]);
      if (nan !== null) return nan;
      if (env.faults.clampMaxWins) return doubleMinStep(doubleMaxStep(lo, v), hi);
      return doubleMaxStep(lo, doubleMinStep(v, hi));
    }
  }
}

/** Whether a CSS-level calculation has a length leaf (its category is length or length-percentage). */
function hasLength(e: CalcExpr): boolean {
  switch (e.kind) {
    case 'px':
    case 'viewport':
    case 'em':
    case 'rem':
    case 'font-metric':
    case 'lh':
    case 'env':
    case 'titlebar-area':
    case 'font-percent':
    case 'font-calc':
      return true;
    case 'pixels-and-percent':
      return e.explicitPixels;
    case 'percent':
    case 'number':
      return false;
    case 'invert':
      return hasLength(e.term);
    case 'clamp':
      return hasLength(e.min) || hasLength(e.value) || hasLength(e.max);
    case 'sum':
    case 'product':
    case 'min':
    case 'max':
      for (const t of e.terms) if (hasLength(t)) return true;
      return false;
  }
}

// ---------------------------------------------------------------- ToPixelsAndPercent and ToCalculationExpression

function pp(pixels: number, percent: number, explicitPixels: boolean, explicitPercent: boolean): PixelsAndPercent {
  return { kind: 'pixels-and-percent', pixels, percent, explicitPixels, explicitPercent };
}

function ppAdd(a: PixelsAndPercent, b: PixelsAndPercent): PixelsAndPercent {
  return pp(floatAdd(a.pixels, b.pixels), floatAdd(a.percent, b.percent), a.explicitPixels || b.explicitPixels, a.explicitPercent || b.explicitPercent);
}

function ppScale(a: PixelsAndPercent, number: number): PixelsAndPercent {
  return pp(floatMul(a.pixels, number), floatMul(a.percent, number), a.explicitPixels, a.explicitPercent);
}

/** Planted fault divideDirect: pixels and percent divided by the number instead of multiplied by its float inverse. */
function ppDivide(a: PixelsAndPercent, number: number): PixelsAndPercent {
  return pp(floatDiv(a.pixels, number), floatDiv(a.percent, number), a.explicitPixels, a.explicitPercent);
}

/** A number literal of a product: a number, or the inverse of one that the parser folded to 1 / n in double. */
function numberLiteral(e: CalcExpr): number | null {
  if (e.kind === 'number') return e.value;
  const d = invertedNumber(e);
  return d === null ? null : doubleInvert(d);
}

/** CSSMathExpressionNode::ToPixelsAndPercent: sums and products by a number literal of length and percentage leaves; else null. */
function toPixelsAndPercent(e: CalcExpr, env: Env): PixelsAndPercent | null {
  switch (e.kind) {
    case 'px':
    case 'viewport':
    case 'em':
    case 'rem':
    case 'font-metric':
    case 'lh':
    case 'env':
    case 'titlebar-area':
    case 'font-percent':
    case 'font-calc':
      return pp(float32(leafPx(e, env) as number), 0, true, false);
    case 'percent':
      return pp(0, float32(e.value), false, true);
    case 'number':
      return pp(floatMul(float32(e.value), float32(env.zoom)), 0, true, false);
    case 'pixels-and-percent':
      return e;
    case 'sum': {
      let result = toPixelsAndPercent(e.terms[0] as CalcExpr, env);
      for (let i = 1; i < e.terms.length; i++) {
        if (result === null) return null;
        const other = toPixelsAndPercent(e.terms[i] as CalcExpr, env);
        if (other === null) return null;
        result = ppAdd(result, other);
      }
      return result;
    }
    case 'product': {
      if (e.terms.length !== 2) return null;
      const left = e.terms[0] as CalcExpr;
      const right = e.terms[1] as CalcExpr;
      const leftNumber = numberLiteral(left);
      const numberSide = leftNumber !== null ? left : numberLiteral(right) !== null ? right : null;
      if (numberSide === null) return null;
      const other = toPixelsAndPercent(numberSide === left ? right : left, env);
      if (other === null) return null;
      const divisor = invertedNumber(numberSide);
      if (env.faults.divideDirect && divisor !== null) return ppDivide(other, float32(divisor));
      return ppScale(other, float32(numberLiteral(numberSide) as number));
    }
    case 'invert':
    case 'min':
    case 'max':
    case 'clamp':
      return null;
  }
}

function isSimplePixels(e: CalcExpr): boolean {
  return e.kind === 'pixels-and-percent' && e.percent === 0;
}

function pixelsOf(e: CalcExpr): number {
  return e.kind === 'pixels-and-percent' ? e.pixels : 0;
}

/** CSSMathExpressionNode::ToCalculationExpression with CalculationExpressionOperationNode::CreateSimplified at every operator. */
function toCalcExpression(e: CalcExpr, env: Env): CalcExpr {
  switch (e.kind) {
    case 'number':
      return { kind: 'number', value: float32(e.value) };
    case 'px':
    case 'viewport':
    case 'em':
    case 'rem':
    case 'font-metric':
    case 'lh':
    case 'env':
    case 'titlebar-area':
    case 'font-percent':
    case 'font-calc':
    case 'percent':
    case 'pixels-and-percent':
      return toPixelsAndPercent(e, env) as PixelsAndPercent;
    case 'sum': {
      let acc = toCalcExpression(e.terms[0] as CalcExpr, env);
      for (let i = 1; i < e.terms.length; i++) {
        const next = toCalcExpression(e.terms[i] as CalcExpr, env);
        if (acc.kind === 'pixels-and-percent' && next.kind === 'pixels-and-percent') acc = ppAdd(acc, next);
        else if (acc.kind === 'sum') acc = { kind: 'sum', terms: [...acc.terms, next] };
        else acc = { kind: 'sum', terms: [acc, next] };
      }
      return acc;
    }
    case 'product': {
      const terms = e.terms.map((t) => toCalcExpression(t, env));
      if (terms.length !== 2) return { kind: 'product', terms };
      const lhs = terms[0] as CalcExpr;
      const rhs = terms[1] as CalcExpr;
      const numberNode = lhs.kind === 'number' ? lhs : rhs;
      const other = lhs.kind === 'number' ? rhs : lhs;
      if (numberNode.kind === 'number' && other.kind === 'pixels-and-percent') return ppScale(other, numberNode.value);
      const divisor = invertedNumber(rhs);
      if (divisor !== null && lhs.kind === 'pixels-and-percent') return ppDivide(lhs, float32(divisor));
      return { kind: 'product', terms };
    }
    case 'invert': {
      // Planted fault divideDirect keeps the inverse of a number, which calc.ts then divides by.
      if (env.faults.divideDirect && e.term.kind === 'number') return { kind: 'invert', term: { kind: 'number', value: e.term.value } };
      const term = toCalcExpression(e.term, env);
      if (term.kind === 'number') return { kind: 'number', value: float32(doubleInvert(term.value)) };
      return { kind: 'invert', term };
    }
    case 'min':
    case 'max': {
      const terms = e.terms.map((t) => toCalcExpression(t, env));
      let simple = true;
      for (const t of terms) if (!isSimplePixels(t)) simple = false;
      if (!simple) return e.kind === 'min' ? { kind: 'min', terms } : { kind: 'max', terms };
      let m = pixelsOf(terms[0] as CalcExpr);
      for (let i = 1; i < terms.length; i++) m = e.kind === 'min' ? floatMin(m, pixelsOf(terms[i] as CalcExpr)) : floatMax(m, pixelsOf(terms[i] as CalcExpr));
      return pp(m, 0, true, false);
    }
    case 'clamp': {
      const lo = toCalcExpression(e.min, env);
      const v = toCalcExpression(e.value, env);
      const hi = toCalcExpression(e.max, env);
      if (!isSimplePixels(lo) || !isSimplePixels(v) || !isSimplePixels(hi)) return { kind: 'clamp', min: lo, value: v, max: hi };
      const clamped = env.faults.clampMaxWins
        ? floatMin(floatMax(pixelsOf(lo), pixelsOf(v)), pixelsOf(hi))
        : floatMax(pixelsOf(lo), floatMin(pixelsOf(v), pixelsOf(hi)));
      return pp(clamped, 0, true, false);
    }
  }
}

// ---------------------------------------------------------------- one calculation

function nonNegative(c: LengthCalc, env: Env): boolean {
  return c.range === 'non-negative' && !env.faults.calcNoNonNegClamp;
}

/** The compute-time value of a calculation without a percentage, before the store (CSSMathFunctionValue::ComputeLengthPx). */
function lengthDouble(c: LengthCalc, env: Env): number {
  const d = computeDouble(c.expr, env);
  return nonNegative(c, env) ? clampNonNegativeDouble(d) : d;
}

/** A border width calculation: ComputeLength<float> (StyleBuilderConverter::ConvertBorderWidth); the compiler refuses percentages. */
function borderCalcPx(c: LengthCalc, env: Env): number {
  return clampLengthFloat(lengthDouble(c, env));
}

/**
 * CSSPrimitiveValue::ConvertToLength for a math function: a length is Length::Fixed of the double value; a percentage is
 * Length::Percent; any other is a CalculationValue (CSSMathExpressionNode::ToCalcValue), in PixelsAndPercent form when possible.
 */
export function resolveLengthCalc(c: LengthCalc, env: Env): Px | Percent | LengthCalc {
  if (!calcHasPercent(c.expr)) return { kind: 'px', value: cssLengthFixed(lengthDouble(c, env)) };
  if (!hasLength(c.expr)) return { kind: 'percent', value: clampLengthFloat(lengthDouble(c, env)) };
  return calcValue(c, env);
}

/**
 * CSSMathFunctionValue::ToCalcValue: the calculation as a CalculationValue, in PixelsAndPercent form when its sums and products
 * allow it and otherwise a CalculationExpression tree; a value that is NaN or infinite becomes that value clamped.
 */
function calcValue(c: LengthCalc, env: Env): LengthCalc {
  const direct = toPixelsAndPercent(c.expr, env);
  if (direct !== null) {
    if (Number.isNaN(floatAdd(direct.pixels, direct.percent))) return { kind: 'calc', expr: pp(0, 0, true, true), range: c.range };
    return { kind: 'calc', expr: pp(clampLengthFloat(direct.pixels), clampLengthFloat(direct.percent), direct.explicitPixels, direct.explicitPercent), range: c.range };
  }
  const expr = toCalcExpression(c.expr, env);
  // EvaluateValueIfNaNorInfinity: a tree that is infinite or NaN at a basis of 1 becomes that value clamped, as pixels and percent.
  const probe = evaluateCalc(expr, 1, env.faults);
  if (!Number.isFinite(probe)) {
    const clamped = clampLengthFloat(probe);
    return { kind: 'calc', expr: pp(clamped, clamped, true, true), range: c.range };
  }
  return { kind: 'calc', expr, range: c.range };
}

// ---------------------------------------------------------------- dependencies

/** Which environment inputs a layout input reads besides its viewport and ratio, so a host re-lays out only when one changes. */
export type EnvironmentDependencies = {
  readonly smallViewport: boolean;
  readonly largeViewport: boolean;
  readonly dynamicViewport: boolean;
  readonly safeArea: boolean;
  readonly titlebarArea: boolean;
  readonly rootFontSize: boolean;
};

/** measured: a length is measured in a font (ex, ch, cap, lh) whose size reads the viewport. */
type DependencyFlags = { small: boolean; large: boolean; dynamic: boolean; safeArea: boolean; titlebarArea: boolean; rootFontSize: boolean; measured: boolean };

function noDependencies(): DependencyFlags {
  return { small: false, large: false, dynamic: false, safeArea: false, titlebarArea: false, rootFontSize: false, measured: false };
}

/** A measured length's font size: its dependencies, and measured when it reads the viewport. */
function measuredFontDependencies(size: CalcExpr, out: DependencyFlags): void {
  const inner = noDependencies();
  calcDependencies(size, inner);
  if (inner.small) out.small = true;
  if (inner.large) out.large = true;
  if (inner.dynamic) out.dynamic = true;
  if (inner.safeArea) out.safeArea = true;
  if (inner.titlebarArea) out.titlebarArea = true;
  if (inner.rootFontSize) out.rootFontSize = true;
  if (inner.measured || inner.small || inner.large || inner.dynamic) out.measured = true;
}

function calcDependencies(e: CalcExpr, out: DependencyFlags): void {
  switch (e.kind) {
    case 'viewport':
      if (e.size === 'small') out.small = true;
      else if (e.size === 'dynamic') out.dynamic = true;
      else out.large = true;
      return;
    case 'rem':
      out.rootFontSize = true;
      return;
    case 'env':
      out.safeArea = true;
      return;
    case 'titlebar-area':
      out.titlebarArea = true;
      return;
    case 'em':
      calcDependencies(e.fontSize, out);
      return;
    case 'font-metric':
      measuredFontDependencies(e.font.specifiedSize, out);
      return;
    case 'lh':
      measuredFontDependencies(e.font.specifiedSize, out);
      if (e.lineHeight.kind === 'calc') calcDependencies(e.lineHeight.expr, out);
      return;
    case 'font-percent':
      calcDependencies(e.parent, out);
      return;
    case 'font-calc':
      calcDependencies(e.expr, out);
      calcDependencies(e.parent, out);
      return;
    case 'invert':
      calcDependencies(e.term, out);
      return;
    case 'clamp':
      calcDependencies(e.min, out);
      calcDependencies(e.value, out);
      calcDependencies(e.max, out);
      return;
    case 'sum':
    case 'product':
    case 'min':
    case 'max':
      for (const t of e.terms) calcDependencies(t, out);
      return;
    case 'px':
    case 'percent':
    case 'number':
    case 'pixels-and-percent':
      return;
  }
}

function boxDependencies(b: LayoutBox | ControlBox, out: DependencyFlags): void {
  styleDependencies(b.style, out);
  if (b.strut !== null) fontDependencies(b.strut.font, b.strut.lineHeight, out);
  if (b.kind === 'box' && b.marker !== null) fontDependencies(b.marker.font, b.marker.lineHeight, out);
  for (const c of b.children) {
    if (c.kind === 'box' || c.kind === 'control') boxDependencies(c, out);
    else if (c.kind === 'replaced') styleDependencies(c.style, out);
    else inlineDependencies(c, out);
  }
}

function inlineDependencies(c: InlineChild, out: DependencyFlags): void {
  fontDependencies(c.font, c.lineHeight, out);
  if (c.kind !== 'inline') return;
  styleDependencies(c.style, out);
  for (const k of c.children) inlineDependencies(k, out);
}

function fontDependencies(f: FontSpec, lineHeight: LineHeightValue, out: DependencyFlags): void {
  calcDependencies(f.specifiedSize, out);
  if (lineHeight.kind === 'calc') calcDependencies(lineHeight.expr, out);
}

/** The environment inputs one style's calculations read. */
function styleDependencies(s: LayoutStyle, out: DependencyFlags): void {
  if (s.top.kind === 'calc') calcDependencies(s.top.expr, out);
  if (s.right.kind === 'calc') calcDependencies(s.right.expr, out);
  if (s.bottom.kind === 'calc') calcDependencies(s.bottom.expr, out);
  if (s.left.kind === 'calc') calcDependencies(s.left.expr, out);
  if (s.width.kind === 'calc') calcDependencies(s.width.expr, out);
  if (s.height.kind === 'calc') calcDependencies(s.height.expr, out);
  if (s.minWidth.kind === 'calc') calcDependencies(s.minWidth.expr, out);
  if (s.minHeight.kind === 'calc') calcDependencies(s.minHeight.expr, out);
  if (s.maxWidth.kind === 'calc') calcDependencies(s.maxWidth.expr, out);
  if (s.maxHeight.kind === 'calc') calcDependencies(s.maxHeight.expr, out);
  if (s.marginTop.kind === 'calc') calcDependencies(s.marginTop.expr, out);
  if (s.marginRight.kind === 'calc') calcDependencies(s.marginRight.expr, out);
  if (s.marginBottom.kind === 'calc') calcDependencies(s.marginBottom.expr, out);
  if (s.marginLeft.kind === 'calc') calcDependencies(s.marginLeft.expr, out);
  if (s.paddingTop.kind === 'calc') calcDependencies(s.paddingTop.expr, out);
  if (s.paddingRight.kind === 'calc') calcDependencies(s.paddingRight.expr, out);
  if (s.paddingBottom.kind === 'calc') calcDependencies(s.paddingBottom.expr, out);
  if (s.paddingLeft.kind === 'calc') calcDependencies(s.paddingLeft.expr, out);
  if (s.borderTopWidth.kind === 'calc') calcDependencies(s.borderTopWidth.expr, out);
  if (s.borderRightWidth.kind === 'calc') calcDependencies(s.borderRightWidth.expr, out);
  if (s.borderBottomWidth.kind === 'calc') calcDependencies(s.borderBottomWidth.expr, out);
  if (s.borderLeftWidth.kind === 'calc') calcDependencies(s.borderLeftWidth.expr, out);
  if (s.flexBasis.kind === 'calc') calcDependencies(s.flexBasis.expr, out);
  if (s.rowGap.kind === 'calc') calcDependencies(s.rowGap.expr, out);
  if (s.columnGap.kind === 'calc') calcDependencies(s.columnGap.expr, out);
  if (s.verticalAlign.kind === 'calc') calcDependencies(s.verticalAlign.expr, out);
  if (s.textIndent.kind === 'calc') calcDependencies(s.textIndent.expr, out);
  if (s.grid !== null) gridDependencies(s.grid, out);
  if (s.anchor !== null) for (const o of s.anchor.options) for (const v of anchorOptionLengths(o)) if (v.kind === 'calc') calcDependencies(v.expr, out);
}

/** The environment inputs a grid container's track sizes read. */
function gridDependencies(g: GridContainerStyle, out: DependencyFlags): void {
  for (const r of g.templateColumns) tracksDependencies(r.sizes, out);
  for (const r of g.templateRows) tracksDependencies(r.sizes, out);
  tracksDependencies(g.autoColumns, out);
  tracksDependencies(g.autoRows, out);
  if (g.autoRepeatColumns !== null) tracksDependencies(g.autoRepeatColumns.sizes, out);
  if (g.autoRepeatRows !== null) tracksDependencies(g.autoRepeatRows.sizes, out);
}

function tracksDependencies(ts: readonly TrackSize[], out: DependencyFlags): void {
  for (const t of ts) {
    if (t.kind === 'breadth' && t.breadth.kind === 'calc') calcDependencies(t.breadth.expr, out);
    if (t.kind === 'minmax' && t.min.kind === 'calc') calcDependencies(t.min.expr, out);
    if (t.kind === 'minmax' && t.max.kind === 'calc') calcDependencies(t.max.expr, out);
    if (t.kind === 'fit-content' && t.limit.kind === 'calc') calcDependencies(t.limit.expr, out);
  }
}

/** The environment inputs the input's tree reads (translated, so the native hosts ask the engine rather than re-walk the tree). */
export function environmentDependencies(input: LayoutInput): EnvironmentDependencies {
  const out = noDependencies();
  boxDependencies(input.root, out);
  return { smallViewport: out.small, largeViewport: out.large, dynamicViewport: out.dynamic, safeArea: out.safeArea, titlebarArea: out.titlebarArea, rootFontSize: out.rootFontSize };
}

/**
 * Whether a font size or text spacing in the input reads the viewport, or a length anywhere is measured in a font whose size does,
 * so the fonts and text a layout measures can change with its width.
 */
export function textReadsViewport(input: LayoutInput): boolean {
  const text = noDependencies();
  textDependencies(input.root, text);
  if (text.small || text.large || text.dynamic) return true;
  const all = noDependencies();
  boxDependencies(input.root, all);
  return all.measured;
}

function textDependencies(b: LayoutBox | ControlBox, out: DependencyFlags): void {
  if (b.strut !== null) calcDependencies(b.strut.font.specifiedSize, out);
  if (b.kind === 'box' && b.marker !== null) calcDependencies(b.marker.font.specifiedSize, out);
  if (b.kind === 'control') controlTextDependencies(b.control, out);
  for (const c of b.children) {
    if (c.kind === 'box' || c.kind === 'control') textDependencies(c, out);
    else if (c.kind !== 'replaced') inlineTextDependencies(c, out);
  }
}

function controlTextDependencies(c: ControlKind, out: DependencyFlags): void {
  if (c.kind === 'text-field' || c.kind === 'text-area') calcDependencies(c.font.specifiedSize, out);
  if (c.kind !== 'select-menulist') return;
  calcDependencies(c.font.specifiedSize, out);
  for (const o of c.options) inlineTextDependencies(o, out);
}

function inlineTextDependencies(c: InlineChild, out: DependencyFlags): void {
  calcDependencies(c.font.specifiedSize, out);
  if (c.kind === 'text') {
    calcDependencies(c.letterSpacing, out);
    calcDependencies(c.wordSpacing, out);
  }
  if (c.kind !== 'inline') return;
  for (const k of c.children) inlineTextDependencies(k, out);
}
