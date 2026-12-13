// Scrollable overflow and the client sizes of scroll containers and the viewport (css-overflow-3 §2.2 and §3), with a zero
// scrollbar gutter. A port of Blink 145.0.7632.6: core/layout/scrollable_overflow_calculator.cc (whole file) and
// core/layout/scrollable_overflow_calculator.h (AddChild, AddOverflow), and the inflow bounds of core/layout/box_fragment_builder.cc
// lines 241-366. The scroll rect follows css-overflow-3 §2.2 and matches Chrome (ports.json reference:
// core/paint/paint_layer_scrollable_area.cc lines 968-982). The layout itself is unchanged: this reads the input and the layout's boxes.
import type { ControlKind, Direction, LayoutBox, LayoutInput, LayoutNode, ReplacedLeaf } from './input.ts';
import type { LU } from './units.ts';
import { add, clampNegativeToZero, fromCssPx, LU_PER_PX, max, min, snapEdge, sub, ZERO } from './units.ts';
import type { Edges } from './box.ts';
import { blockMinMaxWith, containsAbsolute, establishesFormattingContext, hasPercent, INDEFINITE, INDEFINITE_STRETCH, isScrollContainer, resolveBorder, resolveMarginWith, resolvePaddingWith, sumEdges } from './box.ts';
import type { Ctx, EngineFaults, KeptLayouts, Strut } from './block.ts';
import { directionOf, EMPTY_STRUT, keptCtx, newCtx, NO_ENGINE_FAULTS } from './block.ts';
import { NO_GRID_FAULTS } from './grid.ts';
import { plainBox } from './controls.ts';
import type { InflowBounds, LayoutRect, LayoutWithInflow } from './layout.ts';
import { absoluteRects, layoutMeasurer, layoutWithInflow, resolvedInput, resolvedInputKept } from './layout.ts';
import { UnsupportedSignal } from './unsupported.ts';
import { placeLines } from './inline.ts';
import { isAtomicInline } from './inline-box.ts';
import { isOutOfFlow, relativeOffsetWith } from './position.ts';
import { isFloat } from './float.ts';
import type { TextMeasurer } from './text.ts';

/** A grid container: display grid, or inline-grid (an atomic inline, css-grid-2 §5.1). */
function isGridContainer(b: OverflowNode): boolean {
  const d = b.style.display;
  return d === 'grid' || d === 'inline-grid';
}

/** A rectangle in LU relative to a box's border-box top-left. */
export type OverflowRect = { readonly x: LU; readonly y: LU; readonly width: LU; readonly height: LU };

/**
 * One scroll container: clientWidth and clientHeight are its padding box (the border box less its borders, with no gutter), and
 * scrollRect its scrollable overflow rect united with its client box (Blink overflow_rect_), whose size is scrollWidth and
 * scrollHeight, all in zoomed LU.
 */
export type ScrollMetrics = { readonly id: string; readonly clientWidth: LU; readonly clientHeight: LU; readonly scrollRect: OverflowRect; readonly paddingX: LU; readonly paddingY: LU };

/**
 * viewport: the initial containing block's scroll container (Blink LayoutView), id "viewport". containers: every box that is a
 * scroll container, in input preorder. refused: the layout was unsupported (detail starts with its code), or a case this port
 * does not decide.
 */
export type ScrollMetricsResult =
  | { readonly kind: 'ok'; readonly viewport: ScrollMetrics; readonly containers: readonly ScrollMetrics[] }
  | { readonly kind: 'refused'; readonly nodeId: string; readonly detail: string };

/** A case the scrollable overflow port does not decide. */
export class OverflowRefusal extends Error {
  readonly nodeId: string;
  readonly detail: string;
  constructor(nodeId: string, detail: string) {
    super(`${nodeId}: ${detail}`);
    this.nodeId = nodeId;
    this.detail = detail;
  }
}

/** Planted fault gutterReserved: a classic scrollbar's 15 CSS px, taken from the inline-end and block-end of every scroll container. */
const PLANTED_GUTTER_PX = 15;

/**
 * The scroll metrics of a layout. viewportDirection is the direction the viewport takes (Blink propagates it from body, or from
 * the root element when there is no body), which the compiler writes; it decides which side the viewport's overflow may extend.
 */
export function scrollMetrics(input: LayoutInput, measurer: TextMeasurer, viewportDirection: Direction): ScrollMetricsResult {
  return scrollMetricsWithFaults(input, measurer, viewportDirection, NO_ENGINE_FAULTS);
}

/** The nodes this port reads: indexOf refuses a form control (FORM-a), whose scrollable overflow it does not decide. */
type OverflowNode = LayoutBox | ReplacedLeaf;

/** What the port reads about one box: its node (a box or a replaced leaf), DOM parent, absolute border box and resolved edges. */
type Node = {
  readonly box: OverflowNode;
  readonly parent: LayoutBox | null;
  readonly rect: LayoutRect;
  readonly border: Edges;
  readonly padding: Edges;
  /** The inline size the box's percentage margins and padding resolve against. */
  readonly cbInline: LU;
  /** False when a percentage padding resolves against a grid area or a content box this port does not know (paddingDecided). */
  readonly paddingKnown: boolean;
};

type Index = {
  readonly ctx: Ctx;
  readonly nodes: Map<string, Node>;
  readonly order: OverflowNode[];
  /** The absolutely positioned boxes by the id of their containing block ("" for the initial containing block). */
  readonly oofByCb: Map<string, OverflowNode[]>;
  readonly flows: Map<string, Flow>;
  /** The inflow bounds of each grid scroll container, by id (layout.ts InflowBounds). */
  readonly gridInflow: Map<string, OverflowRect>;
  /**
   * The form controls of the tree (FORM-a) by id, each indexed as the plain box it lays out as. A block button's scrollable
   * overflow is that box's, as Chrome's button with visible overflow propagates its contents' (overflow-controls); a range
   * control, or a control that is a scroll container, is refused.
   */
  readonly controls: Map<string, ControlKind>;
  /** The parts inside a control that clips (a textarea's editor, a select's inner element): no range reads them, nor is theirs read. */
  readonly parts: Map<string, boolean>;
};

/** scrollMetrics with planted engine faults; only the parity harness's planted tests pass anything but NO_ENGINE_FAULTS. */
export function scrollMetricsWithFaults(given: LayoutInput, measurer: TextMeasurer, viewportDirection: Direction, faults: EngineFaults): ScrollMetricsResult {
  return scrollMetricsOfPlaced(given, measurer, viewportDirection, faults, layoutWithInflow(given, measurer, faults, NO_GRID_FAULTS));
}

/**
 * scrollMetricsWithFaults from a layout the caller already made: placed must be layoutWithInflow(given, measurer, faults,
 * NO_GRID_FAULTS), which this would otherwise make again.
 */
export function scrollMetricsOfPlaced(given: LayoutInput, measurer: TextMeasurer, viewportDirection: Direction, faults: EngineFaults, placed: LayoutWithInflow): ScrollMetricsResult {
  return metricsOfPlaced(given, measurer, viewportDirection, faults, placed, null);
}

/** scrollMetricsOfPlaced without planted faults, of a layout made with layoutWithInflowKept and the same `kept`. */
export function scrollMetricsOfPlacedKept(given: LayoutInput, measurer: TextMeasurer, viewportDirection: Direction, placed: LayoutWithInflow, kept: KeptLayouts): ScrollMetricsResult {
  return metricsOfPlaced(given, measurer, viewportDirection, NO_ENGINE_FAULTS, placed, kept);
}

function metricsOfPlaced(given: LayoutInput, measurer: TextMeasurer, viewportDirection: Direction, faults: EngineFaults, placed: LayoutWithInflow, kept: KeptLayouts | null): ScrollMetricsResult {
  const r = placed.result;
  if (r.kind !== 'ok') return { kind: 'refused', nodeId: r.unsupported.nodeId, detail: `${r.unsupported.code}: ${r.unsupported.detail}` };
  const m = layoutMeasurer(measurer, faults);
  try {
    // The input as the layout above resolved it, with the caller's measurer.
    const input = kept === null ? resolvedInput(given, measurer, faults) : resolvedInputKept(given, measurer, kept);
    const ctx: Ctx = kept === null ? newCtx(m, input.devicePixelRatio, faults, NO_GRID_FAULTS, 'width') : keptCtx(m, input.devicePixelRatio, kept);
    const ix = indexOf(ctx, input, absoluteRects(r.boxes), placed.inflow);
    controlRefusal(ix);
    const containers: ScrollMetrics[] = [];
    for (const b of ix.order) {
      if (!isScrollContainer(b.style) || ix.parts.has(b.id)) continue;
      const n = nodeOf(ix, b.id);
      const client = clientOf(ix, n);
      containers.push(metricsOf(b.id, overflowOf(ix, n), client));
    }
    return { kind: 'ok', viewport: viewportMetrics(ix, input, viewportDirection), containers };
  } catch (e) {
    if (e instanceof OverflowRefusal) return { kind: 'refused', nodeId: e.nodeId, detail: e.detail };
    if (e instanceof UnsupportedSignal) return { kind: 'refused', nodeId: e.unsupported.nodeId, detail: `${e.unsupported.code}: ${e.unsupported.detail}` };
    throw e;
  }
}

/**
 * One scroll container's scroll offset range in whole device px (OVFL-B), in CSS scroll-offset terms: 0 is the padding box's start
 * position, the start side is negative where the overflow extends past it (rtl, a reversed flex container), and the user scrolls
 * between min and max on each axis. Matches Chrome 145's scrollLeft and scrollTop clamps times the DPR (measured: ovfl-metrics).
 */
export type ScrollRange = { readonly id: string; readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number };

/** An element scroll container whose scrollable overflow this port does not decide (an OverflowRefusal inside it). */
export type ScrollRangeRefusal = { readonly id: string; readonly nodeId: string; readonly detail: string };

/**
 * ok: the range of every element scroll container whose overflow is decided, and a refusal for each other one, so a refusal stops
 * only the scroll views that need it. refused: the layout itself was unsupported (detail starts with its code).
 */
export type ScrollRangesResult =
  | { readonly kind: 'ok'; readonly ranges: readonly ScrollRange[]; readonly refused: readonly ScrollRangeRefusal[] }
  | { readonly kind: 'refused'; readonly nodeId: string; readonly detail: string };

/** The scroll offset range of every element scroll container of a layout, in input preorder, at its device scale. */
export function scrollRanges(input: LayoutInput, measurer: TextMeasurer): ScrollRangesResult {
  return scrollRangesWithFaults(input, measurer, NO_ENGINE_FAULTS);
}

/**
 * scrollRanges with planted engine faults. The contents and client sizes snap at the padding box origin (whole device px, half
 * up), and the scroll origin is the overflow before the padding box's start, floored to whole device px; so the range is
 * [-origin, contents - client - origin] on each axis (measured at DPR 1, 2, 3 and 2.625). Unlike scrollMetrics it reads no
 * viewport, and each container is decided on its own.
 */
export function scrollRangesWithFaults(given: LayoutInput, measurer: TextMeasurer, faults: EngineFaults): ScrollRangesResult {
  return scrollRangesOfPlaced(given, measurer, faults, layoutWithInflow(given, measurer, faults, NO_GRID_FAULTS));
}

/**
 * scrollRangesWithFaults from a layout the caller already made: placed must be layoutWithInflow(given, measurer, faults,
 * NO_GRID_FAULTS), which this would otherwise make again.
 */
export function scrollRangesOfPlaced(given: LayoutInput, measurer: TextMeasurer, faults: EngineFaults, placed: LayoutWithInflow): ScrollRangesResult {
  return rangesOfPlaced(given, measurer, faults, placed, null);
}

/** scrollRangesOfPlaced without planted faults, of a layout made with layoutWithInflowKept and the same `kept`. */
export function scrollRangesOfPlacedKept(given: LayoutInput, measurer: TextMeasurer, placed: LayoutWithInflow, kept: KeptLayouts): ScrollRangesResult {
  return rangesOfPlaced(given, measurer, NO_ENGINE_FAULTS, placed, kept);
}

function rangesOfPlaced(given: LayoutInput, measurer: TextMeasurer, faults: EngineFaults, placed: LayoutWithInflow, kept: KeptLayouts | null): ScrollRangesResult {
  const r = placed.result;
  if (r.kind !== 'ok') return { kind: 'refused', nodeId: r.unsupported.nodeId, detail: `${r.unsupported.code}: ${r.unsupported.detail}` };
  let ix: Index;
  try {
    // The input as the layout above resolved it, with the caller's measurer (as scrollMetricsWithFaults).
    const input = kept === null ? resolvedInput(given, measurer, faults) : resolvedInputKept(given, measurer, kept);
    const ctx: Ctx = kept === null ? newCtx(layoutMeasurer(measurer, faults), input.devicePixelRatio, faults, NO_GRID_FAULTS, 'width') : keptCtx(layoutMeasurer(measurer, faults), input.devicePixelRatio, kept);
    ix = indexOf(ctx, input, absoluteRects(r.boxes), placed.inflow);
  } catch (e) {
    if (e instanceof UnsupportedSignal) return { kind: 'refused', nodeId: e.unsupported.nodeId, detail: `${e.unsupported.code}: ${e.unsupported.detail}` };
    throw e;
  }
  const ranges: ScrollRange[] = [];
  const refused: ScrollRangeRefusal[] = [];
  for (const b of ix.order) {
    if (!isScrollContainer(b.style) || ix.parts.has(b.id)) continue;
    const one = rangeOf(ix, b);
    if (one.kind === 'ok') ranges.push(one.range);
    else refused.push(one.refusal);
  }
  return { kind: 'ok', ranges, refused };
}

type ContainerRange = { readonly kind: 'ok'; readonly range: ScrollRange } | { readonly kind: 'refused'; readonly refusal: ScrollRangeRefusal };

function rangeOf(ix: Index, b: OverflowNode): ContainerRange {
  try {
    controlRefusal(ix);
    const n = nodeOf(ix, b.id);
    const mt = metricsOf(b.id, overflowOf(ix, n), clientOf(ix, n));
    const ox = Math.floor((mt.paddingX - mt.scrollRect.x) / LU_PER_PX);
    const oy = Math.floor((mt.paddingY - mt.scrollRect.y) / LU_PER_PX);
    const w = snapEdge(mt.scrollRect.width) - snapEdge(mt.clientWidth);
    const h = snapEdge(mt.scrollRect.height) - snapEdge(mt.clientHeight);
    return { kind: 'ok', range: { id: b.id, minX: 0 - ox, maxX: w - ox, minY: 0 - oy, maxY: h - oy } };
  } catch (e) {
    if (e instanceof OverflowRefusal) return { kind: 'refused', refusal: { id: b.id, nodeId: e.nodeId, detail: e.detail } };
    throw e;
  }
}

/** Throws the refusal of a tree with a form control (indexOf), which scrollRanges files per scroll container. */
function controlRefusal(ix: Index): void {
  for (const [id, kind] of ix.controls) controlChecked(nodeOf(ix, id), kind);
}

function nodeOf(ix: Index, id: string): Node {
  const n = ix.nodes.get(id);
  if (n === undefined) throw new Error(`no laid-out box ${id}`);
  return n;
}

function indexOf(ctx: Ctx, input: LayoutInput, abs: Map<string, LayoutRect>, inflow: readonly InflowBounds[]): Index {
  const ix: Index = { ctx, nodes: new Map(), order: [], oofByCb: new Map(), flows: new Map(), gridInflow: new Map(), controls: new Map(), parts: new Map() };
  for (const f of inflow) ix.gridInflow.set(f.id, { x: f.x, y: f.y, width: f.width, height: f.height });
  const icbWidth = fromCssPx(input.viewport.width);
  const walk = (b: OverflowNode, parent: LayoutBox | null, cbInline: LU, positioned: OverflowNode | null, basisKnown: boolean, hidden: boolean): void => {
    const rect = abs.get(b.id);
    if (rect === undefined) throw new Error(`no laid-out box ${b.id}`);
    const border = resolveBorder(b.style, ctx.devicePixelRatio);
    const padding = resolvePaddingWith(b.style, cbInline, ctx.faults);
    const paddingKnown = basisKnown || !hasPercentPadding(b);
    ix.nodes.set(b.id, { box: b, parent, rect, border, padding, cbInline, paddingKnown });
    if (hidden) ix.parts.set(b.id, true);
    ix.order.push(b);
    const content = clampNegativeToZero(sub(rect.width, sumEdges(border.left, border.right, padding.left, padding.right)));
    const paddingBoxWidth = clampNegativeToZero(sub(rect.width, add(border.left, border.right)));
    const nextPositioned = containsAbsolute(b.style) ? b : positioned;
    // A replaced leaf has no children (its fallback content never renders).
    if (b.kind === 'replaced') return;
    for (const k of b.children) {
      if (k.kind === 'control') {
        // A clipping textarea's or menulist select's parts are in no box's scrollable overflow (propagated stops at it), so they are not checked.
        if (!hidden) ix.controls.set(k.id, k.control);
        const clips = k.style.overflowX === 'clip' && k.style.overflowY === 'clip';
        // Chrome clips a menulist select's contents (its control clip), so it adds its border box as a box that clips does.
        const menuList = k.control.kind === 'select-menulist';
        const plain = plainBox(k);
        const walked: LayoutBox = menuList ? { ...plain, style: { ...plain.style, overflowX: 'clip', overflowY: 'clip' } } : plain;
        walk(walked, b, content, nextPositioned, paddingKnown && !isGridContainer(b), hidden || menuList || (k.control.kind === 'text-area' && clips));
        continue;
      }
      if (k.kind !== 'box' && k.kind !== 'replaced') continue;
      if (isOutOfFlow(ctx, k) && k.style.position === 'fixed') {
        // POSX-f: a fixed box's containing block is the viewport, and it is in no box's scrollable overflow, the viewport's
        // included: scrolling never moves it (css-overflow-3 §2.2; Blink skips fixed-position descendants of the LayoutView).
        walk(k, b, icbWidth, nextPositioned, true, hidden);
      } else if (isOutOfFlow(ctx, k)) {
        // CSS2 §10.1: the containing block is the padding box of the nearest positioned ancestor, or the initial one.
        const cb = nextPositioned;
        const key = cb === null ? '' : cb.id;
        const list = ix.oofByCb.get(key);
        if (list === undefined) ix.oofByCb.set(key, [k]);
        else list.push(k);
        // css-grid-2 §9.1: a positioned grid parent resolves the child's percentages against its grid area.
        walk(k, b, cb === null ? icbWidth : cb === b ? paddingBoxWidth : paddingBoxWidthOf(ix, cb), nextPositioned, cb === null || cb.id !== b.id || !isGridContainer(b), hidden);
      } else {
        // A grid item's percentages resolve against its grid area (grid.ts layoutItem).
        walk(k, b, content, nextPositioned, paddingKnown && !isGridContainer(b), hidden);
      }
    }
  };
  walk(input.root, null, icbWidth, null, true, false);
  return ix;
}

/** A padding that may resolve against a percentage basis (a calculation is taken to, conservatively). */
function hasPercentPadding(b: OverflowNode): boolean {
  const s = b.style;
  return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].some((v) => v.kind === 'percent' || v.kind === 'calc');
}

function paddingBoxWidthOf(ix: Index, b: OverflowNode): LU {
  const n = nodeOf(ix, b.id);
  return clampNegativeToZero(sub(n.rect.width, add(n.border.left, n.border.right)));
}

/** The gutter the planted fault gutterReserved takes from a scroll container, or 0. */
function gutterOf(ix: Index, box: OverflowNode): LU {
  return ix.ctx.faults.gutterReserved && isScrollContainer(box.style) ? fromCssPx(PLANTED_GUTTER_PX) : ZERO;
}

/** Blink LayoutBox::ClientWidth and ClientHeight: the border box less borders and scrollbars, clamped at 0. */
function clientOf(ix: Index, n: Node): OverflowRect {
  const g = gutterOf(ix, n.box);
  return {
    x: n.border.left,
    y: n.border.top,
    width: clampNegativeToZero(sub(sub(n.rect.width, add(n.border.left, n.border.right)), g)),
    height: clampNegativeToZero(sub(sub(n.rect.height, add(n.border.top, n.border.bottom)), g)),
  };
}

/** css-overflow-3 §2.2: the scrollable overflow united with the client size at its offset (the scrollport is part of it); matches Chrome. */
function metricsOf(id: string, overflow: OverflowRect, client: OverflowRect): ScrollMetrics {
  const withClient = unite(overflow, { x: overflow.x, y: overflow.y, width: client.width, height: client.height });
  return { id, clientWidth: client.width, clientHeight: client.height, scrollRect: withClient, paddingX: client.x, paddingY: client.y };
}

// ---------------------------------------------------------------- rectangles (Blink PhysicalRect)

const isEmpty = (r: OverflowRect): boolean => r.width <= 0 || r.height <= 0;
const right = (r: OverflowRect): LU => add(r.x, r.width);
const bottom = (r: OverflowRect): LU => add(r.y, r.height);

function span(left: LU, top: LU, r: LU, b: LU): OverflowRect {
  return { x: left, y: top, width: sub(r, left), height: sub(b, top) };
}

/** PhysicalRect::UniteEvenIfEmpty: the bounding rect, empty rects included. */
function uniteEvenIfEmpty(a: OverflowRect, b: OverflowRect): OverflowRect {
  return span(min(a.x, b.x), min(a.y, b.y), max(right(a), right(b)), max(bottom(a), bottom(b)));
}

/** PhysicalRect::Unite: an empty rect adds nothing. */
function unite(a: OverflowRect, b: OverflowRect): OverflowRect {
  if (isEmpty(b)) return a;
  if (isEmpty(a)) return b;
  return uniteEvenIfEmpty(a, b);
}

function shifted(r: OverflowRect, dx: LU, dy: LU): OverflowRect {
  return { x: add(r.x, dx), y: add(r.y, dy), width: r.width, height: r.height };
}

// ---------------------------------------------------------------- the calculator

/** One ScrollableOverflowCalculator: the overflow so far, and what AdjustOverflowForScrollOrigin and Result read. */
type Calc = {
  overflow: OverflowRect;
  inflow: OverflowRect | null;
  readonly paddingRect: OverflowRect;
  readonly scrollContainer: boolean;
  readonly leftOverflow: boolean;
  readonly topOverflow: boolean;
};

/** Whether a box's overflow may extend past its left and its top edge. */
type OverflowSides = { readonly left: boolean; readonly top: boolean };

/**
 * LayoutBox::HasLeftOverflow and HasTopOverflow in horizontal-tb: the sides a box's overflow may extend past. A block box overflows
 * to the left in rtl and never to the top. A flex container overrides both (Blink LayoutFlexibleBox's GetOverflowConverter): its
 * overflow starts at its main-start and cross-start, so row-reverse moves the inline start, column-reverse the block start, and
 * wrap-reverse the cross start; the logical sides then map to physical ones by direction.
 */
function overflowSides(ix: Index, b: OverflowNode): OverflowSides {
  const rtl = directionOf(ix.ctx, b) === 'rtl';
  if (b.kind === 'replaced' || b.style.display !== 'flex') return { left: rtl, top: false };
  const s = b.style;
  const column = s.flexDirection === 'column' || s.flexDirection === 'column-reverse';
  const reverse = s.flexDirection === 'row-reverse' || s.flexDirection === 'column-reverse';
  const wrapReverse = s.flexWrap === 'wrap-reverse';
  // Whether the overflow extends past the inline start and the block start (by default only past the ends).
  const inlineStart = column ? wrapReverse : reverse;
  const blockStart = column ? reverse : wrapReverse;
  return { left: rtl ? !inlineStart : inlineStart, top: blockStart };
}

/** AdjustOverflowForScrollOrigin: a scroll container's overflow never extends before its scroll origin, on either axis. */
function adjustForScrollOrigin(c: Calc, r: OverflowRect): OverflowRect {
  const p = c.paddingRect;
  const left = c.leftOverflow ? min(right(p), r.x) : max(p.x, r.x);
  const rr = c.leftOverflow ? min(right(p), right(r)) : max(p.x, right(r));
  const top = c.topOverflow ? min(bottom(p), r.y) : max(p.y, r.y);
  const bb = c.topOverflow ? min(bottom(p), bottom(r)) : max(p.y, bottom(r));
  return span(left, top, rr, bb);
}

/** AddOverflow: an empty rect adds nothing. */
function addOverflow(c: Calc, r: OverflowRect): void {
  const a = c.scrollContainer ? adjustForScrollOrigin(c, r) : r;
  if (!isEmpty(a)) c.overflow = uniteEvenIfEmpty(c.overflow, a);
}

function addInflow(c: Calc, r: OverflowRect): void {
  c.inflow = c.inflow === null ? r : uniteEvenIfEmpty(c.inflow, r);
}

/** Result: a scroll container's inflow bounds grow by its end padding (planted fault overflowIgnoresPadding drops it). */
function resultOf(ix: Index, c: Calc, padding: Edges): OverflowRect {
  const inflow = c.inflow;
  if (inflow === null || !c.scrollContainer) return c.overflow;
  const keep = ix.ctx.faults.overflowIgnoresPadding;
  const r = span(
    sub(inflow.x, keep ? ZERO : padding.left),
    sub(inflow.y, keep ? ZERO : padding.top),
    add(right(inflow), keep ? ZERO : padding.right),
    add(bottom(inflow), keep ? ZERO : padding.bottom),
  );
  return uniteEvenIfEmpty(c.overflow, adjustForScrollOrigin(c, r));
}

/** The scrollable overflow of a box relative to its border box (RecalculateScrollableOverflowForFragment). */
function overflowOf(ix: Index, n: Node): OverflowRect {
  const b = n.box;
  const g = gutterOf(ix, b);
  const paddingRect: OverflowRect = {
    x: n.border.left,
    y: n.border.top,
    width: clampNegativeToZero(sub(sub(n.rect.width, add(n.border.left, n.border.right)), g)),
    height: clampNegativeToZero(sub(sub(n.rect.height, add(n.border.top, n.border.bottom)), g)),
  };
  const sc = isScrollContainer(b.style);
  const sides = overflowSides(ix, b);
  const c: Calc = { overflow: paddingRect, inflow: null, paddingRect, scrollContainer: sc, leftOverflow: sides.left, topOverflow: sides.top };
  // A replaced leaf (CSS 2.2 §10.3.2) has no children: its scrollable overflow is its own padding box.
  if (b.kind === 'replaced') return resultOf(ix, c, n.padding);
  if (!n.paddingKnown) throw new OverflowRefusal(b.id, 'a percentage padding against a grid area: its basis is not decided here');
  // Blink GridLayoutAlgorithm::LayoutInternal: a grid scroll container's inflow bounds are its tracks (css-grid-2 §5.3), set by the layout.
  const grid = isGridContainer(b);
  if (grid && sc) c.inflow = gridInflowOf(ix, b.id);
  const inline = hasInlineContent(b);
  if (inline) {
    refuseLineLevelBoxes(b);
    addLines(ix, n, b, c);
  }
  for (const k of b.children) {
    if ((k.kind !== 'box' && k.kind !== 'replaced' && k.kind !== 'control') || isOutOfFlow(ix.ctx, k)) continue;
    if (k.kind !== 'control') refuseFloat(ix, b, k);
    const kn = nodeOf(ix, k.id);
    const dx = sub(kn.rect.x, n.rect.x);
    const dy = sub(kn.rect.y, n.rect.y);
    if (k.kind === 'control') controlChecked(kn, k.control);
    addOverflow(c, shifted(propagated(ix, kn), dx, dy));
    if (inline) {
      // An atomic inline is a line item: its line box spans its margin box where the line placed it (ComputeInlinePositions), and
      // the line box, never the item, is the scroll container's inflow (ScrollableOverflowCalculator AddItemsInternal).
      const line = lineItemBounds(ix, n, kn, dx, dy, sc);
      c.overflow = uniteEvenIfEmpty(c.overflow, line);
      if (sc && !grid) addInflow(c, line);
    } else if (sc && !grid) addInflow(c, inflowBounds(ix, n, kn, dx, dy));
  }
  const oofs = ix.oofByCb.get(b.id);
  if (oofs !== undefined) {
    for (const k of oofs) {
      const kn = nodeOf(ix, k.id);
      addOverflow(c, shifted(propagated(ix, kn), sub(kn.rect.x, n.rect.x), sub(kn.rect.y, n.rect.y)));
    }
  }
  return resultOf(ix, c, n.padding);
}

function gridInflowOf(ix: Index, id: string): OverflowRect {
  const r = ix.gridInflow.get(id);
  if (r === undefined) throw new Error(`no inflow bounds for grid scroll container ${id}`);
  return r;
}

/**
 * ScrollableOverflowForPropagation: a child's border box, united with its own overflow unless it clips both axes (a scroll
 * container, or clip on both axes with its 0px clip margin at the padding box) or is layout contained; a clip axis keeps the border
 * box on that axis.
 */
/**
 * A form control the port decides: a block button, fieldset, legend or theme leaf that is no scroll container; its overflow is then its plain
 * box's (a fieldset's anonymous contents box lies inside its border box, and only a scroll container adds its padding to its contents).
 * A text field clipped on both axes (Chrome's forced overflow: clip) propagates its border box alone, and so does its clipped
 * editor; its placeholder, a block of text alone, is a plain block container, scroll container or not.
 */
function controlChecked(n: Node, kind: ControlKind): void {
  if (kind.kind === 'text-placeholder') return;
  const s = n.box.style;
  if ((kind.kind === 'text-field' || kind.kind === 'text-area' || kind.kind === 'text-editor' || kind.kind === 'select-menulist') && s.overflowX === 'clip' && s.overflowY === 'clip') return;
  if (kind.kind !== 'button-block' && kind.kind !== 'button-flex' && kind.kind !== 'fieldset' && kind.kind !== 'legend' && kind.kind !== 'theme-leaf') throw new OverflowRefusal(n.box.id, `a ${kind.kind} form control: its scrollable overflow is not decided here`);
  if (isScrollContainer(n.box.style)) throw new OverflowRefusal(n.box.id, 'a form control that is a scroll container: its scrollable overflow is not decided here');
}

function propagated(ix: Index, n: Node): OverflowRect {
  const own: OverflowRect = { x: ZERO, y: ZERO, width: n.rect.width, height: n.rect.height };
  const s = n.box.style;
  // ScrollableOverflowForPropagation: a replaced box adds its border box (its content is never scrollable overflow), and so does a
  // layout-contained box, whose contents' overflow is ink overflow only (css-contain-2 §3.2; Chrome 145: a 300x200 grandchild of a
  // contain: layout child leaves a 100x50 scroll container's scroll size at 100x50).
  if (n.box.kind === 'replaced' || isScrollContainer(s) || (s.overflowX === 'clip' && s.overflowY === 'clip') || s.containLayout) return own;
  let child = overflowOf(ix, n);
  if (s.overflowX === 'clip') child = { x: ZERO, y: child.y, width: n.rect.width, height: child.height };
  if (s.overflowY === 'clip') child = { x: child.x, y: ZERO, width: child.width, height: n.rect.height };
  return uniteEvenIfEmpty(own, child);
}

/**
 * The PlacedLine fields addLines accounts for (R16): a new line item kind is added here with a Chrome metrics case, never skipped.
 * boxes, boxRects, breaks and breakRects are empty on every line addLines sees, as refuseLineLevelBoxes refuses inline boxes and <br>s.
 */
export const PLACED_LINE_FIELDS: readonly string[] = ['top', 'height', 'baseline', 'pieces', 'boxes', 'boxRects', 'breaks', 'breakRects', 'ellipsis'];

/** Whether a box's children form an inline formatting context (placeLines): it has a text, inline box, <br> or atomic inline child. */
function hasInlineContent(box: LayoutBox): boolean {
  return box.children.some((k) => k.kind === 'text' || k.kind === 'inline' || k.kind === 'br' || ((k.kind === 'box' || k.kind === 'replaced' || k.kind === 'control') && isAtomicInline(k)));
}

/**
 * R16: a box or replaced child of an inline formatting context (INL2's atomic inlines) is a line item addLines does not place, so
 * the scrollable overflow refuses it rather than measuring it as a block child; whichever of OVFL and INL2 lands second adds it.
 */
export function refuseLineLevelBoxes(box: LayoutBox): void {
  if (!hasInlineContent(box)) return;
  for (const k of box.children) {
    // INL1a's inline box fragments and <br>s are line items addLines does not measure (ScrollableOverflowForLine adds them).
    if (k.kind === 'inline') throw new OverflowRefusal(k.id, `an inline box in the inline formatting context of ${box.id}: its scrollable overflow is not decided here (R16, INL1a)`);
    if (k.kind === 'br') throw new OverflowRefusal(k.id, `a <br> in the inline formatting context of ${box.id}: its scrollable overflow is not decided here (R16, INL1a)`);
  }
}

/** The line boxes and text fragments of an inline formatting context (AddItemsInternal); lines are inflow children. */
function addLines(ix: Index, n: Node, box: LayoutBox, c: Calc): void {
  const ox = add(n.border.left, n.padding.left);
  const oy = add(n.border.top, n.padding.top);
  const content = clampNegativeToZero(sub(n.rect.width, sumEdges(n.border.left, n.border.right, n.padding.left, n.padding.right)));
  for (const line of placeLines(ix.ctx, box, content)) {
    let first = true;
    let l = ZERO;
    let r = ZERO;
    const take = (x: LU, w: LU): void => {
      l = first ? x : min(l, x);
      r = first ? add(x, w) : max(r, add(x, w));
      first = false;
    };
    for (const p of line.pieces) take(p.x, p.width);
    const e = line.ellipsis;
    // TXT2-f: a truncated line box is as wide as its text or its ellipsis end (LineTruncator::TruncateLine); its hidden text
    // adds no overflow (ScrollableOverflowCalculator::AddItemsInternal skips IsHiddenForPaint), its truncated text and ellipsis do.
    if (e !== null) take(e.x, e.width);
    const lineRect: OverflowRect = { x: add(ox, l), y: add(oy, line.top), width: sub(r, l), height: line.height };
    if (!isEmpty(lineRect)) c.overflow = uniteEvenIfEmpty(c.overflow, lineRect);
    if (c.scrollContainer) addInflow(c, lineRect);
    let hidden = false;
    for (const p of line.pieces) {
      if (hidden) continue;
      addOverflow(c, { x: add(ox, p.x), y: add(oy, p.top), width: p.truncated ? p.truncatedWidth : p.width, height: add(p.ascent, p.descent) });
      if (e !== null && p.leaf === e.leaf) hidden = true;
    }
    if (e !== null) addOverflow(c, { x: add(ox, e.x), y: add(oy, e.top), width: e.width, height: add(e.ascent, e.descent) });
  }
}

/**
 * BoxFragmentBuilder::AddChild's inflow bounds of an in-flow child of a scroll container: its border box at its offset without the
 * relative offset, grown by its margins as Blink computes them from style (auto is 0). On each axis the margin on the side the
 * container's overflow extends past (overflowSides: the end by default) is clamped at minus the child's size and the other at 0.
 * In block flow the block-end margin is the child's end margin strut with its own block-end margin appended.
 */
function inflowBounds(ix: Index, p: Node, k: Node, dx: LU, dy: LU): OverflowRect {
  const s = k.box.style;
  const cb = contentWidthOf(p);
  const direction = directionOf(ix.ctx, p.box);
  if (s.position === 'relative' && (hasPercentInset(s.top) || hasPercentInset(s.bottom))) {
    throw new OverflowRefusal(k.box.id, 'a relative offset with a percentage top or bottom inside a scroll container: its basis is not decided here');
  }
  const rel = relativeOffsetWith(k.box, cb, INDEFINITE, direction, ix.ctx.faults);
  const x = sub(dx, rel.dx);
  const y = sub(dy, rel.dy);
  const f = ix.ctx.faults;
  const ml = resolveMarginWith(s.marginLeft, cb, f).value;
  const mr = resolveMarginWith(s.marginRight, cb, f).value;
  const mt = resolveMarginWith(s.marginTop, cb, f).value;
  const mb = resolveMarginWith(s.marginBottom, cb, f).value;
  let blockEnd = mb;
  if (p.box.style.display === 'block') {
    const flow = flowOf(ix, p);
    const end = flow.ends.get(k.box.id);
    if (end === undefined) throw new Error(`no end margin strut for ${k.box.id}`);
    const withOwn = joinMargin(end.strut, mb);
    blockEnd = end.selfCollapsing ? sub(collapsed(withOwn), collapsed(end.strut)) : collapsed(withOwn);
  }
  const w = k.rect.width;
  const h = k.rect.height;
  const sides = overflowSides(ix, p.box);
  const left = sides.left ? max(ml, sub(ZERO, w)) : clampNegativeToZero(ml);
  const rightM = sides.left ? clampNegativeToZero(mr) : max(mr, sub(ZERO, w));
  const top = sides.top ? max(mt, sub(ZERO, h)) : clampNegativeToZero(mt);
  const bottomM = sides.top ? clampNegativeToZero(blockEnd) : max(blockEnd, sub(ZERO, h));
  return span(sub(x, left), sub(y, top), add(add(x, w), rightM), add(add(y, h), bottomM));
}

/** The part of its line box an atomic inline spans: its margin box at its position before any relative offset. */
function lineItemBounds(ix: Index, p: Node, k: Node, dx: LU, dy: LU, sc: boolean): OverflowRect {
  const s = k.box.style;
  const cb = contentWidthOf(p);
  if (sc && s.position === 'relative' && (hasPercentInset(s.top) || hasPercentInset(s.bottom))) {
    throw new OverflowRefusal(k.box.id, 'a relative offset with a percentage top or bottom inside a scroll container: its basis is not decided here');
  }
  const rel = relativeOffsetWith(k.box, cb, INDEFINITE, directionOf(ix.ctx, p.box), ix.ctx.faults);
  const x = sub(dx, rel.dx);
  const y = sub(dy, rel.dy);
  const f = ix.ctx.faults;
  const ml = resolveMarginWith(s.marginLeft, cb, f).value;
  const mr = resolveMarginWith(s.marginRight, cb, f).value;
  const mt = resolveMarginWith(s.marginTop, cb, f).value;
  const mb = resolveMarginWith(s.marginBottom, cb, f).value;
  return span(sub(x, ml), sub(y, mt), add(add(x, k.rect.width), mr), add(add(y, k.rect.height), mb));
}

function hasPercentInset(v: LayoutBox['style']['top']): boolean {
  return v.kind !== 'auto' && hasPercent(v);
}

function contentWidthOf(n: Node): LU {
  return clampNegativeToZero(sub(n.rect.width, sumEdges(n.border.left, n.border.right, n.padding.left, n.padding.right)));
}

// ---------------------------------------------------------------- end margin struts (the block flow of block.ts, read back)

// CSS2 §8.3.1, as block.ts collapses margins: these read the struts back from the input and the laid-out boxes, because the
// calculator needs each child's end margin strut (Blink LayoutResult::EndMarginStrut).
function joinMargin(s: Strut, margin: LU): Strut {
  return margin < 0 ? { positive: s.positive, negative: min(s.negative, margin) } : { positive: max(s.positive, margin), negative: s.negative };
}

function joinStruts(a: Strut, b: Strut): Strut {
  return { positive: max(a.positive, b.positive), negative: min(a.negative, b.negative) };
}

function collapsed(s: Strut): LU {
  return add(s.positive, s.negative);
}

/** A child's end margin strut: for a self-collapsing child, the strut it collapses through with its block-start margin. */
type EndStrut = { readonly strut: Strut; readonly selfCollapsing: boolean };

/** One block container's flow read back: what layoutBlockFlow returns, and each in-flow child's end margin strut. */
type Flow = {
  readonly escapeTop: Strut;
  readonly endStrut: Strut;
  /** The bottom border edge of the last in-flow box with content, from the content box top, at its in-flow position. */
  readonly cursor: LU;
  readonly hasContent: boolean;
  readonly ends: Map<string, EndStrut>;
};

/** layoutContents' formattingContextRoot for a child of a block flow. */
function isFcRoot(ix: Index, b: OverflowNode): boolean {
  // A block button lays its contents out in a new formatting context (block.ts), whatever its style says.
  return b.kind === 'replaced' || ix.controls.has(b.id) || establishesFormattingContext(b.style, ix.ctx.faults);
}

function flowOf(ix: Index, n: Node): Flow {
  const known = ix.flows.get(n.box.id);
  if (known !== undefined) return known;
  const flow = readFlow(ix, n);
  ix.flows.set(n.box.id, flow);
  return flow;
}

function readFlow(ix: Index, n: Node): Flow {
  const b = n.box;
  const ends: Map<string, EndStrut> = new Map();
  const inline = b.kind !== 'replaced' && hasInlineContent(b);
  if (b.kind === 'replaced' || b.style.display !== 'block' || inline) {
    const lines = b.kind === 'replaced' || !inline ? 0 : placeLines(ix.ctx, b, contentWidthOf(n)).length;
    return { escapeTop: EMPTY_STRUT, endStrut: EMPTY_STRUT, cursor: ZERO, hasContent: lines > 0, ends };
  }
  const f = ix.ctx.faults;
  const cb = contentWidthOf(n);
  const contentTop = add(n.rect.y, add(n.border.top, n.padding.top));
  const canCollapseTop = !isRootOrFc(ix, n) && n.border.top === 0 && n.padding.top === 0;
  const direction = directionOf(ix.ctx, b);
  let strut = EMPTY_STRUT;
  let cursor = ZERO;
  let seen = false;
  let escapeTop = EMPTY_STRUT;
  for (const k of b.children) {
    if ((k.kind !== 'box' && k.kind !== 'replaced' && k.kind !== 'control') || isOutOfFlow(ix.ctx, k)) continue;
    if (k.kind !== 'control') refuseFloat(ix, b, k);
    const kn = nodeOf(ix, k.id);
    const mt = resolveMarginWith(k.style.marginTop, cb, f).value;
    const mb = resolveMarginWith(k.style.marginBottom, cb, f).value;
    const kf = readChild(ix, kn);
    const before = joinStruts(joinMargin(strut, mt), kf.escapeTop);
    if (kf.collapseThrough) {
      ends.set(k.id, { strut: before, selfCollapsing: true });
      strut = joinMargin(before, mb);
      continue;
    }
    if (!seen && canCollapseTop) escapeTop = before;
    if (k.style.position === 'relative' && (hasPercentInset(k.style.top) || hasPercentInset(k.style.bottom))) {
      throw new OverflowRefusal(k.id, 'a relative offset with a percentage top or bottom in a margin-collapsing flow: its basis is not decided here');
    }
    const rel = relativeOffsetWith(k, cb, INDEFINITE, direction, f);
    cursor = sub(add(sub(kn.rect.y, rel.dy), kn.rect.height), contentTop);
    seen = true;
    ends.set(k.id, { strut: kf.escapeBottom, selfCollapsing: false });
    strut = joinStruts(joinMargin(EMPTY_STRUT, mb), kf.escapeBottom);
  }
  if (!seen && canCollapseTop) return { escapeTop: strut, endStrut: EMPTY_STRUT, cursor: ZERO, hasContent: false, ends };
  return { escapeTop, endStrut: strut, cursor, hasContent: seen, ends };
}

/** FLT: a float in a block container: its scrollable overflow and its place outside the flow are not decided here. */
function refuseFloat(ix: Index, b: LayoutBox, k: LayoutNode): void {
  if ((b.style.display === 'block' || b.style.display === 'inline-block') && isFloat(ix.ctx, k)) throw new OverflowRefusal(k.id, `a float in ${b.id}: its scrollable overflow is not decided here (FLT)`);
}

function isRootOrFc(ix: Index, n: Node): boolean {
  return n.parent === null || n.parent.style.display === 'flex' || isFcRoot(ix, n.box) || isOutOfFlow(ix.ctx, n.box);
}

/** What layoutContents returns about margins for a block-flow child: its escaping struts and whether it collapses through. */
type ChildMargins = { readonly escapeTop: Strut; readonly escapeBottom: Strut; readonly collapseThrough: boolean };

function readChild(ix: Index, n: Node): ChildMargins {
  const b = n.box;
  const none: ChildMargins = { escapeTop: EMPTY_STRUT, escapeBottom: EMPTY_STRUT, collapseThrough: false };
  if (b.kind === 'replaced' || isFcRoot(ix, b)) return none;
  const vbp = sumEdges(n.border.top, n.border.bottom, n.padding.top, n.padding.bottom);
  const r = flowOf(ix, n);
  const height = n.rect.height;
  if (!r.hasContent && height === 0 && vbp === 0) return { escapeTop: joinStruts(r.escapeTop, r.endStrut), escapeBottom: EMPTY_STRUT, collapseThrough: true };
  const h = b.style.height;
  if ((h.kind === 'stretch' || ((h.kind === 'percent' || h.kind === 'calc') && hasPercent(h))) && n.border.bottom === 0 && n.padding.bottom === 0 && (r.endStrut.positive !== 0 || r.endStrut.negative !== 0)) {
    throw new OverflowRefusal(b.id, 'a percentage or stretch height on a box whose end margins may collapse through it: its basis is not decided here');
  }
  // A stretch min-height or max-height reads the basis a percentage one does here: indefinite.
  const minMax = blockMinMaxWith(b, INDEFINITE, vbp, ix.ctx.faults, INDEFINITE_STRETCH);
  const specNoCollapse = ix.ctx.faults.minMaxEndMarginSpec && minMax.min > vbp;
  const bottomAdjoins = n.border.bottom === 0 && n.padding.bottom === 0 && h.kind === 'auto' && !specNoCollapse;
  const escapeBottom = bottomAdjoins && (height === add(r.cursor, vbp) || ix.ctx.faults.minMaxEndMarginSpec) ? r.endStrut : EMPTY_STRUT;
  return { escapeTop: r.escapeTop, escapeBottom, collapseThrough: false };
}

// ---------------------------------------------------------------- the viewport

/**
 * The viewport (Blink LayoutView, a scroll container the size of the initial containing block, with no border or padding): the
 * root box is its in-flow child, with its margins and no end margin strut (the root is a formatting context root), and the
 * absolutely positioned boxes with no positioned ancestor are its out-of-flow children.
 */
function viewportMetrics(ix: Index, input: LayoutInput, direction: Direction): ScrollMetrics {
  const width = fromCssPx(input.viewport.width);
  const height = fromCssPx(input.viewport.height);
  const paddingRect: OverflowRect = { x: ZERO, y: ZERO, width, height };
  const c: Calc = { overflow: paddingRect, inflow: null, paddingRect, scrollContainer: true, leftOverflow: direction === 'rtl', topOverflow: false };
  const root = nodeOf(ix, input.root.id);
  addOverflow(c, shifted(propagated(ix, root), root.rect.x, root.rect.y));
  const s = root.box.style;
  const f = ix.ctx.faults;
  const ml = resolveMarginWith(s.marginLeft, width, f).value;
  const mr = resolveMarginWith(s.marginRight, width, f).value;
  const mt = resolveMarginWith(s.marginTop, width, f).value;
  const mb = resolveMarginWith(s.marginBottom, width, f).value;
  if (s.position === 'relative' && (hasPercentInset(s.top) || hasPercentInset(s.bottom))) {
    throw new OverflowRefusal(root.box.id, 'a relative offset with a percentage top or bottom on the root: its basis is not decided here');
  }
  const rel = relativeOffsetWith(root.box, width, INDEFINITE, directionOf(ix.ctx, root.box), f);
  const x = sub(root.rect.x, rel.dx);
  const y = sub(root.rect.y, rel.dy);
  const w = root.rect.width;
  const h = root.rect.height;
  const rtl = direction === 'rtl';
  const left = rtl ? max(ml, sub(ZERO, w)) : clampNegativeToZero(ml);
  const rightM = rtl ? clampNegativeToZero(mr) : max(mr, sub(ZERO, w));
  addInflow(c, span(sub(x, left), sub(y, clampNegativeToZero(mt)), add(add(x, w), rightM), add(add(y, h), max(mb, sub(ZERO, h)))));
  const oofs = ix.oofByCb.get('');
  if (oofs !== undefined) {
    for (const k of oofs) {
      const kn = nodeOf(ix, k.id);
      addOverflow(c, shifted(propagated(ix, kn), kn.rect.x, kn.rect.y));
    }
  }
  const none: Edges = { top: ZERO, right: ZERO, bottom: ZERO, left: ZERO };
  return metricsOf('viewport', resultOf(ix, c, none), paddingRect);
}
