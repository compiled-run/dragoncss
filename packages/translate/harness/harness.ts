// The differential test harness, written in the translator subset and translated with the engine. Each case is one JSON line;
// each result is one line with every double as its IEEE bit pattern, so TypeScript and native runs compare byte for byte.
import type { EngineFaults } from '../../layout/src/block.ts';
import type {
  AnchorEdge,
  AnchorOption,
  AnchorSizeRef,
  AnchorStyle,
  AreaTrack,
  PositionArea,
  AlignContent,
  AspectRatioValue,
  AlignItems,
  AlignSelf,
  BlockSizeValue,
  BorderWidthValue,
  BoxSizing,
  BoxType,
  CalcExpr,
  ContainSize,
  ControlBox,
  ControlKind,
  Direction,
  Display,
  FlexBasisValue,
  FlexDirection,
  FlexWrap,
  FontSpec,
  GapValue,
  InlineBox,
  InlineSizeValue,
  InlineChild,
  GridAutoRepeat,
  GridContainerStyle,
  GridItemStyle,
  MulticolStyle,
  TextBoxTrim,
  GridLine,
  GridLineName,
  GridSelfAlign,
  GridSpan,
  InsetValue,
  JustifyContent,
  LayoutBox,
  LayoutInput,
  LayoutStyle,
  LengthCalc,
  LineHeightCalc,
  LineBreak,
  LineHeightValue,
  LineStrut,
  ListMarker,
  MarkerKind,
  MarkerSymbol,
  MarginValue,
  NaturalSizeValue,
  ObjectFit,
  ObjectPositionValue,
  ReplacedLeaf,
  MaxBlockSizeValue,
  MaxInlineSizeValue,
  MaxSizeValue,
  MinBlockSizeValue,
  MinSizeValue,
  NoneValue,
  Float,
  Overflow,
  PaddingValue,
  Position,
  Px,
  SafeAreaSide,
  SizeValue,
  TitlebarArea,
  TitlebarAreaName,
  TextAlign,
  TextOverflow,
  TextWrapStyle,
  TextLeaf,
  VariantNumeric,
  TextWrapMode,
  WhiteSpaceCollapse,
  OverflowWrap,
  WordBreak,
  VerticalAlignKeyword,
  VerticalAlignValue,
  ViewportLength,
  ViewportSize,
  Viewport,
  TrackBreadth,
  TrackRepeater,
  TrackSize,
} from '../../layout/src/input.ts';
import type { LayoutRect } from '../../layout/src/layout.ts';
import type { StickyConstraint, TextAreaRow } from '../../layout/src/layout.ts';
import { absoluteRects, layout, layoutWithFaults, layoutWithInflow, layoutWithInflowKept, resolvedInput, resolvedInputKept, stickyShift } from '../../layout/src/layout.ts';
import type { Ctx, KeptLayouts, SharedLayouts } from '../../layout/src/block.ts';
import { keptCtx, newCtx, newKeptLayouts, NO_ENGINE_FAULTS } from '../../layout/src/block.ts';
import { NO_GRID_FAULTS } from '../../layout/src/grid.ts';
import type { Edges } from '../../layout/src/box.ts';
import { resolveBorder, resolvePadding } from '../../layout/src/box.ts';
import { checkboxMarks, controlAsBox } from '../../layout/src/controls.ts';
import { markerTextId } from '../../layout/src/marker.ts';
import type { LinePiece } from '../../layout/src/inline.ts';
import { inlineLeaves, leafFontOf, placeLines } from '../../layout/src/inline.ts';
import { clampedInput } from '../../layout/src/line-clamp.ts';
import type { ScrollRange } from '../../layout/src/overflow.ts';
import { scrollRanges, scrollRangesOfPlaced, scrollRangesOfPlacedKept } from '../../layout/src/overflow.ts';
import { deviceShapedMeasurer, measurerFor } from '../../layout/src/platform.ts';
import type { GlyphShaper, HanKerningFontData, ShapedItem, ShapeResult, ShapingFaults } from '../../layout/src/shaping.ts';
import { GLYPH_STRIDE, latinScopedMeasurer, makeItem, pieceGlyphs, shapeItem, viewSnappedWidth, wholeView } from '../../layout/src/shaping.ts';
import type { FontData, FontLengths, FontMetrics, MeasureResult, TextMeasurer } from '../../layout/src/text.ts';
import { fontMetricLengths, NORMAL_NUMERIC, smallCapsFontSize } from '../../layout/src/text.ts';
import type { TextFont } from '../../layout/src/input.ts';
import type { ScrollMetrics } from '../../layout/src/overflow.ts';
import { scrollMetricsOfPlaced, scrollMetricsOfPlacedKept, scrollMetricsWithFaults } from '../../layout/src/overflow.ts';
import type { SnappedRect } from '../../layout/src/snap.ts';
import { snapEdges, snapRect } from '../../layout/src/snap.ts';
import type { MenuListArrowPaint } from '../../layout/src/paint-menulist.ts';
import { menuListArrows } from '../../layout/src/paint-menulist.ts';
import type { SvgSegment } from '../../layout/src/svg-geometry.ts';
import type { BorderOp, DashFaults } from '../../layout/src/paint-dash.ts';
import { borderNeedsSidePainter, borderPaintOps, outlineNeedsSidePainter, outlinePaintOps, selectBestDashGap } from '../../layout/src/paint-dash.ts';
import { groupComposite, groupFill, groupFilterComposite, groupFilterMatrices, groupFilterMatrix, groupFoldAlpha, groupPack, groupTileFoldIndex, groupTileFolds, groupTileIndex, groupTileSize, groupTileSpan } from '../../layout/src/paint-group.ts';
import type { DistributedMode, FactorSum, LU } from '../../layout/src/units.ts';
import {
  cachedRangeWidth,
  calcToLu,
  clampLengthFloat,
  cssLengthFixed,
  cumulativeShareRounded,
  distributedOffset,
  divInt,
  doubleMaxStep,
  doubleMinStep,
  emLeafPx,
  floatInvert,
  fractionalFreeSpace,
  fromCssPx,
  LU_PER_PX,
  fromDouble,
  fromFloatRound,
  layoutRatio,
  fromPxCeil,
  fromPxRound,
  fontMetricPx,
  fromRaw,
  growShare,
  inlineToFloat,
  lineHeightFromNumber,
  percentOf,
  pixelsAndPercentAt,
  platformFontSize,
  roundCoreTextMetricToWholePx,
  roundFontMetricHalfUpToWholePx,
  roundFontMetricToWholePx,
  shrinkShare,
  sub,
  snapBorderWidth,
  snapEdge,
  textAdvance,
  viewportLeafPx,
  viewportUnitBase,
  zoomCssPx,
  zoomFontSize,
  zoomViewportPx,
  ZERO,
} from '../../layout/src/units.ts';
import type { AnimationEntry, AnimationState, KeyframesRule, RunningAnimation } from '../../layout/src/rt-animations.ts';
import { runAnimationScript } from '../../layout/src/rt-animations.ts';
import type { EasingSpec, RtFaults, StepPosition } from '../../layout/src/rt-easing.ts';
import { cubicBezier, easingFromSpec, froundOf, LINEAR, solveBezier } from '../../layout/src/rt-easing.ts';
import type { TransformOrigin } from '../../layout/src/paint-transform.ts';
import { mapPoint, paintTransformMatrix, resolveTransformOrigin, transformAboutPoint, transformFunctionsMatrix } from '../../layout/src/paint-transform.ts';
import type { AnimatedValue, LegacyColor, LengthValue, Matrix2D, TransformFn, TransformOp, Trig, ValueRange } from '../../layout/src/rt-interpolate.ts';
import { endpointColor, interpolateValue, serializeValue } from '../../layout/src/rt-interpolate.ts';
import type { RuleKeyframe } from '../../layout/src/rt-keyframes.ts';
import { groupFromRule, sampleKeyframeEffect } from '../../layout/src/rt-keyframes.ts';
import type { EffectTimingSpec, FillMode, PlaybackDirection, SecondsTiming } from '../../layout/src/rt-timing.ts';
import { advanceHeld, computeSecondsTiming, computeTiming, currentTimeAt, HELD_ZERO, seekPaused } from '../../layout/src/rt-timing.ts';
import type { RunningTransition, ScriptStep, TransitionListing, TransitionState } from '../../layout/src/rt-transition.ts';
import { runTransitionScript } from '../../layout/src/rt-transition.ts';
import type { HitFact, HitFaults, HitTableFaults } from '../../layout/src/rt-hit.ts';
import { hitGrid, hitRuns, hitTableOf } from '../../layout/src/rt-hit.ts';
import type { SelectFacts } from '../../layout/src/rt-select.ts';
import { selectAnswers, selectionTableOf } from '../../layout/src/rt-select.ts';
import type { AnimationTable, AnimatorFaults, AnimatorState, AnimTables, BaseTable, ClosureTable, EasingCode, EasingKind, EntryCode, KeyframeBlock, KeyframesTable, KeyframeValue, ListingCode, ListingMode, OriginTable, RenderedTable, SlotTable, TrackKind, TrackRef, ValueCode, ValueKind } from '../../layout/src/rt-animator.ts';
import { animationEvents, animatorAdvance, animatorBusy, animatorEvent, animatorFrame, animatorStart, frameColors, frameTransforms } from '../../layout/src/rt-animator.ts';
import type { ForcedKind, InteractionFaults, InteractionPointer, InteractionTables } from '../../layout/src/rt-interaction.ts';
import { activeMatches, checkInteractionTables, focusMatch, focusVisibleMatch, forcePseudo, hoverExitStarted, hoverMatches, interactionCombo, interactionFrame, interactionStart, interactionState, keyboardFocused, keyPressed, layoutChanged, mousePressed, mouseReleased, pointerExited, pointerMoved, remapPointer, touchCancelled, touchPressed, touchReleased } from '../../layout/src/rt-interaction.ts';
import type { BackgroundLayer, BackgroundPaint, BoxKeyword, CssStop, GradientImage, LayerGeometry, LengthPct, RepeatKeyword, SizeComponent, StopColor, StopFloats } from '../../layout/src/paint-gradient.ts';
import { backgroundRow, cbrtF32, compositedLayerOrigin, decodeSrgb, encodeSrgb, fma64, gradientDesc, gradientFaults, hypotF32, planBackground, sqrtF64 } from '../../layout/src/paint-gradient.ts';
import type { BandAtom, BandComparison, BandEnvironment, BandFaults, BandFeature, BandKeyword, BandOp, BandTable } from '../../layout/src/rt-band.ts';
import { androidPointerReadings, bandAtPx, mediaSize } from '../../layout/src/rt-band.ts';
import { bitsHex, fromCodePoints, hexBits, scanJson } from './host.ts';
import { symbolCoverage } from '../../layout/src/paint-marker.ts';
import type { RadiusFaults, RadiusLength } from '../../layout/src/paint-radius.ts';
import { borderDoubleRings, constrainCornerRadii, doubleStripeWidth, hasRoundedCorner, innerCornerRadii, outlineOffsetPx, outlineRings, outlineWidthPx, radiiRenderable, radiusComponent, resolveCornerRadii, roundedShape } from '../../layout/src/paint-radius.ts';
import type { BackdropFill, ShadowFaults, ShadowInput, ShadowLayer, ShadowShape, ShadowTransform } from '../../layout/src/paint-shadow.ts';
import { backdropAt, blurredCoverage, encodeOver, insetShadowLayer, insetShadowLayerOver, outerShadowLayer, outerShadowLayerMapped, outerShadowLayerOver, outerShadowLayerOverMapped, platformOver, shadowTransform, shapeCoverage, shapeType, spreadShape, textShadowLayerOver } from '../../layout/src/paint-shadow.ts';

/** A malformed case line; the native decoders reject exactly what this decoder rejects. */
export class HarnessError extends Error {
  readonly detail: string;
  constructor(detail: string) {
    super(detail);
    this.detail = detail;
  }
}

// ---------------------------------------------------------------- JSON reader

type JsonNull = { readonly kind: 'null' };
type JsonBool = { readonly kind: 'bool'; readonly flag: boolean };
type JsonNum = { readonly kind: 'num'; readonly num: number };
type JsonStr = { readonly kind: 'str'; readonly text: string };
type JsonArr = { readonly kind: 'arr'; readonly items: readonly JsonValue[] };
type JsonObj = { readonly kind: 'obj'; readonly keys: readonly string[]; readonly values: ReadonlyMap<string, JsonValue> };
type JsonValue = JsonNull | JsonBool | JsonNum | JsonStr | JsonArr | JsonObj;

/** `scanJson`'s flat reading of a JSON text and how far the reader has come in each of its lists. */
/** shared: each value an op 10 names, by the op where it starts, built once for every reading of the same ops. */
type JsonRead = { readonly ops: readonly number[]; readonly strs: readonly string[]; readonly nums: readonly number[]; op: number; str: number; num: number; readonly shared: Map<string, JsonValue> };

// ---------------------------------------------------------------- a page session: what one page's layouts keep between calls

/**
 * What a page session made since its last turn (JsonKeep): by change and source node, the JSON node made (keptJson); by JSON node,
 * its box, the ids of its objects and of its text leaves; by page and group variants, the factored tree composed; and how many
 * boxes it holds.
 */
type JsonGen = {
  readonly made: Map<string, Map<JsonValue, JsonValue>>;
  readonly boxes: Map<JsonValue, LayoutBox | ControlBox>;
  /** Each style decoded, by its JSON node: a plan shares one node among the boxes with equal styles (plan-scan.ts op 10). */
  readonly styles: Map<JsonValue, LayoutStyle>;
  readonly ids: Map<JsonValue, Map<string, boolean>>;
  readonly leaves: Map<JsonValue, Map<string, boolean>>;
  readonly grouped: Map<string, JsonValue>;
  /** Each plan assignment's parts, by its JSON node. */
  readonly assignments: Map<JsonValue, PlanAssignmentParts>;
  /** The box with an id in a row's variant tree (boxJson), by the tree and the id. */
  readonly found: Map<JsonValue, Map<string, JsonObj>>;
  /** Each plan variant tree's boxes and parents (indexBoxes), by the tree. */
  readonly indexes: Map<JsonValue, BoxIndex>;
  /** Each row's copy of a template box (rowCopy), by the box's JSON node and the row's key. */
  readonly rowCopies: Map<JsonValue, Map<string, RowCopy>>;
  boxCount: number;
};

/** A row's copy of one template box, with the texts and parts it was made from and what it added to the sink. */
type RowCopy = {
  readonly texts: Map<string, string>;
  readonly parts: PlanAssignmentParts;
  readonly copy: JsonValue;
  readonly dashed: Map<string, PlanDashed>;
  readonly scrollers: Map<string, boolean>;
  readonly used: Map<string, boolean>;
};

/** The JSON nodes and boxes a page session keeps: what it made or used since its last turn (now), and before it (last). */
type JsonKeep = { now: JsonGen; last: JsonGen };

function newJsonGen(): JsonGen {
  return { made: new Map(), boxes: new Map(), styles: new Map(), ids: new Map(), leaves: new Map(), grouped: new Map(), assignments: new Map(), found: new Map(), indexes: new Map(), rowCopies: new Map(), boxCount: 0 };
}

function newJsonKeep(): JsonKeep {
  return { now: newJsonGen(), last: newJsonGen() };
}

/**
 * The most boxes a session makes or uses between turns: once past it, what was made since becomes the last, and what was made
 * before and not used since is dropped. A page that alternates between a few trees keeps them all.
 */
const SESSION_BOXES = 4096;

/** After a layout: when more than SESSION_BOXES boxes were made or used since the last turn, turns; returns whether it turned. */
function turnJsonKeep(keep: JsonKeep): boolean {
  if (keep.now.boxCount <= SESSION_BOXES) return false;
  turnJsonNow(keep);
  return true;
}

function turnJsonNow(keep: JsonKeep): void {
  keep.last = keep.now;
  keep.now = newJsonGen();
}

/** Whether two parts of JSON nodes are the same: the same node, or equal scalars (a zero's sign counts). */
function sameJsonPart(a: JsonValue, b: JsonValue): boolean {
  if (a === b) return true;
  if (a.kind === 'str' && b.kind === 'str') return a.text === b.text;
  if (a.kind === 'num' && b.kind === 'num') return a.num === b.num && (a.num !== 0 || 1 / a.num === 1 / b.num);
  if (a.kind === 'bool' && b.kind === 'bool') return a.flag === b.flag;
  return a.kind === 'null' && b.kind === 'null';
}

/** Whether two JSON nodes hold the same keys and parts (sameJsonPart): nodes are never changed once made, so they are equal. */
function sameJsonNode(a: JsonValue, b: JsonValue): boolean {
  if (a.kind === 'obj' && b.kind === 'obj') {
    if (a.keys.length !== b.keys.length) return false;
    for (let i = 0; i < a.keys.length; i++) {
      const k = a.keys[i] as string;
      if ((b.keys[i] as string) !== k) return false;
      const x = a.values.get(k);
      const y = b.values.get(k);
      if (x === undefined || y === undefined || !sameJsonPart(x, y)) return false;
    }
    return true;
  }
  if (a.kind === 'arr' && b.kind === 'arr') {
    if (a.items.length !== b.items.length) return false;
    for (let i = 0; i < a.items.length; i++) if (!sameJsonPart(a.items[i] as JsonValue, b.items[i] as JsonValue)) return false;
    return true;
  }
  return sameJsonPart(a, b);
}

/**
 * The node `made` from `source`, or one equal to it already made: `source` itself when nothing changed, else the one made from
 * `source` by the same change since the last turn or before it. A node equal to a kept one is the kept one, so whatever is kept
 * of it (its box, its layouts) answers for it; only the nodes a change reaches are new.
 */
function keptJson(keep: JsonKeep | null, tag: string, source: JsonValue, made: JsonValue): JsonValue {
  if (keep === null) return made;
  if (sameJsonNode(source, made)) return source;
  let now = keep.now.made.get(tag);
  if (now === undefined) {
    now = new Map<JsonValue, JsonValue>();
    keep.now.made.set(tag, now);
  }
  const had = now.get(source);
  if (had !== undefined && sameJsonNode(had, made)) return had;
  const last = keep.last.made.get(tag);
  const before = last === undefined ? undefined : last.get(source);
  if (before !== undefined && sameJsonNode(before, made)) {
    now.set(source, before);
    return before;
  }
  now.set(source, made);
  return made;
}

/** The box decoded from `o` since the last turn or before it. */
function keptBox(keep: JsonKeep, o: JsonValue): LayoutBox | ControlBox | undefined {
  const now = keep.now.boxes.get(o);
  if (now !== undefined) return now;
  const before = keep.last.boxes.get(o);
  if (before !== undefined) keepBox(keep, o, before);
  return before;
}

function keepBox(keep: JsonKeep, o: JsonValue, box: LayoutBox | ControlBox): void {
  keep.now.boxes.set(o, box);
  keep.now.boxCount++;
}

/** The id of every object in `v` (leaves: of every text leaf), kept by the tree, which never changes once made. */
function keptIds(keep: JsonKeep, v: JsonValue, leaves: boolean): Map<string, boolean> {
  const now = leaves ? keep.now.leaves : keep.now.ids;
  const had = now.get(v);
  if (had !== undefined) return had;
  const before = (leaves ? keep.last.leaves : keep.last.ids).get(v);
  if (before !== undefined) {
    now.set(v, before);
    return before;
  }
  const ids = new Map<string, boolean>();
  if (v.kind === 'arr') for (const item of v.items) for (const [id, _on] of keptIds(keep, item, leaves)) ids.set(id, true);
  if (v.kind === 'obj') {
    const id = v.values.get('id');
    const kind = v.values.get('kind');
    if (id !== undefined && id.kind === 'str' && (!leaves || (kind !== undefined && kind.kind === 'str' && kind.text === 'text'))) ids.set(id.text, true);
    for (const k of v.keys) {
      const x = v.values.get(k) as JsonValue;
      if (x.kind === 'obj' || x.kind === 'arr') for (const [cid, _on] of keptIds(keep, x, leaves)) ids.set(cid, true);
    }
  }
  now.set(v, ids);
  return ids;
}

/** planAssignment, kept by the assignment's JSON node: its parts read only that node and the plan's slots and variants. */
function keptAssignment(keep: JsonKeep | null, plan: JsonObj, k: number): PlanAssignmentParts {
  if (keep === null) return planAssignment(plan, k);
  const assignments = arr(field(plan, 'assignments', '$.plan'), '$.plan.assignments');
  const a = Number.isInteger(k) && k >= 0 && k < assignments.length ? assignments[k] : undefined;
  if (a === undefined) return planAssignment(plan, k);
  const had = keep.now.assignments.get(a);
  if (had !== undefined) return had;
  const before = keep.last.assignments.get(a);
  const made = before !== undefined ? before : planAssignment(plan, k);
  keep.now.assignments.set(a, made);
  return made;
}

/** boxJson, kept by the tree, which never changes once made. */
function keptBoxJson(keep: JsonKeep | null, v: JsonValue, id: string): JsonObj | null {
  if (keep === null) return boxJson(v, id);
  let now = keep.now.found.get(v);
  if (now === undefined) {
    now = new Map<string, JsonObj>();
    keep.now.found.set(v, now);
  }
  const had = now.get(id);
  if (had !== undefined) return had;
  const last = keep.last.found.get(v);
  const before = last === undefined ? undefined : last.get(id);
  const made = before !== undefined ? before : boxJson(v, id);
  if (made !== null) now.set(id, made);
  return made;
}

/** Whether a tree holds a text leaf these texts name; without a session, true. */
function mayHoldText(keep: JsonKeep | null, v: JsonValue, texts: ReadonlyMap<string, string>): boolean {
  if (keep === null || (v.kind !== 'obj' && v.kind !== 'arr')) return true;
  const under = keptIds(keep, v, false);
  for (const [id, _text] of texts) if (under.has(id)) return true;
  return false;
}

/** Whether a tree holds the parent of one of these lists; without a session, true. */
function mayHoldList(keep: JsonKeep | null, v: JsonValue, lists: ReadonlyMap<string, RowList>): boolean {
  if (keep === null || (v.kind !== 'obj' && v.kind !== 'arr')) return true;
  const under = keptIds(keep, v, false);
  for (const [id, _list] of lists) if (under.has(id)) return true;
  return false;
}


function fail(detail: string): never {
  throw new HarnessError(detail);
}

/** The next op of a flat reading; a fault op fails with the reason `scanJson` gave. */
function readOp(r: JsonRead): number {
  const op = r.ops[r.op];
  if (op === undefined) return fail('the JSON reading ended early');
  r.op++;
  if (op === 9) return fail(readStr(r));
  return op;
}

/** The next op without taking it; -1 past the end. */
function peekOp(r: JsonRead): number {
  const op = r.ops[r.op];
  return op === undefined ? -1 : op;
}

function readStr(r: JsonRead): string {
  const s = r.strs[r.str];
  if (s === undefined) return fail('the JSON reading ended early');
  r.str++;
  return s;
}

/** An op 10's three numbers: where the value it names starts (op, string and number positions), before the op 10 itself. */
function sharedPlace(r: JsonRead, at: number): readonly number[] {
  const place: number[] = [];
  for (let i = 0; i < 3; i++) {
    const n = r.nums[r.num];
    if (n === undefined) return fail('the JSON reading ended early');
    r.num++;
    place.push(n);
  }
  if (!Number.isInteger(place[0] as number) || (place[0] as number) < 0 || (place[0] as number) >= at) fail(`the JSON reading names a shared value at op ${place[0] as number}, not before op ${at}`);
  return place;
}

/**
 * One value of a flat reading (ops 0 null, 1 true, 2 false, 3 number, 4 string, 5 array, 7 object; 6 and 8 end them; 10 a value
 * read earlier in the same ops, built once: plan-scan.ts writes each repeated value without an id once).
 */
function readValue(r: JsonRead): JsonValue {
  const at = r.op;
  const op = readOp(r);
  if (op === 10) {
    const place = sharedPlace(r, at);
    const key = `${place[0] as number}`;
    const had = r.shared.get(key);
    if (had !== undefined) return had;
    const from: JsonRead = { ops: r.ops, strs: r.strs, nums: r.nums, op: place[0] as number, str: place[1] as number, num: place[2] as number, shared: r.shared };
    const v = readValue(from);
    r.shared.set(key, v);
    return v;
  }
  if (op === 0) return { kind: 'null' };
  if (op === 1) return { kind: 'bool', flag: true };
  if (op === 2) return { kind: 'bool', flag: false };
  if (op === 3) {
    const n = r.nums[r.num];
    if (n === undefined) return fail('the JSON reading ended early');
    r.num++;
    return { kind: 'num', num: n };
  }
  if (op === 4) return { kind: 'str', text: readStr(r) };
  if (op === 5) {
    const items: JsonValue[] = [];
    while (peekOp(r) !== 6) items.push(readValue(r));
    r.op++;
    return { kind: 'arr', items };
  }
  if (op === 7) {
    const keys: string[] = [];
    const values = new Map<string, JsonValue>();
    while (peekOp(r) !== 8) {
      if (readOp(r) !== 4) fail('the JSON reading has an object key that is not a string');
      const key = readStr(r);
      const v = readValue(r);
      if (values.has(key)) fail(`duplicate key ${key}`);
      keys.push(key);
      values.set(key, v);
    }
    r.op++;
    return { kind: 'obj', keys, values };
  }
  return fail(`the JSON reading has an unknown op ${op}`);
}

/**
 * A JSON text as a value, read by the host (`scanJson`, native on the phones) and built here: the same value, and the same
 * first fault, as reading it code point by code point. A duplicate key fails once its value is read, as before.
 */
export function parseJson(text: string): JsonValue {
  const strs: string[] = [];
  const nums: number[] = [];
  const r: JsonRead = { ops: scanJson(text, strs, nums), strs, nums, op: 0, str: 0, num: 0, shared: new Map<string, JsonValue>() };
  const v = readValue(r);
  if (r.op < r.ops.length) readOp(r);
  return v;
}

// ---------------------------------------------------------------- decoders: exact keys, no defaults

function obj(v: JsonValue, keys: readonly string[], path: string): JsonObj {
  if (v.kind !== 'obj') return fail(`${path}: expected an object`);
  if (v.keys.length !== keys.length) fail(`${path}: expected keys ${keys.length}, got ${v.keys.length}`);
  for (const k of keys) if (!v.values.has(k)) fail(`${path}: missing key ${k}`);
  return v;
}

function field(o: JsonObj, k: string, path: string): JsonValue {
  const v = o.values.get(k);
  if (v === undefined) return fail(`${path}: missing key ${k}`);
  return v;
}

function num(v: JsonValue, path: string): number {
  if (v.kind !== 'num') return fail(`${path}: expected a number`);
  return v.num;
}

function str(v: JsonValue, path: string): string {
  if (v.kind !== 'str') return fail(`${path}: expected a string`);
  return v.text;
}

function bool(v: JsonValue, path: string): boolean {
  if (v.kind !== 'bool') return fail(`${path}: expected a boolean`);
  return v.flag;
}

function arr(v: JsonValue, path: string): readonly JsonValue[] {
  if (v.kind !== 'arr') return fail(`${path}: expected an array`);
  return v.items;
}

function lit(v: JsonValue, allowed: readonly string[], path: string): string {
  const s = str(v, path);
  if (!allowed.some((a) => a === s)) fail(`${path}: unexpected ${s}`);
  return s;
}

// The two readers below name the field's path only when they fail: they run for every node of every layout, and building the
// path each time was a quarter of what a new layout allocates on Android.
function kindOf(v: JsonValue, path: string): string {
  if (v.kind !== 'obj') return fail(`${path}: expected a tagged object`);
  const kind = field(v, 'kind', path);
  return kind.kind === 'str' ? kind.text : str(kind, `${path}.kind`);
}

function numField(o: JsonObj, k: string, path: string): number {
  const v = field(o, k, path);
  return v.kind === 'num' ? v.num : num(v, `${path}.${k}`);
}

function calcTerms(o: JsonObj, path: string): CalcExpr[] {
  const out: CalcExpr[] = [];
  arr(field(o, 'terms', path), `${path}.terms`).forEach((t, i) => {
    out.push(calcExpr(t, `${path}.terms[${i}]`));
  });
  if (out.length === 0) fail(`${path}.terms: expected a non-empty array`);
  return out;
}

function calcExpr(v: JsonValue, path: string): CalcExpr {
  const k = kindOf(v, path);
  if (k === 'px') return { kind: 'px', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'percent') return { kind: 'percent', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'number') return { kind: 'number', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'viewport') {
    const o = obj(v, ['kind', 'value', 'axis', 'size'], path);
    return { kind: 'viewport', value: numField(o, 'value', path), axis: viewportAxis(field(o, 'axis', path), `${path}.axis`), size: viewportSize(field(o, 'size', path), `${path}.size`) };
  }
  if (k === 'em') {
    const o = obj(v, ['kind', 'value', 'fontSize'], path);
    return { kind: 'em', value: numField(o, 'value', path), fontSize: calcExpr(field(o, 'fontSize', path), `${path}.fontSize`) };
  }
  if (k === 'rem') return { kind: 'rem', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'font-metric') {
    const o = obj(v, ['kind', 'value', 'metric', 'font'], path);
    const m = lit(field(o, 'metric', path), ['ex', 'ch', 'cap'], `${path}.metric`);
    const value = numField(o, 'value', path);
    const font = fontSpec(field(o, 'font', path), `${path}.font`);
    if (m === 'ex') return { kind: 'font-metric', value, metric: 'ex', font };
    if (m === 'ch') return { kind: 'font-metric', value, metric: 'ch', font };
    return { kind: 'font-metric', value, metric: 'cap', font };
  }
  if (k === 'lh') {
    const o = obj(v, ['kind', 'value', 'font', 'lineHeight'], path);
    return { kind: 'lh', value: numField(o, 'value', path), font: fontSpec(field(o, 'font', path), `${path}.font`), lineHeight: lineHeightValue(field(o, 'lineHeight', path), `${path}.lineHeight`) };
  }
  if (k === 'env') {
    const o = obj(v, ['kind', 'value', 'side'], path);
    return { kind: 'env', value: numField(o, 'value', path), side: safeAreaSide(field(o, 'side', path), `${path}.side`) };
  }
  if (k === 'titlebar-area') {
    const o = obj(v, ['kind', 'value', 'name', 'fallback'], path);
    return { kind: 'titlebar-area', value: numField(o, 'value', path), name: titlebarAreaName(field(o, 'name', path), `${path}.name`), fallback: numField(o, 'fallback', path) };
  }
  if (k === 'font-percent') {
    const o = obj(v, ['kind', 'value', 'parent'], path);
    return { kind: 'font-percent', value: numField(o, 'value', path), parent: calcExpr(field(o, 'parent', path), `${path}.parent`) };
  }
  if (k === 'font-calc') {
    const o = obj(v, ['kind', 'expr', 'parent'], path);
    return { kind: 'font-calc', expr: calcExpr(field(o, 'expr', path), `${path}.expr`), parent: calcExpr(field(o, 'parent', path), `${path}.parent`) };
  }
  if (k === 'sum') return { kind: 'sum', terms: calcTerms(obj(v, ['kind', 'terms'], path), path) };
  if (k === 'product') return { kind: 'product', terms: calcTerms(obj(v, ['kind', 'terms'], path), path) };
  if (k === 'min') return { kind: 'min', terms: calcTerms(obj(v, ['kind', 'terms'], path), path) };
  if (k === 'max') return { kind: 'max', terms: calcTerms(obj(v, ['kind', 'terms'], path), path) };
  if (k === 'invert') {
    const o = obj(v, ['kind', 'term'], path);
    return { kind: 'invert', term: calcExpr(field(o, 'term', path), `${path}.term`) };
  }
  if (k === 'clamp') {
    const o = obj(v, ['kind', 'min', 'value', 'max'], path);
    return { kind: 'clamp', min: calcExpr(field(o, 'min', path), `${path}.min`), value: calcExpr(field(o, 'value', path), `${path}.value`), max: calcExpr(field(o, 'max', path), `${path}.max`) };
  }
  if (k === 'pixels-and-percent') {
    const o = obj(v, ['kind', 'pixels', 'percent', 'explicitPixels', 'explicitPercent'], path);
    return {
      kind: 'pixels-and-percent',
      pixels: numField(o, 'pixels', path),
      percent: numField(o, 'percent', path),
      explicitPixels: bool(field(o, 'explicitPixels', path), `${path}.explicitPixels`),
      explicitPercent: bool(field(o, 'explicitPercent', path), `${path}.explicitPercent`),
    };
  }
  return fail(`${path}: unknown calculation kind ${k}`);
}

function viewportAxis(v: JsonValue, path: string): ViewportLength['axis'] {
  const a = lit(v, ['width', 'height', 'min', 'max'], path);
  if (a === 'width') return 'width';
  if (a === 'height') return 'height';
  if (a === 'min') return 'min';
  return 'max';
}

function viewportSize(v: JsonValue, path: string): ViewportSize {
  const a = lit(v, ['small', 'large', 'dynamic'], path);
  if (a === 'small') return 'small';
  if (a === 'large') return 'large';
  return 'dynamic';
}

function titlebarAreaName(v: JsonValue, path: string): TitlebarAreaName {
  const a = lit(v, ['x', 'y', 'width', 'height'], path);
  if (a === 'x') return 'x';
  if (a === 'y') return 'y';
  if (a === 'width') return 'width';
  return 'height';
}

/** An optional "titlebarArea" key of o: {x, y, width, height} in CSS px, or null when the key is absent or null. */
function titlebarAreaOf(o: JsonObj, path: string): TitlebarArea | null {
  const v = o.values.get('titlebarArea');
  if (v === undefined || v.kind === 'null') return null;
  const a = obj(v, ['x', 'y', 'width', 'height'], `${path}.titlebarArea`);
  return { x: numField(a, 'x', `${path}.titlebarArea`), y: numField(a, 'y', `${path}.titlebarArea`), width: numField(a, 'width', `${path}.titlebarArea`), height: numField(a, 'height', `${path}.titlebarArea`) };
}

function safeAreaSide(v: JsonValue, path: string): SafeAreaSide {
  const a = lit(v, ['top', 'right', 'bottom', 'left'], path);
  if (a === 'top') return 'top';
  if (a === 'right') return 'right';
  if (a === 'bottom') return 'bottom';
  return 'left';
}

/** A FontSpec {family, size, specifiedSize, absoluteSize}. */
function fontSpec(v: JsonValue, path: string): FontSpec {
  const o = obj(v, ['family', 'size', 'specifiedSize', 'absoluteSize'], path);
  return { family: str(field(o, 'family', path), `${path}.family`), size: numField(o, 'size', path), specifiedSize: calcExpr(field(o, 'specifiedSize', path), `${path}.specifiedSize`), absoluteSize: bool(field(o, 'absoluteSize', path), `${path}.absoluteSize`) };
}

/** A LengthCalc {kind: calc, expr, range}. */
function lengthCalc(v: JsonValue, path: string): LengthCalc {
  const o = obj(v, ['kind', 'expr', 'range'], path);
  const expr = calcExpr(field(o, 'expr', path), `${path}.expr`);
  const range = lit(field(o, 'range', path), ['all', 'non-negative'], `${path}.range`);
  return range === 'all' ? { kind: 'calc', expr, range: 'all' } : { kind: 'calc', expr, range: 'non-negative' };
}

/** A LineHeightCalc {kind: calc, expr, range: non-negative}: line-height is non-negative. */
function lineHeightCalc(v: JsonValue, path: string): LineHeightCalc {
  const o = obj(v, ['kind', 'expr', 'range'], path);
  const expr = calcExpr(field(o, 'expr', path), `${path}.expr`);
  lit(field(o, 'range', path), ['non-negative'], `${path}.range`);
  return { kind: 'calc', expr, range: 'non-negative' };
}

function sizeValue(v: JsonValue, path: string): SizeValue {
  const k = kindOf(v, path);
  if (k === 'calc') return lengthCalc(v, path);
  if (k === 'px') return { kind: 'px', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'percent') return { kind: 'percent', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'auto') {
    obj(v, ['kind'], path);
    return { kind: 'auto' };
  }
  return fail(`${path}: unknown kind ${k}`);
}

function maxSizeValue(v: JsonValue, path: string): MaxSizeValue {
  const k = kindOf(v, path);
  if (k === 'calc') return lengthCalc(v, path);
  if (k === 'px') return { kind: 'px', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'percent') return { kind: 'percent', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'none') {
    obj(v, ['kind'], path);
    return { kind: 'none' };
  }
  return fail(`${path}: unknown kind ${k}`);
}

/** contain-intrinsic-width and -height: px or none. */
function pxOrNone(v: JsonValue, path: string): Px | NoneValue {
  const k = kindOf(v, path);
  if (k === 'px') return { kind: 'px', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'none') {
    obj(v, ['kind'], path);
    return { kind: 'none' };
  }
  return fail(`${path}: unknown kind ${k}`);
}

/** height and min-height: a SizeValue, or css-sizing-4's stretch. */
function blockSizeValue(v: JsonValue, path: string): BlockSizeValue {
  if (kindOf(v, path) !== 'stretch') return sizeValue(v, path);
  obj(v, ['kind'], path);
  return { kind: 'stretch' };
}

/** max-height: a MaxSizeValue, or css-sizing-4's stretch. */
function maxBlockSizeValue(v: JsonValue, path: string): MaxBlockSizeValue {
  if (kindOf(v, path) !== 'stretch') return maxSizeValue(v, path);
  obj(v, ['kind'], path);
  return { kind: 'stretch' };
}

/** width and min-width: a SizeValue, the css-sizing-3 keywords min-content, max-content and fit-content, or css-sizing-4's stretch. */
function inlineSizeValue(v: JsonValue, path: string): InlineSizeValue {
  const k = kindOf(v, path);
  if (k !== 'min-content' && k !== 'max-content' && k !== 'fit-content' && k !== 'stretch') return sizeValue(v, path);
  obj(v, ['kind'], path);
  if (k === 'min-content') return { kind: 'min-content' };
  if (k === 'max-content') return { kind: 'max-content' };
  if (k === 'stretch') return { kind: 'stretch' };
  return { kind: 'fit-content' };
}

/** max-width: a MaxSizeValue, the css-sizing-3 keywords min-content, max-content and fit-content, or css-sizing-4's stretch. */
function maxInlineSizeValue(v: JsonValue, path: string): MaxInlineSizeValue {
  const k = kindOf(v, path);
  if (k !== 'min-content' && k !== 'max-content' && k !== 'fit-content' && k !== 'stretch') return maxSizeValue(v, path);
  obj(v, ['kind'], path);
  if (k === 'min-content') return { kind: 'min-content' };
  if (k === 'max-content') return { kind: 'max-content' };
  if (k === 'stretch') return { kind: 'stretch' };
  return { kind: 'fit-content' };
}

function paddingValue(v: JsonValue, path: string): PaddingValue {
  const k = kindOf(v, path);
  if (k === 'calc') return lengthCalc(v, path);
  if (k === 'px') return { kind: 'px', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'percent') return { kind: 'percent', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  return fail(`${path}: unknown kind ${k}`);
}

function borderValue(v: JsonValue, path: string): BorderWidthValue {
  const k = kindOf(v, path);
  if (k === 'calc') return lengthCalc(v, path);
  if (k === 'px') return { kind: 'px', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'device-px') return { kind: 'device-px', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  return fail(`${path}: unknown kind ${k}`);
}

function gapValue(v: JsonValue, path: string): GapValue {
  const k = kindOf(v, path);
  if (k === 'calc') return lengthCalc(v, path);
  if (k === 'px') return { kind: 'px', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'percent') return { kind: 'percent', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'normal') {
    obj(v, ['kind'], path);
    return { kind: 'normal' };
  }
  return fail(`${path}: unknown kind ${k}`);
}

function flexBasisValue(v: JsonValue, path: string): FlexBasisValue {
  const k = kindOf(v, path);
  if (k === 'calc') return lengthCalc(v, path);
  if (k === 'px') return { kind: 'px', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'percent') return { kind: 'percent', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'auto') {
    obj(v, ['kind'], path);
    return { kind: 'auto' };
  }
  if (k === 'content') {
    obj(v, ['kind'], path);
    return { kind: 'content' };
  }
  return fail(`${path}: unknown kind ${k}`);
}

function lineHeightValue(v: JsonValue, path: string): LineHeightValue {
  const k = kindOf(v, path);
  if (k === 'calc') return lineHeightCalc(v, path);
  if (k === 'percent') return { kind: 'percent', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'px') return { kind: 'px', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'number') return { kind: 'number', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'normal') {
    obj(v, ['kind'], path);
    return { kind: 'normal' };
  }
  return fail(`${path}: unknown kind ${k}`);
}

function aspectRatioValue(v: JsonValue, path: string): AspectRatioValue {
  const k = kindOf(v, path);
  if (k === 'auto') {
    obj(v, ['kind'], path);
    return { kind: 'auto' };
  }
  if (k === 'ratio' || k === 'auto-ratio') {
    const o = obj(v, ['kind', 'width', 'height'], path);
    const width = numField(o, 'width', path);
    const height = numField(o, 'height', path);
    return k === 'ratio' ? { kind: 'ratio', width, height } : { kind: 'auto-ratio', width, height };
  }
  return fail(`${path}: unknown kind ${k}`);
}

function textWrapStyleValue(v: JsonValue, path: string): TextWrapStyle {
  const k = kindOf(v, path);
  if (k === 'auto') {
    obj(v, ['kind'], path);
    return { kind: 'auto' };
  }
  if (k === 'balance' || k === 'pretty') {
    const o = obj(v, ['kind', 'zoom'], path);
    const zoom = numField(o, 'zoom', path);
    return k === 'balance' ? { kind: 'balance', zoom } : { kind: 'pretty', zoom };
  }
  return fail(`${path}: unknown kind ${k}`);
}

const STYLE_KEYS: readonly string[] = [
  'display', 'position', 'float', 'top', 'right', 'bottom', 'left', 'overflowX', 'overflowY', 'direction', 'boxSizing', 'width', 'height',
  'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'paddingTop',
  'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'flexDirection', 'flexWrap', 'flexGrow', 'flexShrink', 'flexBasis', 'order', 'justifyContent', 'alignItems', 'alignSelf',
  'alignContent', 'rowGap', 'columnGap', 'textAlign', 'aspectRatio', 'verticalAlign', 'textOverflow', 'textIndent', 'lineClamp', 'containLayout', 'containPaint',
  'containSize', 'containIntrinsicWidth', 'containIntrinsicHeight', 'textWrapStyle', 'multicol', 'textBoxTrim', 'grid', 'gridItem', 'anchor', 'zoom',
];

function verticalAlignValue(v: JsonValue, path: string): VerticalAlignValue {
  const k = kindOf(v, path);
  if (k === 'calc') return lengthCalc(v, path);
  if (k === 'px') return { kind: 'px', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'percent') return { kind: 'percent', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'keyword') {
    const o = obj(v, ['kind', 'value'], path);
    return { kind: 'keyword', value: lit(field(o, 'value', path), ['baseline', 'sub', 'super', 'text-top', 'text-bottom', 'middle', 'top', 'bottom'], `${path}.value`) as VerticalAlignKeyword };
  }
  return fail(`${path}: unknown kind ${k}`);
}

const GRID_SELF_ALIGN: readonly string[] = ['normal', 'stretch', 'start', 'end', 'center', 'self-start', 'self-end', 'flex-start', 'flex-end', 'left', 'right', 'baseline', 'last baseline'];

function trackBreadth(v: JsonValue, path: string): TrackBreadth {
  const k = kindOf(v, path);
  if (k === 'px') return { kind: 'px', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'percent') return { kind: 'percent', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'fr') return { kind: 'fr', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'calc') return lengthCalc(v, path);
  obj(v, ['kind'], path);
  if (k === 'auto') return { kind: 'auto' };
  if (k === 'min-content') return { kind: 'min-content' };
  if (k === 'max-content') return { kind: 'max-content' };
  return fail(`${path}: unknown kind ${k}`);
}

function trackSize(v: JsonValue, path: string): TrackSize {
  const k = kindOf(v, path);
  if (k === 'breadth') return { kind: 'breadth', breadth: trackBreadth(field(obj(v, ['kind', 'breadth'], path), 'breadth', path), `${path}.breadth`) };
  if (k === 'minmax') {
    const o = obj(v, ['kind', 'min', 'max'], path);
    return { kind: 'minmax', min: trackBreadth(field(o, 'min', path), `${path}.min`), max: trackBreadth(field(o, 'max', path), `${path}.max`) };
  }
  if (k === 'fit-content') {
    const limit = field(obj(v, ['kind', 'limit'], path), 'limit', path);
    const lk = kindOf(limit, `${path}.limit`);
    if (lk === 'calc') return { kind: 'fit-content', limit: lengthCalc(limit, `${path}.limit`) };
    const value = numField(obj(limit, ['kind', 'value'], `${path}.limit`), 'value', `${path}.limit`);
    if (lk === 'px') return { kind: 'fit-content', limit: { kind: 'px', value } };
    if (lk === 'percent') return { kind: 'fit-content', limit: { kind: 'percent', value } };
    return fail(`${path}.limit: unknown kind ${lk}`);
  }
  return fail(`${path}: unknown kind ${k}`);
}

function trackSizes(v: JsonValue, path: string): TrackSize[] {
  return arr(v, path).map((t, i) => trackSize(t, `${path}[${i}]`));
}

function repeaters(v: JsonValue, path: string): TrackRepeater[] {
  return arr(v, path).map((r, i): TrackRepeater => {
    const at = `${path}[${i}]`;
    const o = obj(r, ['count', 'sizes'], at);
    return { count: numField(o, 'count', at), sizes: trackSizes(field(o, 'sizes', at), `${at}.sizes`) };
  });
}

function gridLine(v: JsonValue, path: string): GridLine {
  const k = kindOf(v, path);
  if (k === 'auto') {
    obj(v, ['kind'], path);
    return { kind: 'auto' };
  }
  if (k === 'line') return { kind: 'line', n: numField(obj(v, ['kind', 'n'], path), 'n', path) };
  if (k === 'span') return { kind: 'span', n: numField(obj(v, ['kind', 'n'], path), 'n', path) };
  if (k === 'named-line') {
    const o = obj(v, ['kind', 'n', 'name'], path);
    return { kind: 'named-line', n: numField(o, 'n', path), name: numField(o, 'name', path) };
  }
  if (k === 'named-span') {
    const o = obj(v, ['kind', 'n', 'name'], path);
    return { kind: 'named-span', n: numField(o, 'n', path), name: numField(o, 'name', path) };
  }
  if (k === 'area') {
    const o = obj(v, ['kind', 'implicitName', 'name'], path);
    return { kind: 'area', implicitName: numField(o, 'implicitName', path), name: numField(o, 'name', path) };
  }
  return fail(`${path}: unknown kind ${k}`);
}

function gridSpan(v: JsonValue, path: string): GridSpan {
  const k = kindOf(v, path);
  if (k === 'definite') {
    const o = obj(v, ['kind', 'start', 'end'], path);
    return { kind: 'definite', start: numField(o, 'start', path), end: numField(o, 'end', path) };
  }
  if (k === 'auto') return { kind: 'auto', span: numField(obj(v, ['kind', 'span'], path), 'span', path) };
  if (k === 'lines') {
    const o = obj(v, ['kind', 'start', 'end'], path);
    return { kind: 'lines', start: gridLine(field(o, 'start', path), `${path}.start`), end: gridLine(field(o, 'end', path), `${path}.end`) };
  }
  if (k === 'start-line') return { kind: 'start-line', line: numField(obj(v, ['kind', 'line'], path), 'line', path) };
  if (k === 'end-line') return { kind: 'end-line', line: numField(obj(v, ['kind', 'line'], path), 'line', path) };
  return fail(`${path}: unknown kind ${k}`);
}

function lineList(v: JsonValue, path: string): number[] {
  return arr(v, path).map((x, i) => num(x, `${path}[${i}]`));
}

function gridAutoRepeat(v: JsonValue, path: string): GridAutoRepeat | null {
  if (v.kind === 'null') return null;
  const o = obj(v, ['type', 'index', 'sizes', 'lineNames'], path);
  const names = arr(field(o, 'lineNames', path), `${path}.lineNames`).map((n, i): GridLineName => {
    const at = `${path}.lineNames[${i}]`;
    const l = obj(n, ['explicit', 'repeat', 'implicit'], at);
    return { explicit: lineList(field(l, 'explicit', at), `${at}.explicit`), repeat: lineList(field(l, 'repeat', at), `${at}.repeat`), implicit: lineList(field(l, 'implicit', at), `${at}.implicit`) };
  });
  return {
    type: lit(field(o, 'type', path), ['auto-fill', 'auto-fit'], `${path}.type`) === 'auto-fit' ? 'auto-fit' : 'auto-fill',
    index: numField(o, 'index', path),
    sizes: trackSizes(field(o, 'sizes', path), `${path}.sizes`),
    lineNames: names,
  };
}

function decodeGrid(v: JsonValue, path: string): GridContainerStyle | null {
  if (v.kind === 'null') return null;
  const o = obj(v, ['templateColumns', 'templateRows', 'autoColumns', 'autoRows', 'explicitColumnCount', 'explicitRowCount', 'autoRepeatColumns', 'autoRepeatRows', 'autoFlow', 'dense', 'justifyItems'], path);
  const f = (k: string): JsonValue => field(o, k, path);
  return {
    templateColumns: repeaters(f('templateColumns'), `${path}.templateColumns`),
    templateRows: repeaters(f('templateRows'), `${path}.templateRows`),
    autoColumns: trackSizes(f('autoColumns'), `${path}.autoColumns`),
    autoRows: trackSizes(f('autoRows'), `${path}.autoRows`),
    explicitColumnCount: num(f('explicitColumnCount'), `${path}.explicitColumnCount`),
    explicitRowCount: num(f('explicitRowCount'), `${path}.explicitRowCount`),
    autoRepeatColumns: gridAutoRepeat(f('autoRepeatColumns'), `${path}.autoRepeatColumns`),
    autoRepeatRows: gridAutoRepeat(f('autoRepeatRows'), `${path}.autoRepeatRows`),
    autoFlow: lit(f('autoFlow'), ['row', 'column'], `${path}.autoFlow`) === 'column' ? 'column' : 'row',
    dense: bool(f('dense'), `${path}.dense`),
    justifyItems: lit(f('justifyItems'), GRID_SELF_ALIGN, `${path}.justifyItems`) as GridSelfAlign,
  };
}

function decodeMulticol(v: JsonValue, path: string): MulticolStyle | null {
  if (v.kind === 'null') return null;
  const o = obj(v, ['count', 'width'], path);
  const count = numField(o, 'count', path);
  if (!Number.isInteger(count) || count < 0) return fail(`${path}.count: expected a column count of at least 0, got ${count}`);
  const w = field(o, 'width', path);
  const k = kindOf(w, `${path}.width`);
  if (k === 'auto') {
    obj(w, ['kind'], `${path}.width`);
    if (count === 0) return fail(`${path}: column-count and column-width are both auto`);
    return { count, width: { kind: 'auto' } };
  }
  if (k !== 'px') return fail(`${path}.width: unknown kind ${k}`);
  return { count, width: { kind: 'px', value: numField(obj(w, ['kind', 'value'], `${path}.width`), 'value', `${path}.width`) } };
}

function decodeTextBoxTrim(v: JsonValue, path: string): TextBoxTrim | null {
  if (v.kind === 'null') return null;
  const o = obj(v, ['start', 'end', 'alphabetic'], path);
  const start = bool(field(o, 'start', path), `${path}.start`);
  const end = bool(field(o, 'end', path), `${path}.end`);
  if (!start && !end) return fail(`${path}: text-box-trim trims the start, the end or both; none is null`);
  return { start, end, alphabetic: bool(field(o, 'alphabetic', path), `${path}.alphabetic`) };
}

function decodeGridItem(v: JsonValue, path: string): GridItemStyle | null {
  if (v.kind === 'null') return null;
  const o = obj(v, ['column', 'row', 'justifySelf'], path);
  const self = str(field(o, 'justifySelf', path), `${path}.justifySelf`);
  return {
    column: gridSpan(field(o, 'column', path), `${path}.column`),
    row: gridSpan(field(o, 'row', path), `${path}.row`),
    justifySelf: self === 'auto' ? 'auto' : (lit(field(o, 'justifySelf', path), GRID_SELF_ALIGN, `${path}.justifySelf`) as GridSelfAlign),
  };
}

const AREA_TRACKS: readonly string[] = ['start', 'center', 'end'];
const ANCHOR_OPTION_KEYS: readonly string[] = [
  'area', 'top', 'right', 'bottom', 'left', 'topAnchor', 'rightAnchor', 'bottomAnchor', 'leftAnchor', 'marginTop', 'marginRight', 'marginBottom',
  'marginLeft', 'width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'widthAnchor', 'heightAnchor', 'minWidthAnchor',
  'minHeightAnchor', 'maxWidthAnchor', 'maxHeightAnchor', 'justifySelf', 'alignSelf',
];

function decodeArea(v: JsonValue, path: string): PositionArea | null {
  if (v.kind === 'null') return null;
  const o = obj(v, ['rowStart', 'rowEnd', 'columnStart', 'columnEnd'], path);
  const t = (k: string): AreaTrack => lit(field(o, k, path), AREA_TRACKS, `${path}.${k}`) as AreaTrack;
  return { rowStart: t('rowStart'), rowEnd: t('rowEnd'), columnStart: t('columnStart'), columnEnd: t('columnEnd') };
}

function decodeAnchorEdge(v: JsonValue, path: string): AnchorEdge | null {
  if (v.kind === 'null') return null;
  const o = obj(v, ['anchor', 'fraction'], path);
  return { anchor: str(field(o, 'anchor', path), `${path}.anchor`), fraction: numField(o, 'fraction', path) };
}

function decodeAnchorSize(v: JsonValue, path: string): AnchorSizeRef | null {
  if (v.kind === 'null') return null;
  const o = obj(v, ['anchor', 'axis'], path);
  const axis = lit(field(o, 'axis', path), ['width', 'height'], `${path}.axis`) === 'width' ? 'width' : 'height';
  return { anchor: str(field(o, 'anchor', path), `${path}.anchor`), axis };
}

function decodeAnchorOption(v: JsonValue, path: string): AnchorOption {
  const o = obj(v, ANCHOR_OPTION_KEYS, path);
  const f = (k: string): JsonValue => field(o, k, path);
  const p = (k: string): string => `${path}.${k}`;
  const self = (k: string): 'normal' | 'anchor-center' => (lit(f(k), ['normal', 'anchor-center'], p(k)) === 'anchor-center' ? 'anchor-center' : 'normal');
  return {
    area: decodeArea(f('area'), p('area')),
    top: sizeValue(f('top'), p('top')) as InsetValue,
    right: sizeValue(f('right'), p('right')) as InsetValue,
    bottom: sizeValue(f('bottom'), p('bottom')) as InsetValue,
    left: sizeValue(f('left'), p('left')) as InsetValue,
    topAnchor: decodeAnchorEdge(f('topAnchor'), p('topAnchor')),
    rightAnchor: decodeAnchorEdge(f('rightAnchor'), p('rightAnchor')),
    bottomAnchor: decodeAnchorEdge(f('bottomAnchor'), p('bottomAnchor')),
    leftAnchor: decodeAnchorEdge(f('leftAnchor'), p('leftAnchor')),
    marginTop: sizeValue(f('marginTop'), p('marginTop')) as MarginValue,
    marginRight: sizeValue(f('marginRight'), p('marginRight')) as MarginValue,
    marginBottom: sizeValue(f('marginBottom'), p('marginBottom')) as MarginValue,
    marginLeft: sizeValue(f('marginLeft'), p('marginLeft')) as MarginValue,
    width: inlineSizeValue(f('width'), p('width')),
    height: blockSizeValue(f('height'), p('height')),
    minWidth: inlineSizeValue(f('minWidth'), p('minWidth')),
    minHeight: blockSizeValue(f('minHeight'), p('minHeight')) as MinBlockSizeValue,
    maxWidth: maxInlineSizeValue(f('maxWidth'), p('maxWidth')),
    maxHeight: maxBlockSizeValue(f('maxHeight'), p('maxHeight')),
    widthAnchor: decodeAnchorSize(f('widthAnchor'), p('widthAnchor')),
    heightAnchor: decodeAnchorSize(f('heightAnchor'), p('heightAnchor')),
    minWidthAnchor: decodeAnchorSize(f('minWidthAnchor'), p('minWidthAnchor')),
    minHeightAnchor: decodeAnchorSize(f('minHeightAnchor'), p('minHeightAnchor')),
    maxWidthAnchor: decodeAnchorSize(f('maxWidthAnchor'), p('maxWidthAnchor')),
    maxHeightAnchor: decodeAnchorSize(f('maxHeightAnchor'), p('maxHeightAnchor')),
    justifySelf: self('justifySelf'),
    alignSelf: self('alignSelf'),
  };
}

function decodeAnchor(v: JsonValue, path: string): AnchorStyle | null {
  if (v.kind === 'null') return null;
  const o = obj(v, ['anchor', 'options', 'order'], path);
  const a = field(o, 'anchor', path);
  const options = arr(field(o, 'options', path), `${path}.options`).map((x, i) => decodeAnchorOption(x, `${path}.options[${i}]`));
  if (options.length === 0) return fail(`${path}.options: an anchored box has at least its base option`);
  const order = lit(field(o, 'order', path), ['normal', 'most-width', 'most-height'], `${path}.order`);
  return { anchor: a.kind === 'null' ? null : str(a, `${path}.anchor`), options, order: order === 'most-width' ? 'most-width' : order === 'most-height' ? 'most-height' : 'normal' };
}

const ALIGN_ITEMS: readonly string[] = ['normal', 'stretch', 'flex-start', 'flex-end', 'center', 'baseline', 'last baseline', 'start', 'end', 'self-start', 'self-end'];

function decodeStyle(v: JsonValue, path: string): LayoutStyle {
  const o = obj(v, STYLE_KEYS, path);
  const f = (k: string): JsonValue => field(o, k, path);
  const p = (k: string): string => `${path}.${k}`;
  return {
    display: lit(f('display'), ['block', 'flex', 'grid', 'inline', 'inline-block', 'inline-flex', 'inline-grid'], p('display')) as Display,
    position: lit(f('position'), ['static', 'relative', 'absolute', 'fixed', 'sticky'], p('position')) as Position,
    float: lit(f('float'), ['none', 'left', 'right'], p('float')) as Float,
    top: sizeValue(f('top'), p('top')) as InsetValue,
    right: sizeValue(f('right'), p('right')) as InsetValue,
    bottom: sizeValue(f('bottom'), p('bottom')) as InsetValue,
    left: sizeValue(f('left'), p('left')) as InsetValue,
    overflowX: lit(f('overflowX'), ['visible', 'hidden', 'clip', 'auto', 'scroll'], p('overflowX')) as Overflow,
    overflowY: lit(f('overflowY'), ['visible', 'hidden', 'clip', 'auto', 'scroll'], p('overflowY')) as Overflow,
    direction: lit(f('direction'), ['ltr', 'rtl'], p('direction')) as Direction,
    boxSizing: lit(f('boxSizing'), ['content-box', 'border-box'], p('boxSizing')) as BoxSizing,
    width: inlineSizeValue(f('width'), p('width')),
    height: blockSizeValue(f('height'), p('height')),
    minWidth: inlineSizeValue(f('minWidth'), p('minWidth')),
    minHeight: blockSizeValue(f('minHeight'), p('minHeight')) as MinBlockSizeValue,
    maxWidth: maxInlineSizeValue(f('maxWidth'), p('maxWidth')),
    maxHeight: maxBlockSizeValue(f('maxHeight'), p('maxHeight')),
    marginTop: sizeValue(f('marginTop'), p('marginTop')) as MarginValue,
    marginRight: sizeValue(f('marginRight'), p('marginRight')) as MarginValue,
    marginBottom: sizeValue(f('marginBottom'), p('marginBottom')) as MarginValue,
    marginLeft: sizeValue(f('marginLeft'), p('marginLeft')) as MarginValue,
    paddingTop: paddingValue(f('paddingTop'), p('paddingTop')),
    paddingRight: paddingValue(f('paddingRight'), p('paddingRight')),
    paddingBottom: paddingValue(f('paddingBottom'), p('paddingBottom')),
    paddingLeft: paddingValue(f('paddingLeft'), p('paddingLeft')),
    borderTopWidth: borderValue(f('borderTopWidth'), p('borderTopWidth')),
    borderRightWidth: borderValue(f('borderRightWidth'), p('borderRightWidth')),
    borderBottomWidth: borderValue(f('borderBottomWidth'), p('borderBottomWidth')),
    borderLeftWidth: borderValue(f('borderLeftWidth'), p('borderLeftWidth')),
    flexDirection: lit(f('flexDirection'), ['row', 'row-reverse', 'column', 'column-reverse'], p('flexDirection')) as FlexDirection,
    flexWrap: lit(f('flexWrap'), ['nowrap', 'wrap', 'wrap-reverse'], p('flexWrap')) as FlexWrap,
    flexGrow: num(f('flexGrow'), p('flexGrow')),
    flexShrink: num(f('flexShrink'), p('flexShrink')),
    flexBasis: flexBasisValue(f('flexBasis'), p('flexBasis')),
    order: num(f('order'), p('order')),
    justifyContent: lit(f('justifyContent'), ['normal', 'flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly', 'stretch', 'start', 'end', 'left', 'right'], p('justifyContent')) as JustifyContent,
    alignItems: lit(f('alignItems'), ALIGN_ITEMS, p('alignItems')) as AlignItems,
    alignSelf: (str(f('alignSelf'), p('alignSelf')) === 'auto' ? 'auto' : lit(f('alignSelf'), ALIGN_ITEMS, p('alignSelf'))) as AlignSelf,
    alignContent: lit(f('alignContent'), ['normal', 'stretch', 'flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly', 'baseline', 'start', 'end'], p('alignContent')) as AlignContent,
    rowGap: gapValue(f('rowGap'), p('rowGap')),
    columnGap: gapValue(f('columnGap'), p('columnGap')),
    textAlign: lit(f('textAlign'), ['start', 'end', 'left', 'right', 'center', 'justify', '-webkit-center'], p('textAlign')) as TextAlign,
    aspectRatio: aspectRatioValue(f('aspectRatio'), p('aspectRatio')),
    verticalAlign: verticalAlignValue(f('verticalAlign'), p('verticalAlign')),
    textOverflow: lit(f('textOverflow'), ['clip', 'ellipsis'], p('textOverflow')) as TextOverflow,
    textIndent: paddingValue(f('textIndent'), p('textIndent')),
    lineClamp: num(f('lineClamp'), p('lineClamp')),
    containLayout: bool(f('containLayout'), p('containLayout')),
    containPaint: bool(f('containPaint'), p('containPaint')),
    containSize: lit(f('containSize'), ['none', 'inline-size', 'size'], p('containSize')) as ContainSize,
    containIntrinsicWidth: pxOrNone(f('containIntrinsicWidth'), p('containIntrinsicWidth')),
    containIntrinsicHeight: pxOrNone(f('containIntrinsicHeight'), p('containIntrinsicHeight')),
    textWrapStyle: textWrapStyleValue(f('textWrapStyle'), p('textWrapStyle')),
    multicol: decodeMulticol(f('multicol'), p('multicol')),
    textBoxTrim: decodeTextBoxTrim(f('textBoxTrim'), p('textBoxTrim')),
    grid: decodeGrid(f('grid'), p('grid')),
    gridItem: decodeGridItem(f('gridItem'), p('gridItem')),
    anchor: decodeAnchor(f('anchor'), p('anchor')),
    zoom: numbers(f('zoom'), p('zoom')),
  };
}

function decodeText(v: JsonValue, path: string): TextLeaf {
  const o = obj(v, ['kind', 'id', 'text', 'font', 'lineHeight', 'whiteSpaceCollapse', 'textWrapMode', 'letterSpacing', 'wordSpacing', 'overflowWrap', 'wordBreak', 'smallCaps', 'variantNumeric'], path);
  return {
    kind: 'text',
    id: str(field(o, 'id', path), `${path}.id`),
    text: str(field(o, 'text', path), `${path}.text`),
    font: fontSpec(field(o, 'font', path), `${path}.font`),
    lineHeight: lineHeightValue(field(o, 'lineHeight', path), `${path}.lineHeight`),
    whiteSpaceCollapse: lit(field(o, 'whiteSpaceCollapse', path), ['collapse', 'preserve', 'preserve-breaks', 'break-spaces'], `${path}.whiteSpaceCollapse`) as WhiteSpaceCollapse,
    textWrapMode: lit(field(o, 'textWrapMode', path), ['wrap', 'nowrap'], `${path}.textWrapMode`) as TextWrapMode,
    letterSpacing: calcExpr(field(o, 'letterSpacing', path), `${path}.letterSpacing`),
    wordSpacing: calcExpr(field(o, 'wordSpacing', path), `${path}.wordSpacing`),
    overflowWrap: lit(field(o, 'overflowWrap', path), ['normal', 'break-word', 'anywhere'], `${path}.overflowWrap`) as OverflowWrap,
    wordBreak: lit(field(o, 'wordBreak', path), ['normal', 'break-all', 'keep-all', 'break-word', 'auto-phrase'], `${path}.wordBreak`) as WordBreak,
    smallCaps: bool(field(o, 'smallCaps', path), `${path}.smallCaps`),
    variantNumeric: variantNumericValue(field(o, 'variantNumeric', path), `${path}.variantNumeric`),
  };
}

function variantNumericValue(v: JsonValue, path: string): VariantNumeric {
  const o = obj(v, ['figure', 'spacing', 'fraction', 'ordinal', 'slashedZero'], path);
  return {
    figure: lit(field(o, 'figure', path), ['normal', 'lining-nums', 'oldstyle-nums'], `${path}.figure`) as VariantNumeric['figure'],
    spacing: lit(field(o, 'spacing', path), ['normal', 'proportional-nums', 'tabular-nums'], `${path}.spacing`) as VariantNumeric['spacing'],
    fraction: lit(field(o, 'fraction', path), ['normal', 'diagonal-fractions', 'stacked-fractions'], `${path}.fraction`) as VariantNumeric['fraction'],
    ordinal: bool(field(o, 'ordinal', path), `${path}.ordinal`),
    slashedZero: bool(field(o, 'slashedZero', path), `${path}.slashedZero`),
  };
}

function naturalSizeValue(v: JsonValue, path: string): NaturalSizeValue {
  const k = kindOf(v, path);
  if (k === 'none') {
    obj(v, ['kind'], path);
    return { kind: 'none' };
  }
  if (k === 'image') {
    const o = obj(v, ['kind', 'width', 'height'], path);
    return { kind: 'image', width: numField(o, 'width', path), height: numField(o, 'height', path) };
  }
  if (k === 'runtime') {
    obj(v, ['kind'], path);
    return { kind: 'runtime' };
  }
  if (k === 'followed') {
    const o = obj(v, ['kind', 'width', 'height'], path);
    return { kind: 'followed', width: numField(o, 'width', path), height: numField(o, 'height', path) };
  }
  return fail(`${path}: unknown kind ${k}`);
}

function objectPositionValue(v: JsonValue, path: string): ObjectPositionValue {
  const k = kindOf(v, path);
  if (k === 'px') return { kind: 'px', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  if (k === 'percent') return { kind: 'percent', value: numField(obj(v, ['kind', 'value'], path), 'value', path) };
  return fail(`${path}: unknown kind ${k}`);
}

function decodeReplaced(o: JsonObj, path: string): ReplacedLeaf {
  obj(o, ['kind', 'id', 'style', 'natural', 'defaultWidth', 'defaultHeight', 'objectFit', 'objectPositionX', 'objectPositionY'], path);
  return {
    kind: 'replaced',
    id: str(field(o, 'id', path), `${path}.id`),
    style: decodeStyle(field(o, 'style', path), `${path}.style`),
    natural: naturalSizeValue(field(o, 'natural', path), `${path}.natural`),
    defaultWidth: numField(o, 'defaultWidth', path),
    defaultHeight: numField(o, 'defaultHeight', path),
    objectFit: lit(field(o, 'objectFit', path), ['fill', 'contain', 'cover', 'none', 'scale-down'], `${path}.objectFit`) as ObjectFit,
    objectPositionX: objectPositionValue(field(o, 'objectPositionX', path), `${path}.objectPositionX`),
    objectPositionY: objectPositionValue(field(o, 'objectPositionY', path), `${path}.objectPositionY`),
  };
}

function decodeChildren(o: JsonObj, path: string, keep: JsonKeep | null): (LayoutBox | ControlBox | ReplacedLeaf | InlineChild)[] {
  const children: (LayoutBox | ControlBox | ReplacedLeaf | InlineChild)[] = [];
  arr(field(o, 'children', path), `${path}.children`).forEach((c, i) => {
    children.push(decodeNode(c, `${path}.children[${i}]`, keep));
  });
  return children;
}

function decodeStrutField(o: JsonObj, path: string): LineStrut | null {
  const strut = field(o, 'strut', path);
  return strut.kind === 'null' ? null : decodeStrut(strut, `${path}.strut`);
}

function controlKind(v: JsonValue, path: string): ControlKind {
  const k = kindOf(v, path);
  if (k === 'range') return { kind: 'range', defaultInlineSize: numField(obj(v, ['kind', 'defaultInlineSize'], path), 'defaultInlineSize', path) };
  if (k === 'slider-thumb') return { kind: 'slider-thumb', ratio: numField(obj(v, ['kind', 'ratio'], path), 'ratio', path) };
  if (k === 'button-block') {
    obj(v, ['kind'], path);
    return { kind: 'button-block' };
  }
  if (k === 'button-flex') {
    obj(v, ['kind'], path);
    return { kind: 'button-flex' };
  }
  if (k === 'text-field') {
    const o = obj(v, ['kind', 'size', 'font', 'lineHeight', 'avgChar', 'cancelButton'], path);
    const avgChar = lit(field(o, 'avgChar', path), ['ahem', 'unmeasured'], `${path}.avgChar`) === 'ahem' ? 'ahem' : 'unmeasured';
    const cancel = field(o, 'cancelButton', path);
    const c = cancel.kind === 'null' ? null : obj(cancel, ['marginStart', 'marginEnd'], `${path}.cancelButton`);
    return { kind: 'text-field', size: numField(o, 'size', path), font: fontSpec(field(o, 'font', path), `${path}.font`), lineHeight: lineHeightValue(field(o, 'lineHeight', path), `${path}.lineHeight`), avgChar, cancelButton: c === null ? null : { marginStart: numField(c, 'marginStart', `${path}.cancelButton`), marginEnd: numField(c, 'marginEnd', `${path}.cancelButton`) } };
  }
  if (k === 'text-area') {
    const o = obj(v, ['kind', 'cols', 'rows', 'font', 'lineHeight', 'avgChar', 'scrollbarInline', 'scrollbarBlock'], path);
    const avgChar = lit(field(o, 'avgChar', path), ['ahem', 'unmeasured'], `${path}.avgChar`) === 'ahem' ? 'ahem' : 'unmeasured';
    return { kind: 'text-area', cols: numField(o, 'cols', path), rows: numField(o, 'rows', path), font: fontSpec(field(o, 'font', path), `${path}.font`), lineHeight: lineHeightValue(field(o, 'lineHeight', path), `${path}.lineHeight`), avgChar, scrollbarInline: numField(o, 'scrollbarInline', path), scrollbarBlock: numField(o, 'scrollbarBlock', path) };
  }
  if (k === 'text-editor') {
    obj(v, ['kind'], path);
    return { kind: 'text-editor' };
  }
  if (k === 'text-placeholder') {
    obj(v, ['kind'], path);
    return { kind: 'text-placeholder' };
  }
  if (k === 'fieldset') {
    obj(v, ['kind'], path);
    return { kind: 'fieldset' };
  }
  if (k === 'legend') {
    obj(v, ['kind'], path);
    return { kind: 'legend' };
  }
  if (k === 'theme-leaf') {
    obj(v, ['kind'], path);
    return { kind: 'theme-leaf' };
  }
  if (k === 'select-menulist') {
    const o = obj(v, ['kind', 'font', 'lineHeight', 'arrowWidth', 'options'], path);
    const options = arr(field(o, 'options', path), `${path}.options`).map((x, i) => decodeText(x, `${path}.options[${i}]`));
    return { kind: 'select-menulist', font: fontSpec(field(o, 'font', path), `${path}.font`), lineHeight: lineHeightValue(field(o, 'lineHeight', path), `${path}.lineHeight`), arrowWidth: numField(o, 'arrowWidth', path), options };
  }
  if (k === 'select-inner') {
    obj(v, ['kind'], path);
    return { kind: 'select-inner' };
  }
  return fail(`${path}: unknown kind ${k}`);
}

function decodeControl(o: JsonObj, path: string, keep: JsonKeep | null): ControlBox {
  const kept = keep === null ? undefined : keptBox(keep, o);
  if (kept !== undefined && kept.kind === 'control') return kept;
  obj(o, ['kind', 'id', 'boxType', 'style', 'control', 'strut', 'children'], path);
  const children = decodeChildren(o, path, keep);
  const box: ControlBox = {
    kind: 'control',
    id: str(field(o, 'id', path), `${path}.id`),
    boxType: lit(field(o, 'boxType', path), ['element', 'anonymous'], `${path}.boxType`) as BoxType,
    style: keptStyle(keep, field(o, 'style', path), `${path}.style`),
    control: controlKind(field(o, 'control', path), `${path}.control`),
    strut: decodeStrutField(o, path),
    children,
  };
  if (keep !== null) keepBox(keep, o, box);
  return box;
}

/** decodeStyle, kept by the style's JSON node since the last turn or before it. */
function keptStyle(keep: JsonKeep | null, v: JsonValue, path: string): LayoutStyle {
  if (keep === null) return decodeStyle(v, path);
  const now = keep.now.styles.get(v);
  if (now !== undefined) return now;
  const before = keep.last.styles.get(v);
  const made = before !== undefined ? before : decodeStyle(v, path);
  keep.now.styles.set(v, made);
  return made;
}

function decodeBox(o: JsonObj, path: string, keep: JsonKeep | null): LayoutBox {
  const kept = keep === null ? undefined : keptBox(keep, o);
  if (kept !== undefined && kept.kind === 'box') return kept;
  obj(o, ['kind', 'id', 'boxType', 'style', 'strut', 'marker', 'children'], path);
  const children = decodeChildren(o, path, keep);
  const marker = field(o, 'marker', path);
  const box: LayoutBox = {
    kind: 'box',
    id: str(field(o, 'id', path), `${path}.id`),
    boxType: lit(field(o, 'boxType', path), ['element', 'anonymous', 'block-in-inline'], `${path}.boxType`) as BoxType,
    style: keptStyle(keep, field(o, 'style', path), `${path}.style`),
    strut: decodeStrutField(o, path),
    marker: marker.kind === 'null' ? null : decodeMarker(marker, `${path}.marker`),
    children,
  };
  if (keep !== null) keepBox(keep, o, box);
  return box;
}

function decodeStrut(v: JsonValue, path: string): LineStrut {
  const o = obj(v, ['font', 'lineHeight'], path);
  return { font: fontSpec(field(o, 'font', path), `${path}.font`), lineHeight: lineHeightValue(field(o, 'lineHeight', path), `${path}.lineHeight`) };
}

function decodeMarker(v: JsonValue, path: string): ListMarker {
  const o = obj(v, ['id', 'kind', 'symbol', 'text', 'font', 'lineHeight'], path);
  const symbol = field(o, 'symbol', path);
  const text = field(o, 'text', path);
  return {
    id: str(field(o, 'id', path), `${path}.id`),
    kind: lit(field(o, 'kind', path), ['symbol', 'text'], `${path}.kind`) as MarkerKind,
    symbol: symbol.kind === 'null' ? null : (lit(symbol, ['disc', 'circle', 'square'], `${path}.symbol`) as MarkerSymbol),
    text: text.kind === 'null' ? null : str(text, `${path}.text`),
    font: fontSpec(field(o, 'font', path), `${path}.font`),
    lineHeight: lineHeightValue(field(o, 'lineHeight', path), `${path}.lineHeight`),
  };
}

function decodeInline(o: JsonObj, path: string): InlineBox {
  obj(o, ['kind', 'id', 'style', 'font', 'lineHeight', 'children'], path);
  const children: InlineChild[] = [];
  arr(field(o, 'children', path), `${path}.children`).forEach((c, i) => {
    children.push(decodeInlineChild(c, `${path}.children[${i}]`));
  });
  return {
    kind: 'inline',
    id: str(field(o, 'id', path), `${path}.id`),
    style: decodeStyle(field(o, 'style', path), `${path}.style`),
    font: fontSpec(field(o, 'font', path), `${path}.font`),
    lineHeight: lineHeightValue(field(o, 'lineHeight', path), `${path}.lineHeight`),
    children,
  };
}

function decodeBreak(o: JsonObj, path: string): LineBreak {
  obj(o, ['kind', 'id', 'font', 'lineHeight'], path);
  return { kind: 'br', id: str(field(o, 'id', path), `${path}.id`), font: fontSpec(field(o, 'font', path), `${path}.font`), lineHeight: lineHeightValue(field(o, 'lineHeight', path), `${path}.lineHeight`) };
}

function decodeInlineChild(v: JsonValue, path: string): InlineChild {
  if (v.kind !== 'obj') return fail(`${path}: expected an inline-level node`);
  const k = kindOf(v, path);
  if (k === 'text') return decodeText(v, path);
  if (k === 'inline') return decodeInline(v, path);
  if (k === 'br') return decodeBreak(v, path);
  return fail(`${path}: unknown inline-level node kind ${k}`);
}

function decodeNode(v: JsonValue, path: string, keep: JsonKeep | null): LayoutBox | ControlBox | ReplacedLeaf | InlineChild {
  if (v.kind !== 'obj') return fail(`${path}: expected a node`);
  const k = kindOf(v, path);
  if (k === 'box') return decodeBox(v, path, keep);
  if (k === 'control') return decodeControl(v, path, keep);
  if (k === 'replaced') return decodeReplaced(v, path);
  return decodeInlineChild(v, path);
}

function decodeViewport(v: JsonValue, path: string): Viewport {
  const o = obj(v, ['width', 'height'], path);
  return { width: numField(o, 'width', path), height: numField(o, 'height', path) };
}

function decodeInput(v: JsonValue): LayoutInput {
  const keys: string[] = ['viewport', 'devicePixelRatio', 'viewportUnits', 'safeArea', 'rootFontSize', 'root'];
  if (v.kind === 'obj' && v.values.has('titlebarArea')) keys.push('titlebarArea');
  const o = obj(v, keys, '$');
  const units = obj(field(o, 'viewportUnits', '$'), ['small', 'large', 'dynamic'], '$.viewportUnits');
  const safe = obj(field(o, 'safeArea', '$'), ['top', 'right', 'bottom', 'left'], '$.safeArea');
  const root = field(o, 'root', '$');
  if (root.kind !== 'obj' || kindOf(root, '$.root') !== 'box') return fail('$.root: expected a box');
  return {
    viewport: decodeViewport(field(o, 'viewport', '$'), '$.viewport'),
    devicePixelRatio: numField(o, 'devicePixelRatio', '$'),
    viewportUnits: {
      small: decodeViewport(field(units, 'small', '$.viewportUnits'), '$.viewportUnits.small'),
      large: decodeViewport(field(units, 'large', '$.viewportUnits'), '$.viewportUnits.large'),
      dynamic: decodeViewport(field(units, 'dynamic', '$.viewportUnits'), '$.viewportUnits.dynamic'),
    },
    safeArea: { top: numField(safe, 'top', '$.safeArea'), right: numField(safe, 'right', '$.safeArea'), bottom: numField(safe, 'bottom', '$.safeArea'), left: numField(safe, 'left', '$.safeArea') },
    titlebarArea: titlebarAreaOf(o, '$'),
    rootFontSize: numField(o, 'rootFontSize', '$'),
    root: decodeBox(root, '$.root', null),
  };
}

const FAULT_KEYS: readonly string[] = [
  'breakOffByOne', 'rtlAsLtr', 'ignoreOrder', 'baselineFromBorderTop', 'scrollMinAuto', 'absposInFlow', 'cbIgnoresPadding',
  'staticPosLtr', 'relativeShiftsFlow', 'metricHalfUp', 'untruncatedFontSize', 'halfLeadingSpec', 'minMaxEndMarginSpec',
  'wrapReverseBaselineSpec', 'initialLineWidthZoomed', 'calcPercentPlainOrder', 'calcDoubleEval', 'calcNoNonNegClamp',
  'calcPercentIndefiniteAsLength', 'clampMaxWins', 'divideDirect', 'calcLeafUnzoomed', 'viewportUnitsUnceiled', 'lhUnsnapped',
  'exUntruncatedFontSize', 'rootFontSizeIgnored', 'safeAreaIgnored', 'titlebarAreaIgnored', 'lhNormalUnrounded', 'viewportSizeKindIgnored', 'minimumFontSizeIgnored',
  'spaceOnlyBreaks', 'fitWithoutEpsilon', 'breakAfterSolidus', 'noHyphenDigitBreak', 'lineHeightIgnoresInlineBoxes',
  'halfLeadingUnflooredPerBox', 'brIgnored', 'breakAtBoxBoundary', 'fragmentFromLineTop',
  'advanceNot16_16', 'doubleAccumulation', 'noReshapeAtBreak', 'kerningDropped', 'wholePixelPositions', 'softHyphenWidthMissing',
  'metricRoundingSwapped', 'latinCheckSkipped', 'trailingSpacingDropped', 'spacingPerCodePoint', 'ligaturesKept',
  'wordSpacingAtItemStart', 'wordSpacingSkipsNbsp', 'numericFeaturesDropped',
  'orderHalfEven', 'orderUnclamped', 'gutterReserved', 'overflowIgnoresPadding', 'ellipsisInTextFont', 'noDotsFallback', 'truncateChangesBlockSize',
  'preservedSpaceCollapsed', 'trailingPreWrapNotHanging', 'breakSpacesHanging', 'indentEveryLine', 'indentAfterBr', 'indentPercentInIntrinsic', 'indentRtlFromLeft',
  'anywhereMinContentIgnored', 'breakWordShrinksMinContent', 'breakAnywhereAlways', 'emergencyBreakBeforeOpportunity', 'wordBreakBreakWordIgnored', 'breakAllIgnored',
  'clampHeightIncludesHiddenLines', 'clampEllipsisMissingWhenLineFits', 'clampEllipsisOnExactLastLine', 'containedContentSized', 'menuListShownLabelOnly', 'containerJoinsFlow', 'wrapStyleGreedy', 'textBoxTrimIgnored', 'searchCancelIgnored', 'runtimeFollowsReadUnguarded', 'runtimeFollowsDeviceCheckSkipped',
  'inlineBlockFirstBaseline', 'overflowBaselineIgnored', 'inlineFlexLastBaseline', 'atomicMarginExcluded', 'noBreakAroundAtomic', 'atomicShrinkToFitIgnored',
  'inlineGridLastItemBaseline', 'themeLeafMarginBaseline',
  'ratioNoTrivialClamp', 'ratioDoubleFraction', 'ratioTruncatedParts', 'ratioEightSteps', 'ratioExactSpec', 'ratioRoundedMulDiv',
];

function decodeFaults(v: JsonValue): EngineFaults {
  const o = obj(v, FAULT_KEYS, '$.faults');
  const b = (k: string): boolean => bool(field(o, k, '$.faults'), `$.faults.${k}`);
  return {
    breakOffByOne: b('breakOffByOne'),
    rtlAsLtr: b('rtlAsLtr'),
    ignoreOrder: b('ignoreOrder'),
    baselineFromBorderTop: b('baselineFromBorderTop'),
    scrollMinAuto: b('scrollMinAuto'),
    absposInFlow: b('absposInFlow'),
    cbIgnoresPadding: b('cbIgnoresPadding'),
    staticPosLtr: b('staticPosLtr'),
    relativeShiftsFlow: b('relativeShiftsFlow'),
    metricHalfUp: b('metricHalfUp'),
    untruncatedFontSize: b('untruncatedFontSize'),
    halfLeadingSpec: b('halfLeadingSpec'),
    minMaxEndMarginSpec: b('minMaxEndMarginSpec'),
    wrapReverseBaselineSpec: b('wrapReverseBaselineSpec'),
    initialLineWidthZoomed: b('initialLineWidthZoomed'),
    calcPercentPlainOrder: b('calcPercentPlainOrder'),
    calcDoubleEval: b('calcDoubleEval'),
    calcNoNonNegClamp: b('calcNoNonNegClamp'),
    calcPercentIndefiniteAsLength: b('calcPercentIndefiniteAsLength'),
    clampMaxWins: b('clampMaxWins'),
    divideDirect: b('divideDirect'),
    calcLeafUnzoomed: b('calcLeafUnzoomed'),
    viewportUnitsUnceiled: b('viewportUnitsUnceiled'),
    lhUnsnapped: b('lhUnsnapped'),
    exUntruncatedFontSize: b('exUntruncatedFontSize'),
    rootFontSizeIgnored: b('rootFontSizeIgnored'),
    safeAreaIgnored: b('safeAreaIgnored'),
    titlebarAreaIgnored: b('titlebarAreaIgnored'),
    lhNormalUnrounded: b('lhNormalUnrounded'),
    viewportSizeKindIgnored: b('viewportSizeKindIgnored'),
    minimumFontSizeIgnored: b('minimumFontSizeIgnored'),
    spaceOnlyBreaks: b('spaceOnlyBreaks'),
    fitWithoutEpsilon: b('fitWithoutEpsilon'),
    breakAfterSolidus: b('breakAfterSolidus'),
    noHyphenDigitBreak: b('noHyphenDigitBreak'),
    lineHeightIgnoresInlineBoxes: b('lineHeightIgnoresInlineBoxes'),
    halfLeadingUnflooredPerBox: b('halfLeadingUnflooredPerBox'),
    brIgnored: b('brIgnored'),
    breakAtBoxBoundary: b('breakAtBoxBoundary'),
    fragmentFromLineTop: b('fragmentFromLineTop'),
    advanceNot16_16: b('advanceNot16_16'),
    doubleAccumulation: b('doubleAccumulation'),
    noReshapeAtBreak: b('noReshapeAtBreak'),
    kerningDropped: b('kerningDropped'),
    wholePixelPositions: b('wholePixelPositions'),
    softHyphenWidthMissing: b('softHyphenWidthMissing'),
    metricRoundingSwapped: b('metricRoundingSwapped'),
    latinCheckSkipped: b('latinCheckSkipped'),
    trailingSpacingDropped: b('trailingSpacingDropped'),
    spacingPerCodePoint: b('spacingPerCodePoint'),
    ligaturesKept: b('ligaturesKept'),
    wordSpacingAtItemStart: b('wordSpacingAtItemStart'),
    wordSpacingSkipsNbsp: b('wordSpacingSkipsNbsp'),
    numericFeaturesDropped: b('numericFeaturesDropped'),
    orderHalfEven: b('orderHalfEven'),
    orderUnclamped: b('orderUnclamped'),
    gutterReserved: b('gutterReserved'),
    overflowIgnoresPadding: b('overflowIgnoresPadding'),
    inlineBlockFirstBaseline: b('inlineBlockFirstBaseline'),
    themeLeafMarginBaseline: b('themeLeafMarginBaseline'),
    overflowBaselineIgnored: b('overflowBaselineIgnored'),
    inlineFlexLastBaseline: b('inlineFlexLastBaseline'),
    inlineGridLastItemBaseline: b('inlineGridLastItemBaseline'),
    atomicMarginExcluded: b('atomicMarginExcluded'),
    noBreakAroundAtomic: b('noBreakAroundAtomic'),
    atomicShrinkToFitIgnored: b('atomicShrinkToFitIgnored'),
    ellipsisInTextFont: b('ellipsisInTextFont'),
    noDotsFallback: b('noDotsFallback'),
    truncateChangesBlockSize: b('truncateChangesBlockSize'),
    preservedSpaceCollapsed: b('preservedSpaceCollapsed'),
    trailingPreWrapNotHanging: b('trailingPreWrapNotHanging'),
    breakSpacesHanging: b('breakSpacesHanging'),
    indentEveryLine: b('indentEveryLine'),
    indentAfterBr: b('indentAfterBr'),
    indentPercentInIntrinsic: b('indentPercentInIntrinsic'),
    indentRtlFromLeft: b('indentRtlFromLeft'),
    anywhereMinContentIgnored: b('anywhereMinContentIgnored'),
    breakWordShrinksMinContent: b('breakWordShrinksMinContent'),
    breakAnywhereAlways: b('breakAnywhereAlways'),
    emergencyBreakBeforeOpportunity: b('emergencyBreakBeforeOpportunity'),
    wordBreakBreakWordIgnored: b('wordBreakBreakWordIgnored'),
    breakAllIgnored: b('breakAllIgnored'),
    clampHeightIncludesHiddenLines: b('clampHeightIncludesHiddenLines'),
    clampEllipsisMissingWhenLineFits: b('clampEllipsisMissingWhenLineFits'),
    clampEllipsisOnExactLastLine: b('clampEllipsisOnExactLastLine'),
    containedContentSized: b('containedContentSized'),
    menuListShownLabelOnly: b('menuListShownLabelOnly'),
    containerJoinsFlow: b('containerJoinsFlow'),
    wrapStyleGreedy: b('wrapStyleGreedy'),
    textBoxTrimIgnored: b('textBoxTrimIgnored'),
    ratioNoTrivialClamp: b('ratioNoTrivialClamp'),
    ratioDoubleFraction: b('ratioDoubleFraction'),
    ratioTruncatedParts: b('ratioTruncatedParts'),
    ratioEightSteps: b('ratioEightSteps'),
    ratioExactSpec: b('ratioExactSpec'),
    ratioRoundedMulDiv: b('ratioRoundedMulDiv'),
    searchCancelIgnored: b('searchCancelIgnored'),
    runtimeFollowsReadUnguarded: b('runtimeFollowsReadUnguarded'),
    runtimeFollowsDeviceCheckSkipped: b('runtimeFollowsDeviceCheckSkipped'),
  };
}

// ---------------------------------------------------------------- writer

/** A JSON string literal. */
function q(s: string): string {
  let out = '"';
  for (const ch of s) {
    const cp = ch.codePointAt(0) as number;
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (cp < 0x10) out += `\\u000${cp.toString(16)}`;
    else if (cp < 0x20) out += `\\u00${cp.toString(16)}`;
    else out += ch;
  }
  return `${out}"`;
}

function h(x: number): string {
  return `"${bitsHex(x)}"`;
}

/** One recorded GlyphShaper call of a shape transcript (R3) and its integer glyph records. */
type ReplayCall = {
  readonly face: string;
  readonly size: number;
  readonly text: string;
  readonly start: number;
  readonly end: number;
  readonly script: string;
  readonly rtl: boolean;
  readonly language: string;
  readonly features: readonly number[];
  readonly glyphs: readonly number[];
};

/** A recorded fallback call and the face it gave ('' for none). */
type ReplayFallback = { readonly face: string; readonly text: string; readonly start: number; readonly end: number; readonly script: string; readonly language: string; readonly got: string };

function recordedFallback(fallbacks: readonly ReplayFallback[], face: string, text: string, start: number, end: number, script: string, language: string): ReplayFallback | null {
  for (const c of fallbacks) if (c.face === face && c.text === text && c.start === start && c.end === end && c.script === script && c.language === language) return c;
  return null;
}

/** A face of a transcript: its FontData and HanKerning data, as the host read them from the bundled bytes. */
type ReplayFace = { readonly data: FontData; readonly hanKerning: HanKerningFontData };

type Shaping = { readonly language: string; readonly faces: Map<string, ReplayFace>; readonly calls: readonly ReplayCall[] };

function numbers(v: JsonValue, path: string): number[] {
  const out: number[] = [];
  arr(v, path).forEach((x, i) => {
    out.push(num(x, `${path}[${i}]`));
  });
  return out;
}

function fontData(v: JsonValue, path: string): FontData {
  const o = obj(v, ['unitsPerEm', 'ascent', 'descent', 'lineGap', 'advances', 'xHeight', 'capHeight', 'zeroAdvance', 'ellipsisAdvance'], path);
  return {
    unitsPerEm: numField(o, 'unitsPerEm', path), ascent: numField(o, 'ascent', path), descent: numField(o, 'descent', path), lineGap: numField(o, 'lineGap', path),
    advances: numbers(field(o, 'advances', path), `${path}.advances`), xHeight: numField(o, 'xHeight', path), capHeight: numField(o, 'capHeight', path), zeroAdvance: numField(o, 'zeroAdvance', path),
    ellipsisAdvance: numField(o, 'ellipsisAdvance', path),
  };
}

function hanKerning(v: JsonValue, path: string): HanKerningFontData {
  const o = obj(v, ['hasAlternateSpacing', 'hasContextualSpacing', 'typeForDot', 'typeForColon', 'typeForSemicolon', 'isQuoteFullwidth'], path);
  return {
    hasAlternateSpacing: bool(field(o, 'hasAlternateSpacing', path), `${path}.hasAlternateSpacing`),
    hasContextualSpacing: bool(field(o, 'hasContextualSpacing', path), `${path}.hasContextualSpacing`),
    typeForDot: numField(o, 'typeForDot', path), typeForColon: numField(o, 'typeForColon', path), typeForSemicolon: numField(o, 'typeForSemicolon', path),
    isQuoteFullwidth: bool(field(o, 'isQuoteFullwidth', path), `${path}.isQuoteFullwidth`),
  };
}

/** A shape transcript: {language, faces: [{id, data, hanKerning}], calls: [[face, size, text, start, end, script, rtl, language, features, glyphs]]}. */
function decodeShaping(v: JsonValue, path: string): Shaping {
  const o = obj(v, ['language', 'faces', 'calls'], path);
  const faces = new Map<string, ReplayFace>();
  arr(field(o, 'faces', path), `${path}.faces`).forEach((f, i) => {
    const at = `${path}.faces[${i}]`;
    const fo = obj(f, ['id', 'data', 'hanKerning'], at);
    const id = str(field(fo, 'id', at), `${at}.id`);
    if (faces.has(id)) fail(`${at}.id: face ${id} is listed twice`);
    faces.set(id, { data: fontData(field(fo, 'data', at), `${at}.data`), hanKerning: hanKerning(field(fo, 'hanKerning', at), `${at}.hanKerning`) });
  });
  const calls: ReplayCall[] = [];
  arr(field(o, 'calls', path), `${path}.calls`).forEach((c, i) => {
    const at = `${path}.calls[${i}]`;
    const a = arr(c, at);
    if (a.length !== 10) fail(`${at}: expected 10 fields, got ${a.length}`);
    const item = (k: number): JsonValue => a[k] as JsonValue;
    const features = numbers(item(8), `${at}[8]`);
    const glyphs = numbers(item(9), `${at}[9]`);
    // A call's features must equal the engine's request exactly (replayShaper), so only the glyphs it returns need checking.
    if (!Number.isInteger(glyphs.length / GLYPH_STRIDE)) fail(`${at}[9]: ${glyphs.length} integers are not whole glyph records of ${GLYPH_STRIDE}`);
    calls.push({
      face: str(item(0), `${at}[0]`), size: num(item(1), `${at}[1]`), text: str(item(2), `${at}[2]`), start: num(item(3), `${at}[3]`), end: num(item(4), `${at}[4]`),
      script: str(item(5), `${at}[5]`), rtl: bool(item(6), `${at}[6]`), language: str(item(7), `${at}[7]`), features, glyphs,
    });
  });
  return { language: str(field(o, 'language', path), `${path}.language`), faces, calls };
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if ((a[i] as number) !== (b[i] as number)) return false;
  return true;
}

/** A GlyphShaper that answers a call the build recorded as recorded, and any other (a row's text) with the device's own shaper. */
function recordedOrLive(calls: readonly ReplayCall[], fallbacks: readonly ReplayFallback[], live: GlyphShaper): GlyphShaper {
  return {
    fallback(face: string, text: string, start: number, end: number, script: string, language: string): string {
      const c = recordedFallback(fallbacks, face, text, start, end, script, language);
      return c === null ? live.fallback(face, text, start, end, script, language) : c.got;
    },
    shape(face: string, size: number, text: string, start: number, end: number, script: string, rtl: boolean, language: string, features: readonly number[]): readonly number[] {
      for (const c of calls) {
        if (c.face === face && c.size === size && c.text === text && c.start === start && c.end === end && c.script === script && c.rtl === rtl && c.language === language && sameNumbers(c.features, features)) return c.glyphs;
      }
      return live.shape(face, size, text, start, end, script, rtl, language, features);
    },
  };
}

/** R3: a GlyphShaper that replays a transcript; a call the transcript does not hold is a harness error. */
function replayShaper(calls: readonly ReplayCall[], fallbacks: readonly ReplayFallback[]): GlyphShaper {
  return {
    fallback(face: string, text: string, start: number, end: number, script: string, language: string): string {
      const c = recordedFallback(fallbacks, face, text, start, end, script, language);
      if (c === null) return fail(`the shape transcript holds no fallback from ${face} [${start}, ${end}) of ${text}`);
      return c.got;
    },
    shape(face: string, size: number, text: string, start: number, end: number, script: string, rtl: boolean, language: string, features: readonly number[]): readonly number[] {
      for (const c of calls) {
        if (c.face === face && c.size === size && c.text === text && c.start === start && c.end === end && c.script === script && c.rtl === rtl && c.language === language && sameNumbers(c.features, features)) return c.glyphs;
      }
      return fail(`the shape transcript holds no call ${face} ${size} [${start}, ${end}) of ${text}`);
    },
  };
}

/** R3's replay: a transcript records no fallback calls, as the host's recordingShaper answers them with no face. */
function transcriptShaper(calls: readonly ReplayCall[]): GlyphShaper {
  const replay = replayShaper(calls, []);
  return {
    fallback(face: string, text: string, start: number, end: number, script: string, language: string): string {
      return '';
    },
    shape(face: string, size: number, text: string, start: number, end: number, script: string, rtl: boolean, language: string, features: readonly number[]): readonly number[] {
      return replay.shape(face, size, text, start, end, script, rtl, language, features);
    },
  };
}

/**
 * The shaped measurer of a transcript from the engine's shaping primitives (shaping.ts makeItem, shapeItem and the view widths the
 * line breaker reads), as layout/src/shaping.ts shapedText composes them: the translated engine's roots do not reach shapedText,
 * and a host builds its measurer this way. runEngineCase scopes it to R4 as shapedMeasurerFor does; text-latin-engine.test.ts
 * proves its layouts equal the Node host's.
 */
function replayMeasurer(s: Shaping, faults: EngineFaults): TextMeasurer {
  const shaper = transcriptShaper(s.calls);
  const sf: ShapingFaults = {
    advanceNot16_16: faults.advanceNot16_16, doubleAccumulation: faults.doubleAccumulation, noReshapeAtBreak: faults.noReshapeAtBreak, kerningDropped: faults.kerningDropped,
    wholePixelPositions: faults.wholePixelPositions, softHyphenWidthMissing: faults.softHyphenWidthMissing, metricRoundingSwapped: faults.metricRoundingSwapped,
    trailingSpacingDropped: faults.trailingSpacingDropped, spacingPerCodePoint: faults.spacingPerCodePoint, ligaturesKept: faults.ligaturesKept,
    wordSpacingAtItemStart: faults.wordSpacingAtItemStart, wordSpacingSkipsNbsp: faults.wordSpacingSkipsNbsp,
    numericFeaturesDropped: faults.numericFeaturesDropped,
  };
  const faceOf = (family: string): ReplayFace => {
    const f = s.faces.get(family);
    if (f === undefined) return fail(`the shape transcript has no face ${family}`);
    return f;
  };
  const itemFor = (text: string, font: TextFont): ShapedItem => {
    const f = s.faces.get(font.family);
    if (f === undefined) return { ok: false, code: 'text-glyph', reason: `no bundled face ${font.family}` };
    const made = makeItem({ shaper, face: font.family, size: platformFontSize(font.size), text, language: s.language, hanKerning: f.hanKerning, letterSpacing: font.letterSpacing, wordSpacing: font.wordSpacing, smallCapsSize: font.smallCaps ? smallCapsFontSize(font.size) : -1, variantNumeric: font.variantNumeric, faults: sf });
    if (!made.ok) return { ok: false, code: 'text-glyph', reason: made.reason };
    const result = shapeItem(made.item);
    if (result.missing >= 0) return { ok: false, code: 'text-glyph', reason: `U+${result.missing.toString(16).toUpperCase()} has no glyph; font fallback is outside the shaping core` };
    return { ok: true, item: made.item, result };
  };
  /** A code point index as the UTF-16 offset of the item. */
  const offsetOf = (units: readonly number[], codePoint: number): number => {
    let k = 0;
    for (let i = 0; i < units.length; i++) {
      if ((units[i] as number) < 0) continue;
      if (k === codePoint) return i;
      k++;
    }
    return units.length;
  };
  const position = (r: ShapeResult, offset: number): LU => {
    const i = offset - r.start;
    return i < r.positions.length ? fromRaw(r.positions[i] as number) : fromPxCeil(inlineToFloat(r.total));
  };
  return {
    metrics(font: TextFont): FontMetrics {
      const d = faceOf(font.family).data;
      const size = platformFontSize(font.size);
      const round = (units: number): LU => (sf.metricRoundingSwapped ? roundFontMetricHalfUpToWholePx(fontMetricPx(size, d.unitsPerEm, units)) : roundCoreTextMetricToWholePx(units, d.unitsPerEm, size));
      return { ascent: round(d.ascent), descent: round(d.descent), lineGap: d.lineGap === 0 ? ZERO : round(d.lineGap), normalGapAbove: ZERO };
    },
    measure(text: string, font: TextFont): MeasureResult {
      const r = itemFor(text, font);
      if (!r.ok) return { ok: false, code: r.code, reason: r.reason };
      return { ok: true, measure: { width: viewSnappedWidth(r.item, wholeView(r.result)) } };
    },
    measureRange(text: string, start: number, end: number, font: TextFont): MeasureResult {
      const r = itemFor(text, font);
      if (!r.ok) return { ok: false, code: r.code, reason: r.reason };
      return { ok: true, measure: { width: sub(position(r.result, offsetOf(r.item.units, end)), position(r.result, offsetOf(r.item.units, start))) } };
    },
    lengths(font: TextFont): FontLengths {
      return fontMetricLengths(faceOf(font.family).data, platformFontSize(font.size));
    },
    shaped(text: string, font: TextFont): ShapedItem {
      return itemFor(text, font);
    },
    hasFace(family: string): boolean {
      return s.faces.has(family);
    },
  };
}

/** A scroll metrics record: the id, the client size and the scroll rect (overflow.ts). */
function scrollRecord(s: ScrollMetrics): string {
  return `[${q(s.id)},${h(s.clientWidth)},${h(s.clientHeight)},${h(s.scrollRect.x)},${h(s.scrollRect.y)},${h(s.scrollRect.width)},${h(s.scrollRect.height)}]`;
}

/**
 * A line with a viewportDirection key (the engine-overflow suite) also runs scrollMetrics and appends its result; every other line
 * keeps its output byte for byte.
 */
function scrollSuffix(input: LayoutInput, measurer: TextMeasurer, direction: string, faults: EngineFaults): string {
  const r = scrollMetricsWithFaults(input, measurer, direction === 'rtl' ? 'rtl' : 'ltr', faults);
  if (r.kind === 'refused') return `,["refused",${q(r.nodeId)},${q(r.detail)}]`;
  let out = `,["ok",${scrollRecord(r.viewport)},[`;
  r.containers.forEach((c, i) => {
    if (i > 0) out += ',';
    out += scrollRecord(c);
  });
  return `${out}]]`;
}

/** FORM-b: the drop-down arrow of every menulist-button select (paint-menulist.ts menuListArrows), only in a result that has one. */
function arrowSuffix(input: LayoutInput, boxes: readonly LayoutRect[], measurer: TextMeasurer): string {
  return arrowsJson(menuListArrows(input, boxes, measurer), null);
}

/**
 * FORM-checkbox: ["checkbox-marks", [[id, x, y, side, plain, radius, backgroundInset, borderInset, borderWidth, [check x, y pairs],
 * checkWidth]]], each checkbox's theme marks (controls.ts checkboxMarks) in device px from its snapped border box, at the ratio.
 */
function checkboxesJson(ids: readonly string[], abs: Map<string, LayoutRect>, dpr: number): string {
  if (ids.length === 0) return '';
  let out = ',["checkbox-marks",[';
  ids.forEach((id, i) => {
    const r = abs.get(id);
    if (r === undefined) fail(`the checkbox ${id} has no laid-out box; a checkbox in a list row is not supported`);
    else {
      const b = snapRect(r);
      const m = checkboxMarks(b.width, b.height, dpr);
      if (i > 0) out += ',';
      out += `[${q(id)},${h(m.x)},${h(m.y)},${h(m.side)},${m.plain ? 'true' : 'false'},${h(m.radius)},${h(m.backgroundInset)},${h(m.borderInset)},${h(m.borderWidth)},[`;
      m.check.forEach((v, k) => {
        if (k > 0) out += ',';
        out += h(v);
      });
      out += `],${h(m.checkWidth)}]`;
    }
  });
  return `${out}]]`;
}

/** The arrows in absolute device px, or with abs (absolute LU rects) relative to each select's snapped border box, as DragonTree stores them. */
function arrowsJson(arrows: readonly MenuListArrowPaint[], abs: Map<string, LayoutRect> | null): string {
  if (arrows.length === 0) return '';
  let out = ',["menulist-arrows",[';
  arrows.forEach((a, i) => {
    if (i > 0) out += ',';
    let dx = 0;
    let dy = 0;
    if (abs !== null) {
      const r = abs.get(a.id);
      if (r === undefined) fail(`the engine gives an arrow for ${a.id}, which it did not lay out`);
      else {
        const b = snapRect(r);
        dx = b.left;
        dy = b.top;
      }
    }
    out += `[${q(a.id)},${h(a.arrow.strokeWidth)},[`;
    a.arrow.shape.segments.forEach((g, k) => {
      if (k > 0) out += ',';
      out += segmentJson(g, dx, dy);
    });
    out += ']]';
  });
  return `${out}]]`;
}

function segmentJson(g: SvgSegment, dx: number, dy: number): string {
  switch (g.kind) {
    case 'move':
      return `["move",${h(g.x - dx)},${h(g.y - dy)}]`;
    case 'line':
      return `["line",${h(g.x - dx)},${h(g.y - dy)}]`;
    case 'quad':
      return `["quad",${h(g.x1 - dx)},${h(g.y1 - dy)},${h(g.x - dx)},${h(g.y - dy)}]`;
    case 'cubic':
      return `["cubic",${h(g.x1 - dx)},${h(g.y1 - dy)},${h(g.x2 - dx)},${h(g.y2 - dy)},${h(g.x - dx)},${h(g.y - dy)}]`;
    case 'close':
      return '["close"]';
  }
}

/**
 * The first shaping plant set in faults, or ''. The shaping plants act only through a shaped measurer (platform.ts
 * shapedMeasurerFor, or replayMeasurer here), so a case without a shape transcript, which measurerFor's Ahem measurer lays out,
 * refuses them rather than run them inert.
 */
function shapingPlantOf(f: EngineFaults): string {
  if (f.advanceNot16_16) return 'advanceNot16_16';
  if (f.doubleAccumulation) return 'doubleAccumulation';
  if (f.noReshapeAtBreak) return 'noReshapeAtBreak';
  if (f.kerningDropped) return 'kerningDropped';
  if (f.wholePixelPositions) return 'wholePixelPositions';
  if (f.softHyphenWidthMissing) return 'softHyphenWidthMissing';
  if (f.metricRoundingSwapped) return 'metricRoundingSwapped';
  if (f.latinCheckSkipped) return 'latinCheckSkipped';
  if (f.trailingSpacingDropped) return 'trailingSpacingDropped';
  if (f.spacingPerCodePoint) return 'spacingPerCodePoint';
  if (f.ligaturesKept) return 'ligaturesKept';
  if (f.wordSpacingAtItemStart) return 'wordSpacingAtItemStart';
  if (f.wordSpacingSkipsNbsp) return 'wordSpacingSkipsNbsp';
  if (f.numericFeaturesDropped) return 'numericFeaturesDropped';
  return '';
}

/** One engine case: {platform, faults, input} in, the layout (and its absolute rects) out; with shaping, a replayed HarfBuzz measures. */
export function runEngineCase(line: string): string {
  try {
    const parsed = parseJson(line);
    const shaped = parsed.kind === 'obj' && parsed.values.has('shaping');
    const scroll = parsed.kind === 'obj' && parsed.values.has('viewportDirection');
    const keys: string[] = ['platform', 'faults', 'input'];
    if (shaped) keys.push('shaping');
    if (scroll) keys.push('viewportDirection');
    const o = obj(parsed, keys, '$');
    const direction = scroll ? lit(field(o, 'viewportDirection', '$'), ['ltr', 'rtl'], '$.viewportDirection') : 'ltr';
    const platform = str(field(o, 'platform', '$'), '$.platform');
    const faults = decodeFaults(field(o, 'faults', '$'));
    const plant = shapingPlantOf(faults);
    if (plant !== '' && !shaped) fail(`$.faults.${plant} is a shaping plant, which acts only through the shaped measurer; the harness has only measurerFor's Ahem measurer`);
    const input = decodeInput(field(o, 'input', '$'));
    let m = measurerFor(platform);
    if (shaped && m.kind === 'ok') {
      const s = decodeShaping(field(o, 'shaping', '$'), '$.shaping');
      m = { kind: 'ok', platform, key: `shaped/${platform}`, measurer: latinScopedMeasurer(replayMeasurer(s, faults), faults.latinCheckSkipped), rules: m.rules };
    }
    if (m.kind !== 'ok') return `["refused",${q(m.code)}]`;
    const r = layoutWithFaults(input, m.measurer, faults);
    if (r.kind !== 'ok') {
      const u = r.unsupported;
      return `["unsupported",${q(u.code)},${q(u.nodeId)},${q(u.specSection)},${q(u.detail)}]`;
    }
    let out = `["ok",${q(m.key)},[`;
    r.boxes.forEach((b, i) => {
      if (i > 0) out += ',';
      out += `[${q(b.id)},${b.parent === null ? 'null' : q(b.parent)},${h(b.x)},${h(b.y)},${h(b.width)},${h(b.height)}]`;
    });
    out += '],[';
    let first = true;
    for (const [id, rect] of absoluteRects(r.boxes)) {
      if (!first) out += ',';
      first = false;
      out += `[${q(id)},${h(rect.x)},${h(rect.y)},${h(rect.width)},${h(rect.height)}]`;
    }
    return `${out}]${scroll ? scrollSuffix(input, m.measurer, direction, faults) : ''}${arrowSuffix(input, r.boxes, m.measurer)}]`;
  } catch (e) {
    if (e instanceof HarnessError) return `["harness-error",${q(e.detail)}]`;
    return '["threw"]';
  }
}

function arg(a: readonly JsonValue[], i: number): number {
  const v = a[i];
  if (v === undefined) return fail(`missing argument ${i}`);
  return hexBits(str(v, `$[${i}]`));
}

function unitsResult(name: string, a: readonly JsonValue[]): number {
  switch (name) {
    case 'fromCssPx':
      return fromCssPx(arg(a, 1));
    case 'fromDouble':
      return fromDouble(arg(a, 1));
    case 'fromPxRound':
      return fromPxRound(arg(a, 1));
    case 'fromPxCeil':
      return fromPxCeil(arg(a, 1));
    case 'snapBorderWidth':
      return snapBorderWidth(arg(a, 1), arg(a, 2));
    case 'percentOf':
      return percentOf(arg(a, 1) as LU, arg(a, 2));
    case 'roundFontMetricToWholePx':
      return roundFontMetricToWholePx(arg(a, 1));
    case 'platformFontSize':
      return platformFontSize(arg(a, 1));
    case 'textAdvance':
      return textAdvance(arg(a, 1), arg(a, 2));
    case 'lineHeightFromNumber':
      return lineHeightFromNumber(arg(a, 1), arg(a, 2));
    case 'growShare':
      return growShare(arg(a, 1) as LU, arg(a, 2), arg(a, 3) as FactorSum);
    case 'shrinkShare':
      return shrinkShare(arg(a, 1) as LU, arg(a, 2), arg(a, 3) as LU, arg(a, 4) as FactorSum);
    case 'fractionalFreeSpace':
      return fractionalFreeSpace(arg(a, 1) as LU, arg(a, 2) as FactorSum);
    case 'divInt':
      return divInt(arg(a, 1) as LU, arg(a, 2));
    case 'cumulativeShareRounded':
      return cumulativeShareRounded(arg(a, 1) as LU, arg(a, 2), arg(a, 3));
    // Extended corpus (units-m2): the zoom model, R2, the snap rule and R4.
    case 'fromFloatRound':
      return fromFloatRound(arg(a, 1));
    case 'zoomCssPx':
      return zoomCssPx(arg(a, 1), arg(a, 2));
    case 'zoomFontSize':
      return zoomFontSize(arg(a, 1), arg(a, 2));
    case 'zoomViewportPx':
      return zoomViewportPx(arg(a, 1), arg(a, 2));
    case 'snapEdge':
      return snapEdge(arg(a, 1) as LU);
    case 'cachedRangeWidth':
      return cachedRangeWidth(arg(a, 1), arg(a, 2), arg(a, 3));
    // Calc suite (units-calc): R6, the leaves of a calculation, float PixelsAndPercent, the stores and the double min and max steps.
    case 'viewportUnitBase':
      return viewportUnitBase(arg(a, 1), arg(a, 2));
    case 'viewportLeafPx':
      return viewportLeafPx(arg(a, 1), arg(a, 2), arg(a, 3));
    case 'emLeafPx':
      return emLeafPx(arg(a, 1), arg(a, 2), arg(a, 3));
    case 'pixelsAndPercentAt':
      return pixelsAndPercentAt(arg(a, 1), arg(a, 2), arg(a, 3));
    case 'cssLengthFixed':
      return cssLengthFixed(arg(a, 1));
    case 'clampLengthFloat':
      return clampLengthFloat(arg(a, 1));
    case 'floatInvert':
      return floatInvert(arg(a, 1));
    case 'doubleMinStep':
      return doubleMinStep(arg(a, 1), arg(a, 2));
    case 'doubleMaxStep':
      return doubleMaxStep(arg(a, 1), arg(a, 2));
    case 'calcToLu':
      return calcToLu(arg(a, 1), arg(a, 2) !== 0);
    case 'layoutRatioWidth': {
      const lr = layoutRatio(arg(a, 1), arg(a, 2));
      return lr === null ? -1 : lr.width;
    }
    case 'layoutRatioHeight': {
      const lr = layoutRatio(arg(a, 1), arg(a, 2));
      return lr === null ? -1 : lr.height;
    }
    case 'distributedOffset': {
      const v = a[1];
      if (v === undefined) return fail('missing mode');
      const mode = lit(v, ['space-between', 'space-around', 'space-evenly'], '$[1]') as DistributedMode;
      return distributedOffset(mode, arg(a, 2) as LU, arg(a, 3), arg(a, 4));
    }
    default:
      return fail(`unknown function ${name}`);
  }
}

// ---------------------------------------------------------------- paint suites (EMS)

/** count doubles from argument i on. */
function argList(a: readonly JsonValue[], i: number, count: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < count; k++) out.push(arg(a, i + k));
  return out;
}

/** A result list of doubles as bits. */
function numList(xs: readonly number[]): string {
  let out = '["ok",[';
  for (let k = 0; k < xs.length; k++) {
    if (k > 0) out += ',';
    out += h(xs[k] as number);
  }
  return `${out}]]`;
}

/** One radius length from arguments i (percent flag, 0 or 1) and i + 1 (value). */
function radiusLength(a: readonly JsonValue[], i: number): RadiusLength {
  const flag = arg(a, i);
  if (flag !== 0 && flag !== 1) return fail(`radius length flag ${flag} is not 0 or 1`);
  return { percent: flag === 1, value: arg(a, i + 1) };
}

/** One [percent, value] border-radius component of a hit fact. */
function factRadius(v: JsonValue, path: string): RadiusLength {
  const pair = arr(v, path);
  if (pair.length !== 2) return fail(`${path}: expected [percent, value]`);
  const value = num(item(pair, 1, path), path);
  if (value < 0) return fail(`${path}: radius ${value} is negative`);
  return { percent: bool(item(pair, 0, path), path), value };
}

/** Eight radius lengths from argument i on. */
function radiusLengths(a: readonly JsonValue[], i: number): RadiusLength[] {
  const out: RadiusLength[] = [];
  for (let k = 0; k < 8; k++) out.push(radiusLength(a, i + 2 * k));
  return out;
}

/** The radius faults from arguments i (radiusUnclamped) and i + 1 (innerRadiusNotReduced), each 0 or 1. */
function radiusFaults(a: readonly JsonValue[], i: number): RadiusFaults {
  return { radiusUnclamped: arg(a, i) !== 0, innerRadiusNotReduced: arg(a, i + 1) !== 0 };
}

/** The shadow faults from arguments i (spreadIgnored), i + 1 (sigmaHalfBlur) and i + 2 (shadowNotClippedOut). */
function shadowFaults(a: readonly JsonValue[], i: number): ShadowFaults {
  return { spreadIgnored: arg(a, i) !== 0, sigmaHalfBlur: arg(a, i + 1) !== 0, shadowNotClippedOut: arg(a, i + 2) !== 0 };
}

/** A shadow shape from arguments i (left, top, right, bottom, then eight radii). */
function shadowShape(a: readonly JsonValue[], i: number): ShadowShape {
  return { left: arg(a, i), top: arg(a, i + 1), right: arg(a, i + 2), bottom: arg(a, i + 3), radii: argList(a, i + 4, 8) };
}

/** A count at argument i, then that many shadows of ten arguments each (inset, x, y, blur, spread, r, g, b, a, wide). */
function shadowInputs(a: readonly JsonValue[], i: number): ShadowInput[] {
  const n = arg(a, i);
  const out: ShadowInput[] = [];
  for (let k = 0; k < n; k++) {
    const at = i + 1 + 10 * k;
    out.push({ inset: arg(a, at) !== 0, x: arg(a, at + 1), y: arg(a, at + 2), blur: arg(a, at + 3), spread: arg(a, at + 4), r: arg(a, at + 5), g: arg(a, at + 6), b: arg(a, at + 7), a: arg(a, at + 8), wide: arg(a, at + 9) !== 0 });
  }
  return out;
}

/** A count at argument i, then that many backdrop fills of sixteen arguments each (edges, eight radii, r, g, b, a). */
function backdropFills(a: readonly JsonValue[], i: number): BackdropFill[] {
  const n = arg(a, i);
  const out: BackdropFill[] = [];
  for (let k = 0; k < n; k++) {
    const at = i + 1 + 16 * k;
    out.push({ left: arg(a, at), top: arg(a, at + 1), right: arg(a, at + 2), bottom: arg(a, at + 3), radii: argList(a, at + 4, 8), r: arg(a, at + 12), g: arg(a, at + 13), b: arg(a, at + 14), a: arg(a, at + 15) });
  }
  return out;
}

/** Uint8Array semantics: a buffer of length n with v stored at index i, as its elements then the element read at i (-1 when absent). */
function bytesStore(n: number, i: number, v: number): string {
  const b = new Uint8Array(n);
  b[i] = v;
  const out: number[] = [];
  for (let k = 0; k < b.length; k++) out.push(readByte(b, k));
  out.push(readByte(b, i));
  return numList(out);
}

function readByte(b: Uint8Array, i: number): number {
  const v = b[i];
  return v === undefined ? -1 : v;
}

/** A shadow transform from arguments i (sx, sy, tx, ty, then layered as 0 or 1). */
function shadowTransformArg(a: readonly JsonValue[], i: number): ShadowTransform {
  return { sx: arg(a, i), sy: arg(a, i + 1), tx: arg(a, i + 2), ty: arg(a, i + 3), layered: arg(a, i + 4) !== 0 };
}

/** A shape result: its edges then its eight radii. */
function shapeResult(s: ShadowShape): string {
  const xs: number[] = [s.left, s.top, s.right, s.bottom];
  for (let k = 0; k < s.radii.length; k++) xs.push(s.radii[k] as number);
  return numList(xs);
}

/**
 * A layer result: its edges, its value count and a digest of its values (h = (h * 31 + v + 1) mod 2147483647, exact in double),
 * so a layer of thousands of values stays one short line while any changed value changes the line.
 */
function layerResult(l: ShadowLayer): string {
  let d = 0;
  for (let k = 0; k < l.rgba.length; k++) {
    const v = d * 31 + (l.rgba[k] as number) + 1;
    d = v - Math.floor(v / 2147483647) * 2147483647;
  }
  return numList([l.left, l.top, l.right, l.bottom, l.rgba.length, d]);
}

/**
 * One paint case, run through the units mode: ["paint:<feature>:<function>", arg...] in, the whole result line out; null for any
 * other name. Registration point (RT-13 style): each paint package adds one case per root; its vectors are
 * packages/layout/paint-vectors/<feature>/*.json.
 */
function paintResult(name: string, a: readonly JsonValue[]): string | null {
  if (a.length === 0) return fail(`paint case ${name} has no name`);
  if (name === 'paint:dash:selectBestDashGap') return `["ok",${h(selectBestDashGap(arg(a, 1), arg(a, 2), arg(a, 3)))}]`;
  if (name === 'paint:dash:borderNeedsSidePainter') return `["ok",${borderNeedsSidePainter(bitsList(a, 1), strList(a, 2), bitsList(a, 3)) ? 'true' : 'false'}]`;
  if (name === 'paint:dash:borderPaintOps') {
    const faults: DashFaults = { phase1: flagAt(a, 8), gapUnfitted: flagAt(a, 9) };
    return `["ok",[${commaList(borderPaintOps(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), bitsList(a, 5), strList(a, 6), bitsList(a, 7), faults).map(borderOpJson))}]]`;
  }
  if (name === 'paint:dash:outlineNeedsSidePainter') return `["ok",${outlineNeedsSidePainter(str(item(a, 1, '$'), '$[1]')) ? 'true' : 'false'}]`;
  if (name === 'paint:dash:outlinePaintOps') {
    const faults: DashFaults = { phase1: flagAt(a, 11), gapUnfitted: flagAt(a, 12) };
    return `["ok",[${commaList(outlinePaintOps(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), arg(a, 5), str(item(a, 6, '$'), '$[6]'), arg(a, 7), arg(a, 8), arg(a, 9), arg(a, 10), faults).map(borderOpJson))}]]`;
  }
  // PNT1-opacity-b: paint-group.ts.
  if (name === 'paint:group:groupComposite') return `["ok",${h(groupComposite(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), arg(a, 5), arg(a, 6), arg(a, 7), arg(a, 8), arg(a, 9), arg(a, 10) !== 0))}]`;
  if (name === 'paint:group:groupPack') return `["ok",${h(groupPack(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4)))}]`;
  if (name === 'paint:group:groupTileSize') return `["ok",${h(groupTileSize(arg(a, 1)))}]`;
  if (name === 'paint:group:groupTileIndex') return `["ok",${h(groupTileIndex(arg(a, 1), arg(a, 2)))}]`;
  if (name === 'paint:group:groupTileSpan') return numList(groupTileSpan(arg(a, 1), arg(a, 2)));
  // PNT1-opacity-b S2: the software layer's fill, fold alpha and fold item.
  if (name === 'paint:group:groupTileFoldIndex') return `["ok",${h(groupTileFoldIndex(bitsList(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), arg(a, 5)))}]`;
  if (name === 'paint:group:groupFoldAlpha') return `["ok",${h(groupFoldAlpha(arg(a, 1), arg(a, 2)))}]`;
  if (name === 'paint:group:groupFill') return `["ok",${h(groupFill(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), arg(a, 5), arg(a, 6), arg(a, 7), arg(a, 8)))}]`;
  if (name === 'paint:group:groupTileFolds') return `["ok",${groupTileFolds(bitsList(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), arg(a, 5)) ? 'true' : 'false'}]`;
  // PNT1-filter: paint-group.ts colour-matrix filters.
  if (name === 'paint:group:groupFilterMatrix') return numList(groupFilterMatrix(arg(a, 1), arg(a, 2)));
  if (name === 'paint:group:groupFilterMatrices') return numList(groupFilterMatrices(bitsList(a, 1)));
  if (name === 'paint:group:groupFilterComposite') return `["ok",${h(groupFilterComposite(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), arg(a, 5), arg(a, 6), arg(a, 7), arg(a, 8), bitsList(a, 9), arg(a, 10)))}]`;
  // PNT2: paint-transform.ts.
  if (name === 'paint:transform:resolveTransformOrigin') {
    const o = resolveTransformOrigin(decodeOrigin(item(a, 1, '$'), '$[1]'), arg(a, 2), arg(a, 3));
    return `["ok",[${h(o.x)},${h(o.y)}]]`;
  }
  if (name === 'paint:transform:transformFunctionsMatrix') return `["ok",${matrixJson(transformFunctionsMatrix(decodeOps(item(a, 1, '$'), '$[1]'), arg(a, 2), arg(a, 3), tableTrig(item(a, 4, '$'), '$[4]')))}]`;
  if (name === 'paint:transform:paintTransformMatrix') {
    return `["ok",${matrixJson(paintTransformMatrix(decodeOps(item(a, 1, '$'), '$[1]'), decodeOrigin(item(a, 2, '$'), '$[2]'), arg(a, 3), arg(a, 4), tableTrig(item(a, 5, '$'), '$[5]')))}]`;
  }
  if (name === 'paint:transform:transformAboutPoint') return `["ok",${matrixJson(transformAboutPoint(decodeMatrix(item(a, 1, '$'), '$[1]'), arg(a, 2), arg(a, 3)))}]`;
  if (name === 'paint:transform:mapPoint') {
    const p = mapPoint(decodeMatrix(item(a, 1, '$'), '$[1]'), arg(a, 2), arg(a, 3));
    return `["ok",[${h(p.x)},${h(p.y)}]]`;
  }
  // GEN-c: paint-marker.ts, a disc's or square's coverage over its device-px rect.
  if (name === 'paint:marker:symbolCoverage') return numList(symbolCoverage(str(item(a, 1, '$'), '$[1]'), arg(a, 2), arg(a, 3), arg(a, 4), arg(a, 5)));
  if (name === 'paint:radius:radiusComponent') return `["ok",${h(radiusComponent(radiusLength(a, 1), arg(a, 3), arg(a, 4)))}]`;
  if (name === 'paint:radius:resolveCornerRadii') return numList(resolveCornerRadii(radiusLengths(a, 1), arg(a, 17), arg(a, 18), arg(a, 19)));
  if (name === 'paint:radius:constrainCornerRadii') return numList(constrainCornerRadii(argList(a, 1, 8), arg(a, 9), arg(a, 10), radiusFaults(a, 11)));
  if (name === 'paint:radius:radiiRenderable') return `["ok",${radiiRenderable(argList(a, 1, 8), arg(a, 9), arg(a, 10)) ? 'true' : 'false'}]`;
  if (name === 'paint:radius:innerCornerRadii') return numList(innerCornerRadii(argList(a, 1, 8), argList(a, 9, 4), arg(a, 13), arg(a, 14), radiusFaults(a, 15)));
  if (name === 'paint:radius:roundedShape') return numList(roundedShape(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), arg(a, 5), arg(a, 6), argList(a, 7, 4), radiusLengths(a, 11), arg(a, 27), radiusFaults(a, 28)));
  if (name === 'paint:radius:outlineWidthPx') return `["ok",${h(outlineWidthPx(arg(a, 1), arg(a, 2)))}]`;
  if (name === 'paint:radius:outlineOffsetPx') return `["ok",${h(outlineOffsetPx(arg(a, 1), arg(a, 2)))}]`;
  if (name === 'paint:radius:outlineRings') return numList(outlineRings(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), argList(a, 5, 8), arg(a, 13), arg(a, 14), arg(a, 15) !== 0));
  if (name === 'paint:radius:doubleStripeWidth') return `["ok",${h(doubleStripeWidth(arg(a, 1), arg(a, 2) !== 0))}]`;
  if (name === 'paint:radius:borderDoubleRings') return numList(borderDoubleRings(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), argList(a, 5, 4), argList(a, 9, 8)));
  if (name === 'paint:radius:hasRoundedCorner') return `["ok",${hasRoundedCorner(argList(a, 1, 8)) ? 'true' : 'false'}]`;
  if (name === 'paint:shadow:spreadShape') return shapeResult(spreadShape(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), argList(a, 5, 8), arg(a, 13), shadowFaults(a, 14)));
  if (name === 'paint:shadow:shapeCoverage') return `["ok",${h(shapeCoverage(shadowShape(a, 1), arg(a, 13), arg(a, 14)))}]`;
  if (name === 'paint:shadow:shapeType') return `["ok",${q(shapeType(shadowShape(a, 1)))}]`;
  if (name === 'paint:shadow:blurredCoverage') {
    const m = blurredCoverage(shadowShape(a, 1), arg(a, 13), { left: arg(a, 14), top: arg(a, 15), right: arg(a, 16), bottom: arg(a, 17) });
    return layerResult({ left: m.bounds.left, top: m.bounds.top, right: m.bounds.right, bottom: m.bounds.bottom, rgba: m.data });
  }
  if (name === 'paint:shadow:outerShadowLayer') return layerResult(outerShadowLayer(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), argList(a, 5, 8), arg(a, 13) !== 0, shadowInputs(a, 14), arg(a, 15 + 10 * arg(a, 14)), shadowFaults(a, 16 + 10 * arg(a, 14))));
  if (name === 'paint:shadow:insetShadowLayer') return layerResult(insetShadowLayer(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), argList(a, 5, 4), argList(a, 9, 8), shadowInputs(a, 17), arg(a, 18 + 10 * arg(a, 17)), shadowFaults(a, 19 + 10 * arg(a, 17))));
  if (name === 'paint:shadow:outerShadowLayerOver') return layerResult(outerShadowLayerOver(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), argList(a, 5, 8), arg(a, 13) !== 0, shadowInputs(a, 14), arg(a, 15 + 10 * arg(a, 14)), shadowFaults(a, 16 + 10 * arg(a, 14)), backdropFills(a, 19 + 10 * arg(a, 14))));
  if (name === 'paint:shadow:outerShadowLayerMapped') return layerResult(outerShadowLayerMapped(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), argList(a, 5, 8), arg(a, 13) !== 0, shadowInputs(a, 14), arg(a, 15 + 10 * arg(a, 14)), shadowFaults(a, 16 + 10 * arg(a, 14)), shadowTransformArg(a, 19 + 10 * arg(a, 14))));
  if (name === 'paint:shadow:outerShadowLayerOverMapped') {
    const n = arg(a, 14);
    const fills = 19 + 10 * n;
    return layerResult(outerShadowLayerOverMapped(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), argList(a, 5, 8), arg(a, 13) !== 0, shadowInputs(a, 14), arg(a, 15 + 10 * n), shadowFaults(a, 16 + 10 * n), backdropFills(a, fills), shadowTransformArg(a, fills + 1 + 16 * arg(a, fills))));
  }
  if (name === 'paint:shadow:shadowTransform') {
    const m = shadowTransform(decodeOps(item(a, 1, '$'), '$[1]'), decodeOrigin(item(a, 2, '$'), '$[2]'), arg(a, 3), arg(a, 4), arg(a, 5), arg(a, 6), arg(a, 7), tableTrig(item(a, 8, '$'), '$[8]'));
    return numList([m.sx, m.sy, m.tx, m.ty, m.layered ? 1 : 0]);
  }
  if (name === 'paint:shadow:insetShadowLayerOver') return layerResult(insetShadowLayerOver(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), argList(a, 5, 4), argList(a, 9, 8), shadowInputs(a, 17), arg(a, 18 + 10 * arg(a, 17)), shadowFaults(a, 19 + 10 * arg(a, 17)), backdropFills(a, 22 + 10 * arg(a, 17))));
  if (name === 'paint:shadow:textShadowLayerOver') {
    // A glyph count n, n code points, n pen xs, size, baseline, the shadows, dpr, the faults and the backdrop.
    const n = arg(a, 1);
    const at = 4 + 2 * n;
    const k = arg(a, at);
    return layerResult(textShadowLayerOver(argList(a, 2, n), argList(a, 2 + n, n), arg(a, 2 + 2 * n), arg(a, 3 + 2 * n), shadowInputs(a, at), arg(a, at + 1 + 10 * k), shadowFaults(a, at + 2 + 10 * k), backdropFills(a, at + 5 + 10 * k)));
  }
  if (name === 'paint:shadow:backdropAt') {
    const fills = backdropFills(a, 1);
    const at = 2 + 16 * fills.length;
    return numList(backdropAt(fills, arg(a, at), arg(a, at + 1)));
  }
  if (name === 'paint:shadow:platformOver') return `["ok",${h(platformOver(arg(a, 1), arg(a, 2), arg(a, 3)))}]`;
  if (name === 'paint:shadow:encodeOver') return numList(encodeOver(arg(a, 1), arg(a, 2), arg(a, 3), arg(a, 4), arg(a, 5), arg(a, 6), arg(a, 7)));
  const gradient = gradientResult(name, a);
  if (gradient !== null) return gradient;
  return null;
}

/** Argument i: an array of numbers as bit patterns. */
function bitsList(a: readonly JsonValue[], i: number): number[] {
  return arr(item(a, i, '$'), `$[${i}]`).map((v) => hexBits(str(v, `$[${i}]`)));
}

/** Argument i: an array of strings. */
function strList(a: readonly JsonValue[], i: number): string[] {
  return arr(item(a, i, '$'), `$[${i}]`).map((v) => str(v, `$[${i}]`));
}

function flagAt(a: readonly JsonValue[], i: number): boolean {
  return bool(item(a, i, '$'), `$[${i}]`);
}

/** A border drawing operation: [op, side, alpha, antialias, [points]] with every number as bits. */
function borderOpJson(o: BorderOp): string {
  return `[${q(o.op)},${h(o.side)},${h(o.alpha)},${o.antialias ? 'true' : 'false'},[${commaList(o.points.map(h))}]]`;
}

function commaList(parts: readonly string[]): string {
  let out = '';
  for (const x of parts) out = out === '' ? x : `${out},${x}`;
  return out;
}

// PNT2 decoders: a length is [kind, px bits, percent bits]; an op [fn, x, y, angle bits, sx bits, sy bits]; a matrix [full, a..f bits];
// the trig table [[radians bits, sin bits, cos bits], ...] stands in for the platform's sin and cos, so every target reads the same values.
function decodeLength(v: JsonValue, path: string): LengthValue {
  const t = arr(v, path);
  if (t.length !== 3) return fail(`${path}: expected [kind, px, percent]`);
  const kind = lit(item(t, 0, path), ['px', 'percent', 'calc'], `${path}[0]`) as LengthValue['kind'];
  return { kind, px: hexBits(str(item(t, 1, path), `${path}[1]`)), percent: hexBits(str(item(t, 2, path), `${path}[2]`)) };
}

function decodeOrigin(v: JsonValue, path: string): TransformOrigin {
  const t = arr(v, path);
  if (t.length !== 2) return fail(`${path}: expected [x, y]`);
  return { x: decodeLength(item(t, 0, path), `${path}[0]`), y: decodeLength(item(t, 1, path), `${path}[1]`) };
}

function decodeOps(v: JsonValue, path: string): TransformOp[] {
  const out: TransformOp[] = [];
  arr(v, path).forEach((o, i) => {
    const at = `${path}[${i}]`;
    const t = arr(o, at);
    if (t.length !== 6) fail(`${at}: expected [fn, x, y, angle, sx, sy]`);
    const fn = lit(item(t, 0, at), ['translate', 'translateX', 'translateY', 'rotate', 'scale', 'scaleX', 'scaleY'], `${at}[0]`) as TransformFn;
    out.push({ fn, x: decodeLength(item(t, 1, at), `${at}[1]`), y: decodeLength(item(t, 2, at), `${at}[2]`), angle: hexBits(str(item(t, 3, at), at)), sx: hexBits(str(item(t, 4, at), at)), sy: hexBits(str(item(t, 5, at), at)) });
  });
  return out;
}

function decodeMatrix(v: JsonValue, path: string): Matrix2D {
  const t = arr(v, path);
  if (t.length !== 7) return fail(`${path}: expected [full, a, b, c, d, e, f]`);
  const n = (i: number): number => hexBits(str(item(t, i, path), `${path}[${i}]`));
  return { full: bool(item(t, 0, path), `${path}[0]`), a: n(1), b: n(2), c: n(3), d: n(4), e: n(5), f: n(6) };
}

type TrigEntry = { readonly radians: number; readonly sin: number; readonly cos: number };

function tableTrig(v: JsonValue, path: string): Trig {
  const table: TrigEntry[] = [];
  arr(v, path).forEach((e, i) => {
    const at = `${path}[${i}]`;
    const t = arr(e, at);
    if (t.length !== 3) fail(`${at}: expected [radians, sin, cos]`);
    table.push({ radians: hexBits(str(item(t, 0, at), at)), sin: hexBits(str(item(t, 1, at), at)), cos: hexBits(str(item(t, 2, at), at)) });
  });
  const find = (r: number): TrigEntry => {
    for (const e of table) if (e.radians === r) return e;
    return fail(`the trig table has no entry for ${bitsHex(r)}`);
  };
  return { sin: (r: number): number => find(r).sin, cos: (r: number): number => find(r).cos };
}

function matrixJson(m: Matrix2D): string {
  return `[${m.full ? 'true' : 'false'},${h(m.a)},${h(m.b)},${h(m.c)},${h(m.d)},${h(m.e)},${h(m.f)}]`;
}

// ---------------------------------------------------------------- paint suite: gradient (BG2)

function gradLength(v: JsonValue, path: string): LengthPct {
  const o = obj(v, ['unit', 'value'], path);
  return { unit: lit(field(o, 'unit', path), ['percent', 'px', 'end-percent', 'end-px'], `${path}.unit`) as LengthPct['unit'], value: numField(o, 'value', path) };
}

function gradColor(v: JsonValue, path: string): StopColor {
  const o = obj(v, ['r', 'g', 'b', 'alpha'], path);
  return { r: numField(o, 'r', path), g: numField(o, 'g', path), b: numField(o, 'b', path), alpha: numField(o, 'alpha', path) };
}

function gradStop(v: JsonValue, path: string): CssStop {
  const o = obj(v, ['color', 'unit', 'value'], path);
  return { color: gradColor(field(o, 'color', path), `${path}.color`), unit: lit(field(o, 'unit', path), ['auto', 'percent', 'px'], `${path}.unit`) as 'auto' | 'percent' | 'px', value: numField(o, 'value', path) };
}

const GRADIENT_KEYS: readonly string[] = ['radial', 'repeating', 'direction', 'angleDeg', 'slope', 'sideX', 'sideY', 'circle', 'extent', 'radiusX', 'radiusY', 'centerX', 'centerY', 'stops', 'oklab', 'stopColors'];

function gradImage(v: JsonValue, path: string): GradientImage {
  const o = obj(v, GRADIENT_KEYS, path);
  const stops: CssStop[] = [];
  arr(field(o, 'stops', path), `${path}.stops`).forEach((s, i) => {
    stops.push(gradStop(s, `${path}.stops[${i}]`));
  });
  if (stops.length < 2) fail(`${path}.stops: a gradient has at least two stops`);
  const stopColors: StopFloats[] = [];
  arr(field(o, 'stopColors', path), `${path}.stopColors`).forEach((c, i) => {
    const q4 = obj(c, ['r', 'g', 'b', 'a'], `${path}.stopColors[${i}]`);
    stopColors.push({ r: numField(q4, 'r', path), g: numField(q4, 'g', path), b: numField(q4, 'b', path), a: numField(q4, 'a', path) });
  });
  if (stopColors.length !== 0 && stopColors.length !== stops.length) fail(`${path}.stopColors: one per stop, or none`);
  return {
    radial: bool(field(o, 'radial', path), `${path}.radial`),
    repeating: bool(field(o, 'repeating', path), `${path}.repeating`),
    direction: lit(field(o, 'direction', path), ['default', 'angle', 'side'], `${path}.direction`) as 'default' | 'angle' | 'side',
    angleDeg: numField(o, 'angleDeg', path),
    slope: numField(o, 'slope', path),
    sideX: lit(field(o, 'sideX', path), ['none', 'left', 'right'], `${path}.sideX`) as 'none' | 'left' | 'right',
    sideY: lit(field(o, 'sideY', path), ['none', 'top', 'bottom'], `${path}.sideY`) as 'none' | 'top' | 'bottom',
    circle: bool(field(o, 'circle', path), `${path}.circle`),
    extent: lit(field(o, 'extent', path), ['closest-side', 'closest-corner', 'farthest-side', 'farthest-corner', 'explicit'], `${path}.extent`) as 'closest-side' | 'closest-corner' | 'farthest-side' | 'farthest-corner' | 'explicit',
    radiusX: gradLength(field(o, 'radiusX', path), `${path}.radiusX`),
    radiusY: gradLength(field(o, 'radiusY', path), `${path}.radiusY`),
    centerX: gradLength(field(o, 'centerX', path), `${path}.centerX`),
    centerY: gradLength(field(o, 'centerY', path), `${path}.centerY`),
    stops,
    oklab: bool(field(o, 'oklab', path), `${path}.oklab`),
    stopColors,
  };
}

function gradSize(v: JsonValue, path: string): SizeComponent {
  const o = obj(v, ['unit', 'value'], path);
  return { unit: lit(field(o, 'unit', path), ['auto', 'percent', 'px'], `${path}.unit`) as 'auto' | 'percent' | 'px', value: numField(o, 'value', path) };
}

const BOXES: readonly string[] = ['border-box', 'padding-box', 'content-box'];

function gradGeometry(v: JsonValue, path: string): LayerGeometry {
  const o = obj(v, ['sizeKind', 'sizeX', 'sizeY', 'positionX', 'positionY', 'repeatX', 'repeatY', 'origin', 'clip'], path);
  return {
    sizeKind: lit(field(o, 'sizeKind', path), ['length', 'cover', 'contain'], `${path}.sizeKind`) as 'length' | 'cover' | 'contain',
    sizeX: gradSize(field(o, 'sizeX', path), `${path}.sizeX`),
    sizeY: gradSize(field(o, 'sizeY', path), `${path}.sizeY`),
    positionX: gradLength(field(o, 'positionX', path), `${path}.positionX`),
    positionY: gradLength(field(o, 'positionY', path), `${path}.positionY`),
    repeatX: lit(field(o, 'repeatX', path), ['repeat', 'no-repeat'], `${path}.repeatX`) as RepeatKeyword,
    repeatY: lit(field(o, 'repeatY', path), ['repeat', 'no-repeat'], `${path}.repeatY`) as RepeatKeyword,
    origin: lit(field(o, 'origin', path), BOXES, `${path}.origin`) as BoxKeyword,
    clip: lit(field(o, 'clip', path), BOXES, `${path}.clip`) as BoxKeyword,
  };
}

function gradNumbers(v: JsonValue, n: number, path: string): number[] {
  const out: number[] = [];
  const items = arr(v, path);
  if (items.length !== n) fail(`${path}: expected ${n} numbers`);
  items.forEach((x, i) => {
    out.push(num(x, `${path}[${i}]`));
  });
  return out;
}

function gradPaint(v: JsonValue, path: string): BackgroundPaint {
  const o = obj(v, ['box', 'color', 'colorClip', 'layers', 'lastIsBottom', 'zoom', 'tileSize', 'layerX', 'layerY'], path);
  const b = obj(field(o, 'box', path), ['x', 'y', 'width', 'height', 'borders', 'padding', 'obscures'], `${path}.box`);
  const obscures: boolean[] = [];
  arr(field(b, 'obscures', path), `${path}.box.obscures`).forEach((x, i) => {
    obscures.push(bool(x, `${path}.box.obscures[${i}]`));
  });
  if (obscures.length !== 4) fail(`${path}.box.obscures: expected 4 flags`);
  const layers: BackgroundLayer[] = [];
  arr(field(o, 'layers', path), `${path}.layers`).forEach((l, i) => {
    const lo = obj(l, ['geometry', 'image'], `${path}.layers[${i}]`);
    layers.push({ geometry: gradGeometry(field(lo, 'geometry', path), `${path}.layers[${i}].geometry`), image: gradImage(field(lo, 'image', path), `${path}.layers[${i}].image`) });
  });
  return {
    box: { x: numField(b, 'x', path), y: numField(b, 'y', path), width: numField(b, 'width', path), height: numField(b, 'height', path), borders: gradNumbers(field(b, 'borders', path), 4, `${path}.box.borders`), padding: gradNumbers(field(b, 'padding', path), 4, `${path}.box.padding`), obscures },
    color: gradColor(field(o, 'color', path), `${path}.color`),
    colorClip: lit(field(o, 'colorClip', path), BOXES, `${path}.colorClip`) as BoxKeyword,
    layers,
    lastIsBottom: bool(field(o, 'lastIsBottom', path), `${path}.lastIsBottom`),
    zoom: numField(o, 'zoom', path),
    tileSize: numField(o, 'tileSize', path),
    layerX: numField(o, 'layerX', path),
    layerY: numField(o, 'layerY', path),
  };
}

/** The gradient suite: the exact arithmetic, Blink's gradient descriptor, and whole background rows; null for other names. */
function gradientResult(name: string, a: readonly JsonValue[]): string | null {
  switch (name) {
    case 'paint:gradient:sqrtF64':
      return `["ok",${h(sqrtF64(arg(a, 1)))}]`;
    case 'paint:gradient:hypotF32':
      return `["ok",${h(hypotF32(arg(a, 1), arg(a, 2)))}]`;
    case 'paint:gradient:fma64':
      return `["ok",${h(fma64(arg(a, 1), arg(a, 2), arg(a, 3)))}]`;
    case 'paint:gradient:cbrtF32':
      return `["ok",${h(cbrtF32(arg(a, 1)))}]`;
    case 'paint:gradient:decodeSrgb':
      return `["ok",${h(decodeSrgb(arg(a, 1)))}]`;
    case 'paint:gradient:encodeSrgb':
      return `["ok",${h(encodeSrgb(arg(a, 1)))}]`;
    case 'paint:gradient:compositedLayerOrigin':
      return `["ok",${h(compositedLayerOrigin(arg(a, 1), arg(a, 2), arg(a, 3) !== 0))}]`;
    case 'paint:gradient:gradientDesc': {
      const d = gradientDesc(gradImage(item(a, 1, '$'), '$[1]'), arg(a, 2), arg(a, 3), arg(a, 4));
      let out = `["ok",${d.modelled ? 'true' : 'false'},${h(d.p0x)},${h(d.p0y)},${h(d.p1x)},${h(d.p1y)},${h(d.r0)},${h(d.r1)},${h(d.aspect)},[`;
      for (let i = 0; i < d.offsets.length; i++) {
        const c = d.colors[i];
        if (c === undefined) return fail('a stop without a colour');
        out += `${i > 0 ? ',' : ''}[${h(d.offsets[i] as number)},${h(c.r)},${h(c.g)},${h(c.b)},${h(c.a)}]`;
      }
      return `${out}]]`;
    }
    case 'paint:gradient:backgroundRow': {
      // The whole row, every value as two hex digits, so native runs are compared byte for byte.
      const plan = planBackground(gradPaint(item(a, 1, '$'), '$[1]'), gradientFaults('none'));
      const row = backgroundRow(plan, arg(a, 2), gradientFaults('none'));
      let bytes = '';
      for (let i = 0; i < row.length; i++) {
        const x = row[i] as number;
        if (!(x >= 0 && x <= 255 && Math.floor(x) === x)) return fail(`row value ${i} is not a byte`);
        bytes += `${x < 16 ? '0' : ''}${x.toString(16)}`;
      }
      return `["ok",${plan.modelled ? 'true' : 'false'},${h(plan.left)},${h(plan.right)},${h(row.length)},${q(bytes)}]`;
    }
    default:
      return null;
  }
}


/** One units case: ["name", arg bits...] in, the result bits out. */
export function runUnitsCase(line: string): string {
  try {
    const a = arr(parseJson(line), '$');
    const first = a[0];
    if (first === undefined) return fail('empty case');
    const name = str(first, '$[0]');
    try {
      if (name === 'bytes:store') return bytesStore(arg(a, 1), arg(a, 2), arg(a, 3));
      const paint = paintResult(name, a);
      if (paint !== null) return paint;
      return `["ok",${h(unitsResult(name, a))}]`;
    } catch (e) {
      if (e instanceof HarnessError) throw e;
      return '["threw"]';
    }
  } catch (e) {
    if (e instanceof HarnessError) return `["harness-error",${q(e.detail)}]`;
    return '["threw"]';
  }
}

// ---------------------------------------------------------------- snap suite

function item(a: readonly JsonValue[], i: number, path: string): JsonValue {
  const v = a[i];
  if (v === undefined) return fail(`${path}: missing item ${i}`);
  return v;
}

/** A layout rect [id, parent or null, x, y, width, height], the LU as bits. */
function decodeRect(v: JsonValue, path: string): LayoutRect {
  const a = arr(v, path);
  if (a.length !== 6) return fail(`${path}: expected [id, parent, x, y, width, height]`);
  const p = item(a, 1, path);
  return {
    id: str(item(a, 0, path), path),
    parent: p.kind === 'null' ? null : str(p, path),
    x: hexBits(str(item(a, 2, path), path)) as LU,
    y: hexBits(str(item(a, 3, path), path)) as LU,
    width: hexBits(str(item(a, 4, path), path)) as LU,
    height: hexBits(str(item(a, 5, path), path)) as LU,
  };
}

/**
 * One snap case: {"dpr", "rects"} in, where rects is a layout result in zoomed LU at that DPR (the DPR only labels the case: LU are
 * 1/64 device px at every DPR); snapEdges out, every edge and size as bits.
 */
export function runSnapCase(line: string): string {
  try {
    const o = obj(parseJson(line), ['dpr', 'rects'], '$');
    hexBits(str(field(o, 'dpr', '$'), '$.dpr'));
    const rects = arr(field(o, 'rects', '$'), '$.rects').map((r, i): LayoutRect => decodeRect(r, `$.rects[${i}]`));
    try {
      let out = '["ok",[';
      snapEdges(rects).forEach((r, i) => {
        if (i > 0) out += ',';
        out += `[${q(r.id)},${h(r.left)},${h(r.top)},${h(r.right)},${h(r.bottom)},${h(r.width)},${h(r.height)}]`;
      });
      return `${out}]]`;
    } catch (e) {
      if (e instanceof HarnessError) throw e;
      return '["threw"]';
    }
  } catch (e) {
    if (e instanceof HarnessError) return `["harness-error",${q(e.detail)}]`;
    return '["threw"]';
  }
}

// ---------------------------------------------------------------- library suite

/** One sort item: a key with ties and the tag that shows the order ties keep. */
type SortItem = { readonly key: number; readonly tag: string };

function sortItem(v: JsonValue, path: string): SortItem {
  const pair = arr(v, path);
  const k = pair[0];
  const t = pair[1];
  if (k === undefined || t === undefined || pair.length !== 2) return fail(`${path}: expected [key, tag]`);
  return { key: hexBits(str(k, path)), tag: str(t, path) };
}

function libraryResult(op: string, a: readonly JsonValue[]): string {
  switch (op) {
    case 'round':
      return h(Math.round(arg(a, 1)));
    case 'trunc':
      return h(Math.trunc(arg(a, 1)));
    case 'floor':
      return h(Math.floor(arg(a, 1)));
    case 'ceil':
      return h(Math.ceil(arg(a, 1)));
    case 'fround':
      return h(Math.fround(arg(a, 1)));
    case 'isInteger':
      return Number.isInteger(arg(a, 1)) ? 'true' : 'false';
    case 'hex':
      return q(arg(a, 1).toString(16).toUpperCase());
    case 'sort': {
      const v = a[1];
      if (v === undefined) return fail('missing items');
      const items = arr(v, '$[1]').map((x): SortItem => sortItem(x, '$[1]'));
      let out = '';
      for (const it of [...items].sort((x, y) => x.key - y.key)) out += `${out === '' ? '' : ','}${q(it.tag)}`;
      return `[${out}]`;
    }
    case 'map': {
      const v = a[1];
      if (v === undefined) return fail('missing keys');
      const m = new Map<string, number>();
      arr(v, '$[1]').forEach((k, i) => {
        m.set(str(k, '$[1]'), i);
      });
      let out = '';
      for (const [k, i] of m) out += `${out === '' ? '' : ','}[${q(k)},${h(i)}]`;
      return `[${out}]`;
    }
    case 'codePoints': {
      const v = a[1];
      if (v === undefined) return fail('missing text');
      let out = '';
      for (const ch of str(v, '$[1]')) out += `${out === '' ? '' : ','}${h(ch.codePointAt(0) as number)}`;
      return `[${out}]`;
    }
    case 'equal': {
      const x = a[1];
      const y = a[2];
      if (x === undefined || y === undefined) return fail('missing strings');
      return str(x, '$[1]') === str(y, '$[2]') ? 'true' : 'false';
    }
    // rt suite (ANIM-a2, T047 section 3.2): the rt timing, easing, hold and interpolation reference on the rt vector inputs.
    case 'rt-timing':
      if (a.length !== 3) return fail('rt-timing: expected [op, timing, timeMs]');
      return rtTimingResult(rtTimingSpec(item(a, 1, '$'), '$[1]'), rtFinite(a, 2, '$'), 0);
    case 'rt-hold':
      if (a.length !== 4) return fail('rt-hold: expected [op, timing, timeMs, elapsedSeconds]');
      return rtTimingResult(rtTimingSpec(item(a, 1, '$'), '$[1]'), rtFinite(a, 2, '$'), rtFinite(a, 3, '$'));
    case 'rt-easing':
      if (a.length !== 3) return fail('rt-easing: expected [op, easing, timeMs]');
      return rtTimingResult(rtOneIteration(rtEasing(item(a, 1, '$'), '$[1]')), rtFinite(a, 2, '$'), 0);
    case 'rt-interp':
      return rtInterpResult(a);
    // ANIM-b (T065): held-time steps, keyframe samples, transition scripts and animation scripts.
    case 'rt-advance':
      return rtAdvanceResult(a);
    case 'rt-keyframes':
      return rtKeyframesResult(a);
    case 'rt-transitions':
      return rtTransitionsResult(a);
    case 'rt-animations':
      return rtAnimationsResult(a);
    // hit suite (SELD-R1b, T047 RT-9): the hit table, derived grid and answers of a layout vector's input.
    case 'rt-hit':
      return rtHitResult(a);
    // select suite (T154 slice 2a): carets, caret rects and selected text over a selection case's points and drags.
    case 'rt-select':
      return rtSelectResult(a);
    // animator suite (ANIM-b1 3b, T065 R16): the runtime animator over a frame case's tables and script.
    case 'rt-animator':
      return rtAnimatorResult(a);
    // interaction suite (SELD-R2, T064 R12): the interaction runtime over synthetic tables and an event script.
    case 'rt-interaction':
      return rtInteractionResult(a);
    // band suite (MQ-R1, T067 R4): a stylesheet's band table looked up at root sizes in whole device px.
    case 'rt-band':
      return rtBandResult(a);
    // pointer suite (MQ-R2, T067 R9): the Android pointer and hover readings of input devices' sources.
    case 'rt-pointer':
      return rtPointerResult(a);
    default:
      return fail(`unknown operation ${op}`);
  }
}

/** One library case: a library operation of the subset on edge inputs, so a prelude slip fails even where the engine does not reach it yet. */
export function runLibraryCase(line: string): string {
  try {
    const a = arr(parseJson(line), '$');
    const first = a[0];
    if (first === undefined) return fail('empty case');
    try {
      return `["ok",${libraryResult(str(first, '$[0]'), a)}]`;
    } catch (e) {
      if (e instanceof HarnessError) throw e;
      return '["threw"]';
    }
  } catch (e) {
    if (e instanceof HarnessError) return `["harness-error",${q(e.detail)}]`;
    return '["threw"]';
  }
}

// ---------------------------------------------------------------- rt suite (ANIM-a2)

/** The rt reference runs with no planted fault: the rt faults are proven against the Chrome oracle in TypeScript (ANIM-a). */
const RT_NO_FAULTS: RtFaults = {
  newtonIterations3: false,
  epsilon1e6: false,
  noSplineGuess: false,
  stepsIgnoreBeforeFlag: false,
  rotateViaMatrix: false,
  colorUnpremultiplied: false,
  holdTimeLost: false,
  heldTimeShortcut: false,
  noReversalShortening: false,
  perKeyframeEasingIgnored: false,
  nameChangeKeepsAnimation: false,
  pauseLosesPhase: false,
  pauseClockRuns: false,
  nonNegativeUnclamped: false,
};

/**
 * A finite rt number argument: the rt reference loops (fmod's doubling, the timing phases) assume finite inputs, so NaN or an
 * infinity is a harness error, never a computation (Macroscope 4153809247).
 */
function rtFinite(a: readonly JsonValue[], i: number, path: string): number {
  const v = arg(a, i);
  if (!Number.isFinite(v)) return fail(`${path}[${i}]: ${bitsHex(v)} is not a finite number`);
  return v;
}

/** An iteration count: finite and not negative, or +Infinity (the only infinity Web Animations allows); NaN is refused. */
function rtIterations(a: readonly JsonValue[], i: number, path: string): number {
  const v = arg(a, i);
  if (Number.isNaN(v) || v < 0) return fail(`${path}[${i}]: iterations ${bitsHex(v)} is not a non-negative number or +Infinity`);
  return v;
}

function rtStepPosition(v: JsonValue, path: string): StepPosition {
  const p = lit(v, ['jump-start', 'jump-end', 'jump-none', 'jump-both', 'start', 'end'], path);
  if (p === 'jump-start') return 'jump-start';
  if (p === 'jump-end') return 'jump-end';
  if (p === 'jump-none') return 'jump-none';
  if (p === 'jump-both') return 'jump-both';
  if (p === 'start') return 'start';
  return 'end';
}

/** An easing [kind, x1, y1, x2, y2, steps, position], every number as bits. */
function rtEasing(v: JsonValue, path: string): EasingSpec {
  const a = arr(v, path);
  if (a.length !== 7) return fail(`${path}: expected [kind, x1, y1, x2, y2, steps, position]`);
  const k = lit(item(a, 0, path), ['linear', 'cubic-bezier', 'steps'], path);
  const x1 = rtFinite(a, 1, path);
  const y1 = rtFinite(a, 2, path);
  const x2 = rtFinite(a, 3, path);
  const y2 = rtFinite(a, 4, path);
  const steps = rtFinite(a, 5, path);
  const position = rtStepPosition(item(a, 6, path), path);
  if (k === 'linear') return { kind: 'linear', x1, y1, x2, y2, steps, position };
  if (k === 'steps') return { kind: 'steps', x1, y1, x2, y2, steps, position };
  return { kind: 'cubic-bezier', x1, y1, x2, y2, steps, position };
}

function rtDirection(v: JsonValue, path: string): PlaybackDirection {
  const d = lit(v, ['normal', 'reverse', 'alternate', 'alternate-reverse'], path);
  if (d === 'normal') return 'normal';
  if (d === 'reverse') return 'reverse';
  if (d === 'alternate') return 'alternate';
  return 'alternate-reverse';
}

function rtFill(v: JsonValue, path: string): FillMode {
  const f = lit(v, ['none', 'forwards', 'backwards', 'both', 'auto'], path);
  if (f === 'none') return 'none';
  if (f === 'forwards') return 'forwards';
  if (f === 'backwards') return 'backwards';
  if (f === 'both') return 'both';
  return 'auto';
}

/** Effect timing [delayMs, endDelayMs, durationMs, iterations, iterationStart, direction, fill, easing], numbers as bits. */
function rtTimingSpec(v: JsonValue, path: string): EffectTimingSpec {
  const a = arr(v, path);
  if (a.length !== 8) return fail(`${path}: expected [delay, endDelay, duration, iterations, iterationStart, direction, fill, easing]`);
  return {
    delayMs: rtFinite(a, 0, path),
    endDelayMs: rtFinite(a, 1, path),
    durationMs: rtFinite(a, 2, path),
    iterations: rtIterations(a, 3, path),
    iterationStart: rtFinite(a, 4, path),
    direction: rtDirection(item(a, 5, path), `${path}[5]`),
    fill: rtFill(item(a, 6, path), `${path}[6]`),
    easing: easingFromSpec(rtEasing(item(a, 7, path), `${path}[7]`)),
  };
}

/** One 1000 ms iteration with fill both: the timing the easing records sample each timing function through. */
function rtOneIteration(e: EasingSpec): EffectTimingSpec {
  return { delayMs: 0, endDelayMs: 0, durationMs: 1000, iterations: 1, iterationStart: 0, direction: 'normal', fill: 'both', easing: easingFromSpec(e) };
}

function rtBits(v: number | null): string {
  return v === null ? 'null' : h(v);
}

/** An animation paused at timeMs at timeline time 0 and read elapsedSeconds later: [progress, currentIteration], bits or null. */
function rtTimingResult(spec: EffectTimingSpec, timeMs: number, elapsedSeconds: number): string {
  const t = computeTiming(spec, currentTimeAt(seekPaused(timeMs, 0, 1), elapsedSeconds, RT_NO_FAULTS), RT_NO_FAULTS);
  return `[${rtBits(t.progress)},${rtBits(t.currentIteration)}]`;
}

/** A length [kind, px, percent], numbers as bits. */
function rtLength(v: JsonValue, path: string): LengthValue {
  const a = arr(v, path);
  if (a.length !== 3) return fail(`${path}: expected [kind, px, percent]`);
  const k = lit(item(a, 0, path), ['px', 'percent', 'calc'], path);
  const px = rtFinite(a, 1, path);
  const percent = rtFinite(a, 2, path);
  if (k === 'px') return { kind: 'px', px, percent };
  if (k === 'percent') return { kind: 'percent', px, percent };
  return { kind: 'calc', px, percent };
}

function rtColor(v: JsonValue, path: string): LegacyColor {
  const a = arr(v, path);
  if (a.length === 8) return endpointColor(rtFinite(a, 0, path), rtFinite(a, 1, path), rtFinite(a, 2, path), rtFinite(a, 3, path), rtFinite(a, 4, path) === 1, rtFinite(a, 5, path), rtFinite(a, 6, path), rtFinite(a, 7, path), '');
  if (a.length !== 4) return fail(`${path}: expected [r, g, b, alpha] or [r, g, b, alpha, oklab, L, a, b]`);
  return { r: rtFinite(a, 0, path), g: rtFinite(a, 1, path), b: rtFinite(a, 2, path), alpha: rtFinite(a, 3, path), oklab: false, known: false, okL: 0, okA: 0, okB: 0, css: '' };
}

function rtTransformFn(v: JsonValue, path: string): TransformFn {
  const f = lit(v, ['translate', 'translateX', 'translateY', 'rotate', 'scale', 'scaleX', 'scaleY'], path);
  if (f === 'translate') return 'translate';
  if (f === 'translateX') return 'translateX';
  if (f === 'translateY') return 'translateY';
  if (f === 'rotate') return 'rotate';
  if (f === 'scale') return 'scale';
  if (f === 'scaleX') return 'scaleX';
  return 'scaleY';
}

/** A transform function [fn, x, y, angle, sx, sy]. */
function rtOp(v: JsonValue, path: string): TransformOp {
  const a = arr(v, path);
  if (a.length !== 6) return fail(`${path}: expected [fn, x, y, angle, sx, sy]`);
  return { fn: rtTransformFn(item(a, 0, path), path), x: rtLength(item(a, 1, path), `${path}[1]`), y: rtLength(item(a, 2, path), `${path}[2]`), angle: rtFinite(a, 3, path), sx: rtFinite(a, 4, path), sy: rtFinite(a, 5, path) };
}

/** An animated value [kind, number, length, color, ops]. */
function rtValue(v: JsonValue, path: string): AnimatedValue {
  const a = arr(v, path);
  if (a.length !== 5) return fail(`${path}: expected [kind, number, length, color, ops]`);
  const k = lit(item(a, 0, path), ['opacity', 'length', 'angle', 'color', 'transform'], path);
  const n = rtFinite(a, 1, path);
  const length = rtLength(item(a, 2, path), `${path}[2]`);
  const color = rtColor(item(a, 3, path), `${path}[3]`);
  const ops: TransformOp[] = [];
  arr(item(a, 4, path), `${path}[4]`).forEach((o, i) => {
    ops.push(rtOp(o, `${path}[4][${i}]`));
  });
  if (k === 'opacity') return { kind: 'opacity', number: n, length, color, ops };
  if (k === 'length') return { kind: 'length', number: n, length, color, ops };
  if (k === 'angle') return { kind: 'angle', number: n, length, color, ops };
  if (k === 'color') return { kind: 'color', number: n, length, color, ops };
  return { kind: 'transform', number: n, length, color, ops };
}

// fdlibm's __kernel_sin and __kernel_cos (k_sin.c, k_cos.c; V8 base/ieee754.cc) with a zero tail (x * y dropped), which are sin and cos for
// |x| <= pi/4. gfx::SinCosDegrees reduces every angle below 9e7 degrees to [0, 45] degrees first, so the rt suite needs no other
// argument; outside that range the harness fails the case rather than guess. The subset has no platform trigonometry (RT-4).
// fdlibm's notice: Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved. Developed at SunSoft, a Sun Microsystems, Inc.
// business. Permission to use, copy, modify, and distribute this software is freely granted, provided that this notice is preserved.
const RT_S1 = -1.66666666666666324348e-1;
const RT_S2 = 8.33333333332248946124e-3;
const RT_S3 = -1.98412698298579493134e-4;
const RT_S4 = 2.75573137070700676789e-6;
const RT_S5 = -2.50507602534068634195e-8;
const RT_S6 = 1.58969099521155010221e-10;
const RT_C1 = 4.16666666666666019037e-2;
const RT_C2 = -1.38888888888741095749e-3;
const RT_C3 = 2.48015872894767294178e-5;
const RT_C4 = -2.75573143513906633035e-7;
const RT_C5 = 2.08757232129817482790e-9;
const RT_C6 = -1.13596475577881948265e-11;

/** |x| as a comparison (the subset has no Math.abs). */
function rtMagnitude(x: number): number {
  return x < 0 ? -x : x;
}

/** fdlibm's |x| <= pi/4 test on the high word (ix <= 0x3fe921fb): every |x| below 0x3fe921fc00000000. */
function rtKernelDomain(x: number): void {
  if (!(rtMagnitude(x) < hexBits('3fe921fc00000000'))) fail(`rt trig argument ${bitsHex(x)} is outside [-pi/4, pi/4]`);
}

function rtSin(x: number): number {
  rtKernelDomain(x);
  if (rtMagnitude(x) < hexBits('3e40000000000000')) return x;
  const z = x * x;
  const v = z * x;
  const r = RT_S2 + z * (RT_S3 + z * (RT_S4 + z * (RT_S5 + z * RT_S6)));
  return x + v * (RT_S1 + z * r);
}

function rtCos(x: number): number {
  rtKernelDomain(x);
  const ax = rtMagnitude(x);
  if (ax < hexBits('3e40000000000000')) return 1.0;
  const z = x * x;
  const r = z * (RT_C1 + z * (RT_C2 + z * (RT_C3 + z * (RT_C4 + z * (RT_C5 + z * RT_C6)))));
  if (ax < hexBits('3fd3333300000000')) return 1.0 - (0.5 * z - z * r);
  // qx: 0.28125 above 0.78125, else |x| / 4 with its low word cleared (INSERT_WORDS(qx, ix - 0x00200000, 0)). Here |x| / 4 lies
  // in [2^-4, 2^-2), so clearing the low word keeps the multiples of 2^-24 or 2^-23 below it; each step is exact.
  const quarter = ax / 4;
  const unit = quarter < 0.125 ? 5.9604644775390625e-8 : 1.1920928955078125e-7;
  const qx = ax >= hexBits('3fe9000100000000') ? 0.28125 : Math.floor(quarter / unit) * unit;
  const hz = 0.5 * z - qx;
  const a = 1.0 - qx;
  return a - (hz - z * r);
}

const RT_TRIG: Trig = { sin: rtSin, cos: rtCos };

/** An interpolation read: [op, from, to, effectEasing, keyframeEasing, timeMs, boxWidth, boxHeight] -> [progress, value]. */
function rtInterpResult(a: readonly JsonValue[]): string {
  if (a.length !== 8) return fail('rt-interp: expected [op, from, to, effectEasing, keyframeEasing, timeMs, boxWidth, boxHeight]');
  const from = rtValue(item(a, 1, '$'), '$[1]');
  const to = rtValue(item(a, 2, '$'), '$[2]');
  const effect = rtEasing(item(a, 3, '$'), '$[3]');
  const keyframe = rtEasing(item(a, 4, '$'), '$[4]');
  if (keyframe.kind === 'steps') return fail('rt-interp: a steps keyframe easing is outside the rt vectors (linear or cubic-bezier only)');
  const t = computeTiming(rtOneIteration(effect), currentTimeAt(seekPaused(rtFinite(a, 5, '$'), 0, 1), 0, RT_NO_FAULTS), RT_NO_FAULTS);
  const p = t.progress === null ? 0 : t.progress;
  const local = keyframe.kind === 'cubic-bezier' ? solveBezier(cubicBezier(keyframe.x1, keyframe.y1, keyframe.x2, keyframe.y2), p, RT_NO_FAULTS) : p;
  const v = interpolateValue(from, to, local, RT_NO_FAULTS);
  return `[${rtBits(t.progress)},${q(v.refused ? 'refused' : serializeValue(v.value, rtFinite(a, 6, '$'), rtFinite(a, 7, '$'), RT_TRIG))}]`;
}

// ---------------------------------------------------------------- rt suite, ANIM-b (T065)

function rtRange(v: JsonValue, path: string): ValueRange {
  return lit(v, ['all', 'non-negative'], path) === 'all' ? 'all' : 'non-negative';
}

/** A seconds timing [delay, duration, iterations, direction, fill, easing], numbers as bits. */
function rtSeconds(v: JsonValue, path: string): SecondsTiming {
  const a = arr(v, path);
  if (a.length !== 6) return fail(`${path}: expected [delay, duration, iterations, direction, fill, easing]`);
  return { delay: rtFinite(a, 0, path), duration: rtFinite(a, 1, path), iterations: rtIterations(a, 2, path), direction: rtDirection(item(a, 3, path), `${path}[3]`), fill: rtFill(item(a, 4, path), `${path}[4]`), easing: easingFromSpec(rtEasing(item(a, 5, path), `${path}[5]`)) };
}

/** The value a block that does not set the property carries; groupFromRule never reads it. */
const RT_UNSET: AnimatedValue = { kind: 'opacity', number: 0, length: { kind: 'px', px: 0, percent: 0 }, color: { r: 0, g: 0, b: 0, alpha: 0, oklab: false, known: false, okL: 0, okA: 0, okB: 0, css: '' }, ops: [] };

/** An @keyframes rule's blocks [[offset, easing or null, value or null], ...]. */
function rtRule(v: JsonValue, path: string): RuleKeyframe[] {
  const out: RuleKeyframe[] = [];
  arr(v, path).forEach((b, i) => {
    const p = `${path}[${i}]`;
    const k = arr(b, p);
    if (k.length !== 3) fail(`${p}: expected [offset, easing, value]`);
    const e = item(k, 1, p);
    const value = item(k, 2, p);
    out.push({ offset: rtFinite(k, 0, p), hasEasing: e.kind !== 'null', easing: e.kind === 'null' ? LINEAR : easingFromSpec(rtEasing(e, `${p}[1]`)), sets: value.kind !== 'null', value: value.kind === 'null' ? RT_UNSET : rtValue(value, `${p}[2]`) });
  });
  return out;
}

/** Script steps [['s', state] or ['a', deltaMs], ...]. */
function rtSteps(v: JsonValue, path: string): ScriptStep[] {
  const out: ScriptStep[] = [];
  arr(v, path).forEach((s, i) => {
    const p = `${path}[${i}]`;
    const k = arr(s, p);
    if (k.length !== 2) fail(`${p}: expected [kind, number]`);
    const n = rtFinite(k, 1, p);
    if (lit(item(k, 0, p), ['s', 'a'], p) === 's') out.push({ kind: 'state', state: n, deltaMs: 0 });
    else out.push({ kind: 'advance', state: 0, deltaMs: n });
  });
  return out;
}

function rtShow(v: AnimatedValue, a: readonly JsonValue[], at: number): string {
  return serializeValue(v, rtFinite(a, at, '$'), rtFinite(a, at + 1, '$'), RT_TRIG);
}

/** Held-time steps: [op, [deltaMs, ...]] -> the current time in ms after each step. */
function rtAdvanceResult(a: readonly JsonValue[]): string {
  if (a.length !== 2) return fail('rt-advance: expected [op, deltas]');
  const deltas = arr(item(a, 1, '$'), '$[1]');
  let held = HELD_ZERO;
  let out = '';
  for (let i = 0; i < deltas.length; i++) {
    held = advanceHeld(held, rtFinite(deltas, i, '$[1]'), RT_NO_FAULTS);
    out += `${i > 0 ? ',' : ''}${h(held.seconds * 1000)}`;
  }
  return `[${out}]`;
}

/** A keyframe sample: [op, range, underlying, rule, timing, timeMs, boxWidth, boxHeight] -> [progress, value]. */
function rtKeyframesResult(a: readonly JsonValue[]): string {
  if (a.length !== 8) return fail('rt-keyframes: expected [op, range, underlying, rule, timing, timeMs, boxWidth, boxHeight]');
  const range = rtRange(item(a, 1, '$'), '$[1]');
  const underlying = rtValue(item(a, 2, '$'), '$[2]');
  const rule = rtRule(item(a, 3, '$'), '$[3]');
  const timing = rtSeconds(item(a, 4, '$'), '$[4]');
  const seconds = rtFinite(a, 5, '$') / 1000;
  const t = computeSecondsTiming({ delay: timing.delay, duration: timing.duration, iterations: timing.iterations, direction: timing.direction, fill: timing.fill, easing: LINEAR }, seconds, RT_NO_FAULTS);
  const v = sampleKeyframeEffect(timing, seconds, groupFromRule(rule, timing.easing), underlying, range, RT_NO_FAULTS);
  const value = v === null ? rtShow(underlying, a, 6) : v.refused ? 'refused' : rtShow(v.value, a, 6);
  return `[${rtBits(t.progress)},${q(value)}]`;
}

/** A transition script: [op, range, states [[value, [mode, delay, duration, easing]], ...], steps, boxWidth, boxHeight]. */
function rtTransitionsResult(a: readonly JsonValue[]): string {
  if (a.length !== 6) return fail('rt-transitions: expected [op, range, states, steps, boxWidth, boxHeight]');
  const states: TransitionState[] = [];
  arr(item(a, 2, '$'), '$[2]').forEach((s, i) => {
    const p = `$[2][${i}]`;
    const k = arr(s, p);
    if (k.length !== 2) fail(`${p}: expected [value, listing]`);
    const l = arr(item(k, 1, p), `${p}[1]`);
    if (l.length !== 4) fail(`${p}[1]: expected [mode, delay, duration, easing]`);
    const delay = rtFinite(l, 1, p);
    const duration = rtFinite(l, 2, p);
    const easing = easingFromSpec(rtEasing(item(l, 3, p), `${p}[1][3]`));
    const mode = lit(item(l, 0, p), ['listed', 'unlisted', 'initial'], p);
    let listing: TransitionListing = { mode: 'initial', delay, duration, easing };
    if (mode === 'listed') listing = { mode: 'listed', delay, duration, easing };
    else if (mode === 'unlisted') listing = { mode: 'unlisted', delay, duration, easing };
    states.push({ value: rtValue(item(k, 0, p), `${p}[0]`), listing });
  });
  let out = '';
  runTransitionScript(states, rtRange(item(a, 1, '$'), '$[1]'), rtSteps(item(a, 3, '$'), '$[3]'), RT_NO_FAULTS).forEach((r, i) => {
    out += `${i > 0 ? ',' : ''}[${q(rtShow(r.value, a, 4))},${r.durationMs === null ? 'null' : h(r.durationMs)}]`;
  });
  return `[${out}]`;
}

/** An animation script: [op, range, rules [[name, rule], ...], states [[base, [[name, hasKeyframes, paused, timing], ...]], ...], steps, boxWidth, boxHeight]. */
function rtAnimationsResult(a: readonly JsonValue[]): string {
  if (a.length !== 7) return fail('rt-animations: expected [op, range, rules, states, steps, boxWidth, boxHeight]');
  const rules: KeyframesRule[] = [];
  arr(item(a, 2, '$'), '$[2]').forEach((r, i) => {
    const p = `$[2][${i}]`;
    const k = arr(r, p);
    if (k.length !== 2) fail(`${p}: expected [name, rule]`);
    rules.push({ name: str(item(k, 0, p), p), keyframes: rtRule(item(k, 1, p), `${p}[1]`) });
  });
  const states: AnimationState[] = [];
  arr(item(a, 3, '$'), '$[3]').forEach((s, i) => {
    const p = `$[3][${i}]`;
    const k = arr(s, p);
    if (k.length !== 2) fail(`${p}: expected [base, entries]`);
    const entries: AnimationEntry[] = [];
    arr(item(k, 1, p), `${p}[1]`).forEach((e, j) => {
      const q2 = `${p}[1][${j}]`;
      const x = arr(e, q2);
      if (x.length !== 4) fail(`${q2}: expected [name, hasKeyframes, paused, timing]`);
      entries.push({ name: str(item(x, 0, q2), q2), hasKeyframes: bool(item(x, 1, q2), q2), paused: bool(item(x, 2, q2), q2), timing: rtSeconds(item(x, 3, q2), `${q2}[3]`) });
    });
    states.push({ base: rtValue(item(k, 0, p), `${p}[0]`), entries });
  });
  let out = '';
  runAnimationScript(states, rules, rtRange(item(a, 1, '$'), '$[1]'), rtSteps(item(a, 4, '$'), '$[4]'), RT_NO_FAULTS).forEach((r, i) => {
    let names = '';
    let times = '';
    let plays = '';
    r.names.forEach((n, j) => {
      names += `${j > 0 ? ',' : ''}${q(n)}`;
    });
    r.currentTimesMs.forEach((t, j) => {
      times += `${j > 0 ? ',' : ''}${h(t)}`;
    });
    r.playStates.forEach((ps, j) => {
      plays += `${j > 0 ? ',' : ''}${q(ps)}`;
    });
    out += `${i > 0 ? ',' : ''}[[${names}],[${times}],[${plays}],${q(rtShow(r.value, a, 5))}]`;
  });
  return `[${out}]`;
}

// ---------------------------------------------------------------- hit suite (SELD-R1b, T047 RT-9)

const HIT_TABLE_CLEAN: HitTableFaults = { pointerEventsNotInherited: false, transformIgnored: false, contextNotLayered: false, zIndexIgnored: false };
const HIT_CLEAN: HitFaults = { ignorePointerEventsNone: false, reversedOrder: false };
const HIT_NO_ORIGIN: TransformOrigin = { x: { kind: 'px', px: 0, percent: 0 }, y: { kind: 'px', px: 0, percent: 0 } };

/** A hit read: [op, platform, input, facts] -> the run-length encoded answers at every point of the input's derived grid. */
function rtHitResult(a: readonly JsonValue[]): string {
  if (a.length !== 4) return fail('rt-hit: expected [op, platform, input, facts]');
  const platform = str(item(a, 1, '$'), '$[1]');
  const input = decodeInput(item(a, 2, '$'));
  const facts = new Map<string, HitFact>();
  arr(item(a, 3, '$'), '$[3]').forEach((f, i) => {
    const path = `$[3][${i.toString(16)}]`;
    const g = arr(f, path);
    if (g.length !== 5 && g.length !== 8 && g.length !== 9 && g.length !== 10) return fail(`${path}: expected [id, pointerEvents, inherited, activation, radii], or those and [context, transform, origin], or those and otherContext, or those and z`);
    const pe = str(item(g, 1, path), path);
    if (pe !== 'auto' && pe !== 'none') return fail(`${path}: pointer-events ${pe} is not auto or none`);
    const rs = arr(item(g, 4, path), `${path}[4]`);
    if (rs.length !== 0 && rs.length !== 8) return fail(`${path}[4]: ${rs.length} radius components, not 0 or 8`);
    const radii: RadiusLength[] = [];
    for (let k = 0; k < rs.length; k++) radii.push(factRadius(item(rs, k, `${path}[4]`), `${path}[4][${k}]`));
    const painted = g.length >= 8;
    const otherContext = g.length >= 9 ? str(item(g, 8, path), `${path}[8]`) : '';
    const z = g.length === 10 ? num(item(g, 9, path), `${path}[9]`) : null;
    const context = painted ? bool(item(g, 5, path), `${path}[5]`) : false;
    const transform = painted ? decodeOps(item(g, 6, path), `${path}[6]`) : [];
    const origin = painted ? decodeOrigin(item(g, 7, path), `${path}[7]`) : HIT_NO_ORIGIN;
    facts.set(str(item(g, 0, path), path), { pointerEvents: pe, inherited: bool(item(g, 2, path), path), activation: bool(item(g, 3, path), path), radii, context, otherContext, transform, origin, z });
  });
  const m = measurerFor(platform);
  if (m.kind !== 'ok') return fail(`rt-hit: no measurer for ${platform}`);
  const t = hitTableOf(input, m.measurer, facts, HIT_TABLE_CLEAN);
  const zoom = input.devicePixelRatio * 64;
  return q(hitRuns(t, hitGrid(t, input.viewport.width * zoom, input.viewport.height * zoom), HIT_CLEAN));
}

// ---------------------------------------------------------------- select suite (T154 slice 2a)

/** A selection read: [op, platform, input, [body, paragraphs, unselectable, hidden, floats], points, drags] -> selectAnswers over the input's table. */
function rtSelectResult(a: readonly JsonValue[]): string {
  if (a.length !== 6) return fail('rt-select: expected [op, platform, input, facts, points, drags]');
  const platform = str(item(a, 1, '$'), '$[1]');
  const input = decodeInput(item(a, 2, '$'));
  const f = arr(item(a, 3, '$'), '$[3]');
  if (f.length !== 5) return fail('$[3]: expected [body, paragraphs, unselectable, hidden, floats]');
  const facts: SelectFacts = { body: str(item(f, 0, '$[3]'), '$[3][0]'), paragraphs: strList(f, 1), unselectable: strList(f, 2), hidden: strList(f, 3), floats: strList(f, 4) };
  const m = measurerFor(platform);
  if (m.kind !== 'ok') return fail(`rt-select: no measurer for ${platform}`);
  const t = selectionTableOf(input, m.measurer, facts);
  return q(selectAnswers(t, numbers(item(a, 4, '$'), '$[4]'), numbers(item(a, 5, '$'), '$[5]')));
}

// ---------------------------------------------------------------- animator suite (ANIM-b1 3b, T065 R16)

/** The animator runs with no planted fault: the runtime plants are proven against Chrome in packages/parity anim-frames. */
const AN_NO_FAULTS: AnimatorFaults = { transitionOnFirstStyle: false, displayNoneKeepsTransition: false, inheritedNotPropagated: false, neutralKeyframeStale: false };

function anEasingKind(v: JsonValue, path: string): EasingKind {
  const k = lit(v, ['linear', 'cubic-bezier', 'steps'], path);
  if (k === 'cubic-bezier') return 'cubic-bezier';
  if (k === 'steps') return 'steps';
  return 'linear';
}

function anEasing(v: JsonValue, path: string): EasingCode {
  const o = obj(v, ['kind', 'x1', 'y1', 'x2', 'y2', 'steps', 'position'], path);
  return { kind: anEasingKind(field(o, 'kind', path), `${path}.kind`), x1: numField(o, 'x1', path), y1: numField(o, 'y1', path), x2: numField(o, 'x2', path), y2: numField(o, 'y2', path), steps: numField(o, 'steps', path), position: rtStepPosition(field(o, 'position', path), `${path}.position`) };
}

function anValueKind(v: JsonValue, path: string): ValueKind {
  const k = lit(v, ['color', 'length', 'transform', 'none'], path);
  if (k === 'color') return 'color';
  if (k === 'length') return 'length';
  if (k === 'transform') return 'transform';
  return 'none';
}

/** A table length {kind, px, percent}. */
function anLength(v: JsonValue, path: string): LengthValue {
  const o = obj(v, ['kind', 'px', 'percent'], path);
  const k = lit(field(o, 'kind', path), ['px', 'percent', 'calc'], `${path}.kind`);
  const px = numField(o, 'px', path);
  const percent = numField(o, 'percent', path);
  if (k === 'px') return { kind: 'px', px, percent };
  if (k === 'percent') return { kind: 'percent', px, percent };
  return { kind: 'calc', px, percent };
}

/** A table transform function {fn, x, y, angle, sx, sy} (ANIM-b2). */
function anOp(v: JsonValue, path: string): TransformOp {
  const o = obj(v, ['fn', 'x', 'y', 'angle', 'sx', 'sy'], path);
  return { fn: rtTransformFn(field(o, 'fn', path), `${path}.fn`), x: anLength(field(o, 'x', path), `${path}.x`), y: anLength(field(o, 'y', path), `${path}.y`), angle: numField(o, 'angle', path), sx: numField(o, 'sx', path), sy: numField(o, 'sy', path) };
}

function anValue(v: JsonValue, path: string): ValueCode {
  const o = obj(v, ['kind', 'r', 'g', 'b', 'alpha', 'oklab', 'okL', 'okA', 'okB', 'css', 'px', 'percent', 'calc', 'ops'], path);
  return { kind: anValueKind(field(o, 'kind', path), `${path}.kind`), r: numField(o, 'r', path), g: numField(o, 'g', path), b: numField(o, 'b', path), alpha: numField(o, 'alpha', path), oklab: bool(field(o, 'oklab', path), `${path}.oklab`), okL: numField(o, 'okL', path), okA: numField(o, 'okA', path), okB: numField(o, 'okB', path), css: str(field(o, 'css', path), `${path}.css`), px: numField(o, 'px', path), percent: numField(o, 'percent', path), calc: bool(field(o, 'calc', path), `${path}.calc`), ops: arr(field(o, 'ops', path), `${path}.ops`).map((x, i): TransformOp => anOp(x, `${path}.ops[${i}]`)) };
}

function anMode(v: JsonValue, path: string): ListingMode {
  const k = lit(v, ['listed', 'unlisted', 'initial'], path);
  if (k === 'listed') return 'listed';
  if (k === 'unlisted') return 'unlisted';
  return 'initial';
}

function anTrackKind(v: JsonValue, path: string): TrackKind {
  const k = lit(v, ['length', 'color', 'transform'], path);
  if (k === 'length') return 'length';
  if (k === 'transform') return 'transform';
  return 'color';
}

function anRange(v: JsonValue, path: string): ValueRange {
  return lit(v, ['all', 'non-negative'], path) === 'all' ? 'all' : 'non-negative';
}

function anListing(v: JsonValue, path: string): ListingCode {
  const o = obj(v, ['present', 'mode', 'delay', 'duration', 'easing'], path);
  return { present: bool(field(o, 'present', path), `${path}.present`), mode: anMode(field(o, 'mode', path), `${path}.mode`), delay: numField(o, 'delay', path), duration: numField(o, 'duration', path), easing: anEasing(field(o, 'easing', path), `${path}.easing`) };
}

function anSlot(v: JsonValue, path: string): SlotTable {
  const o = obj(v, ['node', 'property', 'kind', 'range', 'values', 'listings'], path);
  return {
    node: str(field(o, 'node', path), `${path}.node`),
    property: str(field(o, 'property', path), `${path}.property`),
    kind: anTrackKind(field(o, 'kind', path), `${path}.kind`),
    range: anRange(field(o, 'range', path), `${path}.range`),
    values: arr(field(o, 'values', path), `${path}.values`).map((x, i): ValueCode => anValue(x, `${path}.values[${i}]`)),
    listings: arr(field(o, 'listings', path), `${path}.listings`).map((x, i): ListingCode => anListing(x, `${path}.listings[${i}]`)),
  };
}

function anEntry(v: JsonValue, path: string): EntryCode {
  const o = obj(v, ['name', 'hasKeyframes', 'paused', 'delay', 'duration', 'iterations', 'direction', 'fill', 'easing'], path);
  const iterations = field(o, 'iterations', path);
  return {
    name: str(field(o, 'name', path), `${path}.name`),
    hasKeyframes: bool(field(o, 'hasKeyframes', path), `${path}.hasKeyframes`),
    paused: bool(field(o, 'paused', path), `${path}.paused`),
    delay: numField(o, 'delay', path),
    duration: numField(o, 'duration', path),
    // JSON has no infinity: an infinite iteration count is the string "infinite".
    iterations: iterations.kind === 'str' ? (lit(iterations, ['infinite'], `${path}.iterations`) === 'infinite' ? 1 / 0 : 0) : num(iterations, `${path}.iterations`),
    direction: rtDirection(field(o, 'direction', path), `${path}.direction`),
    fill: rtFill(field(o, 'fill', path), `${path}.fill`),
    easing: anEasing(field(o, 'easing', path), `${path}.easing`),
  };
}

function anAnimation(v: JsonValue, path: string): AnimationTable {
  const o = obj(v, ['node', 'lists'], path);
  return { node: str(field(o, 'node', path), `${path}.node`), lists: arr(field(o, 'lists', path), `${path}.lists`).map((l, i): EntryCode[] => arr(l, `${path}.lists[${i}]`).map((e, j): EntryCode => anEntry(e, `${path}.lists[${i}][${j}]`))) };
}

function anKeyframeValue(v: JsonValue, path: string): KeyframeValue {
  const o = obj(v, ['property', 'value'], path);
  return { property: str(field(o, 'property', path), `${path}.property`), value: anValue(field(o, 'value', path), `${path}.value`) };
}

function anBlock(v: JsonValue, path: string): KeyframeBlock {
  const o = obj(v, ['offsets', 'hasEasing', 'easing', 'values'], path);
  return {
    offsets: arr(field(o, 'offsets', path), `${path}.offsets`).map((x, i): number => num(x, `${path}.offsets[${i}]`)),
    hasEasing: bool(field(o, 'hasEasing', path), `${path}.hasEasing`),
    easing: anEasing(field(o, 'easing', path), `${path}.easing`),
    values: arr(field(o, 'values', path), `${path}.values`).map((x, i): KeyframeValue => anKeyframeValue(x, `${path}.values[${i}]`)),
  };
}

function anKeyframes(v: JsonValue, path: string): KeyframesTable {
  const o = obj(v, ['name', 'blocks'], path);
  return { name: str(field(o, 'name', path), `${path}.name`), blocks: arr(field(o, 'blocks', path), `${path}.blocks`).map((x, i): KeyframeBlock => anBlock(x, `${path}.blocks[${i}]`)) };
}

function anRendered(v: JsonValue, path: string): RenderedTable {
  const o = obj(v, ['node', 'values'], path);
  return { node: str(field(o, 'node', path), `${path}.node`), values: arr(field(o, 'values', path), `${path}.values`).map((x, i): boolean => bool(x, `${path}.values[${i}]`)) };
}

function anBase(v: JsonValue, path: string): BaseTable {
  const o = obj(v, ['node', 'property', 'kind', 'range', 'values'], path);
  return {
    node: str(field(o, 'node', path), `${path}.node`),
    property: str(field(o, 'property', path), `${path}.property`),
    kind: anTrackKind(field(o, 'kind', path), `${path}.kind`),
    range: anRange(field(o, 'range', path), `${path}.range`),
    values: arr(field(o, 'values', path), `${path}.values`).map((x, i): ValueCode => anValue(x, `${path}.values[${i}]`)),
  };
}

function anRef(v: JsonValue, path: string): TrackRef {
  const o = obj(v, ['node', 'property'], path);
  return { node: str(field(o, 'node', path), `${path}.node`), property: str(field(o, 'property', path), `${path}.property`) };
}

function anClosure(v: JsonValue, path: string): ClosureTable {
  const o = obj(v, ['source', 'writes'], path);
  return { source: anRef(field(o, 'source', path), `${path}.source`), writes: arr(field(o, 'writes', path), `${path}.writes`).map((x, i): TrackRef => anRef(x, `${path}.writes[${i}]`)) };
}

/** A node's transform-origin per assignment {node, values: [{x, y}]} (ANIM-b2). */
function anOrigins(v: JsonValue, path: string): OriginTable {
  const o = obj(v, ['node', 'values'], path);
  const values = arr(field(o, 'values', path), `${path}.values`).map((x, i): TransformOrigin => {
    const at = `${path}.values[${i}]`;
    const p = obj(x, ['x', 'y'], at);
    return { x: anLength(field(p, 'x', at), `${at}.x`), y: anLength(field(p, 'y', at), `${at}.y`) };
  });
  return { node: str(field(o, 'node', path), `${path}.node`), values };
}

function anTables(v: JsonValue, path: string): AnimTables {
  const o = obj(v, ['assignments', 'slots', 'animations', 'keyframes', 'rendered', 'bases', 'closure', 'origins'], path);
  return {
    assignments: numField(o, 'assignments', path),
    slots: arr(field(o, 'slots', path), `${path}.slots`).map((x, i): SlotTable => anSlot(x, `${path}.slots[${i}]`)),
    animations: arr(field(o, 'animations', path), `${path}.animations`).map((x, i): AnimationTable => anAnimation(x, `${path}.animations[${i}]`)),
    keyframes: arr(field(o, 'keyframes', path), `${path}.keyframes`).map((x, i): KeyframesTable => anKeyframes(x, `${path}.keyframes[${i}]`)),
    rendered: arr(field(o, 'rendered', path), `${path}.rendered`).map((x, i): RenderedTable => anRendered(x, `${path}.rendered[${i}]`)),
    bases: arr(field(o, 'bases', path), `${path}.bases`).map((x, i): BaseTable => anBase(x, `${path}.bases[${i}]`)),
    closure: arr(field(o, 'closure', path), `${path}.closure`).map((x, i): ClosureTable => anClosure(x, `${path}.closure[${i}]`)),
    origins: arr(field(o, 'origins', path), `${path}.origins`).map((x, i): OriginTable => anOrigins(x, `${path}.origins[${i}]`)),
  };
}

/**
 * An animator script: [op, tables, inputs, initial, steps]; inputs are every assignment's engine input resolved at DPR 1, steps
 * ["event", assignment], ["advance", ms] or ["dump"]. Each dump gives the frame (node, property and the serialised value), the
 * colour writes with their closure as the device draws them, and the transform writes (ANIM-b2) the views' writer takes.
 */
function rtAnimatorResult(a: readonly JsonValue[]): string {
  if (a.length !== 5) return fail('rt-animator: expected [op, tables, inputs, initial, steps]');
  const t = anTables(item(a, 1, '$'), '$[1]');
  const inputs = arr(item(a, 2, '$'), '$[2]').map((x): LayoutInput => decodeInput(x));
  const initial = num(item(a, 3, '$'), '$[3]');
  let s: AnimatorState = animatorStart(t, inputs, initial, RT_NO_FAULTS, AN_NO_FAULTS);
  let out = '';
  arr(item(a, 4, '$'), '$[4]').forEach((step, i) => {
    const path = `$[4][${i.toString(16)}]`;
    const g = arr(step, path);
    const op = str(item(g, 0, path), path);
    if (op === 'event') s = animatorEvent(s, t, inputs, initial, num(item(g, 1, path), path), RT_NO_FAULTS, AN_NO_FAULTS);
    else if (op === 'advance') s = animatorAdvance(s, t, inputs, initial, num(item(g, 1, path), path), RT_NO_FAULTS, AN_NO_FAULTS);
    else if (op === 'dump') {
      const frame = animatorFrame(s, t, RT_NO_FAULTS);
      let values = '';
      for (const e of frame) values += `${values === '' ? '' : ','}[${q(e.node)},${q(e.property)},${q(serializeValue(e.value, 0, 0, RT_TRIG))}]`;
      let colors = '';
      for (const c of frameColors(frame, t, AN_NO_FAULTS)) colors += `${colors === '' ? '' : ','}[${q(c.node)},${q(c.property)},${h(c.rgba.r)},${h(c.rgba.g)},${h(c.rgba.b)},${h(c.rgba.alpha)}]`;
      // ANIM-b2: each transform write, its functions' fields and its origin as bits (lengths unresolved, as the views take them).
      const len = (l: LengthValue): string => `[${q(l.kind)},${h(l.px)},${h(l.percent)}]`;
      let transforms = '';
      for (const w of frameTransforms(s, t, frame)) {
        let ops = '';
        for (const o of w.ops) ops += `${ops === '' ? '' : ','}[${q(o.fn)},${len(o.x)},${len(o.y)},${h(o.angle)},${h(o.sx)},${h(o.sy)}]`;
        transforms += `${transforms === '' ? '' : ','}[${q(w.node)},[${ops}],${len(w.origin.x)},${len(w.origin.y)}]`;
      }
      out += `${out === '' ? '' : ','}[[${values}],[${colors}],[${transforms}]]`;
    } else fail(`${path}: unknown step ${op}`);
  });
  return `[${out}]`;
}

// ---------------------------------------------------------------- interaction suite (SELD-R2, T064 R12)

/** The interaction runtime runs with no planted fault: the plants are proven by the host trace check and the device traces. */
const IA_NO_FAULTS: InteractionFaults = {
  tapSetsHover: false,
  hoverWithoutAncestors: false,
  forcedSetsAncestors: false,
  focusOnNonFocusable: false,
  focusVisibleOnPointer: false,
  activeWithoutAncestors: false,
  activeStaysAfterRelease: false,
  focusAtTouchPress: false,
  rangeTapFocuses: false,
  hoverNotRecomputedAfterLayout: false,
  hoverExitOnPress: false,
};

function iaInt(v: JsonValue, path: string): number {
  const n = num(v, path);
  if (!Number.isInteger(n)) return fail(`${path}: ${bitsHex(n)} is not an integer`);
  return n;
}

function iaInts(o: JsonObj, k: string, path: string): number[] {
  return arr(field(o, k, path), `${path}.${k}`).map((x, i): number => iaInt(x, `${path}.${k}[${i}]`));
}

function iaBools(o: JsonObj, k: string, path: string): boolean[] {
  return arr(field(o, k, path), `${path}.${k}`).map((x, i): boolean => bool(x, `${path}.${k}[${i}]`));
}

function iaTables(v: JsonValue, path: string): InteractionTables {
  const o = obj(v, ['parent', 'focusable', 'touchConsumesTap', 'keyboardInput', 'chainOf', 'activeChainOf', 'pointerFocusOf', 'keyboardFocusOf', 'forcedHoverOf', 'forcedActiveOf', 'forcedFocusOf', 'forcedFocusVisibleOf', 'hoverValues', 'activeValues', 'focusValues', 'combos'], path);
  return {
    parent: iaInts(o, 'parent', path),
    focusable: iaBools(o, 'focusable', path),
    touchConsumesTap: iaBools(o, 'touchConsumesTap', path),
    keyboardInput: iaBools(o, 'keyboardInput', path),
    chainOf: iaInts(o, 'chainOf', path),
    activeChainOf: iaInts(o, 'activeChainOf', path),
    pointerFocusOf: iaInts(o, 'pointerFocusOf', path),
    keyboardFocusOf: iaInts(o, 'keyboardFocusOf', path),
    forcedHoverOf: iaInts(o, 'forcedHoverOf', path),
    forcedActiveOf: iaInts(o, 'forcedActiveOf', path),
    forcedFocusOf: iaInts(o, 'forcedFocusOf', path),
    forcedFocusVisibleOf: iaInts(o, 'forcedFocusVisibleOf', path),
    hoverValues: iaInt(field(o, 'hoverValues', path), `${path}.hoverValues`),
    activeValues: iaInt(field(o, 'activeValues', path), `${path}.activeValues`),
    focusValues: iaInt(field(o, 'focusValues', path), `${path}.focusValues`),
    combos: iaInts(o, 'combos', path),
  };
}

function iaForced(v: JsonValue, path: string): ForcedKind {
  const k = lit(v, ['none', 'hover', 'active', 'focus', 'focus-visible'], path);
  if (k === 'hover') return 'hover';
  if (k === 'active') return 'active';
  if (k === 'focus') return 'focus';
  if (k === 'focus-visible') return 'focus-visible';
  return 'none';
}

function iaElements(xs: readonly number[]): string {
  let out = '';
  for (const x of xs) out += `${out === '' ? '' : ','}${h(x)}`;
  return `[${out}]`;
}

/** One step of an interaction script: [kind, ...arguments]; each kind takes exactly its own arguments. */
function iaStep(t: InteractionTables, s: InteractionPointer, g: readonly JsonValue[], path: string): InteractionPointer {
  const op = str(item(g, 0, path), path);
  const want = op === 'move' || op === 'mouse-down' || op === 'touch-down' || op === 'touch-up' || op === 'key' || op === 'key-focus' || op === 'remap' || op === 'layout' ? 2 : op === 'force' ? 3 : 1;
  if (g.length !== want) return fail(`${path}: step ${op} expects ${want} items, got ${g.length}`);
  if (op === 'move') return pointerMoved(t, s, iaInt(item(g, 1, path), path));
  if (op === 'exit') return pointerExited(t, s);
  if (op === 'exit-start') return hoverExitStarted(t, s);
  if (op === 'frame') return interactionFrame(t, s);
  if (op === 'mouse-down') return mousePressed(t, s, iaInt(item(g, 1, path), path), IA_NO_FAULTS);
  if (op === 'mouse-up') return mouseReleased(t, s, IA_NO_FAULTS);
  if (op === 'touch-down') return touchPressed(t, s, iaInt(item(g, 1, path), path), IA_NO_FAULTS);
  if (op === 'touch-up') return touchReleased(t, s, iaInt(item(g, 1, path), path), IA_NO_FAULTS);
  if (op === 'touch-cancel') return touchCancelled(t, s, IA_NO_FAULTS);
  if (op === 'key') return keyPressed(t, s, bool(item(g, 1, path), path));
  if (op === 'key-focus') return keyboardFocused(t, s, iaInt(item(g, 1, path), path));
  if (op === 'remap') return remapPointer(t, s, arr(item(g, 1, path), path).map((x, i): number => iaInt(x, `${path}[1][${i}]`)));
  if (op === 'layout') return layoutChanged(t, s, iaInt(item(g, 1, path), path), IA_NO_FAULTS);
  if (op === 'force') return forcePseudo(t, s, iaForced(item(g, 1, path), path), iaInt(item(g, 2, path), path));
  return fail(`${path}: unknown step ${op}`);
}

/**
 * An interaction script: [op, tables, states, steps]. After each step the record is [hover matches, active matches, focus match,
 * focus-visible match, combination, state], every element index and number as bits.
 */
function rtInteractionResult(a: readonly JsonValue[]): string {
  if (a.length !== 4) return fail('rt-interaction: expected [op, tables, states, steps]');
  const t = iaTables(item(a, 1, '$'), '$[1]');
  checkInteractionTables(t, iaInt(item(a, 2, '$'), '$[2]'));
  let s: InteractionPointer = interactionStart();
  let out = '';
  arr(item(a, 3, '$'), '$[3]').forEach((step, i) => {
    const path = `$[3][${i.toString(16)}]`;
    s = iaStep(t, s, arr(step, path), path);
    out += `${out === '' ? '' : ','}[${iaElements(hoverMatches(t, s, IA_NO_FAULTS))},${iaElements(activeMatches(t, s, IA_NO_FAULTS))},${h(focusMatch(s))},${h(focusVisibleMatch(s))},${h(interactionCombo(t, s))},${h(interactionState(t, s))}]`;
  });
  return `[${out}]`;
}

// ---------------------------------------------------------------- band suite (MQ-R1, T067 R4)

function bandOp(v: JsonValue, path: string): BandOp {
  const t = str(v, path);
  if (t === 'lt' || t === 'le' || t === 'gt' || t === 'ge' || t === 'eq') return t;
  return fail(`${path}: unknown band operator ${t}`);
}

function bandFeature(v: JsonValue, path: string): BandFeature {
  const t = str(v, path);
  if (t === 'width' || t === 'height' || t === 'orientation' || t === 'aspect-ratio' || t === 'resolution' || t === 'pointer' || t === 'any-pointer' || t === 'hover' || t === 'any-hover' || t === 'prefers-reduced-motion' || t === 'prefers-color-scheme') return t;
  return fail(`${path}: unknown band feature ${t}`);
}

/** An atom [feature, keyword, [[op, value, num, den]...]], numbers as bits. */
function bandAtom(v: JsonValue, path: string): BandAtom {
  const a = arr(v, path);
  if (a.length !== 3) return fail(`${path}: expected [feature, keyword, comparisons]`);
  const kw = str(item(a, 1, path), `${path}[1]`);
  let k: BandKeyword = 'none';
  if (kw === 'portrait' || kw === 'landscape' || kw === 'none' || kw === 'any' || kw === 'coarse' || kw === 'fine' || kw === 'hover' || kw === 'no-preference' || kw === 'reduce' || kw === 'light' || kw === 'dark') k = kw;
  else return fail(`${path}[1]: unknown keyword ${kw}`);
  const comparisons: BandComparison[] = [];
  arr(item(a, 2, path), `${path}[2]`).forEach((c, i) => {
    const p = `${path}[2][${i.toString(16)}]`;
    const g = arr(c, p);
    if (g.length !== 4) fail(`${p}: expected [op, value, num, den]`);
    comparisons.push({ op: bandOp(item(g, 0, p), p), value: arg(g, 1), num: arg(g, 2), den: arg(g, 3) });
  });
  return { feature: bandFeature(item(a, 0, path), `${path}[0]`), comparisons, keyword: k };
}

/**
 * A band lookup: [op, [atoms, bands], sizes]; a size is [widthPx, heightPx, dpr] as bits, a band a list of truth values. Each size
 * gives its media width and height and the band index, as bits.
 */
function rtBandResult(a: readonly JsonValue[]): string {
  if (a.length !== 3) return fail('rt-band: expected [op, table, sizes]');
  const t = arr(item(a, 1, '$'), '$[1]');
  if (t.length !== 2) return fail('$[1]: expected [atoms, bands]');
  const atoms: BandAtom[] = [];
  arr(item(t, 0, '$[1]'), '$[1][0]').forEach((x, i) => atoms.push(bandAtom(x, `$[1][0][${i.toString(16)}]`)));
  const bands: boolean[][] = [];
  arr(item(t, 1, '$[1]'), '$[1][1]').forEach((x, i) => {
    const row: boolean[] = [];
    arr(x, `$[1][1][${i.toString(16)}]`).forEach((y, j) => row.push(bool(y, `$[1][1][${i.toString(16)}][${j.toString(16)}]`)));
    bands.push(row);
  });
  const table: BandTable = { atoms, bands };
  const noFaults: BandFaults = { bandBoundaryExclusive: false, primaryPointerFineFirst: false };
  let out = '';
  arr(item(a, 2, '$'), '$[2]').forEach((x, i) => {
    const p = `$[2][${i.toString(16)}]`;
    const g = arr(x, p);
    if (g.length !== 4) fail(`${p}: expected [widthPx, heightPx, dpr, readings]`);
    const w = arg(g, 0);
    const hh = arg(g, 1);
    const dpr = arg(g, 2);
    // MQ-R2: the readings as [pointer, hover, anyCoarse, anyFine, anyHover, reducedMotion, darkScheme].
    const r = arr(item(g, 3, p), `${p}[3]`);
    if (r.length !== 7) fail(`${p}[3]: expected [pointer, hover, anyCoarse, anyFine, anyHover, reducedMotion, darkScheme]`);
    const env: BandEnvironment = { dpr, pointer: str(item(r, 0, p), `${p}[3][0]`), hover: bool(item(r, 1, p), `${p}[3][1]`), anyCoarse: bool(item(r, 2, p), `${p}[3][2]`), anyFine: bool(item(r, 3, p), `${p}[3][3]`), anyHover: bool(item(r, 4, p), `${p}[3][4]`), reducedMotion: bool(item(r, 5, p), `${p}[3][5]`), darkScheme: bool(item(r, 6, p), `${p}[3][6]`) };
    out += `${out === '' ? '' : ','}[${h(mediaSize(w, dpr))},${h(mediaSize(hh, dpr))},${h(bandAtPx(table, w, hh, env, noFaults))}]`;
  });
  return `[${out}]`;
}

/**
 * The Android pointer readings: [op, devices]; a device is its getSources() as bits. The result is the primary pointer (0 none, 1
 * coarse, 2 fine), then hover, anyCoarse, anyFine and anyHover as 0 or 1, as bits.
 */
function rtPointerResult(a: readonly JsonValue[]): string {
  if (a.length !== 2) return fail('rt-pointer: expected [op, devices]');
  const sources: number[] = [];
  const devices = arr(item(a, 1, '$'), '$[1]');
  for (let i = 0; i < devices.length; i++) sources.push(arg(devices, i));
  const r = androidPointerReadings(sources, { bandBoundaryExclusive: false, primaryPointerFineFirst: false });
  const b = (x: boolean): string => h(x ? 1 : 0);
  return `[${h(r.pointer === 'coarse' ? 1 : r.pointer === 'fine' ? 2 : 0)},${b(r.hover)},${b(r.anyCoarse)},${b(r.anyFine)},${b(r.anyHover)}]`;
}

// ---------------------------------------------------------------- Markless plans

/**
 * A Markless page laid out on the device at its own size (Dragon parity markless-plan.ts writes the plan): the engine input of one
 * assignment, measured with the text shaping the build recorded at the device's ratio, and the geometry the hosts apply, as the
 * export computes it at build time (native-style-export.ts): every box's frame relative to its parent and border widths, every
 * text node's lines with its glyphs, every dashed border's operations, every scroll container's range and the page's.
 */
type PlanDensity = { readonly dpr: number; readonly calls: readonly ReplayCall[]; readonly fallbacks: readonly ReplayFallback[]; readonly metrics: Map<string, FontMetrics>; readonly ownMetrics: Map<string, boolean>; readonly lengths: Map<string, FontLengths> };
const PLAN_DASH_FAULTS: DashFaults = { phase1: false, gapUnfitted: false };
type PlanDashed = { readonly id: string; readonly styles: readonly string[]; readonly colors: readonly number[] };

function planFontKey(family: string, size: number): string {
  return `${family}@${bitsHex(size)}`;
}

/** A density's keys: fallbacks only when its text falls back. */
function planDensityKeys(v: JsonValue): readonly string[] {
  return v.kind === 'obj' && v.values.has('fallbacks') ? ['dpr', 'calls', 'fallbacks', 'metrics', 'lengths'] : ['dpr', 'calls', 'metrics', 'lengths'];
}

function planDensity(v: JsonValue, path: string): PlanDensity {
  const o = obj(v, planDensityKeys(v), path);
  const fallbacks: ReplayFallback[] = [];
  const recorded = o.values.get('fallbacks');
  if (recorded !== undefined) {
    arr(recorded, `${path}.fallbacks`).forEach((c, i) => {
      const at = `${path}.fallbacks[${i}]`;
      const a = arr(c, at);
      if (a.length !== 7) fail(`${at}: expected 7 fields, got ${a.length}`);
      fallbacks.push({
        face: str(a[0] as JsonValue, `${at}[0]`), text: str(a[1] as JsonValue, `${at}[1]`), start: num(a[2] as JsonValue, `${at}[2]`), end: num(a[3] as JsonValue, `${at}[3]`),
        script: str(a[4] as JsonValue, `${at}[4]`), language: str(a[5] as JsonValue, `${at}[5]`), got: str(a[6] as JsonValue, `${at}[6]`),
      });
    });
  }
  const calls: ReplayCall[] = [];
  arr(field(o, 'calls', path), `${path}.calls`).forEach((c, i) => {
    const at = `${path}.calls[${i}]`;
    const a = arr(c, at);
    if (a.length !== 10) fail(`${at}: expected 10 fields, got ${a.length}`);
    const item = (k: number): JsonValue => a[k] as JsonValue;
    const glyphs = numbers(item(9), `${at}[9]`);
    if (!Number.isInteger(glyphs.length / GLYPH_STRIDE)) fail(`${at}[9]: ${glyphs.length} integers are not whole glyph records of ${GLYPH_STRIDE}`);
    calls.push({
      face: str(item(0), `${at}[0]`), size: num(item(1), `${at}[1]`), text: str(item(2), `${at}[2]`), start: num(item(3), `${at}[3]`), end: num(item(4), `${at}[4]`),
      script: str(item(5), `${at}[5]`), rtl: bool(item(6), `${at}[6]`), language: str(item(7), `${at}[7]`), features: numbers(item(8), `${at}[8]`), glyphs,
    });
  });
  const metrics = new Map<string, FontMetrics>();
  const ownMetrics = new Map<string, boolean>();
  arr(field(o, 'metrics', path), `${path}.metrics`).forEach((m, i) => {
    const at = `${path}.metrics[${i}]`;
    const a = arr(m, at);
    const key = planFontKey(str(a[0] as JsonValue, `${at}[0]`), num(a[1] as JsonValue, `${at}[1]`));
    if (a.length === 2) {
      ownMetrics.set(key, false);
      return;
    }
    if (a.length !== 6) fail(`${at}: expected 2 or 6 fields, got ${a.length}`);
    ownMetrics.set(key, true);
    metrics.set(key, { ascent: num(a[2] as JsonValue, `${at}[2]`) as LU, descent: num(a[3] as JsonValue, `${at}[3]`) as LU, lineGap: num(a[4] as JsonValue, `${at}[4]`) as LU, normalGapAbove: num(a[5] as JsonValue, `${at}[5]`) as LU });
  });
  const lengths = new Map<string, FontLengths>();
  arr(field(o, 'lengths', path), `${path}.lengths`).forEach((m, i) => {
    const at = `${path}.lengths[${i}]`;
    const a = arr(m, at);
    if (a.length !== 5) fail(`${at}: expected 5 fields, got ${a.length}`);
    lengths.set(planFontKey(str(a[0] as JsonValue, `${at}[0]`), num(a[1] as JsonValue, `${at}[1]`)), { xHeight: num(a[2] as JsonValue, `${at}[2]`), capHeight: num(a[3] as JsonValue, `${at}[3]`), zeroWidth: num(a[4] as JsonValue, `${at}[4]`) });
  });
  return { dpr: num(field(o, 'dpr', path), `${path}.dpr`), calls, fallbacks, metrics, ownMetrics, lengths };
}

/** The device's measurer: the build's measurer replayed, each face's metrics and lengths as the build read them; anything else fails. */
function planMeasurer(faces: ReadonlyMap<string, FontData>, d: PlanDensity, live: GlyphShaper | null): TextMeasurer {
  const m = deviceShapedMeasurer(faces, live === null ? replayShaper(d.calls, d.fallbacks) : recordedOrLive(d.calls, d.fallbacks, live));
  return {
    metrics(font: TextFont): FontMetrics {
      const key = planFontKey(font.family, font.size);
      const own = d.ownMetrics.get(key);
      if (own === undefined) return fail(`the plan holds no metrics of ${font.family} at ${font.size} css px`);
      if (!own) return m.metrics(font);
      return d.metrics.get(key) as FontMetrics;
    },
    measure(text: string, font: TextFont): MeasureResult {
      return m.measure(text, font);
    },
    measureRange(text: string, start: number, end: number, font: TextFont): MeasureResult {
      return m.measureRange(text, start, end, font);
    },
    lengths(font: TextFont): FontLengths {
      const own = d.lengths.get(planFontKey(font.family, font.size));
      if (own === undefined) return fail(`the plan holds no lengths of ${font.family} at ${font.size} css px`);
      return own;
    },
    shaped(text: string, font: TextFont): ShapedItem {
      return m.shaped(text, font);
    },
    hasFace(family: string): boolean {
      return m.hasFace(family);
    },
  };
}

function edgeHex(e: Edges, scale: number): string {
  return `[${h((e.top / LU_PER_PX) * scale)},${h((e.right / LU_PER_PX) * scale)},${h((e.bottom / LU_PER_PX) * scale)},${h((e.left / LU_PER_PX) * scale)}]`;
}

function numsHex(xs: readonly number[]): string {
  let out = '[';
  xs.forEach((x, i) => {
    if (i > 0) out += ',';
    out += h(x);
  });
  return `${out}]`;
}

/** Every box's style by id, through controls and replaced leaves, as the export reads border widths from the unzoomed input. */
function planStyles(b: LayoutBox, out: Map<string, LayoutStyle>): void {
  out.set(b.id, b.style);
  for (const c of b.children) {
    if (c.kind === 'box') planStyles(c, out);
    else if (c.kind === 'control') planStyles(controlAsBox(c), out);
    else if (c.kind === 'replaced') out.set(c.id, c.style);
  }
}

/** Every text leaf's text by id, and each text marker's, of the unzoomed input (ahem-lines.ts cssFontSizes). */
function planTexts(b: LayoutBox, out: Map<string, string>): void {
  const m = b.marker;
  if (m !== null && m.kind === 'text' && m.text !== null) out.set(markerTextId(m.id), m.text);
  for (const c of b.children) {
    if (c.kind === 'box') planTexts(c, out);
    else if (c.kind === 'control') planTexts(controlAsBox(c), out);
    else if (c.kind !== 'replaced') planInlineTexts(c, out);
  }
}

function planInlineTexts(c: InlineChild, out: Map<string, string>): void {
  if (c.kind === 'text') out.set(c.id, c.text);
  else if (c.kind === 'inline') for (const k of c.children) planInlineTexts(k, out);
}

/** Border widths of every box of the zoomed input in whole device px (expected-dump.ts borderDevicePx). */
function planDeviceBorders(b: LayoutBox, dpr: number, out: Map<string, readonly number[]>): void {
  const e = resolveBorder(b.style, dpr);
  out.set(b.id, [e.top / LU_PER_PX, e.right / LU_PER_PX, e.bottom / LU_PER_PX, e.left / LU_PER_PX]);
  for (const c of b.children) {
    if (c.kind === 'box') planDeviceBorders(c, dpr, out);
    else if (c.kind === 'control') planDeviceBorders(controlAsBox(c), dpr, out);
    else if (c.kind === 'replaced') {
      const r = resolveBorder(c.style, dpr);
      out.set(c.id, [r.top / LU_PER_PX, r.right / LU_PER_PX, r.bottom / LU_PER_PX, r.left / LU_PER_PX]);
    }
  }
}

function isLineRect(r: LayoutRect): boolean {
  const parent = r.parent;
  if (parent === null) return false;
  const id = codePointsOf(r.id);
  const prefix = codePointsOf(`${parent}:line`);
  if (id.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) if ((id[i] as number) !== (prefix[i] as number)) return false;
  return true;
}

function codePointsOf(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) out.push(ch.codePointAt(0) as number);
  return out;
}

function sliceCodePoints(cps: readonly number[], start: number, end: number): number[] {
  const out: number[] = [];
  for (let i = start; i < end && i < cps.length; i++) out.push(cps[i] as number);
  return out;
}

type PlanEllipsis = { readonly x: number; readonly cps: readonly number[]; readonly font: TextFont };
/** start: the line's first code point in its text. */
type PlanLine = { readonly start: number; readonly cps: readonly number[]; readonly shifts: readonly number[]; readonly rect: LayoutRect; readonly snappedTop: number; readonly halfLeading: number; readonly ellipsis: PlanEllipsis | null };
/** memo: the session's kept lines of the text's leaf, which keep their written form too; null outside a session and for a marker. */
type PlanText = { readonly id: string; readonly textFont: TextFont; readonly lines: readonly PlanLine[]; readonly memo: TextLinesMemo | null };
/**
 * A text leaf's lines as a session keeps them: the measurer that broke them (measurerKey: one box object can be laid out by the
 * live and the recorded measurer), the container box and available width its lines were placed at (placeLines gives
 * the same lines for the same box object at the same width), the place of the leaf among the container's leaves, each of its line rects' absolute x, y, width, height and snapped top, the lines, and their written form once written.
 */
type TextLinesMemo = { readonly measured: string; readonly box: LayoutBox; readonly available: number; readonly leaf: number; readonly pieces: readonly number[]; readonly lines: readonly PlanLine[]; written: WrittenLines | null };
/** planLines' result and everything it reads besides the lines and their font, which the memo's leaf and placed lines fix. */
type WrittenLines = { readonly measured: string; readonly text: string; readonly x: number; readonly y: number; readonly out: string };
/** Whether a box id is a line rect of its parent (isLineRect), as a session judged it. */
type LineRectId = { readonly parent: string; readonly line: boolean };

/** Every text node's lines as the device places them (line-breaks.ts engineTextLines). */
function planTextLines(input: LayoutInput, measurer: TextMeasurer, boxes: readonly LayoutRect[], kept: KeptLayouts | null, lineRects: Map<LayoutRect, boolean>, session: MarklessSession | null, measured: string): PlanText[] {
  const abs = absoluteRects(boxes);
  const snappedList = snapEdges(boxes);
  const snappedTop = new Map<string, number>();
  boxes.forEach((b, i) => {
    snappedTop.set(b.id, (snappedList[i] as SnappedRect).top);
  });
  const zoomed = clampedInput(kept === null ? resolvedInput(input, measurer, NO_ENGINE_FAULTS) : resolvedInputKept(input, measurer, kept), boxes, measurer);
  const zBoxes = new Map<string, LayoutBox>();
  const zParent = new Map<string, string>();
  const textContainer = new Map<string, string>();
  const notText = new Map<string, boolean>();
  const markers = new Map<string, ListMarker>();
  const walkInline = (c: InlineChild, container: string): void => {
    if (c.kind === 'text') textContainer.set(c.id, container);
    else {
      notText.set(c.id, true);
      if (c.kind === 'inline') for (const k of c.children) walkInline(k, container);
    }
  };
  const walk = (b: LayoutBox): void => {
    notText.set(b.id, true);
    zBoxes.set(b.id, b);
    const mk = b.marker;
    if (mk !== null) {
      notText.set(mk.id, true);
      if (mk.kind === 'text') markers.set(markerTextId(mk.id), mk);
    }
    for (const c of b.children) {
      if (c.kind === 'box') {
        zParent.set(c.id, b.id);
        walk(c);
      } else if (c.kind === 'control') {
        zParent.set(c.id, b.id);
        walk(controlAsBox(c));
      } else if (c.kind === 'replaced') notText.set(c.id, true);
      else walkInline(c, b.id);
    }
  };
  walk(zoomed.root);
  const rects = new Map<string, LayoutRect>();
  for (const r of boxes) if (!lineRects.has(r)) rects.set(r.id, r);
  const widths = new Map<string, LU>();
  const contentWidth = (id: string): LU => {
    const hit = widths.get(id);
    if (hit !== undefined) return hit;
    const z = zBoxes.get(id);
    const r = rects.get(id);
    if (z === undefined || r === undefined) return fail(`no box ${id}`);
    const parent = zParent.get(id);
    const cb = parent === undefined ? fromCssPx(zoomed.viewport.width) : contentWidth(parent);
    const pad = resolvePadding(z.style, cb);
    const bor = resolveBorder(z.style, zoomed.devicePixelRatio);
    const w = (r.width - bor.left - bor.right - pad.left - pad.right) as LU;
    widths.set(id, w);
    return w;
  };
  const ctx: Ctx = kept === null ? newCtx(measurer, zoomed.devicePixelRatio, NO_ENGINE_FAULTS, NO_GRID_FAULTS, 'width') : keptCtx(measurer, zoomed.devicePixelRatio, kept);
  // Each text's line rects, in layout order.
  const linesOf = new Map<string, LayoutRect[]>();
  for (const b of boxes) {
    const parent = b.parent;
    if (parent === null || !lineRects.has(b)) continue;
    const had = linesOf.get(parent);
    if (had === undefined) linesOf.set(parent, [b]);
    else had.push(b);
  }
  const out: PlanText[] = [];
  for (const r of boxes) {
    if (lineRects.has(r)) continue;
    const listed = linesOf.get(r.id);
    const pieces: LayoutRect[] = listed === undefined ? [] : listed;
    const marker = markers.get(r.id);
    if (marker !== undefined) {
      const piece = pieces[0];
      const box = abs.get(marker.id);
      if (piece === undefined || pieces.length !== 1 || marker.text === null || box === undefined) return fail(`${r.id}: the text marker is not placed`);
      const a = abs.get(piece.id) as LayoutRect;
      out.push({ id: r.id, textFont: { family: marker.font.family, size: marker.font.size, letterSpacing: 0, wordSpacing: 0, smallCaps: false, variantNumeric: NORMAL_NUMERIC }, lines: [{ start: 0, cps: codePointsOf(marker.text), shifts: [], rect: a, snappedTop: snappedTop.get(piece.id) as number, halfLeading: a.y - box.y, ellipsis: null }], memo: null });
      continue;
    }
    const pId = textContainer.get(r.id);
    if (pId === undefined) {
      if (notText.has(r.id)) continue;
      return fail(`rect ${r.id} is not a node of the layout input`);
    }
    const p = zBoxes.get(pId);
    if (p === undefined) return fail(`text ${r.id} has no container`);
    const leaves = inlineLeaves(p);
    let li = -1;
    leaves.forEach((t, i) => {
      if (li < 0 && t.id === r.id) li = i;
    });
    if (li < 0) return fail(`no leaf ${r.id}`);
    const leaf = leaves[li] as TextLeaf;
    const available = contentWidth(pId);
    const placed = placeLines(ctx, p, available);
    const pieceNumbers: number[] = [];
    for (const piece of pieces) {
      const a = abs.get(piece.id);
      if (a === undefined) return fail(`${r.id}: line rect ${piece.id} is not placed`);
      pieceNumbers.push(a.x);
      pieceNumbers.push(a.y);
      pieceNumbers.push(a.width);
      pieceNumbers.push(a.height);
      pieceNumbers.push(snappedTop.get(piece.id) as number);
    }
    const had = session === null ? null : keptTextLines(session, leaf);
    if (had !== null && had.measured === measured && had.box === p && had.available === available && had.leaf === li && sameNumbers(had.pieces, pieceNumbers)) {
      out.push({ id: r.id, textFont: leafFontOf(leaf), lines: had.lines, memo: had });
      continue;
    }
    const scalars = codePointsOf(leaf.text);
    const own: PlanLine[] = [];
    let used = 0;
    for (const line of placed) {
      const mine: LinePiece[] = [];
      for (const q of line.pieces) if (q.leaf === li) mine.push(q);
      const first = mine[0];
      const last = mine[mine.length - 1];
      if (first === undefined || last === undefined) continue;
      const piece = pieces[used];
      let n = 0;
      for (const q of mine) n += q.truncated ? 2 : 1;
      if (piece === undefined || used + n > pieces.length) return fail(`${r.id}: the engine's breaks give more lines than its layout (${pieces.length})`);
      used += n;
      const a = abs.get(piece.id) as LayoutRect;
      const el = line.ellipsis;
      let ellipsis: PlanEllipsis | null = null;
      if (el !== null && el.leaf === li) ellipsis = { x: a.x + el.x - first.x, cps: codePointsOf(el.text), font: el.font };
      const cps: number[] = [];
      const shifts: number[] = [];
      for (const q of mine) {
        for (const c of sliceCodePoints(scalars, q.start, q.paintEnd)) cps.push(c);
        for (const s of q.shifts) shifts.push(s);
      }
      own.push({ start: first.start, cps, shifts, rect: a, snappedTop: snappedTop.get(piece.id) as number, halfLeading: first.top - line.top, ellipsis });
    }
    if (used !== pieces.length) return fail(`${r.id}: the engine's breaks give ${used} fragments, its layout ${pieces.length}`);
    let memo: TextLinesMemo | null = null;
    if (session !== null) {
      memo = { measured, box: p, available, leaf: li, pieces: pieceNumbers, lines: own, written: null };
      keepTextLines(session, leaf, memo);
    }
    out.push({ id: r.id, textFont: leafFontOf(leaf), lines: own, memo });
  }
  return out;
}

/** The lines the session keeps for this leaf since its text memos last turned, or before it; null if none. */
function keptTextLines(session: MarklessSession, leaf: TextLeaf): TextLinesMemo | null {
  const now = session.textMemos.get(leaf);
  if (now !== undefined) return now;
  const before = session.lastTextMemos.get(leaf);
  if (before === undefined) return null;
  keepTextLines(session, leaf, before);
  return before;
}

function keepTextLines(session: MarklessSession, leaf: TextLeaf, memo: TextLinesMemo): void {
  if (session.textMemoCount >= SESSION_LINE_TEXTS) {
    session.lastTextMemos = session.textMemos;
    session.textMemos = new Map();
    session.textMemoCount = 0;
  }
  session.textMemos.set(leaf, memo);
  session.textMemoCount++;
}

/** The boxes among `boxes` that are line rects of their parent (isLineRect), judged once per id and parent in a session. */
function lineRectsOf(boxes: readonly LayoutRect[], session: MarklessSession | null): Map<LayoutRect, boolean> {
  const out = new Map<LayoutRect, boolean>();
  for (const r of boxes) {
    const parent = r.parent;
    if (parent === null) continue;
    let line = false;
    const had = session === null ? undefined : session.lineRectIds.get(r.id);
    if (had !== undefined && had.parent === parent) line = had.line;
    else {
      line = isLineRect(r);
      if (session !== null) {
        if (session.lineRectCount >= SESSION_LINE_TEXTS * 4) {
          session.lineRectIds = new Map();
          session.lineRectCount = 0;
        }
        session.lineRectIds.set(r.id, { parent, line });
        session.lineRectCount++;
      }
    }
    if (line) out.set(r, true);
  }
  return out;
}

/** planLines of `t` in a session: the written form its leaf's kept lines hold when it was written from the same inputs. */
function writtenLines(session: MarklessSession, measured: string, t: PlanText, text: string, at: LayoutRect, m: TextMeasurer): string {
  const memo = t.memo;
  if (memo === null) return keptPlanLines(session, measured, t, text, at, m);
  const w = memo.written;
  if (w !== null && w.measured === measured && w.text === text && w.x === at.x && w.y === at.y) return w.out;
  const out = planLines(t, text, at, m);
  memo.written = { measured, text, x: at.x, y: at.y, out };
  return out;
}

/** A run of glyphs in one face at one size (native-style-export.ts runsOf), as [face, size, glyphs, xs]. */
function planRuns(faces: readonly string[], glyphs: readonly number[], xs: readonly number[], sizes: readonly number[]): string[] {
  const out: string[] = [];
  let face = '';
  let size = -1;
  let gs: number[] = [];
  let ps: number[] = [];
  const flush = (): void => {
    if (gs.length > 0) out.push(`[${q(face)},${h(size)},${numsHex(gs)},${numsHex(ps)}]`);
  };
  glyphs.forEach((g, j) => {
    const s = sizes[j] as number;
    const f = faces[j] as string;
    if (gs.length === 0 || s !== size || f !== face) {
      flush();
      face = f;
      size = s;
      gs = [];
      ps = [];
    }
    gs.push(g);
    ps.push(xs[j] as number);
  });
  flush();
  return out;
}

/** A text node's lines (native-style-export.ts textLines), as [[top, baseline, runs], ...] in device px from its frame. */
function planLines(t: PlanText, text: string, at: LayoutRect, m: TextMeasurer): string {
  const ascent = m.metrics(t.textFont).ascent / LU_PER_PX;
  const ax = at.x / LU_PER_PX;
  const ay = at.y / LU_PER_PX;
  let out = '[';
  t.lines.forEach((line, k) => {
    const start = line.start;
    const g = pieceGlyphs(m, text, t.textFont, start, start + line.cps.length);
    if (!g.ok) return fail(`${t.id} line ${k}: the shaped measurer refused its text: ${g.reason}`);
    const x0 = line.rect.x / LU_PER_PX - ax;
    const xs: number[] = [];
    g.xs.forEach((x, j) => {
      xs.push(x0 + x + (line.shifts.length === 0 ? 0 : (line.shifts[g.chars[j] as number] as number)));
    });
    const runs = planRuns(g.faces, g.glyphs, xs, g.sizes);
    const e = line.ellipsis;
    if (e !== null) {
      const d = pieceGlyphs(m, fromCodePoints(e.cps), e.font, 0, e.cps.length);
      if (!d.ok) return fail(`${t.id} line ${k} ellipsis: the shaped measurer refused its text: ${d.reason}`);
      const exs: number[] = [];
      for (const x of d.xs) exs.push(e.x / LU_PER_PX - ax + x);
      for (const r of planRuns(d.faces, d.glyphs, exs, d.sizes)) runs.push(r);
    }
    if (k > 0) out += ',';
    let joined = '';
    runs.forEach((run, i) => {
      joined += i > 0 ? `,${run}` : run;
    });
    out += `[${h(snapEdge((line.rect.y - line.halfLeading) as LU) - ay)},${h(line.snappedTop + ascent - ay)},[${joined}]]`;
  });
  return `${out}]`;
}

function fontKey(f: TextFont): string {
  const v = f.variantNumeric;
  return `${q(f.family)},${h(f.size)},${h(f.letterSpacing)},${h(f.wordSpacing)},${f.smallCaps ? 1 : 0},${q(v.figure)},${q(v.spacing)},${q(v.fraction)},${v.ordinal ? 1 : 0},${v.slashedZero ? 1 : 0}`;
}

/** Everything planLines reads besides its measurer, which `measured` names. */
function planLinesKey(measured: string, t: PlanText, text: string, at: LayoutRect): string {
  let key = `${measured};${fontKey(t.textFont)};${q(text)};${h(at.x)},${h(at.y)}`;
  for (const line of t.lines) {
    key += `;${line.start},${line.cps.length},${numsHex(line.shifts)},${h(line.rect.x)},${h(line.rect.y)},${h(line.snappedTop)},${h(line.halfLeading)}`;
    const e = line.ellipsis;
    if (e !== null) key += `,${h(e.x)},${q(fromCodePoints(e.cps))},${fontKey(e.font)}`;
  }
  return key;
}

/** planLines, reused from the session for the same inputs; the session keeps as many as its answers' turns allow. */
function keptPlanLines(session: MarklessSession, measured: string, t: PlanText, text: string, at: LayoutRect, m: TextMeasurer): string {
  const key = planLinesKey(measured, t, text, at);
  const now = session.lineTexts.get(key);
  if (now !== undefined) return now;
  const before = session.lastLineTexts.get(key);
  const out = before !== undefined ? before : planLines(t, text, at, m);
  if (session.lineTextCount >= SESSION_LINE_TEXTS) {
    session.lastLineTexts = session.lineTexts;
    session.lineTexts = new Map();
    session.lineTextCount = 0;
  }
  session.lineTexts.set(key, out);
  session.lineTextCount++;
  return out;
}

/** A dashed or dotted box's border operations (native-style-export.ts dashedBorder), or the empty string. */
function planDashed(d: PlanDashed, rect: LayoutRect, widths: readonly number[]): string {
  let dashed = false;
  d.styles.forEach((st, k) => {
    if ((st === 'dashed' || st === 'dotted') && (widths[k] as number) > 0 && (d.colors[k * 4 + 3] as number) > 0) dashed = true;
  });
  if (!dashed || !borderNeedsSidePainter(widths, d.styles, d.colors)) return '';
  const b = snapRect(rect);
  const ops = borderPaintOps(b.left, b.top, b.right, b.bottom, widths, d.styles, d.colors, PLAN_DASH_FAULTS);
  let out = `[[${h(b.left - rect.x / LU_PER_PX)},${h(b.top - rect.y / LU_PER_PX)}],[${h(b.width)},${h(b.height)}],${numsHex(widths)},[`;
  ops.forEach((o, i) => {
    if (i > 0) out += ',';
    const points: number[] = [];
    o.points.forEach((v, j) => {
      if (o.op === 'dot') points.push(j === 0 ? v - b.left : j === 1 ? v - b.top : v);
      else points.push(Math.floor(j / 2) * 2 === j ? v - b.left : v - b.top);
    });
    out += `[${q(o.op)},${o.side},${h(o.alpha)},${o.antialias ? 'true' : 'false'},${numsHex(points)}]`;
  });
  return `${out}]]`;
}

type PlanVariant = { readonly rootFontSize: number; readonly root: LayoutBox };
type PlanAssignmentParts = { readonly variant: number; readonly dashed: Map<string, PlanDashed>; readonly scrollers: Map<string, boolean>; readonly checkboxes: readonly string[]; readonly fields: readonly SlotField[]; readonly writes: readonly SlotWrite[]; readonly refusals: readonly SlotRefusal[] };

// ---------------------------------------------------------------- typed slots: style values that follow state (markless-slots.ts)

/** One number of a slot's piece: c + k·s by its rule; a piece's pieces are below zero, zero and up, and not finite (c alone). */
type SlotRule = { readonly rule: string; readonly c: number; readonly k: number };
type SlotLeaf = { readonly path: readonly JsonValue[]; readonly value: SlotRule };
type SlotPiece = { readonly refused: boolean; readonly template: JsonValue; readonly leaves: readonly SlotLeaf[] };
/** An engine-input style field of a box that follows a slot: the field's whole value per piece. */
type SlotField = { readonly slot: number; readonly node: string; readonly key: string; readonly pieces: readonly SlotPiece[] };
/** A number inside one of a node's writes (by its index in the node's writes) that follows a slot. */
type SlotWrite = { readonly slot: number; readonly node: string; readonly write: string; readonly path: readonly JsonValue[]; readonly pieces: readonly SlotRule[] };
/** A piece no sample of which compiles: a value there stops the layout with the reason. */
type SlotRefusal = { readonly slot: number; readonly piece: number; readonly reason: string };
/** A slot as the input declares it: its id and whether the app writes whole numbers only, the only values the build sampled it at. */
type PlanSlot = { readonly id: string; readonly integer: boolean };

function slotRule(v: JsonValue, path: string): SlotRule {
  const a = arr(v, path);
  if (a.length !== 3) fail(`${path}: expected [rule, c, k]`);
  const rule = str(a[0] as JsonValue, `${path}[0]`);
  if (rule !== 'line' && rule !== 'line32' && rule !== 'channel') fail(`${path}[0]: ${rule} is not a slot rule`);
  return { rule, c: num(a[1] as JsonValue, `${path}[1]`), k: num(a[2] as JsonValue, `${path}[2]`) };
}

function slotPath(v: JsonValue, path: string): JsonValue[] {
  const out: JsonValue[] = [];
  arr(v, path).forEach((p, i) => {
    if (p.kind !== 'str' && !(p.kind === 'num' && Number.isInteger(p.num) && p.num >= 0)) fail(`${path}[${i}]: expected a key or an index`);
    out.push(p);
  });
  return out;
}

function slotIndex(v: JsonValue, count: number, path: string): number {
  const n = num(v, path);
  if (!Number.isInteger(n) || n < 0 || n >= count) fail(`${path}: ${n} is not a slot of the plan`);
  return n;
}

function planSlots(plan: JsonObj): PlanSlot[] {
  const out: PlanSlot[] = [];
  if (!plan.values.has('slots')) return out;
  arr(field(plan, 'slots', '$.plan'), '$.plan.slots').forEach((v, i) => {
    const at = `$.plan.slots[${i}]`;
    const a = arr(v, at);
    if (a.length !== 2) fail(`${at}: expected [id, type]`);
    out.push({ id: str(a[0] as JsonValue, `${at}[0]`), integer: lit(a[1] as JsonValue, ['number', 'integer'], `${at}[1]`) === 'integer' });
  });
  if (out.length === 0) fail('$.plan.slots: a plan with slots names at least one');
  return out;
}

/** The line's slot values, one per slot of the plan; a fraction for an integer slot, which the build sampled at whole numbers only, is refused. */
function slotValues(o: JsonObj, slots: readonly PlanSlot[]): number[] {
  if (!o.values.has('slots')) {
    if (slots.length > 0) fail('$: the plan has slots and the line gives no values for them');
    return [];
  }
  return slotList(field(o, 'slots', '$'), slots, '$.slots');
}

/** One value per plan slot, each its bit pattern in hex; a fraction for an integer slot is refused by name. */
function slotList(v: JsonValue, slots: readonly PlanSlot[], path: string): number[] {
  const values: number[] = [];
  const given = arr(v, path);
  if (given.length !== slots.length) fail(`${path}: the line gives ${given.length} values and the plan has ${slots.length} slots`);
  given.forEach((g, i) => {
    const s = hexBits(str(g, `${path}[${i}]`));
    const slot = slots[i] as PlanSlot;
    if (slot.integer && Number.isFinite(s) && !Number.isInteger(s)) fail(`${path}: ${slot.id} at ${s} is not a whole number, and it is declared integer (the build sampled it at whole numbers only)`);
    values.push(s);
  });
  return values;
}

function slotFields(v: JsonValue, count: number, path: string): SlotField[] {
  const out: SlotField[] = [];
  arr(v, path).forEach((f, i) => {
    const at = `${path}[${i}]`;
    const a = arr(f, at);
    if (a.length !== 4) fail(`${at}: expected [slot, node, key, pieces]`);
    const pieces: SlotPiece[] = [];
    const ps = arr(a[3] as JsonValue, `${at}[3]`);
    if (ps.length !== 3) fail(`${at}[3]: expected 3 pieces`);
    ps.forEach((p, j) => {
      if (p.kind === 'null') {
        pieces.push({ refused: true, template: p, leaves: [] });
        return;
      }
      const pa = arr(p, `${at}[3][${j}]`);
      if (pa.length !== 2) fail(`${at}[3][${j}]: expected [template, leaves]`);
      const leaves: SlotLeaf[] = [];
      arr(pa[1] as JsonValue, `${at}[3][${j}][1]`).forEach((l, m) => {
        const lp = `${at}[3][${j}][1][${m}]`;
        const la = arr(l, lp);
        if (la.length !== 2) fail(`${lp}: expected [path, rule]`);
        const leaf: SlotLeaf = { path: slotPath(la[0] as JsonValue, `${lp}[0]`), value: slotRule(la[1] as JsonValue, `${lp}[1]`) };
        if (j === 2 && leaf.value.k !== 0) fail(`${lp}: a value that is not finite gives a fixed number`);
        if (jsonAt(pa[0] as JsonValue, leaf.path, lp).kind !== 'num') fail(`${lp}: the template holds no number there`);
        leaves.push(leaf);
      });
      pieces.push({ refused: false, template: pa[0] as JsonValue, leaves });
    });
    out.push({ slot: slotIndex(a[0] as JsonValue, count, `${at}[0]`), node: str(a[1] as JsonValue, `${at}[1]`), key: str(a[2] as JsonValue, `${at}[2]`), pieces });
  });
  return out;
}

function slotWrites(v: JsonValue, count: number, path: string): SlotWrite[] {
  const out: SlotWrite[] = [];
  arr(v, path).forEach((w, i) => {
    const at = `${path}[${i}]`;
    const a = arr(w, at);
    if (a.length !== 5) fail(`${at}: expected [slot, node, write, path, pieces]`);
    const write = str(a[2] as JsonValue, `${at}[2]`);
    const pieces: SlotRule[] = [];
    const ps = arr(a[4] as JsonValue, `${at}[4]`);
    if (ps.length !== 3) fail(`${at}[4]: expected 3 pieces`);
    ps.forEach((p, j) => {
      if (p.kind === 'null') {
        pieces.push({ rule: 'refused', c: 0, k: 0 });
        return;
      }
      const r = slotRule(p, `${at}[4][${j}]`);
      if (j === 2 && r.k !== 0) fail(`${at}[4][${j}]: a value that is not finite gives a fixed number`);
      pieces.push(r);
    });
    out.push({ slot: slotIndex(a[0] as JsonValue, count, `${at}[0]`), node: str(a[1] as JsonValue, `${at}[1]`), write, path: slotPath(a[3] as JsonValue, `${at}[3]`), pieces });
  });
  return out;
}

function slotRefusals(v: JsonValue, count: number, path: string): SlotRefusal[] {
  const out: SlotRefusal[] = [];
  arr(v, path).forEach((r, i) => {
    const at = `${path}[${i}]`;
    const a = arr(r, at);
    if (a.length !== 3) fail(`${at}: expected [slot, piece, reason]`);
    const piece = num(a[1] as JsonValue, `${at}[1]`);
    if (piece !== 0 && piece !== 1 && piece !== 2) fail(`${at}[1]: ${piece} is not a piece`);
    out.push({ slot: slotIndex(a[0] as JsonValue, count, `${at}[0]`), piece, reason: str(a[2] as JsonValue, `${at}[2]`) });
  });
  return out;
}

function refusedPiece(refusals: readonly SlotRefusal[], slot: number, piece: number, path: string): never {
  for (const r of refusals) if (r.slot === slot && r.piece === piece) return fail(`${path}: ${r.reason}`);
  return fail(`${path}: slot ${slot} has no rule for its value`);
}

function jsonAt(v: JsonValue, path: readonly JsonValue[], at: string): JsonValue {
  let cur = v;
  for (const p of path) {
    if (p.kind === 'str' && cur.kind === 'obj') cur = field(cur, p.text, at);
    else if (p.kind === 'num' && cur.kind === 'arr' && p.num < cur.items.length) cur = cur.items[p.num] as JsonValue;
    else return fail(`${at}: the template has no such part`);
  }
  return cur;
}

function jsonWith(v: JsonValue, path: readonly JsonValue[], from: number, value: JsonValue, keep: JsonKeep | null): JsonValue {
  if (from === path.length) return value;
  const p = path[from] as JsonValue;
  if (p.kind === 'str' && v.kind === 'obj') {
    const values = new Map<string, JsonValue>();
    for (const k of v.keys) values.set(k, k === p.text ? jsonWith(v.values.get(k) as JsonValue, path, from + 1, value, keep) : (v.values.get(k) as JsonValue));
    return keptJson(keep, 'slot', v, { kind: 'obj', keys: v.keys, values });
  }
  if (p.kind === 'num' && v.kind === 'arr') {
    const items: JsonValue[] = [];
    v.items.forEach((x, i) => {
      items.push(i === p.num ? jsonWith(x, path, from + 1, value, keep) : x);
    });
    return keptJson(keep, 'slot', v, { kind: 'arr', items });
  }
  return fail('a slot path leaves its template');
}

/** Chrome's 8-bit channel of an rgb() number: clamped, rounded half up (Blink lround over [0, 255]), as css/color.ts round8. */
function channel8(v: number): number {
  const r = Math.round(v < 0 ? 0 : v > 255 ? 255 : v);
  return r > 255 ? 255 : r;
}

function slotValue(r: SlotRule, piece: number, s: number): number {
  const v = piece === 2 ? r.c : r.c + r.k * s;
  if (r.rule === 'line32') return froundOf(v);
  if (r.rule === 'channel') return channel8(v);
  return v;
}

function slotPiece(s: number): number {
  if (!Number.isFinite(s)) return 2;
  return s < 0 ? 0 : 1;
}

function slotAt(values: readonly number[], slot: number, path: string): number {
  if (slot >= values.length) return fail(`${path}: the line gives no value for slot ${slot}`);
  return values[slot] as number;
}

/** The box `node` of an engine-input tree with its style field `key` set to `value`. */
function withStyleField(v: JsonValue, node: string, key: string, value: JsonValue, keep: JsonKeep | null): JsonValue {
  if (v.kind === 'arr') {
    const items: JsonValue[] = [];
    for (const x of v.items) items.push(withStyleField(x, node, key, value, keep));
    return keptJson(keep, 'slot', v, { kind: 'arr', items });
  }
  if (v.kind !== 'obj') return v;
  const id = v.values.get('id');
  const style = v.values.get('style');
  const values = new Map<string, JsonValue>();
  for (const k of v.keys) {
    const x = v.values.get(k) as JsonValue;
    if (k === 'style' && id !== undefined && id.kind === 'str' && id.text === node && style !== undefined && style.kind === 'obj') values.set(k, jsonWith(x, [{ kind: 'str', text: key }], 0, value, keep));
    else values.set(k, withStyleField(x, node, key, value, keep));
  }
  return keptJson(keep, 'slot', v, { kind: 'obj', keys: v.keys, values });
}

function slottedRoot(root: JsonValue, fields: readonly SlotField[], refusals: readonly SlotRefusal[], values: readonly number[], path: string, keep: JsonKeep | null): JsonValue {
  let out = root;
  for (const f of fields) {
    const s = slotAt(values, f.slot, path);
    const piece = f.pieces[slotPiece(s)] as SlotPiece;
    if (piece.refused) refusedPiece(refusals, f.slot, slotPiece(s), path);
    let patched = piece.template;
    for (const l of piece.leaves) {
      patched = jsonWith(patched, l.path, 0, { kind: 'num', num: slotValue(l.value, slotPiece(s), s) }, keep);
    }
    out = withStyleField(out, f.node, f.key, patched, keep);
  }
  return out;
}

function planObj(v: JsonValue): JsonObj {
  const keys: string[] = ['version', 'faces', 'densities', 'variants', 'assignments'];
  if (v.kind === 'obj' && v.values.has('slots')) keys.push('slots');
  if (v.kind === 'obj' && v.values.has('transformed')) keys.push('transformed');
  if (v.kind === 'obj' && v.values.has('uppercase')) keys.push('uppercase');
  if (v.kind === 'obj' && v.values.has('groups')) keys.push('groups');
  const plan = obj(v, keys, '$.plan');
  if (str(field(plan, 'version', '$.plan'), '$.plan.version') !== 'dragon.markless-plan/1') fail('$.plan.version: not dragon.markless-plan/1');
  planTransformed(plan);
  planUppercase(plan);
  return plan;
}

/** The text leaves the build lays out with a text-transform ($.plan.transformed), which a page text may not replace. */
function planTransformed(plan: JsonObj): Map<string, boolean> {
  const out = new Map<string, boolean>();
  if (!plan.values.has('transformed')) return out;
  for (const leaf of arr(field(plan, 'transformed', '$.plan'), '$.plan.transformed')) out.set(str(leaf, '$.plan.transformed'), true);
  return out;
}

/** The row text leaves the build lays out uppercase in every state and band ($.plan.uppercase): a phone uppercases a row's text for them. */
function planUppercase(plan: JsonObj): Map<string, boolean> {
  const out = new Map<string, boolean>();
  if (!plan.values.has('uppercase')) return out;
  const transformed = planTransformed(plan);
  for (const leaf of arr(field(plan, 'uppercase', '$.plan'), '$.plan.uppercase')) {
    const id = str(leaf, '$.plan.uppercase');
    if (!transformed.has(id)) fail(`$.plan.uppercase: ${id} is not in $.plan.transformed`);
    out.set(id, true);
  }
  return out;
}

/**
 * css-text-3 §2.1 text-transform: uppercase of a row's text as the build applies it (full case mapping, no language). Georgian is
 * refused, as the build refuses it: Chrome maps it back from the Mtavruli capitals. So are the letters whose case pair Unicode 14
 * to 16 added: the blocks Glagolitic, Latin Extended-D from U+A7C0, Vithkuqi and Garay, and U+0264, U+019B and U+1C8A. The build's
 * JavaScript and a recent phone map them, and an older phone's case data leaves them as typed.
 */
function rowUppercase(text: string, at: string): string {
  for (const c of text) {
    const cp = c.codePointAt(0) as number;
    if ((cp >= 0x10a0 && cp <= 0x10ff) || (cp >= 0x1c90 && cp <= 0x1cbf) || (cp >= 0x2d00 && cp <= 0x2d2f)) fail(`${at}: a row's text with text-transform: uppercase that holds Georgian is not supported`);
    if (cp === 0x264 || cp === 0x19b || cp === 0x1c8a || (cp >= 0x2c00 && cp <= 0x2c5f) || (cp >= 0xa7c0 && cp <= 0xa7ff) || (cp >= 0x10570 && cp <= 0x105bf) || (cp >= 0x10d40 && cp <= 0x10d8f)) fail(`${at}: a row's text with text-transform: uppercase that holds U+${cp.toString(16).toUpperCase()}, whose case pair a phone's Unicode data may not hold yet, is not supported`);
  }
  return text.toUpperCase();
}

function planFaces(plan: JsonObj): Map<string, FontData> {
  const faces = new Map<string, FontData>();
  arr(field(plan, 'faces', '$.plan'), '$.plan.faces').forEach((f, i) => {
    const at = `$.plan.faces[${i}]`;
    const fo = obj(f, ['id', 'data'], at);
    faces.set(str(field(fo, 'id', at), `${at}.id`), fontData(field(fo, 'data', at), `${at}.data`));
  });
  return faces;
}

function planVariant(plan: JsonObj, vi: number): PlanVariant {
  return slottedVariant(plan, vi, [], [], [], null);
}

/** A variant with every slot field written in at its slot's value. */
function slottedVariant(plan: JsonObj, vi: number, fields: readonly SlotField[], refusals: readonly SlotRefusal[], values: readonly number[], keep: JsonKeep | null): PlanVariant {
  const variants = arr(field(plan, 'variants', '$.plan'), '$.plan.variants');
  if (!Number.isInteger(vi) || vi < 0 || vi >= variants.length) fail(`$.plan.variants: ${vi} is not a variant`);
  const at = `$.plan.variants[${vi}]`;
  const vo = obj(variants[vi] as JsonValue, ['rootFontSize', 'root'], at);
  const rootValue = slottedRoot(field(vo, 'root', at), fields, refusals, values, '$.slots', keep);
  if (rootValue.kind !== 'obj' || kindOf(rootValue, `${at}.root`) !== 'box') return fail(`${at}.root: expected a box`);
  return { rootFontSize: numField(vo, 'rootFontSize', at), root: decodeBox(rootValue, `${at}.root`, keep) };
}

function planAssignment(plan: JsonObj, k: number): PlanAssignmentParts {
  const assignments = arr(field(plan, 'assignments', '$.plan'), '$.plan.assignments');
  if (!Number.isInteger(k) || k < 0 || k >= assignments.length) fail(`$.assignment: ${k} is not an assignment of the plan`);
  const path = `$.plan.assignments[${k}]`;
  const count = planSlots(plan).length;
  const slotted = (assignments[k] as JsonValue).kind === 'obj' && (assignments[k] as JsonObj).values.has('slotFields');
  if (slotted !== count > 0) fail(`${path}: ${count > 0 ? 'the plan has slots and the assignment binds none' : 'the assignment binds slots the plan does not have'}`);
  const boxed = (assignments[k] as JsonValue).kind === 'obj' && (assignments[k] as JsonObj).values.has('checkboxes');
  const keys: string[] = ['variant', 'dashed', 'scroll'];
  if (boxed) keys.push('checkboxes');
  if (slotted) {
    keys.push('slotFields');
    keys.push('slotWrites');
    keys.push('slotRefusals');
  }
  const ao = obj(assignments[k] as JsonValue, keys, path);
  const variant = numField(ao, 'variant', path);
  const variants = arr(field(plan, 'variants', '$.plan'), '$.plan.variants');
  if (!Number.isInteger(variant) || variant < 0 || variant >= variants.length) fail(`${path}.variant: ${variant} is not a variant`);
  const dashed = new Map<string, PlanDashed>();
  arr(field(ao, 'dashed', path), `${path}.dashed`).forEach((d, i) => {
    const at = `${path}.dashed[${i}]`;
    const a = arr(d, at);
    if (a.length !== 3) fail(`${at}: expected 3 fields`);
    const styles: string[] = [];
    for (const s of arr(a[1] as JsonValue, `${at}[1]`)) styles.push(str(s, `${at}[1]`));
    dashed.set(str(a[0] as JsonValue, `${at}[0]`), { id: str(a[0] as JsonValue, `${at}[0]`), styles, colors: numbers(a[2] as JsonValue, `${at}[2]`) });
  });
  const scrollers = new Map<string, boolean>();
  for (const s of arr(field(ao, 'scroll', path), `${path}.scroll`)) scrollers.set(str(s, `${path}.scroll`), true);
  const checkboxes: string[] = [];
  if (boxed) {
    for (const c of arr(field(ao, 'checkboxes', path), `${path}.checkboxes`)) checkboxes.push(str(c, `${path}.checkboxes`));
  }
  const fields = slotted ? slotFields(field(ao, 'slotFields', path), count, `${path}.slotFields`) : [];
  const writes = slotted ? slotWrites(field(ao, 'slotWrites', path), count, `${path}.slotWrites`) : [];
  const refusals = slotted ? slotRefusals(field(ao, 'slotRefusals', path), count, `${path}.slotRefusals`) : [];
  return { variant, dashed, scrollers, checkboxes, fields, writes, refusals };
}

/**
 * Every part of a Markless plan read as runMarklessLayout reads it on the device: ["ok"], or ["harness-error", detail] naming the
 * first part the device could not read. The build runs it on every plan it writes.
 */
export function checkMarklessPlan(line: string): string {
  try {
    const plan = planObj(parseJson(line));
    planFaces(plan);
    arr(field(plan, 'densities', '$.plan'), '$.plan.densities').forEach((d, i) => {
      planDensity(d, `$.plan.densities[${i}]`);
    });
    const variants = arr(field(plan, 'variants', '$.plan'), '$.plan.variants');
    for (let vi = 0; vi < variants.length; vi++) planVariant(plan, vi);
    const assignments = arr(field(plan, 'assignments', '$.plan'), '$.plan.assignments');
    for (let k = 0; k < assignments.length; k++) planAssignment(plan, k);
    return '["ok"]';
  } catch (e) {
    if (e instanceof HarnessError) return `["harness-error",${q(e.detail)}]`;
    return '["threw"]';
  }
}

/**
 * One Markless layout: {"assignment", "dpr", "viewport": {width, height}, "safeArea": {top, right, bottom, left}, "plan"}, and
 * optionally "titlebarArea": {x, y, width, height} (absent or null: none, so env(titlebar-area-*) takes its fallback). The
 * result is ["ok", pageScroll, nodes] with every number as its bit pattern: pageScroll [minX, maxX, minY, maxY] or ["undecided",
 * nodeId, detail]; per box and text node [id, [x, y, width, height] relative to its parent, borderWidths [top, right, bottom,
 * left] or null, lines or null, borderOps or null, scrollRange or null]; on a slotted page ("slots" given), then the slot
 * writes; with a menulist-button select, ["menulist-arrows", [[id, strokeWidth, segments]]], each arrow in device px from
 * its select's snapped border box; with a checkbox, last, ["checkbox-marks", marks] (checkboxesJson); when asked ("sticky": true), ["sticky", rows] (stickyJson); when asked ("textAreas": true), ["text-areas", [[id, pitch, above, [top, right, bottom, left] padding], ...]] (textAreasJson).
 */
export function runMarklessLayout(line: string): string {
  try {
    return marklessLayout(layoutObj(parseJson(line)), null, null);
  } catch (e) {
    if (e instanceof HarnessError) return `["harness-error",${q(e.detail)}]`;
    return '["threw"]';
  }
}

/** The keys of a runMarklessLayout line. */
function layoutObj(parsed: JsonValue): JsonObj {
  const keys: string[] = ['assignment', 'dpr', 'viewport', 'safeArea', 'plan'];
  if (parsed.kind === 'obj' && parsed.values.has('titlebarArea')) keys.push('titlebarArea');
  if (parsed.kind === 'obj' && parsed.values.has('slots')) keys.push('slots');
  if (parsed.kind === 'obj' && parsed.values.has('sticky')) keys.push('sticky');
  if (parsed.kind === 'obj' && parsed.values.has('textAreas')) keys.push('textAreas');
  if (parsed.kind === 'obj' && parsed.values.has('naturals')) keys.push('naturals');
  if (parsed.kind === 'obj' && parsed.values.has('faults')) keys.push('faults');
  if (parsed.kind === 'obj' && parsed.values.has('groups')) keys.push('groups');
  return obj(parsed, keys, '$');
}

/**
 * A Markless plan a host parses once and lays out many times (runMarklessLayoutWithPlan, runMarklessRowsLayoutWithPlan), so a
 * layout does not read the plan's text again: the plan's value, or null with the reason its text is not JSON, which each
 * layout from it answers. Anything else the reading throws (a host out of memory) is thrown to the host, not taken for bad text.
 */
/**
 * A plan read once. Its `variants` and `assignments` items are kept as places in the flat reading (`lazy`, by key) and built
 * the first time a layout names them; `plan` holds every other field, and those two as empty lists. `whole` keeps, under
 * "plan", the plan with every item built, once a line without entries has asked for it.
 */
export type ParsedMarklessPlan = { readonly plan: JsonValue | null; readonly fault: string; readonly lazy: Map<string, PlanItems>; readonly whole: Map<string, JsonValue> };

/** A plan list's items: where each starts in the flat reading, and each one built once read, by its index. */
type PlanItems = { readonly r: JsonRead; readonly ops: readonly number[]; readonly strs: readonly number[]; readonly nums: readonly number[]; readonly made: Map<string, JsonValue> };

/** Whether a plan list is one a layout reads only in part: one tree per variant, one entry per assignment. */
export function lazyPlanList(key: string): boolean {
  return key === 'variants' || key === 'assignments';
}

export function parseMarklessPlan(text: string): ParsedMarklessPlan {
  const strs: string[] = [];
  const nums: number[] = [];
  return planFromReading(scanJson(text, strs, nums), strs, nums, null);
}

/**
 * parseMarklessPlan of a plan the build read already (plan-scan.ts): its flat reading, and `places`, where each lazy list's items
 * start, which the build checked so nothing is passed over here. Per lazy list in reading order: its item count n, then n
 * triples (op, string, number positions) where each item starts, then the triple where the list's reading ends.
 */
export function parseMarklessPlanScanned(ops: number[], strs: string[], nums: number[], places: number[]): ParsedMarklessPlan {
  return planFromReading(ops, strs, nums, { list: places, at: 0 });
}

/** Where a build-read plan's lazy list items start (parseMarklessPlanScanned), read in order. */
type PlanPlaces = { readonly list: readonly number[]; at: number };

function planFromReading(ops: number[], strs: string[], nums: number[], places: PlanPlaces | null): ParsedMarklessPlan {
  const lazy = new Map<string, PlanItems>();
  try {
    const r: JsonRead = { ops, strs, nums, op: 0, str: 0, num: 0, shared: new Map<string, JsonValue>() };
    const v = peekOp(r) === 7 ? readPlanTop(r, lazy, places) : readValue(r);
    if (r.op < r.ops.length) readOp(r);
    return { plan: v, fault: '', lazy, whole: new Map<string, JsonValue>() };
  } catch (e) {
    if (e instanceof HarnessError) return { plan: null, fault: e.detail, lazy: new Map<string, PlanItems>(), whole: new Map<string, JsonValue>() };
    throw e;
  }
}

/** The next number of a build-read plan's places. */
function nextPlace(p: PlanPlaces): number {
  const n = p.list[p.at];
  if (n === undefined) return fail('the plan places ended early');
  p.at++;
  return n;
}

/** The plan object, as readValue reads it, but with each LAZY_PLAN_LISTS list passed over and its items' places kept in `lazy`. */
function readPlanTop(r: JsonRead, lazy: Map<string, PlanItems>, places: PlanPlaces | null): JsonValue {
  readOp(r);
  const keys: string[] = [];
  const values = new Map<string, JsonValue>();
  while (peekOp(r) !== 8) {
    if (readOp(r) !== 4) fail('the JSON reading has an object key that is not a string');
    const key = readStr(r);
    let v: JsonValue;
    if (lazyPlanList(key) && peekOp(r) === 5) {
      readOp(r);
      const ops: number[] = [];
      const strs: number[] = [];
      const nums: number[] = [];
      if (places !== null) {
        const n = nextPlace(places);
        for (let i = 0; i < n; i++) {
          ops.push(nextPlace(places));
          strs.push(nextPlace(places));
          nums.push(nextPlace(places));
        }
        r.op = nextPlace(places);
        r.str = nextPlace(places);
        r.num = nextPlace(places);
        if (peekOp(r) !== 6) fail(`the plan places do not end ${key} where its reading does`);
      } else
        while (peekOp(r) !== 6) {
          ops.push(r.op);
          strs.push(r.str);
          nums.push(r.num);
          skipValue(r);
        }
      r.op++;
      lazy.set(key, { r, ops, strs, nums, made: new Map<string, JsonValue>() });
      v = { kind: 'arr', items: [] };
    } else v = readValue(r);
    if (values.has(key)) fail(`duplicate key ${key}`);
    keys.push(key);
    values.set(key, v);
  }
  r.op++;
  return { kind: 'obj', keys, values };
}

/** Passes over one value of a flat reading, failing where readValue would fail on it, building nothing. */
function skipValue(r: JsonRead): void {
  const at = r.op;
  const op = readOp(r);
  if (op === 0 || op === 1 || op === 2) return;
  if (op === 10) {
    sharedPlace(r, at);
    return;
  }
  if (op === 3) {
    if (r.num >= r.nums.length) fail('the JSON reading ended early');
    r.num++;
    return;
  }
  if (op === 4) {
    readStr(r);
    return;
  }
  if (op === 5) {
    while (peekOp(r) !== 6) skipValue(r);
    r.op++;
    return;
  }
  if (op === 7) {
    const seen = new Map<string, boolean>();
    while (peekOp(r) !== 8) {
      if (readOp(r) !== 4) fail('the JSON reading has an object key that is not a string');
      const key = readStr(r);
      skipValue(r);
      if (seen.has(key)) fail(`duplicate key ${key}`);
      seen.set(key, true);
    }
    r.op++;
    return;
  }
  fail(`the JSON reading has an unknown op ${op}`);
}

/** Item `i` of a lazily read plan list, built the first time it is asked for. */
function planItem(items: PlanItems, i: number): JsonValue {
  const key = `${i}`;
  const had = items.made.get(key);
  if (had !== undefined) return had;
  const r: JsonRead = { ops: items.r.ops, strs: items.r.strs, nums: items.r.nums, op: items.ops[i] as number, str: items.strs[i] as number, num: items.nums[i] as number, shared: items.r.shared };
  const v = readValue(r);
  items.made.set(key, v);
  return v;
}

/** A lazily read plan list with the items `wanted` (by index) built and every other one null: a layout reads only the ones it names. */
function planList(items: PlanItems, wanted: Map<string, boolean> | null): JsonValue {
  const out: JsonValue[] = [];
  for (let i = 0; i < items.ops.length; i++) out.push(wanted === null || wanted.has(`${i}`) ? planItem(items, i) : { kind: 'null' });
  return { kind: 'arr', items: out };
}

/**
 * A layout line without its plan, and the plan `sent` once: the line runMarklessLayout or runMarklessRowsLayout reads, with that
 * plan. A factored page's line gives "entries", the indices of the sent plan's assignments this layout's plan holds, in order
 * (sent with every entry once); the plan it lays out is the sent one holding those assignments only.
 */
function withPlan(line: string, sent: ParsedMarklessPlan): JsonValue {
  const parsed = parseJson(line);
  if (parsed.kind !== 'obj') return fail('$: expected an object');
  if (parsed.values.has('plan')) fail('$.plan: the plan was sent once, and the line gives it again');
  const given = sent.plan;
  if (given === null) return fail(`$.plan: the plan sent once is not JSON: ${sent.fault}`);
  let plan: JsonValue = given;
  const lazyAssignments = sent.lazy.get('assignments');
  const lazyVariants = sent.lazy.get('variants');
  if (parsed.values.has('entries')) {
    if (given.kind !== 'obj') return fail('$.plan: expected an object');
    const count = lazyAssignments !== undefined ? lazyAssignments.ops.length : arr(field(given, 'assignments', '$.plan'), '$.plan.assignments').length;
    const entries = arr(field(parsed, 'entries', '$'), '$.entries');
    const picked: JsonValue[] = [];
    const variantsUsed = new Map<string, boolean>();
    for (let i = 0; i < entries.length; i++) {
      const e = num(entries[i] as JsonValue, `$.entries[${i}]`);
      if (!Number.isInteger(e) || e < 0 || e >= count) fail(`$.entries[${i}]: ${e} is not an assignment of the plan sent`);
      const a = lazyAssignments !== undefined ? planItem(lazyAssignments, e) : (arr(field(given, 'assignments', '$.plan'), '$.plan.assignments')[e] as JsonValue);
      picked.push(a);
      // An assignment names its variant; one that names none, or not a number, fails where the layout reads it, as before.
      if (a.kind === 'obj') {
        const vi = a.values.get('variant');
        if (vi !== undefined && vi.kind === 'num') variantsUsed.set(`${vi.num}`, true);
      }
    }
    const planValues = new Map<string, JsonValue>();
    for (const k of given.keys) {
      if (k === 'assignments') planValues.set(k, { kind: 'arr', items: picked });
      else if (k === 'variants' && lazyVariants !== undefined) planValues.set(k, planList(lazyVariants, variantsUsed));
      else planValues.set(k, given.values.get(k) as JsonValue);
    }
    plan = { kind: 'obj', keys: given.keys, values: planValues };
  } else if (given.kind === 'obj' && (sent.lazy.has('variants') || sent.lazy.has('assignments'))) {
    const had = sent.whole.get('plan');
    if (had !== undefined) plan = had;
    else {
      const planValues = new Map<string, JsonValue>();
      for (const k of given.keys) {
        const items = sent.lazy.get(k);
        planValues.set(k, items !== undefined ? planList(items, null) : (given.values.get(k) as JsonValue));
      }
      plan = { kind: 'obj', keys: given.keys, values: planValues };
      sent.whole.set('plan', plan);
    }
  }
  const keys: string[] = [];
  const values = new Map<string, JsonValue>();
  for (const k of parsed.keys) {
    if (k === 'entries') continue;
    keys.push(k);
    values.set(k, parsed.values.get(k) as JsonValue);
  }
  keys.push('plan');
  values.set('plan', plan);
  return { kind: 'obj', keys, values };
}

/** runMarklessLayout of `line` with the plan the host sent once (withPlan). */
export function runMarklessLayoutWithPlan(line: string, sent: ParsedMarklessPlan): string {
  try {
    return marklessLayout(layoutObj(withPlan(line, sent)), null, null);
  } catch (e) {
    if (e instanceof HarnessError) return `["harness-error",${q(e.detail)}]`;
    return '["threw"]';
  }
}

/**
 * POSX-s scroll on the device: {"sticky": the layout answer's sticky constraints as it wrote them (device px as float bits, null for
 * an auto inset), "scroll": [x, y], the root scroller's offset in device px, floored to the LU grid as Blink floors it}. The answer is ["ok", [[id, dx, dy], ...]], each sticky box's
 * shift from its in-flow place in device px (stickyShift), the host moving the box's view by its shift less its at-rest one.
 */
export function runMarklessSticky(line: string): string {
  try {
    const o = obj(parseJson(line), ['sticky', 'scroll'], '$');
    const scroll = arr(field(o, 'scroll', '$'), '$.scroll');
    if (scroll.length !== 2) fail('$.scroll: expected [x, y]');
    const lu = (v: number): LU => fromRaw(Math.round(v * LU_PER_PX));
    const floorLu = (v: number): LU => fromRaw(Math.floor(v * LU_PER_PX));
    const sx = floorLu(num(scroll[0] as JsonValue, '$.scroll[0]'));
    const sy = floorLu(num(scroll[1] as JsonValue, '$.scroll[1]'));
    let out = '["ok",[';
    arr(field(o, 'sticky', '$'), '$.sticky').forEach((v, i) => {
      const at = `$.sticky[${i}]`;
      const t = arr(v, at);
      if (t.length !== 15) fail(`${at}: expected an id and 14 numbers`);
      const n = (k: number): LU => lu(hexBits(str(t[k] as JsonValue, `${at}[${k}]`)));
      const inset = (k: number): LU | null => ((t[k] as JsonValue).kind === 'null' ? null : n(k));
      const c: StickyConstraint = { id: str(t[0] as JsonValue, `${at}[0]`), x: n(1), y: n(2), width: n(3), height: n(4), cbLeft: n(5), cbTop: n(6), cbRight: n(7), cbBottom: n(8), viewportWidth: n(9), viewportHeight: n(10), top: inset(11), right: inset(12), bottom: inset(13), left: inset(14) };
      const d = stickyShift(c, sx, sy);
      out += `${i === 0 ? '' : ','}[${q(c.id)},${h(d.dx / LU_PER_PX)},${h(d.dy / LU_PER_PX)}]`;
    });
    return `${out}]]`;
  } catch (e) {
    if (e instanceof HarnessError) return `["harness-error",${q(e.detail)}]`;
    return '["threw"]';
  }
}

/**
 * One Markless layout with the rows of its lists: as runMarklessLayout, with "rows": per list {"parent", "template": the ids of a
 * row's top boxes, in order, "rows": [{"key", "assignment" (whose variant the row's boxes are taken from), "texts": [[leaf id,
 * text]], "slots": one value per plan slot, required when the plan has slots}]}. Each row is a copy of the template named "<id>@<key>";
 * a list inside another list's row names that row's copy of its parent ("<parent>@<outer key>"), and its rows are "<id>@<outer
 * key>@<key>". `shaper` shapes the text the build did not record.
 */
/**
 * A Markless page's transitions and animations on the device: the export's animator tables run over the plan's assignments from
 * `initial` through `steps` (["event", assignment] for a style change, ["advance", ms] for time), as rtAnimatorResult runs them.
 * The answer is ["ok", events, colours, transforms, lengths, busy]: each CSS animation event as [step, type, node, name,
 * elapsedTime] (step -1 for the first style), then the frame now: the colour writes the device draws, the transform writes its
 * views take, each animated length as [node, property, kind, px, percent], and whether the animator still runs. A factored page's
 * tables run over its product: "combinations" lists each one's page entry then its entry in each group (the product's assignments),
 * and an assignment is a combination, laid out as runMarklessLayout lays out an assignment with groups.
 */
export function runMarklessAnimation(line: string): string {
  try {
    const parsed = parseJson(line);
    const keys: string[] = ['dpr', 'viewport', 'plan', 'anim', 'initial', 'steps'];
    if (parsed.kind === 'obj' && parsed.values.has('combinations')) keys.push('combinations');
    return marklessAnimation(obj(parsed, keys, '$'));
  } catch (e) {
    if (e instanceof HarnessError) return `["harness-error",${q(e.detail)}]`;
    return '["threw"]';
  }
}

/** `out` with the animation events between two animator states appended, each as `[step, type, node, name, elapsedTime]`. */
function eventsJson(out: string, step: number, before: AnimatorState, after: AnimatorState, t: AnimTables): string {
  let all = out;
  for (const e of animationEvents(before, after, t, RT_NO_FAULTS)) all += `${all === '' ? '' : ','}[${h(step)},${q(e.type)},${q(e.node)},${q(e.name)},${h(e.elapsedTime)}]`;
  return all;
}

function marklessAnimation(o: JsonObj): string {
  const plan = planObj(field(o, 'plan', '$'));
  const dpr = numField(o, 'dpr', '$');
  const faces = planFaces(plan);
  let density: PlanDensity | null = null;
  const densities = arr(field(plan, 'densities', '$.plan'), '$.plan.densities');
  for (let i = 0; i < densities.length; i++) {
    const at = `$.plan.densities[${i}]`;
    const d = densities[i] as JsonValue;
    if (density === null && numField(obj(d, planDensityKeys(d), at), 'dpr', at) === dpr) density = planDensity(d, at);
  }
  if (density === null) return fail(`the plan holds no text measured at ratio ${dpr}`);
  const measurer = planMeasurer(faces, density, null);
  const viewport = decodeViewport(field(o, 'viewport', '$'), '$.viewport');
  const t = anTables(field(o, 'anim', '$'), '$.anim');
  const combinations: readonly JsonValue[] | null =o.values.has('combinations') ? arr(field(o, 'combinations', '$'), '$.combinations') : null;
  const count = combinations === null ? arr(field(plan, 'assignments', '$.plan'), '$.plan.assignments').length : combinations.length;
  if (t.assignments !== count) fail(`$.anim: the tables hold ${t.assignments} assignments, the ${combinations === null ? 'plan' : 'combinations'} ${count}`);
  // Every assignment's engine input at DPR 1, where length endpoints come from (anim-cases.ts resolvedInputs).
  const inputs: LayoutInput[] = [];
  for (let k = 0; k < count; k++) {
    let v: PlanVariant;
    if (combinations === null) v = planVariant(plan, planAssignment(plan, k).variant);
    else {
      const at = `$.combinations[${k}]`;
      const tuple = arr(combinations[k] as JsonValue, at);
      const entries: JsonValue[] = [];
      for (let gi = 1; gi < tuple.length; gi++) entries.push(item(tuple, gi, at));
      v = groupedVariant(plan, planAssignment(plan, num(item(tuple, 0, at), at)), { kind: 'arr', items: entries }, null);
    }
    inputs.push(resolvedInput({ viewport: viewport, devicePixelRatio: 1, viewportUnits: { small: viewport, large: viewport, dynamic: viewport }, safeArea: { top: 0, right: 0, bottom: 0, left: 0 }, titlebarArea: null, rootFontSize: v.rootFontSize, root: v.root }, measurer, NO_ENGINE_FAULTS));
  }
  const initial = numField(o, 'initial', '$');
  if (!Number.isInteger(initial) || initial < 0 || initial >= count) fail(`$.initial: ${initial} is not an assignment`);
  let s: AnimatorState = animatorStart(t, inputs, initial, RT_NO_FAULTS, AN_NO_FAULTS);
  const none: AnimatorState = { current: initial, transitions: s.transitions.map((): RunningTransition | null => null), lists: s.lists.map((): RunningAnimation[] => []), composed: s.composed };
  let events = '';
  events = eventsJson(events, -1, none, s, t);
  const steps = arr(field(o, 'steps', '$'), '$.steps');
  for (let i = 0; i < steps.length; i++) {
    const path = `$.steps[${i}]`;
    const g = arr(steps[i] as JsonValue, path);
    const op = str(item(g, 0, path), path);
    const before = s;
    if (op === 'event') s = animatorEvent(s, t, inputs, initial, num(item(g, 1, path), path), RT_NO_FAULTS, AN_NO_FAULTS);
    else if (op === 'advance') s = animatorAdvance(s, t, inputs, initial, num(item(g, 1, path), path), RT_NO_FAULTS, AN_NO_FAULTS);
    else fail(`${path}: unknown step ${op}`);
    events = eventsJson(events, i, before, s, t);
  }
  const frame = animatorFrame(s, t, RT_NO_FAULTS);
  let colors = '';
  for (const c of frameColors(frame, t, AN_NO_FAULTS)) colors += `${colors === '' ? '' : ','}[${q(c.node)},${q(c.property)},${h(c.rgba.r)},${h(c.rgba.g)},${h(c.rgba.b)},${h(c.rgba.alpha)}]`;
  let transforms = '';
  for (const w of frameTransforms(s, t, frame)) {
    let ops = '';
    for (const p of w.ops) ops += `${ops === '' ? '' : ','}[${q(p.fn)},[${q(p.x.kind)},${h(p.x.px)},${h(p.x.percent)}],[${q(p.y.kind)},${h(p.y.px)},${h(p.y.percent)}],${h(p.angle)},${h(p.sx)},${h(p.sy)}]`;
    transforms += `${transforms === '' ? '' : ','}[${q(w.node)},[${ops}],[${q(w.origin.x.kind)},${h(w.origin.x.px)},${h(w.origin.x.percent)}],[${q(w.origin.y.kind)},${h(w.origin.y.px)},${h(w.origin.y.percent)}]]`;
  }
  let lengths = '';
  for (const e of frame) if (e.value.kind === 'length') lengths += `${lengths === '' ? '' : ','}[${q(e.node)},${q(e.property)},${q(e.value.length.kind)},${h(e.value.length.px)},${h(e.value.length.percent)}]`;
  return `["ok",[${events}],[${colors}],[${transforms}],[${lengths}],${animatorBusy(s) ? 'true' : 'false'}]`;
}

export function runMarklessRowsLayout(line: string, shaper: GlyphShaper): string {
  try {
    return marklessLayout(rowsLayoutObj(parseJson(line)), shaper, null);
  } catch (e) {
    if (e instanceof HarnessError) return `["harness-error",${q(e.detail)}]`;
    return '["threw"]';
  }
}

/** runMarklessRowsLayout of `line` with the plan the host sent once (withPlan). */
export function runMarklessRowsLayoutWithPlan(line: string, sent: ParsedMarklessPlan, shaper: GlyphShaper): string {
  try {
    return marklessLayout(rowsLayoutObj(withPlan(line, sent)), shaper, null);
  } catch (e) {
    if (e instanceof HarnessError) return `["harness-error",${q(e.detail)}]`;
    return '["threw"]';
  }
}

/**
 * One page's layouts kept between calls: a host makes one per page from the plan it sent once, lays every layout of that page out
 * in it (runMarklessLayoutInSession, runMarklessRowsLayoutInSession) from one thread at a time, and drops it with the page. Each
 * layout answers exactly as runMarklessLayoutWithPlan and runMarklessRowsLayoutWithPlan answer the same line. It keeps each
 * ratio's measurer; the JSON nodes and boxes it made (JsonKeep), so a row, text or slot change makes new nodes only from that
 * change to the root; and per measurer, viewport, safe area and root font size, the layouts made of each node (block.ts
 * KeptLayouts), which a node not made new answers from. When the JSON nodes turn (SESSION_BOXES), the layouts are dropped too.
 */
export type MarklessSession = {
  readonly sent: ParsedMarklessPlan;
  readonly json: JsonKeep;
  measurers: Map<string, SessionMeasurer>;
  layouts: Map<string, KeptLayouts>;
  /** What the kept layouts of one measurer and root font size share across viewports and safe areas (block.ts SharedLayouts). */
  shared: Map<string, SharedLayouts>;
  /** Calls, and boxes laid out with kept layouts, since the session last turned (turnSession). */
  calls: number;
  laidOut: number;
  environments: number;
  /** Each line's answer, by the line: a layout reads only its line, the plan and the measurer, so the same line answers the same. */
  answers: Map<string, string>;
  lastAnswers: Map<string, string>;
  answerCount: number;
  /** Each text's lines as planLines wrote them, by everything planLines reads (planLinesKey), turned as the answers are. */
  lineTexts: Map<string, string>;
  lastLineTexts: Map<string, string>;
  lineTextCount: number;
  /** Each text leaf's lines (TextLinesMemo), turned as the line texts are. */
  textMemos: Map<TextLeaf, TextLinesMemo>;
  lastTextMemos: Map<TextLeaf, TextLinesMemo>;
  textMemoCount: number;
  /** Whether each box id is a line rect of its parent (lineRectsOf). */
  lineRectIds: Map<string, LineRectId>;
  lineRectCount: number;
  /** The shaper the kept rows answers and line texts were made with; another drops them. */
  shaper: GlyphShaper | null;
};

/** A ratio's measurer and the shaper it shapes live text with (null: recorded shapes only). */
type SessionMeasurer = { readonly live: GlyphShaper | null; readonly measurer: TextMeasurer };

/** The most environments a session keeps layouts for; one more drops them all. */
const SESSION_ENVIRONMENTS = 8;
/** The most answers a session keeps between turns of its answers, as with SESSION_BOXES. */
const SESSION_ANSWERS = 64;
/** The most texts' lines a session keeps between turns of them: a page's texts in a few of its states. */
const SESSION_LINE_TEXTS = 16384;

export function newMarklessSession(sent: ParsedMarklessPlan): MarklessSession {
  return { sent, json: newJsonKeep(), measurers: new Map(), layouts: new Map(), shared: new Map(), calls: 0, laidOut: 0, environments: 0, answers: new Map(), lastAnswers: new Map(), answerCount: 0, lineTexts: new Map(), lastLineTexts: new Map(), lineTextCount: 0, textMemos: new Map(), lastTextMemos: new Map(), textMemoCount: 0, lineRectIds: new Map(), lineRectCount: 0, shaper: null };
}

/** runMarklessLayoutWithPlan of `line`, in the page's session. */
export function runMarklessLayoutInSession(line: string, session: MarklessSession): string {
  const key = `layout ${line}`;
  const had = keptAnswer(session, key);
  if (had !== null) return had;
  let out = '';
  try {
    out = marklessLayout(layoutObj(withPlan(line, session.sent)), null, session);
  } catch (e) {
    out = e instanceof HarnessError ? `["harness-error",${q(e.detail)}]` : '["threw"]';
  }
  turnSession(session);
  keepAnswer(session, key, out);
  return out;
}

/** runMarklessRowsLayoutWithPlan of `line`, in the page's session. */
export function runMarklessRowsLayoutInSession(line: string, session: MarklessSession, shaper: GlyphShaper): string {
  const key = `rows ${line}`;
  if (!sameShaper(session.shaper, shaper)) {
    session.answers = new Map();
    session.lastAnswers = new Map();
    session.answerCount = 0;
    session.lineTexts = new Map();
    session.lastLineTexts = new Map();
    session.lineTextCount = 0;
    session.textMemos = new Map();
    session.lastTextMemos = new Map();
    session.textMemoCount = 0;
    session.shaper = shaper;
  }
  const had = keptAnswer(session, key);
  if (had !== null) return had;
  let out = '';
  try {
    out = marklessLayout(rowsLayoutObj(withPlan(line, session.sent)), shaper, session);
  } catch (e) {
    out = e instanceof HarnessError ? `["harness-error",${q(e.detail)}]` : '["threw"]';
  }
  turnSession(session);
  keepAnswer(session, key, out);
  return out;
}

/** The answer the session gave this line since its answers last turned, or before it; null if none. */
function keptAnswer(session: MarklessSession, key: string): string | null {
  const now = session.answers.get(key);
  if (now !== undefined) return now;
  const before = session.lastAnswers.get(key);
  if (before === undefined) return null;
  keepAnswer(session, key, before);
  return before;
}

/** Keeps a line's answer, except one that threw outside the harness's own refusals (a host out of memory), which may not recur. */
function keepAnswer(session: MarklessSession, key: string, out: string): void {
  if (out === '["threw"]') return;
  if (session.answerCount >= SESSION_ANSWERS) {
    session.lastAnswers = session.answers;
    session.answers = new Map();
    session.answerCount = 0;
  }
  session.answers.set(key, out);
  session.answerCount++;
}

/**
 * The most calls, and boxes laid out with kept layouts, between turns. What a session keeps grows with what its calls make: JSON
 * nodes are counted (SESSION_BOXES), but a refused call's nodes, a tree made anew each call (an img's given natural size), the
 * layouts kept of them and the texts a measurer has shaped are not; these bound them.
 */
const SESSION_CALLS = 256;
const SESSION_LAID_OUT = 32768;

/**
 * After a call: when the JSON nodes are past SESSION_BOXES, or the calls or boxes laid out since the last turn are past their bounds,
 * the session turns. What its JSON nodes made since becomes the last, and the kept layouts and the measurers, with the texts they
 * shaped, are dropped. The next layout of each environment is made anew.
 */
function turnSession(session: MarklessSession): void {
  session.calls++;
  const full = session.calls >= SESSION_CALLS || session.laidOut >= SESSION_LAID_OUT;
  if (!turnJsonKeep(session.json) && !full) return;
  if (full) turnJsonNow(session.json);
  dropLayouts(session);
  // A text memo holds its container's layout tree: it goes with the layouts, so a turn frees what the JSON nodes no longer reach.
  session.textMemos = new Map();
  session.lastTextMemos = new Map();
  session.textMemoCount = 0;
  session.measurers = new Map();
  session.calls = 0;
  session.laidOut = 0;
}

function dropLayouts(session: MarklessSession): void {
  session.layouts = new Map();
  session.shared = new Map();
  session.environments = 0;
}

function sameShaper(a: GlyphShaper | null, b: GlyphShaper | null): boolean {
  if (a === null) return b === null;
  return b !== null && a === b;
}

function measurerKey(dpr: number, live: GlyphShaper | null): string {
  return `${live === null ? 'recorded' : 'live'} ${h(dpr)}`;
}

/** The measurer the session made at ratio `dpr` with this shaper, or null. */
function keptMeasurer(session: MarklessSession, dpr: number, live: GlyphShaper | null): TextMeasurer | null {
  const had = session.measurers.get(measurerKey(dpr, live));
  return had !== undefined && sameShaper(had.live, live) ? had.measurer : null;
}

/**
 * The measurer of the plan's density at ratio `dpr`, kept in the session when there is one; a new shaper makes it again, with
 * every layout made with the old one dropped.
 */
function densityMeasurer(plan: JsonObj, dpr: number, live: GlyphShaper | null, session: MarklessSession | null): TextMeasurer {
  const faces = planFaces(plan);
  let density: PlanDensity | null = null;
  arr(field(plan, 'densities', '$.plan'), '$.plan.densities').forEach((d, i) => {
    const at = `$.plan.densities[${i}]`;
    if (density === null && numField(obj(d, planDensityKeys(d), at), 'dpr', at) === dpr) density = planDensity(d, at);
  });
  if (density === null) return fail(`the plan holds no text measured at ratio ${dpr}`);
  const measurer = planMeasurer(faces, density, live);
  if (session === null) return measurer;
  if (session.measurers.has(measurerKey(dpr, live))) dropLayouts(session);
  session.measurers.set(measurerKey(dpr, live), { live, measurer });
  return measurer;
}

/** The layouts the session keeps for this measurer and environment. */
function sessionLayouts(session: MarklessSession, live: GlyphShaper | null, input: LayoutInput): KeptLayouts {
  const s = input.safeArea;
  const t = input.titlebarArea;
  const titlebar = t === null ? 'none' : `${h(t.x)} ${h(t.y)} ${h(t.width)} ${h(t.height)}`;
  const key = `${measurerKey(input.devicePixelRatio, live)} ${h(input.viewport.width)} ${h(input.viewport.height)} ${h(s.top)} ${h(s.right)} ${h(s.bottom)} ${h(s.left)} ${titlebar} ${h(input.rootFontSize)}`;
  const had = session.layouts.get(key);
  if (had !== undefined) return had;
  // A window resized goes through a new viewport each step: past the bound, each one's layouts go, and what they share stays.
  if (session.environments >= SESSION_ENVIRONMENTS) {
    session.layouts = new Map();
    session.environments = 0;
  }
  const sharedKey = `${measurerKey(input.devicePixelRatio, live)} ${h(input.rootFontSize)}`;
  const shared = session.shared.get(sharedKey);
  const made = newKeptLayouts(shared === undefined ? null : shared);
  if (shared === undefined) session.shared.set(sharedKey, made.shared);
  session.layouts.set(key, made);
  session.environments++;
  return made;
}

/** The keys of a runMarklessRowsLayout line. */
function rowsLayoutObj(parsed: JsonValue): JsonObj {
  const keys: string[] = ['assignment', 'dpr', 'viewport', 'safeArea', 'plan', 'rows'];
  if (parsed.kind === 'obj' && parsed.values.has('titlebarArea')) keys.push('titlebarArea');
  if (parsed.kind === 'obj' && parsed.values.has('slots')) keys.push('slots');
  if (parsed.kind === 'obj' && parsed.values.has('texts')) keys.push('texts');
  if (parsed.kind === 'obj' && parsed.values.has('sticky')) keys.push('sticky');
  if (parsed.kind === 'obj' && parsed.values.has('textAreas')) keys.push('textAreas');
  if (parsed.kind === 'obj' && parsed.values.has('naturals')) keys.push('naturals');
  if (parsed.kind === 'obj' && parsed.values.has('faults')) keys.push('faults');
  if (parsed.kind === 'obj' && parsed.values.has('groups')) keys.push('groups');
  return obj(parsed, keys, '$');
}

/** Whether `c` is white space to phase I (css-text-3 §4.1.1). */
function isPhaseOneSpace(c: string): boolean {
  return c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f';
}

/**
 * A row's text as the build's phase I (resolve.ts) leaves it in a leaf of `mode`, '' when the build drops the leaf. In a collapsing
 * leaf each run of white space inside the text is one space; the white space at its edges is removed when the leaf is `alone` in its
 * box (collapseInlineContext over that one text), and refused beside other inline content, where the result depends on it.
 */
function rowText(text: string, mode: string, at: string, alone: boolean): string {
  if (mode === 'preserve-breaks') return fail(`${at}: the leaf is white-space-collapse: preserve-breaks (white-space: pre-line), whose white space a phone does not process as the build does`);
  if (mode !== 'collapse') return text;
  let out = '';
  let space = false;
  let segmentBreak = false;
  let before = '';
  for (const c of text) {
    if (isPhaseOneSpace(c)) {
      if (out === '' && !alone) fail(`${at}: a row's text that begins with white space beside other inline content is not supported`);
      if (out === '') continue;
      space = true;
      if (c === '\n' || c === '\r') segmentBreak = true;
      continue;
    }
    if (space) {
      if (segmentBreak && (before === '\u200b' || c === '\u200b')) fail(`${at}: a segment break beside U+200B in a row's text is not supported`);
      out += ' ';
    }
    out += c;
    before = c;
    space = false;
    segmentBreak = false;
  }
  if ((out === '' || space) && !alone) fail(`${at}: a row's text that is empty or ends with white space beside other inline content is not supported`);
  return out;
}

/** The box with id `id` in a variant's JSON tree, or null. */
function boxJson(v: JsonValue, id: string): JsonObj | null {
  if (v.kind === 'arr') {
    for (const item of v.items) {
      const found = boxJson(item, id);
      if (found !== null) return found;
    }
    return null;
  }
  if (v.kind !== 'obj') return null;
  const own = v.values.get('id');
  if (own !== undefined && own.kind === 'str' && own.text === id) return v;
  for (const k of v.keys) {
    const found = boxJson(v.values.get(k) as JsonValue, id);
    if (found !== null) return found;
  }
  return null;
}

/** What the row copies take from their rows' assignments (each copy's dashed borders and scrolling), and the lists placed. */
/** `upper`: the row text leaves a phone uppercases ($.plan.uppercase). */
type RowSink = { readonly dashed: Map<string, PlanDashed>; readonly scrollers: Map<string, boolean>; readonly placed: Map<string, boolean>; readonly upper: Map<string, boolean> };

/** Whether `v` is a text leaf whose text is empty. */
function emptyLeaf(v: JsonValue): boolean {
  if (v.kind !== 'obj') return false;
  const kind = v.values.get('kind');
  const text = v.values.get('text');
  return kind !== undefined && kind.kind === 'str' && kind.text === 'text' && text !== undefined && text.kind === 'str' && text.text === '';
}

/**
 * A copy of a row's box JSON for `row`: every id suffixed "@<key>", each text leaf named in its texts holding the row's text (and
 * dropped when that is empty, as the build drops it), and each box's dashed borders and scrolling those of the row's own
 * assignment; `used` gathers the text leaves it filled; `alone`: `v` is the children of a box that holds one leaf and nothing else.
 */
function rowCopy(v: JsonValue, row: RowEntry, sink: RowSink, used: Map<string, boolean>, alone: boolean, keep: JsonKeep | null): JsonValue {
  if (v.kind === 'arr') {
    const items: JsonValue[] = [];
    for (const item of v.items) {
      const copy = rowCopy(item, row, sink, used, alone, keep);
      if (!emptyLeaf(copy)) items.push(copy);
    }
    return keptJson(keep, `row@${row.key}`, v, { kind: 'arr', items });
  }
  if (v.kind !== 'obj') return v;
  const id = v.values.get('id');
  const kind = v.values.get('kind');
  const values = new Map<string, JsonValue>();
  for (const k of v.keys) {
    const value = v.values.get(k) as JsonValue;
    if (k === 'id' && value.kind === 'str') {
      const copy = `${value.text}@${row.key}`;
      values.set(k, { kind: 'str', text: copy });
      const d = row.parts.dashed.get(value.text);
      if (d !== undefined) sink.dashed.set(copy, d);
      if (row.parts.scrollers.has(value.text)) sink.scrollers.set(copy, true);
    } else if (k === 'text' && kind !== undefined && kind.kind === 'str' && kind.text === 'text' && id !== undefined && id.kind === 'str' && row.texts.has(id.text)) {
      const mode = v.values.get('whiteSpaceCollapse');
      used.set(id.text, true);
      const given = row.texts.get(id.text) as string;
      // Chrome transforms a text node's string before its white space is processed.
      const typed = sink.upper.has(id.text) ? rowUppercase(given, `${row.at}.texts: ${id.text}`) : given;
      values.set(k, { kind: 'str', text: rowText(typed, mode !== undefined && mode.kind === 'str' ? mode.text : '', `${row.at}.texts: ${id.text}`, alone) });
    } else values.set(k, rowCopy(value, row, sink, used, k === 'children' && kind !== undefined && kind.kind === 'str' && kind.text === 'box' && value.kind === 'arr' && value.items.length === 1, keep));
  }
  return keptJson(keep, `row@${row.key}`, v, { kind: 'obj', keys: v.keys, values });
}

function sameTexts(a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): boolean {
  for (const [id, text] of a) {
    const other = b.get(id);
    if (other === undefined || other !== text) return false;
  }
  for (const [id, _text] of b) if (!a.has(id)) return false;
  return true;
}

/** rowCopy of a template box, reused from the session when the row's key, texts and parts are the ones it was made from. */
function keptRowCopy(source: JsonValue, row: RowEntry, sink: RowSink, used: Map<string, boolean>, keep: JsonKeep | null): JsonValue {
  if (keep === null) return rowCopy(source, row, sink, used, false, keep);
  let now = keep.now.rowCopies.get(source);
  if (now === undefined) {
    now = new Map<string, RowCopy>();
    keep.now.rowCopies.set(source, now);
  }
  let had = now.get(row.key);
  if (had === undefined) {
    const last = keep.last.rowCopies.get(source);
    had = last === undefined ? undefined : last.get(row.key);
  }
  if (had !== undefined && had.parts === row.parts && sameTexts(had.texts, row.texts)) {
    now.set(row.key, had);
    for (const [id, d] of had.dashed) sink.dashed.set(id, d);
    for (const [id, _on] of had.scrollers) sink.scrollers.set(id, true);
    for (const [id, _on] of had.used) used.set(id, true);
    return had.copy;
  }
  const own: RowSink = { dashed: new Map<string, PlanDashed>(), scrollers: new Map<string, boolean>(), placed: sink.placed, upper: sink.upper };
  const ownUsed = new Map<string, boolean>();
  const copy = rowCopy(source, row, own, ownUsed, false, keep);
  for (const [id, d] of own.dashed) sink.dashed.set(id, d);
  for (const [id, _on] of own.scrollers) sink.scrollers.set(id, true);
  for (const [id, _on] of ownUsed) used.set(id, true);
  now.set(row.key, { texts: row.texts, parts: row.parts, copy, dashed: own.dashed, scrollers: own.scrollers, used: ownUsed });
  return copy;
}

type RowEntry = { readonly key: string; readonly at: string; readonly parts: PlanAssignmentParts; readonly variant: JsonValue; readonly texts: Map<string, string>; readonly leaves: readonly string[]; readonly values: readonly number[] };
/** `copied`: the template's ids as they sit in `parent`, which for a list inside another list's row is that row's copy (`<id>@<outer key>`). */
type RowList = { readonly parent: string; readonly template: readonly string[]; readonly copied: readonly string[]; readonly rows: readonly RowEntry[] };

/** The template id a row copy's id starts with, before its first "@"; a box outside every row's own id. */
function templateId(id: string): string {
  let out = '';
  for (const ch of id) {
    if (ch === '@') return out;
    out += ch;
  }
  return out;
}

/** The keys of the row a row copy's id names, after its template id and its first "@" ("<outer key>…"), or "" for a box outside every row. */
function copyKeys(id: string): string {
  let out = '';
  let after = false;
  for (const ch of id) {
    if (after) out += ch;
    else if (ch === '@') after = true;
  }
  return out;
}

/**
 * The variant's tree with each list's template children replaced by one copy per row, in row order. With `nested`, each row's copy is
 * walked again for the lists inside it (a list whose parent is a row's copy), and every box is visited, so a row's copy of a box in
 * `inner` (the template ids of those lists' parents) that the line gives no rows for is refused in and out of a session alike.
 */
function withRows(v: JsonValue, lists: ReadonlyMap<string, RowList>, sink: RowSink, keep: JsonKeep | null, nested: boolean, inner: ReadonlyMap<string, boolean>): JsonValue {
  if (!nested && !mayHoldList(keep, v, lists)) return v;
  if (v.kind === 'arr') {
    const items: JsonValue[] = [];
    for (const item of v.items) items.push(withRows(item, lists, sink, keep, nested, inner));
    return keptJson(keep, 'rows', v, { kind: 'arr', items });
  }
  if (v.kind !== 'obj') return v;
  const id = v.values.get('id');
  let list: RowList | null = null;
  if (id !== undefined && id.kind === 'str') {
    const l = lists.get(id.text);
    if (l !== undefined) list = l;
    // A row's copy of a box that holds a list inside the row would otherwise keep the template's one row.
    else if (inner.has(templateId(id.text)) && copyKeys(id.text) !== '') fail(`$.rows: ${id.text} holds a list inside a row, and the line gives no rows for it`);
  }
  const values = new Map<string, JsonValue>();
  for (const k of v.keys) {
    const value = v.values.get(k) as JsonValue;
    if (k !== 'children' || list === null || value.kind !== 'arr') {
      values.set(k, withRows(value, lists, sink, keep, nested, inner));
      continue;
    }
    const items: JsonValue[] = [];
    let at = 0;
    let placed = false;
    while (at < value.items.length) {
      const child = value.items[at] as JsonValue;
      const cid = child.kind === 'obj' ? child.values.get('id') : undefined;
      if (cid !== undefined && cid.kind === 'str' && cid.text === (list.copied[0] as string)) {
        for (let t = 0; t < list.copied.length; t++) {
          const next = value.items[at + t];
          const nid = next !== undefined && next.kind === 'obj' ? next.values.get('id') : undefined;
          if (nid === undefined || nid.kind !== 'str' || nid.text !== (list.copied[t] as string)) fail(`$.rows: the template of ${list.parent} is not its children in order`);
        }
        for (const row of list.rows) {
          const used = new Map<string, boolean>();
          for (const tid of list.template) {
            const source = keptBoxJson(keep, row.variant, tid);
            if (source === null) return fail(`$.rows: the variant of row ${row.key} has no box ${tid}`);
            const copy = keptRowCopy(source, row, sink, used, keep);
            items.push(nested ? withRows(copy, lists, sink, keep, nested, inner) : copy);
          }
          for (const leaf of row.leaves) if (!used.has(leaf)) fail(`${row.at}.texts: ${leaf} is no text leaf of the row's template`);
        }
        at += list.copied.length;
        placed = true;
      } else {
        items.push(withRows(child, lists, sink, keep, nested, inner));
        at += 1;
      }
    }
    if (!placed) fail(`$.rows: ${list.parent} has no child ${list.copied[0] as string}`);
    sink.placed.set(list.parent, true);
    values.set(k, keptJson(keep, 'rows', value, { kind: 'arr', items }));
  }
  return keptJson(keep, 'rows', v, { kind: 'obj', keys: v.keys, values });
}

/** The JSON of a plan variant's root. */
// ---------------------------------------------------------------- factored states: one variant from several tables (markless-plan.ts mergedPlan)

type PlanGroup = { readonly first: number; readonly count: number; readonly owned: Map<string, boolean>; readonly nodes: Map<string, boolean> };

function planGroups(plan: JsonObj): PlanGroup[] {
  if (!plan.values.has('groups')) return [];
  const out: PlanGroup[] = [];
  const given = arr(field(plan, 'groups', '$.plan'), '$.plan.groups');
  for (let gi = 0; gi < given.length; gi++) {
    const at = `$.plan.groups[${gi}]`;
    const go = obj(given[gi] as JsonValue, ['first', 'count', 'owned', 'nodes'], at);
    const owned = new Map<string, boolean>();
    const ids = arr(field(go, 'owned', at), `${at}.owned`);
    for (let i = 0; i < ids.length; i++) owned.set(str(ids[i] as JsonValue, `${at}.owned[${i}]`), true);
    const nodes = new Map<string, boolean>();
    const nodeIds = arr(field(go, 'nodes', at), `${at}.nodes`);
    for (let i = 0; i < nodeIds.length; i++) nodes.set(str(nodeIds[i] as JsonValue, `${at}.nodes[${i}]`), true);
    out.push({ first: numField(go, 'first', at), count: numField(go, 'count', at), owned, nodes });
  }
  return out;
}

/** One table's layout tree, by box id: each box and its parent box's id ('' at the root). */
type BoxIndex = { readonly boxes: Map<string, JsonObj>; readonly parents: Map<string, string> };

/** indexBoxes, kept by the tree: a plan's variant trees never change, so a session indexes each once. */
function keptIndex(keep: JsonKeep | null, tree: JsonValue, at: string): BoxIndex {
  if (keep === null) return indexBoxes(tree, at);
  const had = keep.now.indexes.get(tree);
  if (had !== undefined) return had;
  const before = keep.last.indexes.get(tree);
  const made = before !== undefined ? before : indexBoxes(tree, at);
  keep.now.indexes.set(tree, made);
  return made;
}

type NthVisited = { readonly path: string | null; readonly count: number };

/** The path of the node indexBoxes visits at `order` (from 0) under `v`, walked as indexBoxes walks; `from` is `v`'s order. */
function nthVisited(v: JsonValue, path: string, order: number, from: number): NthVisited {
  if (from === order) return { path, count: from + 1 };
  let count = from + 1;
  if (v.kind !== 'obj' || !v.values.has('id')) return { path: null, count };
  const kind = v.values.get('kind');
  const kids = v.values.get('children');
  if (kind === undefined || kind.kind !== 'str' || kind.text !== 'box' || kids === undefined || kids.kind !== 'arr') return { path: null, count };
  for (let i = 0; i < kids.items.length; i++) {
    const walked = nthVisited(kids.items[i] as JsonValue, `${path}.children[${i}]`, order, count);
    if (walked.path !== null) return walked;
    count = walked.count;
  }
  return { path: null, count };
}

export function indexBoxes(root: JsonValue, at: string): BoxIndex {
  const boxes = new Map<string, JsonObj>();
  const parents = new Map<string, string>();
  // A node's path is spelled only for a refusal, by walking to it again by its place in the visiting order.
  const pathOf = (order: number): string => {
    const walked = nthVisited(root, at, order, 0);
    return walked.path === null ? at : walked.path;
  };
  // Every child with an id (a box, a control, a replaced leaf); only boxes hold children. Returns the next node's order.
  const visit = (v: JsonValue, parent: string, order: number): number => {
    if (v.kind !== 'obj') return order + 1;
    const idValue = v.values.get('id');
    if (idValue === undefined) return order + 1;
    const id = idValue.kind === 'str' ? idValue.text : str(idValue, `${pathOf(order)}.id`);
    if (boxes.has(id)) fail(`${pathOf(order)}: box ${id} is listed twice`);
    boxes.set(id, v);
    parents.set(id, parent);
    const kind = v.values.get('kind');
    if ((kind !== undefined && kind.kind === 'str' ? kind.text : kindOf(v, pathOf(order))) !== 'box') return order + 1;
    const children = v.values.get('children');
    const kids = children !== undefined && children.kind === 'arr' ? children.items : arr(field(v, 'children', pathOf(order)), `${pathOf(order)}.children`);
    let next = order + 1;
    for (let i = 0; i < kids.length; i++) next = visit(kids[i] as JsonValue, id, next);
    return next;
  };
  visit(root, '', 0);
  return { boxes, parents };
}

/** One order holding every list's ids in that list's order; ids two lists order both ways fail. */
function mergedIds(lists: readonly (readonly string[])[], at: string): string[] {
  const before = new Map<string, string[]>();
  const all: string[] = [];
  for (const list of lists) {
    for (let i = 0; i < list.length; i++) {
      const id = list[i] as string;
      if (!before.has(id)) {
        before.set(id, []);
        all.push(id);
      }
      if (i > 0) (before.get(id) as string[]).push(list[i - 1] as string);
    }
  }
  const out: string[] = [];
  const placed = new Map<string, boolean>();
  const visiting = new Map<string, boolean>();
  const place = (id: string): void => {
    if (placed.has(id)) return;
    if (visiting.has(id)) fail(`${at}: the tables order ${id} both before and after another box`);
    visiting.set(id, true);
    const firsts = before.get(id) as string[];
    for (let i = 0; i < firsts.length; i++) place(firsts[i] as string);
    placed.set(id, true);
    out.push(id);
  };
  for (let i = 0; i < all.length; i++) place(all[i] as string);
  return out;
}

const LEAF_KEY = '\u0000leaf';

/**
 * The page entry's layout tree with each group's owned boxes taken from the group's entry: a box's record and leaves come from its
 * owner's tree, and a box shows where its owner's tree has it under that parent, in the order every tree gives its siblings.
 */
function groupedRoot(page: JsonValue, trees: readonly JsonValue[], groups: readonly PlanGroup[], keep: JsonKeep | null): JsonValue {
  const indexes: BoxIndex[] = [keptIndex(keep, page, '$.plan.variants[page]')];
  for (let gi = 0; gi < trees.length; gi++) indexes.push(keptIndex(keep, trees[gi] as JsonValue, `$.plan.variants[group ${gi}]`));
  const ownerOf = (id: string): number => {
    for (let gi = 0; gi < groups.length; gi++) if ((groups[gi] as PlanGroup).owned.has(id)) return gi + 1;
    return 0;
  };
  const compose = (id: string): JsonValue => {
    const own = indexes[ownerOf(id)] as BoxIndex;
    const rec = own.boxes.get(id) as JsonObj;
    const at = `box ${id}`;
    const kids = arr(field(rec, 'children', at), `${at}.children`);
    const recKeys: string[] = [];
    const leaves = new Map<string, JsonValue>();
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i] as JsonValue;
      if (k.kind === 'obj' && k.values.has('id')) recKeys.push(str(field(k, 'id', at), `${at}.children[${i}].id`));
      else {
        const key = `${LEAF_KEY}${i}`;
        recKeys.push(key);
        leaves.set(key, k);
      }
    }
    const lists: string[][] = [recKeys];
    for (let ti = 0; ti < indexes.length; ti++) {
      const t = indexes[ti] as BoxIndex;
      const box = t.boxes.get(id);
      if (box === undefined || t === own) continue;
      const others: string[] = [];
      const ks = arr(field(box, 'children', at), `${at}.children`);
      for (let i = 0; i < ks.length; i++) {
        const k = ks[i] as JsonValue;
        if (k.kind === 'obj' && k.values.has('id')) others.push(str(field(k, 'id', at), `${at}.children[${i}].id`));
      }
      lists.push(others);
    }
    const items: JsonValue[] = [];
    const order = mergedIds(lists, at);
    for (let i = 0; i < order.length; i++) {
      const key = order[i] as string;
      const leaf = leaves.get(key);
      if (leaf !== undefined) {
        items.push(leaf);
        continue;
      }
      const childOwner = indexes[ownerOf(key)] as BoxIndex;
      const child = childOwner.boxes.get(key);
      const under = childOwner.parents.get(key);
      if (child === undefined || under === undefined || under !== id) continue;
      items.push(kindOf(child, at) === 'box' ? compose(key) : child);
    }
    const values = new Map<string, JsonValue>();
    for (const k of rec.keys) values.set(k, k === 'children' ? keptJson(keep, 'group', field(rec, 'children', at), { kind: 'arr', items }) : (rec.values.get(k) as JsonValue));
    return keptJson(keep, 'group', rec, { kind: 'obj', keys: rec.keys, values });
  };
  if (page.kind !== 'obj') return fail('$.plan.variants[page]: expected a box');
  return compose(str(field(page, 'id', '$.plan.variants[page]'), '$.plan.variants[page].id'));
}

/** Each group's current entry, given as the group's own assignment index, as its plan assignment. */
type GroupEntries = { readonly groups: readonly PlanGroup[]; readonly entries: readonly PlanAssignmentParts[] };

function groupEntries(plan: JsonObj, given: JsonValue, keep: JsonKeep | null): GroupEntries {
  const groups = planGroups(plan);
  const ks = arr(given, '$.groups');
  if (ks.length !== groups.length) fail(`$.groups: the plan has ${groups.length} groups, and the line gives ${ks.length} entries`);
  const entries: PlanAssignmentParts[] = [];
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi] as PlanGroup;
    const k = num(ks[gi] as JsonValue, `$.groups[${gi}]`);
    if (!Number.isInteger(k) || k < 0 || k >= g.count) fail(`$.groups[${gi}]: ${k} is not an entry of group ${gi}`);
    entries.push(keptAssignment(keep, plan, g.first + k));
  }
  return { groups, entries };
}

/** The page entry's parts with each owned node's dashed border, scroller and checkbox from its group's entry. */
function groupedParts(plan: JsonObj, page: PlanAssignmentParts, given: JsonValue, keep: JsonKeep | null): PlanAssignmentParts {
  const ge: GroupEntries = groupEntries(plan, given, keep);
  const groups = ge.groups;
  const entries = ge.entries;
  if (page.fields.length > 0) fail('$.groups: a plan with slots has no groups');
  const dashed = new Map<string, PlanDashed>();
  const scrollers = new Map<string, boolean>();
  const owned = (id: string): number => {
    for (let gi = 0; gi < groups.length; gi++) if ((groups[gi] as PlanGroup).nodes.has(id)) return gi;
    return -1;
  };
  for (const [id, d] of page.dashed) if (owned(id) < 0) dashed.set(id, d);
  for (const [id, on] of page.scrollers) if (owned(id) < 0 && on) scrollers.set(id, true);
  for (let gi = 0; gi < entries.length; gi++) {
    const e = entries[gi] as PlanAssignmentParts;
    for (const [id, d] of e.dashed) if (owned(id) === gi) dashed.set(id, d);
    for (const [id, on] of e.scrollers) if (owned(id) === gi && on) scrollers.set(id, true);
  }
  const checkboxes: string[] = [];
  for (const id of page.checkboxes) if (owned(id) < 0) checkboxes.push(id);
  for (let gi = 0; gi < entries.length; gi++) for (const id of (entries[gi] as PlanAssignmentParts).checkboxes) if (owned(id) === gi) checkboxes.push(id);
  return { variant: page.variant, dashed, scrollers, checkboxes, fields: page.fields, writes: page.writes, refusals: page.refusals };
}

/** The page entry's layout tree with each group's owned boxes from its entry, as JSON (groupedRoot). */
function groupedRootJson(plan: JsonObj, page: PlanAssignmentParts, given: JsonValue, keep: JsonKeep | null): JsonValue {
  const ge: GroupEntries = groupEntries(plan, given, keep);
  const trees: JsonValue[] = [];
  let key = `${page.variant}`;
  for (let gi = 0; gi < ge.entries.length; gi++) {
    trees.push(variantRootJson(plan, (ge.entries[gi] as PlanAssignmentParts).variant));
    key += ` ${(ge.entries[gi] as PlanAssignmentParts).variant}`;
  }
  // The composed tree reads only these variants' trees and the plan's groups, which a session's plan never changes.
  if (keep === null) return groupedRoot(variantRootJson(plan, page.variant), trees, ge.groups, null);
  const had = keep.now.grouped.get(key);
  if (had !== undefined) return had;
  const before = keep.last.grouped.get(key);
  const made = before !== undefined ? before : groupedRoot(variantRootJson(plan, page.variant), trees, ge.groups, keep);
  keep.now.grouped.set(key, made);
  return made;
}

function groupedVariant(plan: JsonObj, page: PlanAssignmentParts, given: JsonValue, keep: JsonKeep | null): PlanVariant {
  const variants = arr(field(plan, 'variants', '$.plan'), '$.plan.variants');
  const at = `$.plan.variants[${page.variant}]`;
  const vo = obj(variants[page.variant] as JsonValue, ['rootFontSize', 'root'], at);
  const root = groupedRootJson(plan, page, given, keep);
  if (root.kind !== 'obj') return fail(`${at}.root: expected a box`);
  return { rootFontSize: numField(vo, 'rootFontSize', at), root: decodeBox(root, `${at}.root`, keep) };
}

function variantRootJson(plan: JsonObj, vi: number): JsonValue {
  const variants = arr(field(plan, 'variants', '$.plan'), '$.plan.variants');
  if (!Number.isInteger(vi) || vi < 0 || vi >= variants.length) fail(`$.plan.variants: ${vi} is not a variant`);
  return field(obj(variants[vi] as JsonValue, ['rootFontSize', 'root'], `$.plan.variants[${vi}]`), 'root', `$.plan.variants[${vi}]`);
}

/** REPL-r2a on the device: the tree with each img that follows its image given its decoded natural size in CSS px ([width, height]). */
export function withFollowedNaturals(box: LayoutBox, given: Map<string, readonly number[]>): LayoutBox {
  return { ...box, children: box.children.map((c) => followedChild(c, given)) };
}

function followedChild(c: LayoutBox['children'][number], given: Map<string, readonly number[]>): LayoutBox['children'][number] {
  if (c.kind === 'replaced') {
    const leaf: ReplacedLeaf = c;
    const g = given.get(leaf.id);
    if (g === undefined || leaf.natural.kind !== 'followed' || g.length !== 2) return c;
    const natural: NaturalSizeValue = { kind: 'followed', width: g[0] as number, height: g[1] as number };
    const out: ReplacedLeaf = { ...leaf, natural };
    return out;
  }
  if (c.kind === 'box') return withFollowedNaturals(c, given);
  if (c.kind === 'control') {
    const control: ControlBox = c;
    const out: ControlBox = { ...control, children: control.children.map((k) => followedChild(k, given)) };
    return out;
  }
  return c;
}

/** The ids of the imgs in the tree that follow their image. */
export function followedImageIds(box: LayoutBox | LayoutBox['children'][number], out: string[]): string[] {
  if (box.kind === 'replaced' && box.natural.kind === 'followed') out.push(box.id);
  if (box.kind === 'box' || box.kind === 'control') for (const c of box.children) followedImageIds(c, out);
  return out;
}

/**
 * REPL-r2a: naturals, {img id: [width, height] in CSS px, or null while it loads or has no src (0 by 0)}, one per img of the
 * variant that follows its image and no other.
 */
function planNaturals(v: JsonValue, followed: readonly string[]): Map<string, readonly number[]> {
  const out = new Map<string, readonly number[]>();
  const known = new Map<string, boolean>();
  for (const id of followed) known.set(id, true);
  if (v.kind !== 'obj') return fail('$.naturals: expected an object');
  for (const [id, n] of v.values) {
    if (!known.has(id)) fail(`$.naturals.${id}: not an img of the plan that follows its image`);
    if (n.kind === 'null') {
      out.set(id, [0, 0]);
      continue;
    }
    const a = arr(n, `$.naturals.${id}`);
    if (a.length !== 2) fail(`$.naturals.${id}: expected [width, height] or null`);
    const w = num(a[0] as JsonValue, `$.naturals.${id}[0]`);
    const ht = num(a[1] as JsonValue, `$.naturals.${id}[1]`);
    if (!(w >= 0) || !(ht >= 0)) fail(`$.naturals.${id}: a natural size is not negative`);
    out.set(id, [w, ht]);
  }
  return out;
}

/**
 * REPL-r2a ruling 1(c): the device's own proof that an image moved only block sizes. Every box's and line's inline position and
 * size equal those of the layout with each such img at 0 by 0, at the same viewport and ratio; else the layout stops, naming it.
 */
function followedInlineCheck(loading: LayoutInput, measurer: TextMeasurer, abs: Map<string, LayoutRect>, lines: readonly PlanText[]): void {
  const base = layoutWithInflow(loading, measurer, NO_ENGINE_FAULTS, NO_GRID_FAULTS).result;
  if (base.kind !== 'ok') fail(`the engine refused the plan while its images load, at ${base.unsupported.nodeId}: ${base.unsupported.code} ${base.unsupported.detail}`);
  for (const [id, b] of absoluteRects(base.boxes)) {
    const now = abs.get(id);
    if (now === undefined || now.x !== b.x || now.width !== b.width) fail(`an image that follows its image changes the inline size or position of ${id} (runtime-image-size)`);
  }
  const before = new Map<string, readonly PlanLine[]>();
  for (const t of planTextLines(loading, measurer, base.boxes, null, lineRectsOf(base.boxes, null), null, '')) before.set(t.id, t.lines);
  for (const t of lines) {
    const was = before.get(t.id);
    if (was === undefined || was.length !== t.lines.length) fail(`an image that follows its image changes the lines of ${t.id} (runtime-image-size)`);
    const old = was as readonly PlanLine[];
    for (let i = 0; i < t.lines.length; i++) {
      const l = t.lines[i] as PlanLine;
      const w = old[i] as PlanLine;
      if (w.start !== l.start || w.rect.x !== l.rect.x || w.rect.width !== l.rect.width) fail(`an image that follows its image changes the lines of ${t.id} (runtime-image-size)`);
    }
  }
}

function marklessLayout(o: JsonObj, live: GlyphShaper | null, session: MarklessSession | null): string {
    const plan = planObj(field(o, 'plan', '$'));
    const values = slotValues(o, planSlots(plan));
    const dpr = numField(o, 'dpr', '$');
    // A session keeps the measurer it made from this same plan's faces and density, which read nothing else.
    const had = session === null ? null : keptMeasurer(session, dpr, live);
    const measurer = had !== null ? had : densityMeasurer(plan, dpr, live, session);
    const keep = session === null ? null : session.json;
    const pageParts = keptAssignment(keep, plan, numField(o, 'assignment', '$'));
    const parts = o.values.has('groups') ? groupedParts(plan, pageParts, field(o, 'groups', '$'), keep) : pageParts;
    const spliced = live === null ? null : rowsVariant(plan, parts, field(o, 'rows', '$'), values, o.values.has('texts') ? field(o, 'texts', '$') : null, o.values.has('groups') ? groupedRootJson(plan, pageParts, field(o, 'groups', '$'), keep) : null, keep);
    const variant = spliced === null ? (o.values.has('groups') ? groupedVariant(plan, pageParts, field(o, 'groups', '$'), keep) : slottedVariant(plan, parts.variant, parts.fields, parts.refusals, values, keep)) : spliced.variant;
    const viewport = decodeViewport(field(o, 'viewport', '$'), '$.viewport');
    const safe = obj(field(o, 'safeArea', '$'), ['top', 'right', 'bottom', 'left'], '$.safeArea');
    const followed = followedImageIds(variant.root, []);
    // REPL-r2a ruling 4: a row's copy of an img that follows its image is not laid out again per row.
    for (const id of followed) if (holds(id, '@')) fail(`the engine refused the plan at ${id} (a row: <template id>@<row key>): runtime-image-size an img that follows its image is not laid out again inside a row`);
    const hasNaturals = o.values.has('naturals');
    const given = hasNaturals ? planNaturals(field(o, 'naturals', '$'), followed) : new Map<string, readonly number[]>();
    const loading: LayoutInput = {
      viewport,
      devicePixelRatio: dpr,
      viewportUnits: { small: viewport, large: viewport, dynamic: viewport },
      safeArea: { top: numField(safe, 'top', '$.safeArea'), right: numField(safe, 'right', '$.safeArea'), bottom: numField(safe, 'bottom', '$.safeArea'), left: numField(safe, 'left', '$.safeArea') },
      titlebarArea: titlebarAreaOf(o, '$'),
      rootFontSize: variant.rootFontSize,
      root: variant.root,
    };
    const input: LayoutInput = {
      viewport,
      devicePixelRatio: dpr,
      viewportUnits: { small: viewport, large: viewport, dynamic: viewport },
      safeArea: { top: numField(safe, 'top', '$.safeArea'), right: numField(safe, 'right', '$.safeArea'), bottom: numField(safe, 'bottom', '$.safeArea'), left: numField(safe, 'left', '$.safeArea') },
      titlebarArea: titlebarAreaOf(o, '$'),
      rootFontSize: variant.rootFontSize,
      root: hasNaturals ? withFollowedNaturals(variant.root, given) : variant.root,
    };
    const dashed = spliced === null ? parts.dashed : spliced.dashed;
    const scrollers = spliced === null ? parts.scrollers : spliced.scrollers;

    const faults = o.values.has('faults') ? decodeFaults(field(o, 'faults', '$')) : NO_ENGINE_FAULTS;
    const kept = session === null || o.values.has('faults') ? null : sessionLayouts(session, live, input);
    const placed = kept === null ? layoutWithInflow(input, measurer, faults, NO_GRID_FAULTS) : layoutWithInflowKept(input, measurer, kept);
    const r = placed.result;
    // REPL-r1: a row's copy is named <template id>@<row key>, so a stop inside a row names the row.
    if (r.kind !== 'ok') return fail(`the engine refused the plan at ${r.unsupported.nodeId}${holds(r.unsupported.nodeId, '@') ? ' (a row: <template id>@<row key>)' : ''}: ${r.unsupported.code} ${r.unsupported.detail}`);
    const boxes = r.boxes;
    if (session !== null && kept !== null) session.laidOut += boxes.length;
    const abs = absoluteRects(boxes);
    const styles = new Map<string, LayoutStyle>();
    planStyles(input.root, styles);
    const texts = new Map<string, string>();
    planTexts(input.root, texts);
    const deviceBorders = new Map<string, readonly number[]>();
    const zoomed = kept === null ? resolvedInput(input, measurer, NO_ENGINE_FAULTS) : resolvedInputKept(input, measurer, kept);
    planDeviceBorders(zoomed.root, zoomed.devicePixelRatio, deviceBorders);
    const lines = new Map<string, string>();
    const lineRects = lineRectsOf(boxes, session);
    const textLines = planTextLines(input, measurer, boxes, kept, lineRects, session, measurerKey(dpr, live));
    for (const t of textLines) {
      const text = texts.get(t.id);
      const at = abs.get(t.id);
      if (text !== undefined && at !== undefined) lines.set(t.id, session === null ? planLines(t, text, at, measurer) : writtenLines(session, measurerKey(dpr, live), t, text, at, measurer));
    }
    if (hasNaturals && !faults.runtimeFollowsDeviceCheckSkipped) followedInlineCheck(loading, measurer, abs, textLines);
    // Without planted faults the layout above is the one the scroll ranges and metrics would make again: it is used for both.
    const unfaulted = !o.values.has('faults');
    const ranges = kept !== null ? scrollRangesOfPlacedKept(input, measurer, placed, kept) : unfaulted ? scrollRangesOfPlaced(input, measurer, NO_ENGINE_FAULTS, placed) : scrollRanges(input, measurer);
    if (ranges.kind === 'refused') return fail(`the engine refused the scroll ranges at ${ranges.nodeId}: ${ranges.detail}`);
    const rangeOf = new Map<string, ScrollRange>();
    for (const sr of ranges.ranges) rangeOf.set(sr.id, sr);
    for (const sr of ranges.refused) if (scrollers.has(sr.id)) fail(`no scroll range for ${sr.id} (at ${sr.nodeId}: ${sr.detail})`);
    const body = input.root.children.find((c) => c.kind === 'box' && c.id === 'body');
    const direction = body !== undefined && body.kind === 'box' ? body.style.direction : input.root.style.direction;
    const metrics = kept !== null ? scrollMetricsOfPlacedKept(input, measurer, direction, placed, kept) : unfaulted ? scrollMetricsOfPlaced(input, measurer, direction, NO_ENGINE_FAULTS, placed) : scrollMetricsWithFaults(input, measurer, direction, NO_ENGINE_FAULTS);
    let page = '';
    if (metrics.kind === 'refused') page = `["undecided",${q(metrics.nodeId)},${q(metrics.detail)}]`;
    else {
      const v = metrics.viewport;
      const ox = Math.floor((v.paddingX - v.scrollRect.x) / LU_PER_PX);
      const oy = Math.floor((v.paddingY - v.scrollRect.y) / LU_PER_PX);
      page = `[${h(0 - ox)},${h(snapEdge(v.scrollRect.width) - snapEdge(v.clientWidth) - ox)},${h(0 - oy)},${h(snapEdge(v.scrollRect.height) - snapEdge(v.clientHeight) - oy)}]`;
    }
    let out = `["ok",${page},[`;
    let first = true;
    for (const b of boxes) {
      if (lineRects.has(b)) continue;
      if (!first) out += ',';
      first = false;
      const s = styles.get(b.id);
      const ownLines = lines.get(b.id);
      const d = dashed.get(b.id);
      const rect = abs.get(b.id) as LayoutRect;
      const dev = deviceBorders.get(b.id);
      const ops = d === undefined || dev === undefined ? '' : planDashed(d, rect, dev);
      const range = rangeOf.get(b.id);
      out += `[${q(b.id)},[${h(b.x / LU_PER_PX)},${h(b.y / LU_PER_PX)},${h(b.width / LU_PER_PX)},${h(b.height / LU_PER_PX)}],${s === undefined ? 'null' : edgeHex(resolveBorder(s, dpr), dpr)},${ownLines === undefined ? 'null' : ownLines},${ops === '' ? 'null' : ops},${range !== undefined && scrollers.has(b.id) ? `[${h(range.minX)},${h(range.maxX)},${h(range.minY)},${h(range.maxY)}]` : 'null'}]`;
    }
    // POSX-s scroll: a host that moves sticky views asks for their constraints ("sticky": true); an older host is answered as before.
    const wantsSticky = o.values.has('sticky') && bool(field(o, 'sticky', '$'), '$.sticky');
    const wantsTextAreas = o.values.has('textAreas') && bool(field(o, 'textAreas', '$'), '$.textAreas');
    const arrows = `${arrowsJson(menuListArrows(input, boxes, measurer), abs)}${checkboxesJson(parts.checkboxes, abs, dpr)}${wantsSticky ? stickyJson(placed.sticky) : ''}${wantsTextAreas ? textAreasJson(placed.textAreas) : ''}`;
    if (!o.values.has('slots')) return `${out}]${arrows}]`;
    out += `],${writeNumbers(parts, values, '$.slots')}`;
    if (spliced === null) return `${out}${arrows}]`;
    // Each row's write numbers at its own values, for every node of its assignment; the host applies those of its copy.
    out += ',[';
    spliced.rows.forEach((row, i) => {
      out += `${i === 0 ? '' : ','}[${q(row.key)},${writeNumbers(row.parts, row.values, `${row.at}.slots`)}]`;
    });
    return `${out}]${arrows}]`;
}

/**
 * POSX-s scroll: each sticky box's constraint in device px, as ["sticky", [[id, x, y, width, height, cbLeft, cbTop, cbRight, cbBottom,
 * viewportWidth, viewportHeight, top, right, bottom, left], ...]] with null for an auto inset; none when the page has no sticky box.
 */
function stickyJson(cs: readonly StickyConstraint[]): string {
  if (cs.length === 0) return '';
  const px = (v: number | null): string => (v === null ? 'null' : h(v / LU_PER_PX));
  let out = ',["sticky",[';
  cs.forEach((c, i) => {
    out += `${i === 0 ? '' : ','}[${q(c.id)},${px(c.x)},${px(c.y)},${px(c.width)},${px(c.height)},${px(c.cbLeft)},${px(c.cbTop)},${px(c.cbRight)},${px(c.cbBottom)},${px(c.viewportWidth)},${px(c.viewportHeight)},${px(c.top)},${px(c.right)},${px(c.bottom)},${px(c.left)}]`;
  });
  return `${out}]]`;
}

function textAreasJson(rows: readonly TextAreaRow[]): string {
  if (rows.length === 0) return '';
  let out = ',["text-areas",[';
  rows.forEach((r, i) => {
    out += `${i === 0 ? '' : ','}[${q(r.id)},${h(r.pitch / LU_PER_PX)},${h(r.above / LU_PER_PX)},[${h(r.insets.top / LU_PER_PX)},${h(r.insets.right / LU_PER_PX)},${h(r.insets.bottom / LU_PER_PX)},${h(r.insets.left / LU_PER_PX)}]]`;
  });
  return `${out}]]`;
}

/** Every bound write number of an assignment at these slot values: [[node, write kind, path, value], ...]. */
function writeNumbers(parts: PlanAssignmentParts, values: readonly number[], at: string): string {
  let out = '[';
  parts.writes.forEach((w, i) => {
    const s = slotAt(values, w.slot, at);
    let path = '';
    w.path.forEach((p, j) => {
      path += `${j === 0 ? '' : ','}${p.kind === 'str' ? q(p.text) : p.kind === 'num' ? `${p.num}` : 'null'}`;
    });
    const rule = w.pieces[slotPiece(s)] as SlotRule;
    if (rule.rule === 'refused') refusedPiece(parts.refusals, w.slot, slotPiece(s), at);
    out += `${i === 0 ? '' : ','}[${q(w.node)},${q(w.write)},[${path}],${h(slotValue(rule, slotPiece(s), s))}]`;
  });
  return `${out}]`;
}

/** Whether `s` holds the character `c`. */
function holds(s: string, c: string): boolean {
  for (const ch of s) if (ch === c) return true;
  return false;
}

type RowsVariant = { readonly variant: PlanVariant; readonly dashed: Map<string, PlanDashed>; readonly scrollers: Map<string, boolean>; readonly rows: readonly RowEntry[] };

/** Whether the plan's style reads slots. */
function slotted(plan: JsonObj): boolean {
  return planSlots(plan).length > 0;
}

/** The page's own texts a host gives at run time ($.texts): each text leaf's current string, by leaf id. */
function pageTexts(textsValue: JsonValue | null): Map<string, string> {
  const texts = new Map<string, string>();
  if (textsValue === null) return texts;
  const pairs = arr(textsValue, '$.texts');
  for (let pi = 0; pi < pairs.length; pi++) {
    const p = arr(pairs[pi] as JsonValue, `$.texts[${pi}]`);
    if (p.length !== 2) fail(`$.texts[${pi}]: expected [leaf id, text]`);
    const leaf = str(p[0] as JsonValue, `$.texts[${pi}][0]`);
    if (texts.has(leaf)) fail(`$.texts[${pi}]: ${leaf} is given twice`);
    texts.set(leaf, str(p[1] as JsonValue, `$.texts[${pi}][1]`));
  }
  return texts;
}

/** `v` with each page text leaf named in `texts` holding its given string, white space processed as the build processes it. */
function withPageTexts(v: JsonValue, texts: ReadonlyMap<string, string>, used: Map<string, boolean>, alone: boolean, keep: JsonKeep | null): JsonValue {
  if (!mayHoldText(keep, v, texts)) return v;
  if (v.kind === 'arr') {
    const items: JsonValue[] = [];
    for (const item of v.items) items.push(withPageTexts(item, texts, used, alone, keep));
    return keptJson(keep, 'texts', v, { kind: 'arr', items });
  }
  if (v.kind !== 'obj') return v;
  const id = v.values.get('id');
  const kind = v.values.get('kind');
  const values = new Map<string, JsonValue>();
  for (const k of v.keys) {
    const value = v.values.get(k) as JsonValue;
    if (k === 'text' && kind !== undefined && kind.kind === 'str' && kind.text === 'text' && id !== undefined && id.kind === 'str' && texts.has(id.text)) {
      const mode = v.values.get('whiteSpaceCollapse');
      used.set(id.text, true);
      values.set(k, { kind: 'str', text: rowText(texts.get(id.text) as string, mode !== undefined && mode.kind === 'str' ? mode.text : '', `$.texts: ${id.text}`, alone) });
    } else values.set(k, withPageTexts(value, texts, used, k === 'children' && kind !== undefined && kind.kind === 'str' && kind.text === 'box' && value.kind === 'arr' && value.items.length === 1, keep));
  }
  return keptJson(keep, 'texts', v, { kind: 'obj', keys: v.keys, values });
}

/** The id of every text leaf in `v`. */
function textLeafIds(v: JsonValue, into: Map<string, boolean>): void {
  if (v.kind === 'arr') {
    for (const item of v.items) textLeafIds(item, into);
    return;
  }
  if (v.kind !== 'obj') return;
  const id = v.values.get('id');
  const kind = v.values.get('kind');
  if (kind !== undefined && kind.kind === 'str' && kind.text === 'text' && id !== undefined && id.kind === 'str') into.set(id.text, true);
  for (const k of v.keys) textLeafIds(v.values.get(k) as JsonValue, into);
}

/** The page variant with each list's rows in place of its template ($.rows), with the page's and each row copy's dashed borders and scrolling. */
function rowsVariant(plan: JsonObj, parts: PlanAssignmentParts, rowsValue: JsonValue, values: readonly number[], textsValue: JsonValue | null, grouped: JsonValue | null, keep: JsonKeep | null): RowsVariant {
  const slots = planSlots(plan);
  const vi = parts.variant;
  const assignments = arr(field(plan, 'assignments', '$.plan'), '$.plan.assignments');
  const lists = new Map<string, RowList>();
  const parents: string[] = [];
  const all: RowEntry[] = [];
  let nested = false;
  const inner = new Map<string, boolean>();
  const given = arr(rowsValue, '$.rows');
  for (let li = 0; li < given.length; li++) {
    const at = `$.rows[${li}]`;
    const lo = obj(given[li] as JsonValue, ['parent', 'template', 'rows'], at);
    const template: string[] = [];
    const ids = arr(field(lo, 'template', at), `${at}.template`);
    for (let ti = 0; ti < ids.length; ti++) template.push(str(ids[ti] as JsonValue, `${at}.template[${ti}]`));
    if (template.length === 0) fail(`${at}.template: a row has at least one box`);
    // A list inside another list's row hangs from that row's copy of its parent: its rows are named by both keys.
    const parent = str(field(lo, 'parent', at), `${at}.parent`);
    const outerKeys = copyKeys(parent);
    const copied: string[] = [];
    for (const tid of template) copied.push(outerKeys === '' ? tid : `${tid}@${outerKeys}`);
    const rows: RowEntry[] = [];
    const keys = new Map<string, boolean>();
    const entries = arr(field(lo, 'rows', at), `${at}.rows`);
    for (let ri = 0; ri < entries.length; ri++) {
      const rat = `${at}.rows[${ri}]`;
      const withSlots = (entries[ri] as JsonValue).kind === 'obj' && (entries[ri] as JsonObj).values.has('slots');
      if (withSlots && slots.length === 0) fail(`${rat}.slots: the plan has no slots`);
      if (!withSlots && slots.length > 0) fail(`${rat}.slots: the plan has slots and the row gives no values for them`);
      const ro = obj(entries[ri] as JsonValue, withSlots ? ['key', 'assignment', 'texts', 'slots'] : ['key', 'assignment', 'texts'], rat);
      const k = numField(ro, 'assignment', rat);
      if (!Number.isInteger(k) || k < 0 || k >= assignments.length) fail(`${rat}.assignment: ${k} is not an assignment`);
      const texts = new Map<string, string>();
      const leaves: string[] = [];
      const pairs = arr(field(ro, 'texts', rat), `${rat}.texts`);
      for (let pi = 0; pi < pairs.length; pi++) {
        const p = arr(pairs[pi] as JsonValue, `${rat}.texts[${pi}]`);
        if (p.length !== 2) fail(`${rat}.texts[${pi}]: expected [leaf id, text]`);
        const leaf = str(p[0] as JsonValue, `${rat}.texts[${pi}][0]`);
        if (texts.has(leaf)) fail(`${rat}.texts[${pi}]: ${leaf} is given twice`);
        texts.set(leaf, str(p[1] as JsonValue, `${rat}.texts[${pi}][1]`));
        leaves.push(leaf);
      }
      const key = str(field(ro, 'key', rat), `${rat}.key`);
      if (holds(key, '@')) fail(`${rat}.key: a row key holds no @`);
      if (keys.has(key)) fail(`${rat}.key: row key ${key} is listed twice`);
      keys.set(key, true);
      const own = keptAssignment(keep, plan, k);
      const rowValues = withSlots ? slotList(field(ro, 'slots', rat), slots, `${rat}.slots`) : [];
      const variant = slotted(plan) ? slottedRoot(variantRootJson(plan, own.variant), own.fields, own.refusals, rowValues, `${rat}.slots`, keep) : variantRootJson(plan, own.variant);
      const entry: RowEntry = { key: outerKeys === '' ? key : `${outerKeys}@${key}`, at: rat, parts: own, variant, texts, leaves, values: rowValues };
      rows.push(entry);
      all.push(entry);
    }
    if (lists.has(parent)) fail(`${at}.parent: ${parent} holds two lists, which is not supported`);
    if (outerKeys !== '') {
      nested = true;
      inner.set(templateId(parent), true);
    }
    lists.set(parent, { parent, template, copied, rows });
    parents.push(parent);
  }
  const variants = arr(field(plan, 'variants', '$.plan'), '$.plan.variants');
  const at = `$.plan.variants[${vi}]`;
  const vo = obj(variants[vi] as JsonValue, ['rootFontSize', 'root'], at);
  const sink: RowSink = { dashed: new Map<string, PlanDashed>(), scrollers: new Map<string, boolean>(), placed: new Map<string, boolean>(), upper: planUppercase(plan) };
  for (const [id, d] of parts.dashed) sink.dashed.set(id, d);
  for (const [id, on] of parts.scrollers) if (on) sink.scrollers.set(id, true);
  // Factored states: the page's texts are laid out in the tree every table's entry gives (groupedRootJson).
  const page = grouped !== null ? grouped : slotted(plan) ? slottedRoot(variantRootJson(plan, vi), parts.fields, parts.refusals, values, '$.slots', keep) : variantRootJson(plan, vi);
  const texts = pageTexts(textsValue);
  const transformed = planTransformed(plan);
  for (const [leaf, _text] of texts) if (transformed.has(leaf)) fail(`$.texts: ${leaf} is laid out with a text-transform, which a phone does not apply to the text it is given`);
  const usedTexts = new Map<string, boolean>();
  const root = withRows(withPageTexts(page, texts, usedTexts, false, keep), lists, sink, keep, nested, inner);
  let kept = new Map<string, boolean>();
  if (keep === null) textLeafIds(root, kept);
  else kept = keptIds(keep, root, true);
  for (const [leaf, _text] of texts) if (!usedTexts.has(leaf) || !kept.has(leaf)) fail(`$.texts: ${leaf} is no text leaf of the page outside its lists' rows`);
  for (const parent of parents) if (!sink.placed.has(parent) && (lists.get(parent) as RowList).rows.length > 0) fail(`$.rows: the page has no box ${parent} to hold its list's rows`);
  if (root.kind !== 'obj' || kindOf(root, `${at}.root`) !== 'box') return fail(`${at}.root: expected a box`);
  return { variant: { rootFontSize: numField(vo, 'rootFontSize', at), root: decodeBox(root, `${at}.root`, keep) }, dashed: sink.dashed, scrollers: sink.scrollers, rows: all };
}
