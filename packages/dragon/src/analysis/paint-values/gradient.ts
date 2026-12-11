// Background layers and CSS gradients (css-backgrounds-3 §2-§3, css-images-3 §3; BG2, notes/T074-bg2-spec.md): the typed reading
// of every layer longhand's items, the gradient syntax Dragon draws exactly (paint-gradient.ts in @dragon/layout ports Chrome 145's
// raster), the refusals, and each box's layers as the lowering hands them to the device. Items are read from the css-tree nodes of
// an authored value (the parse driver) and from the text of a resolved value (the lowering), with one parser. A refusal at parse
// time blocks every target; what only the native raster cannot draw (an angle off the measured grid, a corner, a tiled or
// translucent stack, an unmodelled composited layer) is refused on ios and android by the element check, and web compiles it.
import { generate, parse } from 'css-tree';
import type { CssNode } from 'css-tree';
import { list } from '../../css/ast.ts';
import type { Rgba8 } from '../../css/color.ts';
import type { ColorModel } from '../../css/color-space.ts';
import { asciiLower, canonicalizeEscapes } from '../../css/escapes.ts';
import { interpolationSpace, isHueMethod, parseColorNode, parseColorValue } from '../../css/color.ts';
import type { Longhand } from '../../css/properties.ts';
import type { BackgroundLayerLonghand } from '../../css/properties/background-layers.ts';
import { BACKGROUND_LAYERS_LONGHANDS } from '../../css/properties/background-layers.ts';
import { layerValue } from '../../css/shorthands/background.ts';
import { lengthToPx, normalizeUnit, unitEntry } from '../../css/units.ts';
import type { CssValue } from '../../css/values.ts';
import { authored, diagnostic } from '../../diagnostics/catalogue.ts';
import { usedColors } from '../../lower/paint/colors.ts';
import { elementWillChange } from './transform.ts';
import { colourClipsToText, nativeTextClipRefusal, textClipFill, textClipRefusal } from './background-clip-text.ts';
import { linearSlope } from '../../paint-data/libm.ts';
import type { Diagnostic } from '../../types.ts';
import { cornerComponents, RADIUS_LONGHANDS } from '../../css/properties/radius.ts';
import type { AnimationAnalysis } from '../animations.ts';
import type { ResolvedElement, ResolvedValue } from '../resolve.ts';
import type { PaintCheck, PaintValueContext, PaintValues } from './types.ts';

export { linearSlope } from '../../paint-data/libm.ts';

/** Why a background value is refused, and the node it is refused at (null: the whole item). */
export type LayerRefusal = { readonly node: CssNode | null; readonly reason: string };

/**
 * A <length-percentage> of the subset: a percentage or CSS px; em, rem and absolute units fold to px at computed-value time (R7). A
 * position may also be an offset from the right or bottom edge (end-percent, end-px).
 */
export type LengthPct = { readonly unit: 'percent' | 'px' | 'end-percent' | 'end-px'; readonly value: number };

/** A stop colour: 8-bit channels, or currentcolor (resolved against the element's color when the layer is lowered). */
/** model: a COL4 colour's exact parts (Blink hands Skia its floats); oklab: Chrome interpolates a gradient holding it in oklab. */
export type StopColorSpec = { readonly kind: 'rgba'; readonly value: Rgba8; readonly model?: ColorModel; readonly oklab?: true } | { readonly kind: 'currentcolor' };

export type StopSpec = { readonly color: StopColorSpec; readonly unit: 'auto' | 'percent' | 'px'; readonly value: number };

/**
 * One gradient, in the shape paint-gradient.ts GradientImage takes (with colours still to resolve). direction 'angle' holds
 * the angle in degrees as Blink's ComputeDegrees gives it; 'side' holds a side or, with both set, a corner.
 */
export type GradientSpec = {
  readonly radial: boolean;
  readonly repeating: boolean;
  readonly direction: 'default' | 'angle' | 'side';
  readonly angleDeg: number;
  readonly sideX: 'none' | 'left' | 'right';
  readonly sideY: 'none' | 'top' | 'bottom';
  readonly circle: boolean;
  readonly extent: 'closest-side' | 'closest-corner' | 'farthest-side' | 'farthest-corner' | 'explicit';
  readonly radiusX: LengthPct;
  readonly radiusY: LengthPct;
  readonly centerX: LengthPct;
  readonly centerY: LengthPct;
  readonly stops: readonly StopSpec[];
  /**
   * css-images-4 §3.1's <color-interpolation-method> as written, lower case ('oklab', 'oklch longer hue'), or null for the default.
   * Every method Chrome 145 accepts parses, so @supports decides it; the native targets draw only oklab (checkBackgroundLayers).
   */
  readonly interpolation: string | null;
};

/** url: the image's URL as written (css-tree's decoded Url value); images/compile.ts resolves it to build-time bytes (BG2-u, R10). */
export type ImageItem = { readonly kind: 'none' } | { readonly kind: 'gradient'; readonly gradient: GradientSpec } | { readonly kind: 'url'; readonly url: string };
export type SizeComponent = { readonly unit: 'auto' | 'percent' | 'px'; readonly value: number };
export type SizeItem = { readonly kind: 'length' | 'cover' | 'contain'; readonly x: SizeComponent; readonly y: SizeComponent };
export type RepeatKeyword = 'repeat' | 'no-repeat' | 'space' | 'round';
export type RepeatItem = { readonly x: RepeatKeyword; readonly y: RepeatKeyword };
export type BoxItem = 'border-box' | 'padding-box' | 'content-box';

type Item<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly refusal: LayerRefusal };

const ok = <T>(value: T): Item<T> => ({ ok: true, value });
const no = <T>(node: CssNode | null, reason: string): Item<T> => ({ ok: false, refusal: { node, reason } });

const ident = (n: CssNode | undefined): string | null => (n !== undefined && n.type === 'Identifier' ? asciiLower(String(n['name'])) : null);
const isComma = (n: CssNode): boolean => n.type === 'Operator' && n['value'] === ',';

/** The packages that lift a refusal (notes/T074-bg2-spec.md §1). */
export const BG2B = 'BG2b';
export const BG2C = 'BG2c';
export const BG2_CONIC = 'BG2-c';
export const BG2_URL = 'BG2-u';
export const BG2_TILING = 'BG2-t';
export const CALC_P = 'CALC-p';
export const BG2_X = 'BG2-x';

/** Splits the top-level tokens of a value into its comma-separated items (white space already removed). */
export function commaItems(tokens: readonly CssNode[]): CssNode[][] {
  const out: CssNode[][] = [[]];
  for (const t of tokens) {
    if (isComma(t)) out.push([]);
    else (out[out.length - 1] as CssNode[]).push(t);
  }
  return out;
}

/** The non-white-space children of a function or value node. */
function children(n: CssNode): CssNode[] {
  return list(n, 'children').filter((c) => c.type !== 'WhiteSpace');
}

/**
 * A <length-percentage> token of the subset: a percentage, a unitless zero, px, or a unit that folds to px at computed-value time
 * (em, rem and the absolute units, R7). A viewport unit would need the device viewport, and a calculation is refused, as PNT1
 * refuses them in radii and shadows (CALC-p). A folded length reads as px here only after GRADIENT_VALUES.compute.
 */
function lengthPct(n: CssNode, what: string): Item<LengthPct> {
  if (n.type === 'Percentage') return ok({ unit: 'percent', value: Number(n['value']) });
  if (n.type === 'Number' && Number(n['value']) === 0) return ok({ unit: 'px', value: 0 });
  if (n.type === 'Dimension') {
    const unit = normalizeUnit(String(n['unit']));
    if (unit === 'px') return ok({ unit: 'px', value: Number(n['value']) });
    const c = unitEntry(unit)?.conversion;
    if (c === undefined) return no(n, `${what} in ${unit} is not a length`);
    if (c.kind === 'viewport') return no(n, `${what} in a viewport unit would need the device viewport on the native side (${CALC_P})`);
    if (c.kind === 'refused') return no(n, `${what}: ${c.reason}`);
    // An absolute unit is px times its ratio; em and rem fold to px against the element's font sizes in GRADIENT_VALUES.compute
    // (valueItems refuses one left unfolded), and stand as their number until then.
    if (c.kind === 'absolute') return ok({ unit: 'px', value: Number(n['value']) * c.pxPer });
    return ok({ unit: 'px', value: Number(n['value']) });
  }
  if (n.type === 'Function') return no(n, `${what} as ${asciiLower(String(n['name']))}() is not supported: Dragon draws background and gradient geometry from lengths and percentages (${CALC_P})`);
  return no(n, `${what} must be a length or a percentage`);
}

/** Calls f on every node of a parsed value, children before later siblings (an explicit stack, as escapes.ts walks). */
function eachNode(root: CssNode, f: (n: CssNode) => void): void {
  const stack: CssNode[] = [root];
  while (stack.length > 0) {
    const n = stack.pop() as CssNode;
    f(n);
    const kids = (n as { children?: { toArray(): CssNode[] } | null }).children;
    if (kids !== undefined && kids !== null) for (const c of kids.toArray()) stack.push(c);
  }
}

/** Whether a length token still needs folding to px (an em, rem or absolute unit). */
function foldsToPx(n: CssNode, absolute: boolean): boolean {
  if (n.type !== 'Dimension') return false;
  const c = unitEntry(normalizeUnit(String(n['unit'])))?.conversion;
  return c !== undefined && (c.kind === 'font-relative' || (absolute && c.kind === 'absolute'));
}

/** Blink ComputeDegrees of an <angle> (WTF's Grad2deg, Rad2deg and Turn2deg, in double); a unitless zero is 0deg. */
function angleDegrees(n: CssNode): number | null {
  if (n.type === 'Number' && Number(n['value']) === 0) return 0;
  if (n.type !== 'Dimension') return null;
  const v = Number(n['value']);
  const unit = asciiLower(String(n['unit']));
  if (unit === 'deg') return v;
  if (unit === 'grad') return v * (360 / 400);
  if (unit === 'rad') return v * (180 / Math.PI);
  if (unit === 'turn') return v * 360;
  return null;
}

const SIDES_X = new Set(['left', 'right']);
const SIDES_Y = new Set(['top', 'bottom']);

/**
 * css-values-4 <position> (the gradient centre and background-position): one to four values as { x, y } percentages or px from
 * the left and top edges, or offsets from the right and bottom edges (R7).
 */
export function position(tokens: readonly CssNode[], what: string): Item<{ readonly x: LengthPct; readonly y: LengthPct }> {
  const kwPct = (k: string): LengthPct => ({ unit: 'percent', value: k === 'left' || k === 'top' ? 0 : k === 'center' ? 50 : 100 });
  const isKw = (n: CssNode | undefined): boolean => ident(n) !== null;
  const first = tokens[0];
  if (first === undefined || tokens.length > 4) return no(null, `${what} needs one to four values`);
  if (tokens.length <= 2) {
    const [a, b] = tokens as [CssNode, CssNode?];
    const ka = ident(a);
    const kb = b === undefined ? null : ident(b);
    const one = (n: CssNode, axis: 'x' | 'y'): Item<LengthPct> => {
      const k = ident(n);
      if (k === null) return lengthPct(n, what);
      if (k === 'center' || (axis === 'x' ? SIDES_X.has(k) : SIDES_Y.has(k))) return ok(kwPct(k));
      return no(n, `${k} is not a ${axis === 'x' ? 'horizontal' : 'vertical'} position`);
    };
    if (b === undefined) {
      if (ka !== null && SIDES_Y.has(ka)) return ok({ x: kwPct('center'), y: kwPct(ka) });
      const x = one(a, 'x');
      return x.ok ? ok({ x: x.value, y: kwPct('center') }) : x;
    }
    const swapped = (ka !== null && SIDES_Y.has(ka)) || (kb !== null && SIDES_X.has(kb));
    const x = one(swapped ? b : a, 'x');
    const y = one(swapped ? a : b, 'y');
    if (!x.ok) return x;
    if (!y.ok) return y;
    return ok({ x: x.value, y: y.value });
  }
  // Three or four values: [ edge offset? ]{2} with keywords.
  let x: LengthPct | null = null;
  let y: LengthPct | null = null;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i] as CssNode;
    const k = ident(t);
    if (k === null) return no(t, `${what}: an offset must follow an edge keyword`);
    const next = tokens[i + 1];
    const offset = next !== undefined && !isKw(next) ? next : null;
    if (offset !== null) i++;
    let v: LengthPct = kwPct(k);
    if (offset !== null) {
      if (k === 'center') return no(offset, `${what}: center takes no offset`);
      const o = lengthPct(offset, what);
      if (!o.ok) return o;
      // R7: an offset from the right or bottom edge is measured from the far edge.
      v = k === 'right' || k === 'bottom' ? { unit: o.value.unit === 'percent' ? 'end-percent' : 'end-px', value: o.value.value } : o.value;
    }
    if (SIDES_X.has(k)) x = v;
    else if (SIDES_Y.has(k)) y = v;
    else if (x === null) x = v;
    else y = v;
  }
  if (x === null || y === null) return no(null, `${what} names the same axis twice`);
  return ok({ x, y });
}

const EXTENTS = new Set(['closest-side', 'closest-corner', 'farthest-side', 'farthest-corner']);

/** The colour stops of a gradient: <color> [<length-percentage>{1,2}]?, with hints and angles refused. */
function stops(groups: readonly CssNode[][], fn: CssNode): Item<StopSpec[]> {
  const out: StopSpec[] = [];
  for (const g of groups) {
    const [c, p1, p2, extra] = g as [CssNode?, CssNode?, CssNode?, CssNode?];
    if (c === undefined) return no(fn, 'an empty colour stop');
    if (extra !== undefined) return no(extra, 'a colour stop takes a colour and at most two positions');
    const color = parseColorValue(c, true);
    // gradient.cc ResolveStopColorWithMissingParams fills a none component from the neighbouring stop, which Dragon does not model.
    const hasNone = color.ok && color.kind === 'rgba' && ((color.oklab === true && color.model === undefined) || (color.model !== undefined && (color.model.none.some((n) => n) || color.model.alphaNone)));
    if (hasNone) return no(c, `a gradient stop with a none component takes it from the neighbouring stop, which Dragon does not model (${BG2B})`);
    if (!color.ok) {
      if (c.type === 'Percentage' || c.type === 'Dimension' || c.type === 'Number') return no(c, `colour hints (a position without a colour) are not supported: Blink turns them into stops with double pow and log (${BG2B}, after COL4)`);
      return no(c, `${color.reason}`);
    }
    const spec: StopColorSpec = color.kind === 'keyword' ? (color.keyword === 'currentcolor' ? { kind: 'currentcolor' } : { kind: 'rgba', value: { r: 0, g: 0, b: 0, alpha: 0 } }) : { kind: 'rgba', value: color.value, ...(color.model === undefined ? {} : { model: color.model }), ...(color.oklab === true ? { oklab: true as const } : {}) };
    if (p1 === undefined) {
      out.push({ color: spec, unit: 'auto', value: 0 });
      continue;
    }
    for (const p of p2 === undefined ? [p1] : [p1, p2]) {
      const v = lengthPct(p, 'a colour stop position');
      if (!v.ok) return v;
      // A negative position is normalised by Blink's AddStops, which paint-gradient.ts ports (R7).
      out.push({ color: spec, unit: v.value.unit === 'percent' ? 'percent' : 'px', value: v.value.value });
    }
  }
  if (out.length < 2) return no(fn, 'a gradient needs at least two colour stops');
  return ok(out);
}

const BASE: Omit<GradientSpec, 'radial' | 'repeating' | 'stops'> = {
  direction: 'default', angleDeg: 0, sideX: 'none', sideY: 'none', circle: false, extent: 'farthest-corner',
  radiusX: { unit: 'px', value: 0 }, radiusY: { unit: 'px', value: 0 }, centerX: { unit: 'percent', value: 50 }, centerY: { unit: 'percent', value: 50 }, interpolation: null,
};

/**
 * A linear or radial gradient function (css-images-3 §3.1-§3.2, with css-images-4's in oklab before or after the direction or
 * shape); conic gradients and the other interpolation methods are refused (BG2b).
 */
export function gradient(fn: CssNode): Item<GradientSpec> {
  const all = commaItems(children(fn));
  const first = all[0] as CssNode[];
  const at = first.findIndex((t) => ident(t) === 'in');
  if (at < 0) return gradientOf(fn, all);
  const space = ident(first[at + 1]);
  const known = space === null ? null : interpolationSpace(space);
  const polar = known !== null && known.polar;
  const hue = polar && ident(first[at + 3]) === 'hue' ? ident(first[at + 2]) : null;
  const length = hue === null ? 2 : 4;
  const bareHue = hue === null && isHueMethod(ident(first[at + 2]) ?? '');
  if (space === null || known === null || bareHue || (hue !== null && !isHueMethod(hue)) || (at !== 0 && at !== first.length - length)) {
    return no(fn, `a colour interpolation method Dragon does not recognise as Chrome 145's (${BG2B})`);
  }
  const rest = [...first.slice(0, at), ...first.slice(at + length)];
  const name = asciiLower(String(fn['name']));
  const base = name.startsWith('repeating-') ? name.slice('repeating-'.length) : name;
  // css-images-4 §3.1: the method sits beside a direction or shape, never in a colour stop; Chrome drops anything else.
  if (rest.length > 0 && !isHeadGroup(base, rest)) return no(fn, `a colour interpolation method beside a colour stop, not a direction or shape, which Chrome 145 drops (${BG2B})`);
  const g = gradientOf(fn, rest.length === 0 ? all.slice(1) : [rest, ...all.slice(1)]);
  return g.ok ? ok({ ...g.value, interpolation: hue === null ? space : `${space} ${hue} hue` }) : g;
}

/** Whether a first comma group is a linear direction (an angle, or to and sides) or a radial shape, size or position, not a stop. */
function isHeadGroup(base: string, head: readonly CssNode[]): boolean {
  const first = head[0];
  if (base === 'linear-gradient') return ident(first) === 'to' || (head.length === 1 && first !== undefined && angleDegrees(first) !== null);
  return head.some((t) => {
    const k = ident(t);
    return k === 'circle' || k === 'ellipse' || k === 'at' || (k !== null && EXTENTS.has(k));
  }) || (head.length <= 2 && head.every((t) => t.type === 'Dimension' || t.type === 'Percentage') && parseColorNode(head[0] as CssNode).ok === false);
}

/**
 * The method a gradient interpolates in: the one written, else (gradient.cc Gradient::CreateShaderInternal's default) oklab when a stop is a colour
 * Chrome interpolates in oklab (a non-legacy colour), else null for sRGB.
 */
export function effectiveInterpolation(g: GradientSpec): string | null {
  return g.interpolation ?? (g.stops.some((s) => s.color.kind === 'rgba' && s.color.oklab === true) ? 'oklab' : null);
}

function gradientOf(fn: CssNode, groups: readonly CssNode[][]): Item<GradientSpec> {
  const name = asciiLower(String(fn['name']));
  const repeating = name.startsWith('repeating-');
  const base = repeating ? name.slice('repeating-'.length) : name;
  const head = groups[0] as CssNode[];
  if (base === 'linear-gradient') {
    const first = head[0];
    const angle = first === undefined ? null : angleDegrees(first);
    if (angle !== null && head.length === 1) {
      const s = stops(groups.slice(1), fn);
      return s.ok ? ok({ ...BASE, radial: false, repeating, direction: 'angle', angleDeg: angle, stops: s.value }) : s;
    }
    if (ident(first) === 'to') {
      const keys = head.slice(1).map(ident);
      const x = keys.find((k) => k !== null && SIDES_X.has(k)) ?? null;
      const y = keys.find((k) => k !== null && SIDES_Y.has(k)) ?? null;
      if (keys.length < 1 || keys.length > 2 || keys.length !== (x === null ? 0 : 1) + (y === null ? 0 : 1)) return no(fn, 'to takes a side or a corner');
      const s = stops(groups.slice(1), fn);
      return s.ok ? ok({ ...BASE, radial: false, repeating, direction: 'side', sideX: (x ?? 'none') as GradientSpec['sideX'], sideY: (y ?? 'none') as GradientSpec['sideY'], stops: s.value }) : s;
    }
    const s = stops(groups, fn);
    return s.ok ? ok({ ...BASE, radial: false, repeating, stops: s.value }) : s;
  }
  if (base === 'radial-gradient') {
    // [ <ending-shape> || <size> ]? [ at <position> ]? , stops; a first group without shape, size or at is a stop.
    if (!isHeadGroup(base, head)) {
      const s = stops(groups, fn);
      return s.ok ? ok({ ...BASE, radial: true, repeating, stops: s.value }) : s;
    }
    const at = head.findIndex((t) => ident(t) === 'at');
    const shapeTokens = at < 0 ? head : head.slice(0, at);
    let spec: GradientSpec = { ...BASE, radial: true, repeating, stops: [] };
    let shape: 'circle' | 'ellipse' | null = null;
    const sizes: CssNode[] = [];
    for (const t of shapeTokens) {
      const k = ident(t);
      if (k === 'circle' || k === 'ellipse') shape = k;
      else if (k !== null && EXTENTS.has(k)) spec = { ...spec, extent: k as GradientSpec['extent'] };
      else sizes.push(t);
    }
    if (sizes.length > 0) {
      const circle = shape === 'circle' || (shape === null && sizes.length === 1);
      if (circle && (sizes.length !== 1 || sizes[0]?.type === 'Percentage')) return no(sizes[0] as CssNode, 'a circle takes one length radius');
      if (!circle && sizes.length !== 2) return no(sizes[0] as CssNode, 'an ellipse takes two radii');
      const rx = lengthPct(sizes[0] as CssNode, 'a gradient radius');
      if (!rx.ok) return rx;
      const ry = circle ? rx : lengthPct(sizes[1] as CssNode, 'a gradient radius');
      if (!ry.ok) return ry;
      if (rx.value.value < 0 || ry.value.value < 0) return no(sizes[0] as CssNode, 'a gradient radius cannot be negative');
      spec = { ...spec, extent: 'explicit', circle, radiusX: rx.value, radiusY: ry.value };
    } else spec = { ...spec, circle: shape === 'circle' };
    if (at >= 0) {
      const p = position(head.slice(at + 1), 'a gradient centre');
      if (!p.ok) return p;
      spec = { ...spec, centerX: p.value.x, centerY: p.value.y };
    }
    const s = stops(groups.slice(1), fn);
    return s.ok ? ok({ ...spec, stops: s.value }) : s;
  }
  if (base === 'conic-gradient') return no(fn, `conic gradients are not supported yet (${BG2_CONIC})`);
  return no(fn, `${name}() is not supported`);
}

/**
 * One background-image item: none, a gradient, or a url() (BG2-u: its source is resolved, and refused if remote or unmapped, by
 * images/compile.ts; the element check decides where it is drawn); the other images are refused (BG2b).
 */
export function imageItem(tokens: readonly CssNode[]): Item<ImageItem> {
  const [t, extra] = tokens as [CssNode?, CssNode?];
  if (t === undefined || extra !== undefined) return no(t ?? null, 'a background image is one value');
  if (ident(t) === 'none') return ok({ kind: 'none' });
  if (t.type === 'Url') return ok({ kind: 'url', url: String(t['value']) });
  if (t.type === 'Function') {
    const name = asciiLower(String(t['name']));
    if (name === 'linear-gradient' || name === 'radial-gradient' || name === 'repeating-linear-gradient' || name === 'repeating-radial-gradient' || name === 'conic-gradient' || name === 'repeating-conic-gradient') {
      const g = gradient(t);
      return g.ok ? ok({ kind: 'gradient', gradient: g.value }) : g;
    }
    return no(t, `${name}() images are not supported (${BG2B})`);
  }
  return no(t, 'not a background image');
}

/**
 * One background-position-x or -y item: a keyword, a length or a percentage, or an edge and its offset; an offset from the right
 * or bottom edge is measured from the far edge (Chrome computes it to calc(100% - offset) or 100% - p, R7).
 */
export function positionAxisItem(tokens: readonly CssNode[], axis: 'x' | 'y'): Item<LengthPct> {
  const [t, off, extra] = tokens as [CssNode?, CssNode?, CssNode?];
  if (t === undefined || extra !== undefined) return no(t ?? null, 'a position axis is a keyword, a length or both');
  const k = ident(t);
  if (off !== undefined) {
    const v = lengthPct(off, `background-position-${axis}`);
    if (!v.ok) return v;
    if (k === (axis === 'x' ? 'left' : 'top')) return v;
    if (k === (axis === 'x' ? 'right' : 'bottom')) return ok({ unit: v.value.unit === 'percent' ? 'end-percent' : 'end-px', value: v.value.value });
    return no(off, `${k ?? 'this value'} takes no offset on the ${axis} axis`);
  }
  if (k === null) return lengthPct(t, `background-position-${axis}`);
  if (k === 'center') return ok({ unit: 'percent', value: 50 });
  if (k === (axis === 'x' ? 'left' : 'top')) return ok({ unit: 'percent', value: 0 });
  if (k === (axis === 'x' ? 'right' : 'bottom')) return ok({ unit: 'percent', value: 100 });
  return no(t, `${k} positions are not supported (${BG2C})`);
}

function sizeComponent(t: CssNode): Item<SizeComponent> {
  if (ident(t) === 'auto') return ok({ unit: 'auto', value: 0 });
  const v = lengthPct(t, 'background-size');
  if (!v.ok) return v;
  if (v.value.value < 0) return no(t, 'background-size cannot be negative');
  return ok({ unit: v.value.unit === 'percent' ? 'percent' : 'px', value: v.value.value });
}

/** One background-size item: cover, contain, or one or two components (the second defaulting to auto). */
export function sizeItem(tokens: readonly CssNode[]): Item<SizeItem> {
  const [a, b, extra] = tokens as [CssNode?, CssNode?, CssNode?];
  const auto: SizeComponent = { unit: 'auto', value: 0 };
  if (a === undefined || extra !== undefined) return no(a ?? null, 'background-size takes one or two values');
  const k = ident(a);
  if (k === 'cover' || k === 'contain') return b === undefined ? ok({ kind: k, x: auto, y: auto }) : no(b, `${k} takes no second value`);
  const x = sizeComponent(a);
  if (!x.ok) return x;
  const y = b === undefined ? ok(auto) : sizeComponent(b);
  if (!y.ok) return y;
  return ok({ kind: 'length', x: x.value, y: y.value });
}

/** One background-repeat item; space and round parse, and the native targets refuse them (BG2-t, the element check). */
export function repeatItem(tokens: readonly CssNode[]): Item<RepeatItem> {
  const [a, b, extra] = tokens as [CssNode?, CssNode?, CssNode?];
  if (a === undefined || extra !== undefined) return no(a ?? null, 'background-repeat takes one or two keywords');
  const one = (n: CssNode): Item<RepeatKeyword> => {
    const k = ident(n);
    if (k === 'repeat' || k === 'no-repeat' || k === 'space' || k === 'round') return ok(k);
    return no(n, `${k ?? 'this value'} is not a repeat keyword Dragon reads (repeat-block and repeat-inline are not in Chrome 145)`);
  };
  const k = ident(a);
  if (b === undefined) {
    if (k === 'repeat-x') return ok({ x: 'repeat', y: 'no-repeat' });
    if (k === 'repeat-y') return ok({ x: 'no-repeat', y: 'repeat' });
    const v = one(a);
    return v.ok ? ok({ x: v.value, y: v.value }) : v;
  }
  const x = one(a);
  if (!x.ok) return x;
  const y = one(b);
  if (!y.ok) return y;
  return ok({ x: x.value, y: y.value });
}

/** One background-origin or background-clip item. */
export function boxItem(tokens: readonly CssNode[], property: string): Item<BoxItem> {
  const [t, extra] = tokens as [CssNode?, CssNode?];
  if (t === undefined || extra !== undefined) return no(t ?? null, `${property} is one keyword`);
  const k = ident(t);
  if (k === 'border-box' || k === 'padding-box' || k === 'content-box') return ok(k);
  return no(t, `${property}: ${k ?? 'this value'} is not supported: Dragon clips backgrounds to a box (${BG2C})`);
}

/** One background-clip item: a box, or text (css-backgrounds-4 §2.1), which background-clip-text.ts decides where it is drawn. */
export function clipItem(tokens: readonly CssNode[]): Item<BoxItem | 'text'> {
  const [t, extra] = tokens as [CssNode?, CssNode?];
  if (t !== undefined && extra === undefined && ident(t) === 'text') return ok('text');
  return boxItem(tokens, 'background-clip');
}

/** One background-attachment item: scroll; fixed and local are refused (BG2b). */
export function attachmentItem(tokens: readonly CssNode[]): Item<'scroll'> {
  const [t, extra] = tokens as [CssNode?, CssNode?];
  if (t === undefined || extra !== undefined) return no(t ?? null, 'background-attachment is one keyword');
  const k = ident(t);
  if (k === 'scroll') return ok('scroll');
  return no(t, `background-attachment: ${k ?? 'this value'} is not supported: Dragon draws backgrounds that scroll with their box (${BG2B})`);
}

/** Checks one item of a layer longhand; the refusal, or null when Dragon draws it. */
export function checkLayerItem(property: BackgroundLayerLonghand, tokens: readonly CssNode[]): LayerRefusal | null {
  const r = (i: Item<unknown>): LayerRefusal | null => (i.ok ? null : i.refusal);
  switch (property) {
    case 'background-image':
      return r(imageItem(tokens));
    case 'background-position-x':
      return r(positionAxisItem(tokens, 'x'));
    case 'background-position-y':
      return r(positionAxisItem(tokens, 'y'));
    case 'background-size':
      return r(sizeItem(tokens));
    case 'background-repeat':
      return r(repeatItem(tokens));
    case 'background-attachment':
      return r(attachmentItem(tokens));
    case 'background-origin':
      return r(boxItem(tokens, property));
    case 'background-clip':
      return r(clipItem(tokens));
  }
}

// ---------------------------------------------------------------- resolved values to typed layers (the lowering)

const textCache = new Map<string, CssNode[][]>();

/** The items of a resolved layer longhand's value, as css-tree tokens. */
export function valueItems(v: CssValue): CssNode[][] {
  const text = v.kind === 'keyword' ? v.value : v.kind === 'percentage' ? `${v.value}%` : v.kind === 'length' ? `${v.value}${v.unit}` : v.kind === 'other' ? v.text : null;
  if (text === null) throw new Error(`a background layer value of kind ${v.kind}`);
  const hit = textCache.get(text);
  if (hit !== undefined) return hit;
  const node = parse(text, { context: 'value' });
  canonicalizeEscapes(node);
  eachNode(node, (n) => {
    if (foldsToPx(n, false)) throw new Error(`a background layer value reached the lowering with ${generate(n)}, which computed values fold to px`);
  });
  const items = commaItems(children(node));
  textCache.set(text, items);
  return items;
}

export function must<T>(i: Item<T>, what: string): T {
  if (!i.ok) throw new Error(`${what} reached the lowering unsupported: ${i.refusal.reason}`);
  return i.value;
}

// ---------------------------------------------------------------- an element's layers (css-backgrounds-3 §2.2)

/** One layer's geometry, in the shape paint-gradient.ts LayerGeometry takes. */
export type LayerGeometrySpec = {
  readonly sizeKind: 'length' | 'cover' | 'contain';
  readonly sizeX: SizeComponent;
  readonly sizeY: SizeComponent;
  readonly positionX: LengthPct;
  readonly positionY: LengthPct;
  readonly repeatX: RepeatKeyword;
  readonly repeatY: RepeatKeyword;
  readonly origin: BoxItem;
  readonly clip: BoxItem;
};

/**
 * clipsToText: the layer's background-clip is text (absent: it is not). Its geometry then clips to the border box, which nothing reads: a text clip
 * over an image is refused, and the colour it clips is drawn by the glyphs (background-clip-text.ts).
 */
export type ElementLayer = { readonly image: ImageItem; readonly geometry: LayerGeometrySpec; readonly clipsToText?: boolean };

/** The item of a list for layer i: lists shorter than the layer count repeat (css-backgrounds-3 §2.2). */
function nth(items: readonly CssNode[][], i: number): CssNode[] {
  return items[i % items.length] as CssNode[];
}

/**
 * The layers of a resolved element, top first: background-image's items fix the count and every other longhand's items
 * repeat to it. Every item was checked when its declaration was parsed, so a refusal here is a compiler bug.
 */
export function elementLayers(value: (p: BackgroundLayerLonghand) => CssValue): ElementLayer[] {
  const images = valueItems(value('background-image'));
  const px = valueItems(value('background-position-x'));
  const py = valueItems(value('background-position-y'));
  const size = valueItems(value('background-size'));
  const repeat = valueItems(value('background-repeat'));
  const origin = valueItems(value('background-origin'));
  const clip = valueItems(value('background-clip'));
  return images.map((img, i) => {
    const s = must(sizeItem(nth(size, i)), 'background-size');
    const r = must(repeatItem(nth(repeat, i)), 'background-repeat');
    const c = must(clipItem(nth(clip, i)), 'background-clip');
    return {
      image: must(imageItem(img), 'background-image'),
      geometry: {
        sizeKind: s.kind,
        sizeX: s.x,
        sizeY: s.y,
        positionX: must(positionAxisItem(nth(px, i), 'x'), 'background-position-x'),
        positionY: must(positionAxisItem(nth(py, i), 'y'), 'background-position-y'),
        repeatX: r.x,
        repeatY: r.y,
        origin: must(boxItem(nth(origin, i), 'background-origin'), 'background-origin'),
        clip: c === 'text' ? 'border-box' : c,
      },
      ...(c === 'text' ? { clipsToText: true } : {}),
    };
  });
}

const BOX_DEPTH: { readonly [B in BoxItem]: number } = { 'border-box': 0, 'padding-box': 1, 'content-box': 2 };

/**
 * A box's compile-time border and padding widths per side (top, right, bottom, left; null when a padding is a percentage), and
 * whether each border side hides the background under it at every scale (BorderEdge::ObscuresBackground: an opaque solid side).
 */
export type BoxWidths = { readonly borders: readonly number[]; readonly padding: readonly (number | null)[]; readonly obscures: readonly boolean[] };

/**
 * Blink BorderEdge::ObscuresBackground per side: 'never' for a translucent colour or a hidden, dotted or dashed side, 'double'
 * for a double side (it obscures only below 3 device px, where Blink draws it solid), 'always' otherwise.
 */
export type Obscures = 'always' | 'never' | 'double';

export function obscuresOf(style: string, color: Rgba8): Obscures {
  if (color.alpha !== 255 || style === 'hidden' || style === 'dotted' || style === 'dashed') return 'never';
  return style === 'double' ? 'double' : 'always';
}

/**
 * Whether box `inner` lies inside box `outer` on an axis: it is the same or a deeper box, or every border and padding between
 * them on that axis's two sides is zero at build time.
 */
function insideOnAxis(inner: BoxItem, outer: BoxItem, w: BoxWidths, sides: readonly number[]): boolean {
  if (BOX_DEPTH[inner] >= BOX_DEPTH[outer]) return true;
  for (const s of sides) {
    // A border-box clip stops at a side that obscures the background (ComputeDestRectAdjustments).
    if (BOX_DEPTH[outer] >= 1 && BOX_DEPTH[inner] < 1 && (w.borders[s] as number) !== 0 && w.obscures[s] !== true) return false;
    if (BOX_DEPTH[outer] >= 2 && BOX_DEPTH[inner] < 2 && w.padding[s] !== 0) return false;
  }
  return true;
}

/** Whether a position is the start edge: 0 from the left or top, or 100% from the right or bottom. */
const atStart = (v: LengthPct): boolean => ((v.unit === 'percent' || v.unit === 'px') && v.value === 0) || (v.unit === 'end-percent' && v.value === 100);

/**
 * Why Chrome would tile a layer (the picture shader with resampling, which Dragon does not draw yet), or null when it draws one
 * tile (R8): a repeating axis needs the tile to be its positioning area (size auto, cover or contain), a start position and a clip
 * box inside the origin box. A no-repeat axis always draws one tile. space and round always tile.
 */
export function tilingRefusal(g: LayerGeometrySpec, w: BoxWidths): string | null {
  for (const axis of ['x', 'y'] as const) {
    const repeat = axis === 'x' ? g.repeatX : g.repeatY;
    if (repeat === 'no-repeat') continue;
    if (repeat === 'space' || repeat === 'round') return `background-repeat: ${repeat} tiles the layer, which the native targets do not draw yet (${BG2_TILING})`;
    const size = axis === 'x' ? g.sizeX : g.sizeY;
    const pos = axis === 'x' ? g.positionX : g.positionY;
    if (g.sizeKind === 'length' && size.unit !== 'auto') return `a layer that repeats on the ${axis} axis with a size other than auto tiles (Chrome's picture shader); the native targets draw a repeating axis only at size auto (${BG2_TILING})`;
    if (!atStart(pos)) return `a repeating layer at a ${axis} position other than the start edge tiles; the native targets draw it only there (${BG2_TILING})`;
    if (!insideOnAxis(g.clip, g.origin, w, axis === 'x' ? [1, 3] : [0, 2])) return `a repeating layer whose background-clip (${g.clip}) reaches outside its background-origin (${g.origin}) tiles into the border or padding (${BG2_TILING})`;
  }
  return null;
}

/** Whether every stop of a gradient is opaque for an element whose color is `current`. */
export function gradientOpaque(g: GradientSpec, current: Rgba8): boolean {
  return g.stops.every((s) => (s.color.kind === 'currentcolor' ? current.alpha === 255 : s.color.model !== undefined ? s.color.model.alpha === 1 : s.color.value.alpha === 255));
}

/**
 * Why a box's background stack is translucent over a backdrop Dragon does not know, or null (R6). Dragon composites the colour and
 * every layer into one bitmap over transparent, which equals Chrome whatever lies behind only (a) where the stack is opaque: an
 * opaque colour, or an opaque gradient layer repeating on both axes, whose clip holds every gradient layer's clip. R6(b), a box
 * that isolates its own paint (opacity below 1), is refused like any other translucent stack until a Chrome proof models the
 * group over transparent (PNT1 made opacity a longhand; bg2-reference.test.ts holds the refusal). A single solid colour certified behind
 * every painted pixel is not offered: no program fact certifies it per pixel.
 */
export function translucencyRefusal(layers: readonly ElementLayer[], color: Rgba8, current: Rgba8, w: BoxWidths): string | null {
  const painted = layers.filter((l) => l.image.kind === 'gradient');
  if (painted.length === 0) return null;
  const bottom = layers[layers.length - 1] as ElementLayer;
  const covers = (clip: BoxItem): boolean => painted.every((l) => insideOnAxis(l.geometry.clip, clip, w, [1, 3]) && insideOnAxis(l.geometry.clip, clip, w, [0, 2]));
  if (color.alpha === 255 && covers(bottom.geometry.clip)) return null;
  for (const l of painted) {
    if (l.image.kind !== 'gradient' || !gradientOpaque(l.image.gradient, current)) continue;
    if (l.geometry.repeatX === 'repeat' && l.geometry.repeatY === 'repeat' && covers(l.geometry.clip)) return null;
  }
  return `the gradient layers are not opaque over every pixel they paint, and the native targets composite them over a backdrop they do not draw; give the box an opaque background-color or an opaque repeating gradient layer beneath (${BG2C})`;
}

const SIDE_NAMES = ['top', 'right', 'bottom', 'left'] as const;

/**
 * The native background colour fills the border box, but Chrome clips the colour to the bottom layer's clip and shows the
 * backdrop under the border outside it: equal only where every side with a border hides what is under it (opaque solid).
 */
export function colourClipRefusal(layers: readonly ElementLayer[], color: Rgba8, w: BoxWidths): string | null {
  const bottom = layers[layers.length - 1];
  if (bottom === undefined || bottom.geometry.clip === 'border-box' || color.alpha === 0) return null;
  const open = SIDE_NAMES.filter((_s, i) => (w.borders[i] as number) !== 0 && w.obscures[i] !== true);
  if (open.length > 0) return `the background colour is clipped to the ${bottom.geometry.clip}, and the ${open.join(', ')} border${open.length > 1 ? 's' : ''} (not opaque solid) show${open.length > 1 ? '' : 's'} what is behind the box outside that clip, but Dragon's native background colour fills the border box (${BG2C})`;
  // A content-box clip leaves the padding showing the backdrop, which the native colour would fill too.
  const padded = bottom.geometry.clip === 'content-box' ? SIDE_NAMES.filter((_s, i) => w.padding[i] !== 0) : [];
  if (padded.length > 0) return `the background colour is clipped to the content-box, and the ${padded.join(', ')} padding shows what is behind the box outside that clip, but Dragon's native background colour fills the border box (${BG2C})`;
  return null;
}

/** A resolved element's compile-time border and padding widths in px (a percentage padding other than 0% is unknown). */
export function boxWidths(el: ResolvedElement): BoxWidths {
  const px = (p: string): number | null => {
    const v = (el.props.get(p as never) as ResolvedValue).value;
    if (v.kind === 'length' && v.unit === 'px') return v.value;
    if (v.kind === 'percentage' && v.value === 0) return 0;
    return null;
  };
  const colors = usedColors(el);
  const styleOf = (s: string): string => {
    const v = (el.props.get(`border-${s}-style` as never) as ResolvedValue).value;
    return v.kind === 'keyword' ? v.value : '';
  };
  const borders = SIDE_NAMES.map((s) => (styleOf(s) === 'none' || styleOf(s) === 'hidden' ? 0 : (px(`border-${s}-width`) ?? 1)));
  const obscures = SIDE_NAMES.map((s) => obscuresOf(styleOf(s), colors[`border-${s}-color`]) === 'always');
  return { borders, padding: SIDE_NAMES.map((s) => px(`padding-${s}`)), obscures };
}

/**
 * Blink's bleed avoidance for a box's background (BoxDecorationData::ComputeBleedAvoidance), for a box with a background image that is neither html nor painted in contents space. 'layer'
 * (kBackgroundBleedClipLayer) clips to the rounded border and paints the background into a saveLayer: Skia sizes that layer to
 * the anti-aliased clip's coverage bounds in each cc tile, and its origin starts the dither and the shader matrix (Chrome's
 * snapshot command log shows save, clipRRect, saveLayer, the layers' drawRects, restore). 'shrink'
 * (kBackgroundBleedShrinkBackground) turns off PaintFastBottomLayer for image layers (CanUseBottomLayerFastPath).
 * - A box with a border radius and a painted border (a side with a width and a style other than none or hidden): 'shrink' when
 *   every side obscures the background edge (BorderEdge::ObscuresBackgroundEdge: an opaque colour and
 *   a style other than hidden, dotted or dashed), else 'layer'.
 * - A box with a border radius and no painted border: 'layer' when the background colour is not fully transparent or there is
 *   more than one layer, since a gradient never occludes the layers under it (FillLayer::ImageIsOpaque needs an image size, and
 *   StyleGeneratedImage::ImageSize returns the empty default object size).
 * - Otherwise 'none'.
 */
export type BleedAvoidance = 'none' | 'shrink' | 'layer';
export function bleedAvoidanceOf(el: ResolvedElement): BleedAvoidance {
  const radius = RADIUS_LONGHANDS.some((p) => {
    const c = cornerComponents((el.props.get(p) as ResolvedValue).value);
    return c !== null && (c[0].value !== 0 || c[1].value !== 0);
  });
  if (!radius) return 'none';
  const colors = usedColors(el);
  const styleOf = (s: string): string => {
    const v = (el.props.get(`border-${s}-style` as never) as ResolvedValue).value;
    return v.kind === 'keyword' ? v.value : '';
  };
  if (boxWidths(el).borders.some((b) => b !== 0)) {
    const obscure = SIDE_NAMES.every((s) => colors[`border-${s}-color`].alpha === 255 && styleOf(s) !== 'hidden' && styleOf(s) !== 'dotted' && styleOf(s) !== 'dashed');
    return obscure ? 'shrink' : 'layer';
  }
  return colors['background-color'].alpha !== 0 || resolvedLayers(el).length > 1 ? 'layer' : 'none';
}

/** The properties whose value other than none transforms a subtree (css-transforms-1 and -2). */
export const TRANSFORM_PROPERTIES = ['transform', 'translate', 'rotate', 'scale'] as const;

/** Whether an element transforms its subtree: one of TRANSFORM_PROPERTIES has a value other than none. */
export function transformsSubtree(el: ResolvedElement): boolean {
  return TRANSFORM_PROPERTIES.some((p) => {
    const v = el.props.get(p as unknown as Longhand);
    return v !== undefined && !(v.value.kind === 'keyword' && v.value.value === 'none');
  });
}

/** The layers of a resolved element (elementLayers over its props). */
export function resolvedLayers(el: ResolvedElement): ElementLayer[] {
  return elementLayers((p) => (el.props.get(p) as ResolvedValue).value);
}

/** Whether an element's layers can be read: it has them, and none keeps an unfolded length (refused by CALC-p before it is read). */
function readableLayers(el: ResolvedElement): boolean {
  if (el.props.get('background-image') === undefined) return false;
  return !BACKGROUND_LAYERS_LONGHANDS.some((p) => {
    const v = el.props.get(p as Longhand);
    return v !== undefined && unfoldedLength(v.value) !== null;
  });
}

/** Whether an element paints a gradient layer. */
export function paintsGradient(el: ResolvedElement): boolean {
  return readableLayers(el) && resolvedLayers(el).some((l) => l.image.kind === 'gradient');
}

/** The colour an element's glyphs draw in on the native targets when it clips a painted background colour to its text, or null. */
export function textClipFillOf(el: ResolvedElement): Rgba8 | null {
  return readableLayers(el) ? textClipFill(el, resolvedLayers(el)) : null;
}

/**
 * R4: Chrome rasters a gradient box in the root scroller's layer unless the box or an ancestor has a compositing reason; then the
 * layer's origin starts the cc tiles, the dither and the shader matrix, which Dragon does not model. will-change: transform or
 * opacity and a user-scrollable container are the reasons Dragon compiles (every other one is refused where it is parsed).
 * propagated is the element whose overflow the viewport takes (css-overflow-3 §3.3): it is not a scroll container itself, and the
 * viewport is the root scroller R4 models.
 */
/**
 * Whether Chrome composites a box in a layer of its own whose origin is the box's corner (paint-gradient.ts
 * compositedLayerOrigin): position: fixed, with or without a scrolling page (measured on dragoncss #642).
 */
export function ownsLayer(el: ResolvedElement): boolean {
  const v = (el.props.get('position') as ResolvedValue | undefined)?.value;
  return v !== undefined && v.kind === 'keyword' && v.value === 'fixed';
}

const insetAuto = (el: ResolvedElement, p: 'top' | 'right' | 'bottom' | 'left'): boolean => {
  const v = (el.props.get(p) as ResolvedValue).value;
  return v.kind === 'keyword' && v.value === 'auto';
};

/** The sides of the viewport a fixed box is placed from, or null on an axis whose two insets are auto (its static position). */
export function ownLayerAnchors(el: ResolvedElement): { readonly fromRight: boolean; readonly fromBottom: boolean } | null {
  if (insetAuto(el, 'left') && insetAuto(el, 'right')) return null;
  if (insetAuto(el, 'top') && insetAuto(el, 'bottom')) return null;
  return { fromRight: insetAuto(el, 'left'), fromBottom: insetAuto(el, 'top') };
}

export function compositesSubtree(el: ResolvedElement, propagated: ResolvedElement | null = null): boolean {
  if (elementWillChange(el).some((f) => f === 'transform' || f === 'opacity')) return true;
  if (el === propagated) return false;
  // OVFL-B: a user-scrollable container (overflow auto or scroll) scrolls its contents in a composited layer of its own.
  return (['overflow-x', 'overflow-y'] as const).some((p) => {
    const v = (el.props.get(p) as ResolvedValue).value;
    return v.kind === 'keyword' && (v.value === 'auto' || v.value === 'scroll');
  });
}

/** Refuses, on the native targets, every gradient box in the subtree of `root`, which rasters in its own composited layer (R4). */
function refuseComposited(el: ResolvedElement, root: ResolvedElement, native: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const image = el.props.get('background-image') as ResolvedValue | undefined;
  if (image !== undefined && paintsGradient(el)) {
    refuse(el, image, native, 'background-layers-layer', `background-image on ${el.element.address}: the box rasters in the composited layer of ${root.element.address} (will-change, a scroll container or position: fixed), which Dragon does not model (${BG2C})`, 'Remove will-change: transform and opacity, overflow auto and scroll, and position: fixed from the gradient box\'s ancestors.', diagnostics, reported);
  }
  for (const c of el.children) if (c.kind === 'element') refuseComposited(c, root, native, diagnostics, reported);
}

/** A located element refusal: at the declaration of `at`, for the targets given. */
function refuse(el: ResolvedElement, at: ResolvedValue, targets: readonly string[], key: string, message: string, manual: string, diagnostics: Diagnostic[], reported: Set<string>, code: 'DRAGON_UNSUPPORTED_VALUE' | 'DRAGON_UNPROVEN_CONTEXT' = 'DRAGON_UNSUPPORTED_VALUE'): void {
  const origin = at.declaration === null ? el.element.node.origin : authored(at.declaration.valueSpan);
  for (const t of targets) {
    const id = `${t}|${key}|${el.element.address}`;
    if (reported.has(id)) continue;
    reported.add(id);
    // An unproven context keeps the catalogue's why (its profile-row reason); only an unsupported value has a computed-value why.
    diagnostics.push(code === 'DRAGON_UNSUPPORTED_VALUE' ? diagnostic(code, { origin, target: t, message, manual, basis: 'computed-value' }) : diagnostic(code, { origin, target: t, message, manual }));
  }
}

/**
 * The element refusals of BG2. Every target: a gradient on html or body (it paints the canvas) or on an inline box (painted per
 * line fragment), which no target models yet (BG2c). The native targets only: a background colour clipped inside a border that
 * shows the backdrop (reported at background-clip); an angle off the measured grid or a corner (R3, BG2b); a layer Chrome would
 * tile (R8, BG2-t); a rounded box whose background Chrome paints into a bleed-avoidance layer (BG2c); a stack translucent over
 * an unknown backdrop (R6, BG2c); a composited layer Dragon does not model (R4, BG2c); a gradient in a transformed subtree (R13,
 * BG2-x, refused for every gradient below an element whose transform is not the identity).
 */
/**
 * The first length of a layer longhand's computed value that compute left unfolded (an em or rem whose font size is not known at
 * compile time, e.g. under font-size: larger), as its text, or null. The layers are read only when every length is px.
 */
export function unfoldedLength(v: CssValue): string | null {
  const text = v.kind === 'other' ? v.text : null;
  if (text === null) return null;
  let found: string | null = null;
  eachNode(parse(text, { context: 'value' }), (n) => {
    if (found === null && foldsToPx(n, false)) found = generate(n);
  });
  return found;
}

/**
 * The text clip refusals (background-clip-text.ts), at background-clip. Whether the other layer checks are done: the box clips its
 * colour to text (its bottom layer), or a text clip was refused on every target. A text clip on another layer whose image is none
 * paints nothing, and the colour's own clip is checked as usual.
 */
function checkTextClip(el: ResolvedElement, clip: ResolvedValue, targets: readonly string[], native: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): boolean {
  const layers = resolvedLayers(el);
  if (!layers.some((l) => l.clipsToText)) return false;
  const manual = 'Clip a background colour to the transparent text of a block that holds only text, or clip the background to a box.';
  const every = textClipRefusal(el, layers);
  if (every !== null) refuse(el, clip, targets, 'background-clip-text', `background-clip: text on ${el.element.address}: ${every} (${BG2C})`, manual, diagnostics, reported);
  const own = every === null ? nativeTextClipRefusal(el, layers) : null;
  if (own !== null) refuse(el, clip, native, 'background-clip-text', `background-clip: text on ${el.element.address}: ${own} (${BG2C})`, manual, diagnostics, reported);
  return every !== null || colourClipsToText(layers);
}

const checkBackgroundLayers: PaintCheck = (el, targets, diagnostics, reported, propagated) => {
  const native = targets.filter((t) => t !== 'web');
  if (transformsSubtree(el)) refuseTransformed(el, el, native, diagnostics, reported);
  if (compositesSubtree(el, propagated)) refuseComposited(el, el, native, diagnostics, reported);
  // A fixed box's own layers raster from its corner (lower/paint/gradient.ts ownLayer); a box inside it rasters in its layer too.
  else if (ownsLayer(el)) for (const c of el.children) if (c.kind === 'element') refuseComposited(c, el, native, diagnostics, reported);
  for (const p of BACKGROUND_LAYERS_LONGHANDS) {
    const v = el.props.get(p as Longhand);
    const length = v === undefined ? null : unfoldedLength(v.value);
    if (v === undefined || length === null) continue;
    refuse(el, v, targets, `background-layers-unfolded-${p}`, `${p} on ${el.element.address}: ${length} is relative to a font size Dragon does not know at compile time, so the layer cannot be computed (${CALC_P})`, 'Give the element (or its root, for rem) a font-size in px, or write the length in px.', diagnostics, reported);
    return;
  }
  const clip = el.props.get('background-clip') as ResolvedValue | undefined;
  if (clip !== undefined && checkTextClip(el, clip, targets, native, diagnostics, reported)) return;
  if (clip !== undefined && clip.declaration !== null) {
    const reason = colourClipRefusal(resolvedLayers(el), usedColors(el)['background-color'], boxWidths(el));
    if (reason !== null) refuse(el, clip, native, 'background-clip', `background-clip on ${el.element.address}: ${reason}`, 'Clip the background to the border box, or give every side with a border an opaque solid style.', diagnostics, reported);
  }
  const image = el.props.get('background-image') as ResolvedValue | undefined;
  if (image === undefined || (image.value.kind === 'keyword' && image.value.value === 'none')) return;
  const layers = resolvedLayers(el);
  if (layers.some((l) => l.image.kind === 'url')) {
    checkUrlLayers(el, image, layers, targets, native, diagnostics, reported);
    return;
  }
  if (!layers.some((l) => l.image.kind === 'gradient')) return;
  const tag = el.element.tag;
  const display = (el.props.get('display') as ResolvedValue).value;
  if (tag === 'html' || tag === 'body') {
    refuse(el, image, targets, 'background-layers-canvas', `background-image on ${el.element.address}: a gradient on <${tag}> paints the canvas (css-backgrounds-3 §2.11.2), which Dragon does not model (${BG2C})`, 'Put the gradient on a descendant box that covers the page.', diagnostics, reported);
    return;
  }
  if (display.kind === 'keyword' && display.value === 'inline') {
    refuse(el, image, targets, 'background-layers-inline', `background-image on ${el.element.address}: a gradient on an inline box is painted per line fragment, which Dragon does not model (${BG2C})`, 'Put the gradient on a block box.', diagnostics, reported);
    return;
  }
  for (const l of layers) {
    if (l.image.kind !== 'gradient') continue;
    const g = l.image.gradient;
    const color = (el.props.get('color') as ResolvedValue).value;
    if (g.stops.some((s) => s.color.kind === 'currentcolor') && color.kind === 'color' && color.oklab === true) {
      refuse(el, image, native, 'background-layers-interpolation', `background-image on ${el.element.address}: a currentcolor stop is ${color.css ?? 'a colour'}, which Chrome interpolates in oklab from its float parts, and the native targets carry currentcolor as 8-bit sRGB (${BG2B})`, 'Write the stop colour out, or give the element a legacy color.', diagnostics, reported);
      return;
    }
    const method = effectiveInterpolation(g);
    if (method !== null && method !== 'oklab') {
      refuse(el, image, native, 'background-layers-interpolation', `background-image on ${el.element.address}: a gradient interpolated in ${method} has no port of Chrome's raster stages on the native targets, which draw the default and in oklab (${BG2B})`, 'Interpolate the gradient in oklab, or leave the default.', diagnostics, reported);
      return;
    }
    if (!g.radial && g.direction === 'side' && g.sideX !== 'none' && g.sideY !== 'none') {
      refuse(el, image, native, 'background-layers-corner', `background-image on ${el.element.address}: a gradient to a corner takes its angle from atan2 and tan of the box size at paint time, libm results the native targets do not have (${BG2B})`, 'Write the gradient with an angle in degrees, on the 0.01deg grid.', diagnostics, reported);
      return;
    }
    if (!g.radial && g.direction === 'angle' && linearSlope(g.angleDeg) === null) {
      refuse(el, image, native, 'background-layers-angle', `background-image on ${el.element.address}: the angle ${g.angleDeg}deg is off the 0.01deg grid whose tan the capture host measured (${BG2B})`, 'Round the angle to 0.01deg.', diagnostics, reported);
      return;
    }
    const tiles = tilingRefusal(l.geometry, boxWidths(el));
    if (tiles !== null) {
      refuse(el, image, native, 'background-layers-tiling', `background-image on ${el.element.address}: ${tiles}`, 'Draw one tile: size auto (or cover or contain) and a start position on a repeating axis, or no-repeat.', diagnostics, reported);
      return;
    }
  }
  // The device clips the one raster to the radius module's rounded border box; Chrome clips a padding-box or content-box layer
  // (and the colour) to the inner rounded box instead.
  if (roundedBox(el) && (layers[layers.length - 1]?.geometry.clip !== 'border-box' || layers.some((l) => l.image.kind === 'gradient' && l.geometry.clip !== 'border-box'))) {
    refuse(el, image, native, 'background-layers-rounded-clip', `background-image on ${el.element.address}: a rounded box clips a padding-box or content-box layer to its inner rounded box, and the native targets clip the layers to the rounded border box only (${BG2C})`, 'Clip the background to the border box on a rounded box.', diagnostics, reported);
    return;
  }
  if (bleedAvoidanceOf(el) === 'layer') {
    refuse(el, image, native, 'background-layers-bleed-layer', `background-image on ${el.element.address}: Chrome paints the background of this rounded box into a bleed-avoidance layer (kBackgroundBleedClipLayer: a border radius with a border not every side of which is opaque and solid, or with a background colour or more than one layer), whose origin in each cc tile is the anti-aliased clip's coverage bounds; that origin starts the dither and the shader matrix, and the native targets do not model it (${BG2C})`, 'On a rounded box, give the gradient one layer over a transparent background-color, or a border whose every side is opaque and neither dotted, dashed nor hidden.', diagnostics, reported, 'DRAGON_UNPROVEN_CONTEXT');
    return;
  }
  if (ownsLayer(el) && ownLayerAnchors(el) === null) {
    refuse(el, image, native, 'background-layers-own-static', `background-image on ${el.element.address}: the position: fixed box has both insets auto on an axis, so it sits at its static position, from which Chrome's composited layer origin is not measured (${BG2C})`, 'Give the fixed box a left or right, and a top or bottom.', diagnostics, reported);
    return;
  }
  const colors = usedColors(el);
  // A box in a layer of its own is composited over its backdrop by the platform as Chrome composites the layer (measured on #642).
  const translucent = ownsLayer(el) ? null : translucencyRefusal(layers, colors['background-color'], colors.color, boxWidths(el));
  if (translucent !== null) {
    refuse(el, image, native, 'background-layers-translucent', `background-image on ${el.element.address}: ${translucent}`, 'Give the box an opaque background-color or an opaque repeating gradient layer beneath.', diagnostics, reported);
    return;
  }
};

/** Whether a box has a corner with both radii above zero. */
function roundedBox(el: ResolvedElement): boolean {
  return RADIUS_LONGHANDS.some((p) => {
    const c = cornerComponents((el.props.get(p) as ResolvedValue).value);
    return c !== null && c[0].value > 0 && c[1].value > 0;
  });
}

/** Whether an element paints a url() image layer. */
export function paintsUrl(el: ResolvedElement): boolean {
  return readableLayers(el) && resolvedLayers(el).some((l) => l.image.kind === 'url');
}

/**
 * Why a url() layer stack is refused on every target, with the longhand it is refused at, or null (BG2-u part 1): the one layer of
 * its box, at size auto, repeat or no-repeat on each axis, and a position in px or % from the left and top edges. A layer list
 * holding a url(), cover, contain, a size, space, round and an offset from the right or bottom edge wait for BG2-u's later pieces.
 */
export function urlLayerRefusal(layers: readonly ElementLayer[]): { readonly at: BackgroundLayerLonghand; readonly reason: string } | null {
  const [only, ...rest] = layers;
  if (only === undefined || rest.length > 0) return { at: 'background-image', reason: `a url() image is drawn only as the one layer of its box; a layer list with a url() image is not supported yet (${BG2_URL})` };
  const g = only.geometry;
  if (g.sizeKind !== 'length' || g.sizeX.unit !== 'auto' || g.sizeY.unit !== 'auto') return { at: 'background-size', reason: `a url() image is drawn at its natural size only (background-size: auto); ${g.sizeKind === 'length' ? 'a size' : g.sizeKind} is not supported yet (${BG2_URL})` };
  for (const r of [g.repeatX, g.repeatY]) {
    if (r === 'space' || r === 'round') return { at: 'background-repeat', reason: `background-repeat: ${r} on a url() image is not supported yet (${BG2_TILING})` };
  }
  for (const [axis, v] of [['x', g.positionX], ['y', g.positionY]] as const) {
    if (v.unit === 'end-px' || v.unit === 'end-percent') return { at: `background-position-${axis}`, reason: `a url() image positioned by an offset from the ${axis === 'x' ? 'right' : 'bottom'} edge is not supported yet; write the position in px or % from the ${axis === 'x' ? 'left' : 'top'} (${BG2_URL})` };
  }
  return null;
}

/**
 * BG2-u: the refusals of a box with a url() layer. Every target: the canvas, an inline box, urlLayerRefusal. The native targets
 * only (part 2 draws the layer natively, emit/paint/bg-image.ts): a rounded box whose layer clips to its padding or content box,
 * since the device clips the tiles to the rounded border box only, as it does a gradient's raster.
 */
function checkUrlLayers(el: ResolvedElement, image: ResolvedValue, layers: readonly ElementLayer[], targets: readonly string[], native: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const tag = el.element.tag;
  const display = (el.props.get('display') as ResolvedValue).value;
  if (tag === 'html' || tag === 'body') {
    refuse(el, image, targets, 'background-layers-canvas', `background-image on ${el.element.address}: a url() image on <${tag}> paints the canvas (css-backgrounds-3 §2.11.2), which Dragon does not model (${BG2C})`, 'Put the image on a descendant box that covers the page.', diagnostics, reported);
    return;
  }
  if (display.kind === 'keyword' && display.value === 'inline') {
    refuse(el, image, targets, 'background-layers-inline', `background-image on ${el.element.address}: a url() image on an inline box is painted per line fragment, which Dragon does not model (${BG2C})`, 'Put the image on a block box.', diagnostics, reported);
    return;
  }
  const why = urlLayerRefusal(layers);
  if (why !== null) {
    const at = (el.props.get(why.at as Longhand) as ResolvedValue | undefined) ?? image;
    refuse(el, at, targets, `background-layers-url-${why.at}`, `${why.at} on ${el.element.address}: ${why.reason}`, 'Give the url() image a box of its own as its one layer, at size auto, with repeat or no-repeat and a position in px or % from the left and top.', diagnostics, reported);
    return;
  }
  if (roundedBox(el) && layers.some((l) => l.geometry.clip !== 'border-box')) {
    refuse(el, image, native, 'background-layers-url-rounded-clip', `background-image on ${el.element.address}: a rounded box clips a padding-box or content-box url() layer to its inner rounded box, and the native targets clip the image to the rounded border box only (${BG2C})`, 'Clip the background to the border box on a rounded box.', diagnostics, reported);
  }
}

/** The colours a gradient box bakes into its one raster: the layers' backdrop, currentcolor stops, and the borders that obscure it. */
const RASTER_COLORS: readonly Longhand[] = ['background-color', 'color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'];
/** The longhands a background colour clipped to text bakes into its glyphs' colour on the native targets (background-clip-text.ts). */
const TEXT_CLIP_COLORS: readonly Longhand[] = ['background-color', 'color', 'background-clip'];

/**
 * BG2c on the native targets: a gradient box rasters its layers, with its background colour, currentcolor stops and obscuring
 * borders baked in, once per layout; the native animator patches those colours per frame without a layout, so the raster would
 * keep the first frame's colours over the animated ones. An animation or transition of one of them on a gradient box is refused,
 * at its animation-name or transition-property (a transition only where a reachable state changes the colour). roots are the
 * resolved roots of the analysed cases, in the analysis's order; the caller
 * runs it per @media band, with one reported set.
 */
export function refuseAnimatedGradients(analysis: AnimationAnalysis, roots: readonly ResolvedElement[], nativeTargets: readonly string[], diagnostics: Diagnostic[], reported: Set<string> = new Set()): void {
  if (nativeTargets.length === 0) return;
  const trees = analysis.cases.map((_, i) => {
    const byAddress = new Map<string, ResolvedElement>();
    const walk = (el: ResolvedElement): void => {
      byAddress.set(el.element.address, el);
      for (const k of el.children) if (k.kind === 'element') walk(k);
    };
    const root = roots[i];
    if (root !== undefined) walk(root);
    return byAddress;
  });
  // A transition starts only where a reachable state changes the colour.
  const changes = (address: string, p: Longhand): boolean => new Set(trees.map((t) => JSON.stringify(t.get(address)?.props.get(p)?.value ?? null))).size > 1;
  analysis.cases.forEach((c, i) => {
    const byAddress = trees[i] as Map<string, ResolvedElement>;
    for (const ea of c.elements.values()) {
      const el = byAddress.get(ea.address);
      if (el === undefined) continue;
      const keyframed = ea.animations.flatMap((a) => (a.name === 'none' || !a.hasKeyframes ? [] : (analysis.keyframes.get(a.name)?.blocks ?? []).flatMap((b) => b.values.map((v) => v.property))));
      // A text clip box draws its colour as its glyphs' colour once per case; an animated background-clip may reach text on any box.
      const text = readableLayers(el) && colourClipsToText(resolvedLayers(el));
      const watched = (p: Longhand): boolean => (text ? TEXT_CLIP_COLORS.includes(p) : false) || (p === 'background-clip' && keyframed.includes(p));
      const transitioned = [...new Set([...RASTER_COLORS, ...TEXT_CLIP_COLORS])].filter((p) => {
        const l = ea.listings.get(p);
        return l !== undefined && l.mode === 'listed' && l.delay + l.duration > 0 && changes(ea.address, p);
      });
      const clipped = [...new Set([...keyframed.filter((p) => watched(p as Longhand)), ...transitioned.filter(watched)])];
      for (const p of clipped) {
        const what = keyframed.includes(p) ? 'an animation' : 'a transition';
        const longhand = keyframed.includes(p) ? 'animation-name' : 'transition-property';
        const d = ea.declarations.find((x) => x.animation?.longhands.has(longhand) === true) ?? ea.declarations[0];
        const origin = d === undefined ? el.element.node.origin : authored(d.valueSpan);
        for (const t of nativeTargets) {
          const id = `${t}|${ea.address}|${p}|text-clip`;
          if (reported.has(id)) continue;
          reported.add(id);
          diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message: `${what} of ${p} on ${ea.address}: the native targets draw a background colour clipped to text as the colour of the glyphs, set once per state, and the native animator would change ${p} without redrawing them (${BG2C})`, manual: `Remove the ${what === 'an animation' ? 'animation' : 'transition'} of ${p}, or clip the background to a box.` }));
        }
      }
      const animated = keyframed.filter((p) => RASTER_COLORS.includes(p as Longhand));
      const rastered = transitioned.filter((p) => RASTER_COLORS.includes(p));
      if ((animated.length === 0 && rastered.length === 0) || !paintsGradient(el)) continue;
      for (const [p, what, longhand] of [...animated.map((x) => [x, 'an animation', 'animation-name'] as const), ...rastered.map((x) => [x, 'a transition', 'transition-property'] as const)]) {
        const d = ea.declarations.find((x) => x.animation?.longhands.has(longhand) === true) ?? ea.declarations[0];
        const origin = d === undefined ? el.element.node.origin : authored(d.valueSpan);
        for (const t of nativeTargets) {
          const id = `${t}|${ea.address}|${p}`;
          if (reported.has(id)) continue;
          reported.add(id);
          diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message: `${what} of ${p} on ${ea.address}: the gradient box rasters ${p} into its background once per layout, and the native animator changes it without one, so the raster would keep the first frame's colour (${BG2C})`, manual: `Animate ${p} on a box without a gradient background, or remove the ${longhand === 'animation-name' ? 'animation' : 'transition'}.` }));
        }
      }
    }
  });
}

/**
 * R13 (BG2-x): Chrome rasterises a gradient under a transform with the transform in the shader matrix, and a native transform of a
 * bitmap Dragon already rasterised resamples it; every gradient in a subtree whose transform is not the identity is refused on the
 * native targets, at its background-image, until BG2-x rasterises such layers in device space. A url() layer (BG2-u) in such a
 * subtree is refused there too.
 */
function refuseTransformed(el: ResolvedElement, root: ResolvedElement, native: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const image = el.props.get('background-image') as ResolvedValue | undefined;
  if (image !== undefined && paintsUrl(el)) {
    // BG2-u: the tile points (paint-samples/bg-image.ts) are placed in the untransformed box, which the transform moves.
    refuse(el, image, native, 'background-layers-transformed', `background-image on ${el.element.address}: the url() image is inside ${root.element.address}, whose transform is not the identity; the native targets draw it in the box's own coordinates and the device lanes do not sample a transformed image yet (${BG2_X})`, 'Remove the transform from the image box and its ancestors.', diagnostics, reported, 'DRAGON_UNPROVEN_CONTEXT');
  } else if (image !== undefined && paintsGradient(el)) {
    refuse(el, image, native, 'background-layers-transformed', `background-image on ${el.element.address}: the gradient is inside ${root.element.address}, whose transform is not the identity; Chrome rasterises it with the transform in the shader matrix, and the native targets would resample a bitmap drawn untransformed (${BG2_X})`, 'Remove the transform from the gradient box and its ancestors.', diagnostics, reported, 'DRAGON_UNPROVEN_CONTEXT');
  }
  for (const c of el.children) if (c.kind === 'element') refuseTransformed(c, root, native, diagnostics, reported);
}

/**
 * The layer longhands' em and rem lengths as px (R7, as PNT1 radius.ts computeComponent folds radii), and the absolute lengths of
 * positions and sizes, as Chrome 145 computes them; a gradient keeps its absolute lengths as written, as Chrome serializes it.
 */
function foldLayerLengths(v: ResolvedValue, property: BackgroundLayerLonghand, ctx: PaintValueContext): ResolvedValue | null {
  const text = v.value.kind === 'other' ? v.value.text : null;
  if (text === null) return null;
  const node = parse(text, { context: 'value' });
  let changed = false;
  let unknown = false;
  const absolute = property !== 'background-image';
  eachNode(node, (n) => {
    if (!foldsToPx(n, absolute)) return;
    const unit = normalizeUnit(String(n['unit']));
    if ((unit === 'em' && ctx.em === null) || (unit === 'rem' && ctx.rem === null)) {
      unknown = true;
      return;
    }
    const px = lengthToPx(Number(n['value']), unit, { em: ctx.em ?? 0, rem: ctx.rem ?? 0 });
    if (px === null) {
      unknown = true;
      return;
    }
    const m = n as unknown as { value: string; unit: string };
    m.value = String(px);
    m.unit = 'px';
    changed = true;
  });
  if (!changed || unknown) return null;
  return { ...v, value: layerValue(property, commaItems(children(node))) };
}

export const GRADIENT_VALUES: PaintValues = {
  name: 'gradient',
  check: checkBackgroundLayers,
  compute: (props, ctx) => {
    for (const p of BACKGROUND_LAYERS_LONGHANDS) {
      const v = props.get(p as Longhand);
      if (v === undefined) continue;
      const folded = foldLayerLengths(v, p, ctx);
      if (folded !== null) props.set(p as Longhand, folded);
    }
  },
};
