// box-shadow as Blink 145 and Skia 2ab8add5 paint it (css-backgrounds-3 §7.1): each shadow's shape (the border box outset by the
// spread, radii adjusted by ComputeOutsetAdjustedBorderRadius, ShadowContourFollowsBorder being stable at 145, then
// ConstrainRadii), translated by the offset and blurred with sigma = blur / 2 in device px (paint-blur.ts shadowSigma), through the
// path Skia's SkBlurMaskFilterImpl picks: the analytic BlurRect nine-patch of a rect (paint-blur.ts rectShadowCoverage), the
// nine-patch of a small blurred rrect (filterRRectToNine) for a simple, nine-patch or complex rrect whose middle stretches, and
// otherwise the whole shape drawn into an A8 mask (SkDraw compute_mask_bounds, trimmed to the raster clip at most 128 px past it;
// draw_into_mask fills it in the mask's own coordinates through SkA8_Blitter, edges crossing it clipped by SkEdgeClipper) and
// box-blurred (paint-blur.ts boxBlur). Each cc tile is rastered on its own with its bitmap origin subtracted (the canvas translate,
// to which the looper adds the offset). Outer shadows are clipped out of the border box (inset 1 device px when the background is
// opaque, BoxPainterBase ClipToBorderEdge); inset shadows are the blurred rect-with-hole of AreaCastingShadowInHole clipped to the
// padding box. Each layer is premultiplied RGBA8 composited with Skia's 8-bit source-over in reverse list order, so the first
// shadow is on top. Every exported function is a translated engine root (translate/src/generate.ts), proven TS = Swift = Kotlin by
// packages/layout/paint-vectors/shadow.
//
// A box's own scale and translate (outerShadowLayerMapped) is the CTM the outer shadows are drawn under (BoxPainterBase's looper
// respects transforms): the looper offset is a canvas translate in the box's coordinates, the shape is mapped to the device and the
// blur sigma by SkMatrix::mapRadius.
//
// Chrome blits each shadow straight onto the raster tile, which already holds the backdrop (BoxPainterBase::PaintNormalBoxShadow
// draws one looper shadow per list entry into no layer; Skia's blit_mask_d32_a8 floors (backdrop * (256 - alpha)) >> 8 per
// shadow). The device composites one premultiplied layer over its backdrop, rounding to nearest. So the device takes the *Over
// layers: every shadow is blitted onto the backdrop its ancestors paint (BackdropFill, over the white root) as Chrome blits it,
// and each pixel is encoded as the layer pixel whose platform composite over that backdrop is Chrome's colour.
//
// Where this is not bit-exact with Chrome: a small line-only source (try_blit_fat_anti_rect) and the antialiased clips (the border
// box an outer shadow is clipped out of, the padding box an inset one is clipped to) are supersampled 16 x 16 per pixel, and a
// backdrop the ancestors' backgrounds do not describe (another box's paint beneath the shadow) is composited over as the platform
// rounds. packages/parity/test/pnt1-shadow.test.ts measures the device layers against Chrome.
//
// textShadowLayerOver draws text-shadow on a line of Ahem text the same way, glyph by glyph (see its comment).
import type { A8Mask, BlurFaults, IRect } from './paint-blur.ts';
import { boxBlur, boxBlurMargin, byteAt, hasNoBlur, maskBounds, mulDiv255Round, rectShadowCoverage, setByte, shadowSigma } from './paint-blur.ts';
import type { AaPath, Device, IRect as AaIRect, Radius, SkRRect } from './paint-aa.ts';
import { a8Device, aaRoute, antiFillPath, devicePixels, drrectPath, NO_AA_FAULTS, ovalPath, rrectPath, scaleTranslatePath, setRectRadii, sqrt32, translatePath, whiteDevice } from './paint-aa.ts';
import { ccTileEnd, ccTileIndex, ccTileStart } from './paint-dither.ts';
import { constrainCornerRadii, hasRoundedCorner } from './paint-radius.ts';
import type { TransformOrigin } from './paint-transform.ts';
import { paintTransformMatrix, transformFunctionsMatrix } from './paint-transform.ts';
import { floorOf, froundOf } from './rt-easing.ts';
import type { TransformOp, Trig } from './rt-interpolate.ts';
import type { GlyphInk } from './text-decoration.ts';
import { ahemLineInk } from './text-decoration.ts';

/** Planted faults (T046 §5.2); the paint vectors and the pixel lanes must catch each one. */
export type ShadowFaults = {
  /** Ignores the spread. */
  readonly spreadIgnored: boolean;
  /** Blurs with sigma = blur / 2 in css px, forgetting the device scale. */
  readonly sigmaHalfBlur: boolean;
  /** Paints the outer shadow under the border box instead of clipping it out. */
  readonly shadowNotClippedOut: boolean;
};

export const NO_SHADOW_FAULTS: ShadowFaults = { spreadIgnored: false, sigmaHalfBlur: false, shadowNotClippedOut: false };

/** One shadow as the compiler lowers it: css px lengths at zoom 1 and an sRGB RGBA8 colour. */
export type ShadowInput = {
  readonly inset: boolean;
  readonly x: number;
  readonly y: number;
  readonly blur: number;
  readonly spread: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
  /** The colour's sRGB lies outside [0, 1], so Skia blits it through its raster pipeline (SkBlitter::UseLegacyBlitter); opaque only. */
  readonly wide: boolean;
};

/**
 * One fill of the backdrop beneath a box's shadows (an ancestor's background, and for inset shadows the box's own): a rect with
 * eight radii (as ShadowShape) in page device px and an sRGB RGBA8 colour. Fills are painted in order over the white root.
 */
export type BackdropFill = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly radii: readonly number[];
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
};

/** A premultiplied RGBA8 layer over a page device-px rect (row-major, 4 values per pixel); empty when the rect is empty. */
export type ShadowLayer = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number; readonly rgba: Uint8Array };

/** A shape in page device px: a rect with eight radii (horizontal then vertical, top-left first; all 0 for a rect). */
export type ShadowShape = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number; readonly radii: readonly number[] };

/**
 * A box's own transform as the CTM its shadows are drawn under, a scale and translate of page device px (x' = sx x + tx,
 * y' = sy y + ty) with positive scales in float, as the SkM44 of cc's ConcatOp holds it. layered: Chrome 145 composites the box's
 * shadows as one layer, rounding to nearest, instead of blitting each onto the backdrop; measured for a transform whose functions
 * scale with no translation (scale(0.9), translate(0px) scale(0.9)), never with one (translate(1px) scale(0.9)) or without a scale.
 */
export type ShadowTransform = { readonly sx: number; readonly sy: number; readonly tx: number; readonly ty: number; readonly layered: boolean };

export const IDENTITY_SHADOW_TRANSFORM: ShadowTransform = { sx: 1, sy: 1, tx: 0, ty: 0, layered: false };

const NO_BLUR: BlurFaults = { blurSigmaFormula: false, ninePatchAlways: false, tripleBoxRoundingOff: false };
/** cc's raster tile on Mac at a device scale factor of 2 or more (paint-dither.ts ccTileSize); the capture host is macOS. */
const TILE = 512;
/** Supersampling of an antialiased source edge: 16 x 16 samples per pixel. */
const SUPERSAMPLE = 16;

function f32(v: number): number {
  return froundOf(v);
}

function ceilInt(v: number): number {
  return -floorOf(-v);
}

function minNum(a: number, b: number): number {
  return a < b ? a : b;
}

function maxNum(a: number, b: number): number {
  return a > b ? a : b;
}

function at(xs: readonly number[], i: number): number {
  const v = xs[i];
  if (v === undefined) throw new Error(`paint-shadow: index ${i} is outside ${xs.length} values`);
  return v;
}

function width(r: IRect): number {
  return r.right - r.left;
}

function height(r: IRect): number {
  return r.bottom - r.top;
}

function bytesOf(xs: readonly number[]): Uint8Array {
  const out = new Uint8Array(xs.length);
  for (let i = 0; i < xs.length; i++) setByte(out, i, at(xs, i));
  return out;
}

function roundOut(l: number, t: number, r: number, b: number): IRect {
  return { left: floorOf(l), top: floorOf(t), right: ceilInt(r), bottom: ceilInt(b) };
}

// ---------------------------------------------------------------------------------------------------------------------
// The shadow shape: Blink FloatRoundedRect::OutsetWithCornerCorrection with the coverage factor, then ConstrainRadii.

/** The cube of a float as C++ std::pow(float, 3) computes it: in double, then used in double. */
function cube(v: number): number {
  return v * v * v;
}

// adjustedRadius below is ported from third_party/blink/renderer/platform/geometry/float_rounded_rect.cc in Chromium 145.0.7632.6,
// under this notice:
//
//   Copyright (C) 2013 Adobe Systems Incorporated. All rights reserved.
//
//   Redistribution and use in source and binary forms, with or without
//   modification, are permitted provided that the following conditions
//   are met:
//
//   1. Redistributions of source code must retain the above
//      copyright notice, this list of conditions and the following
//      disclaimer.
//   2. Redistributions in binary form must reproduce the above
//      copyright notice, this list of conditions and the following
//      disclaimer in the documentation and/or other materials
//      provided with the distribution.
//
//   THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
//   "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
//   LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS
//   FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE
//   COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT,
//   INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
//   (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
//   SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
//   HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT,
//   STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
//   ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED
//   OF THE POSSIBILITY OF SUCH DAMAGE.

/** float_rounded_rect.cc AdjustedRadiusDimension (the double expression narrowed to float at the return). */
function adjustedRadius(radius: number, outset: number, coverage: number): number {
  if (radius > outset || coverage > 1) return f32(radius + outset);
  const ratio = f32(radius / outset);
  return f32(radius + outset * (1 - cube(f32(1 - ratio)) * (1 - cube(coverage))));
}

/** gfx::SizeF's clamp of a component to at least 0 (a trivial one to 0). */
function sizeComponent(v: number): number {
  return v > 9.5367431640625e-7 ? v : 0;
}

/**
 * The shape of a spread shadow: the rect outset by the spread (negative for an inset shadow's hole) and each rounded corner's
 * radii by ComputeOutsetAdjustedBorderRadius against the unspread size, then ConstrainRadii. A rect stays a rect.
 */
export function spreadShape(left: number, top: number, right: number, bottom: number, radii: readonly number[], spread: number, faults: ShadowFaults): ShadowShape {
  if (radii.length !== 8) throw new Error(`paint-shadow: ${radii.length} radii, not 8`);
  const s = faults.spreadIgnored ? 0 : spread;
  const w = f32(right - left);
  const h = f32(bottom - top);
  const l = f32(left - s);
  const t = f32(top - s);
  const rr = f32(right + s);
  const b = f32(bottom + s);
  const out: number[] = [];
  const adjust = s !== 0 && hasRoundedCorner(radii) && w > 0 && h > 0;
  for (let i = 0; i < 8; i++) {
    const k = i < 4 ? i : i - 4;
    const x = at(radii, k);
    const y = at(radii, k + 4);
    if (!adjust || (x === 0 && y === 0)) {
      out.push(at(radii, i));
      continue;
    }
    const coverage = f32(2 * minNum(f32(x / w), f32(y / h)));
    out.push(sizeComponent(adjustedRadius(i < 4 ? x : y, s, coverage)));
  }
  const sw = maxNum(f32(rr - l), 0);
  const sh = maxNum(f32(b - t), 0);
  // ApplySpreadToShadowShape constrains after the outset (a no-op when the radii fit).
  const constrained = s !== 0 && hasRoundedCorner(out) ? constrainCornerRadii(out, sw, sh, { radiusUnclamped: false, innerRadiusNotReduced: false }) : out;
  return { left: l, top: t, right: rr, bottom: b, radii: constrained };
}

/** The shape translated by the shadow offset (the draw looper's translate, in float). */
function offsetShape(s: ShadowShape, dx: number, dy: number): ShadowShape {
  return { left: f32(s.left + dx), top: f32(s.top + dy), right: f32(s.right + dx), bottom: f32(s.bottom + dy), radii: s.radii };
}

function isTranslate(m: ShadowTransform): boolean {
  return m.sx === 1 && m.sy === 1;
}

/** A shape mapped to the device: SkMatrix::mapRect of its rect and, under a scale, SkRRect::transform's radii times the scale (legacy). */
function mapShape(s: ShadowShape, m: ShadowTransform): ShadowShape {
  if (isTranslate(m)) return offsetShape(s, m.tx, m.ty);
  const radii: number[] = [];
  for (let i = 0; i < 8; i++) radii.push(f32(at(s.radii, i) * (i < 4 ? m.sx : m.sy)));
  return { left: f32(f32(s.left * m.sx) + m.tx), top: f32(f32(s.top * m.sy) + m.ty), right: f32(f32(s.right * m.sx) + m.tx), bottom: f32(f32(s.bottom * m.sy) + m.ty), radii };
}

/** SkMatrix::mapRadius of a blur sigma (the geometric mean of the mapped axis lengths), capped as computeXformedSigma caps it. */
function xformedSigma(sigma: number, m: ShadowTransform): number {
  if (isTranslate(m)) return sigma;
  const d0 = f32(sigma * m.sx);
  const d1 = f32(sigma * m.sy);
  const l0 = sqrt32(f32(d0 * d0));
  const l1 = sqrt32(f32(d1 * d1));
  return minNum(sqrt32(f32(l0 * l1)), 128);
}

/**
 * The shadow transform of a box with a scale and translate (edges in page device px): paint-transform.ts's paint matrix at the
 * border-box size in css px, about the box's top left, scaled to device px and moved to the page.
 */
export function shadowTransform(ops: readonly TransformOp[], origin: TransformOrigin, left: number, top: number, right: number, bottom: number, dpr: number, trig: Trig): ShadowTransform {
  const m = paintTransformMatrix(ops, origin, (right - left) / dpr, (bottom - top) / dpr, trig);
  if (m.b !== 0 || m.c !== 0 || !(m.a > 0) || !(m.d > 0)) throw new Error('paint-shadow: a shadowed box\'s transform is not a positive scale and translate');
  const fns = transformFunctionsMatrix(ops, (right - left) / dpr, (bottom - top) / dpr, trig);
  const layered = fns.e === 0 && fns.f === 0 && (fns.a !== 1 || fns.d !== 1);
  return { sx: f32(m.a), sy: f32(m.d), tx: f32(left - m.a * left + m.e * dpr), ty: f32(top - m.d * top + m.f * dpr), layered };
}

// ---------------------------------------------------------------------------------------------------------------------
// Antialiased coverage of a shape (supersampled).

/** Whether a point is inside a shape (the elliptical corner test of each rounded corner). */
function insideShape(s: ShadowShape, x: number, y: number): boolean {
  if (x < s.left || x >= s.right || y < s.top || y >= s.bottom) return false;
  for (let k = 0; k < 4; k++) {
    const rx = at(s.radii, k);
    const ry = at(s.radii, k + 4);
    if (!(rx > 0 && ry > 0)) continue;
    const right = k === 1 || k === 2;
    const bottom = k === 2 || k === 3;
    const cx = right ? s.right - rx : s.left + rx;
    const cy = bottom ? s.bottom - ry : s.top + ry;
    const beyondX = right ? x > cx : x < cx;
    const beyondY = bottom ? y > cy : y < cy;
    if (beyondX && beyondY) {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      if (nx * nx + ny * ny > 1) return false;
    }
  }
  return true;
}

/** Whether pixel (x, y) touches the box of a rounded corner (the rect's corner square of the corner's radii). */
function inCornerBox(s: ShadowShape, x: number, y: number): boolean {
  for (let k = 0; k < 4; k++) {
    const rx = at(s.radii, k);
    const ry = at(s.radii, k + 4);
    if (!(rx > 0 && ry > 0)) continue;
    const right = k === 1 || k === 2;
    const bottom = k === 2 || k === 3;
    const inX = right ? x + 1 > s.right - rx : x < s.left + rx;
    const inY = bottom ? y + 1 > s.bottom - ry : y < s.top + ry;
    if (inX && inY) return true;
  }
  return false;
}

/** The squared normalized distance insideShape compares with 1, at point (px, py) from a corner's centre (cx, cy). */
function cornerDistance(px: number, py: number, cx: number, cy: number, rx: number, ry: number): number {
  const nx = (px - cx) / rx;
  const ny = (py - cy) / ry;
  return nx * nx + ny * ny;
}

/**
 * Whether every sample insideShape tests in pixel (x, y), one wholly inside the shape's rect, is inside each rounded corner (1),
 * outside one (0), or neither is known (-1). Rounding to nearest keeps order, so the distance computed at a sample is no larger
 * than at the pixel's corner farthest from a corner's centre and no smaller than at the nearest: those bound all 256.
 */
function cornerSide(s: ShadowShape, x: number, y: number): number {
  let inside = true;
  for (let k = 0; k < 4; k++) {
    const rx = at(s.radii, k);
    const ry = at(s.radii, k + 4);
    if (!(rx > 0 && ry > 0)) continue;
    const right = k === 1 || k === 2;
    const bottom = k === 2 || k === 3;
    const cx = right ? s.right - rx : s.left + rx;
    const cy = bottom ? s.bottom - ry : s.top + ry;
    // The pixel's sides nearer and farther from the centre along each axis, on the corner's side of it.
    const farX = right ? x + 1 : x;
    const farY = bottom ? y + 1 : y;
    const nearX = right ? x : x + 1;
    const nearY = bottom ? y : y + 1;
    const beyondX = right ? farX > cx : farX < cx;
    const beyondY = bottom ? farY > cy : farY < cy;
    if (!beyondX || !beyondY) continue;
    // Every sample beyond the centre on both axes: one wholly outside the ellipse is outside the shape.
    const allBeyond = (right ? nearX >= cx : nearX <= cx) && (bottom ? nearY >= cy : nearY <= cy);
    if (allBeyond && cornerDistance(nearX, nearY, cx, cy, rx, ry) > 1) return 0;
    if (cornerDistance(farX, farY, cx, cy, rx, ry) > 1) inside = false;
  }
  return inside ? 1 : -1;
}

/** The 8-bit coverage of pixel (x, y) by a shape: 16 x 16 samples, 256 of 256 being 255. */
export function shapeCoverage(s: ShadowShape, x: number, y: number): number {
  if (x + 1 <= s.left || x >= s.right || y + 1 <= s.top || y >= s.bottom) return 0;
  if (x >= s.left && x + 1 <= s.right && y >= s.top && y + 1 <= s.bottom) {
    if (!inCornerBox(s, x, y)) return 255;
    const side = cornerSide(s, x, y);
    if (side === 1) return 255;
    if (side === 0) return 0;
  }
  let n = 0;
  for (let j = 0; j < SUPERSAMPLE; j++) {
    const sy = y + (j + 0.5) / SUPERSAMPLE;
    for (let i = 0; i < SUPERSAMPLE; i++) if (insideShape(s, x + (i + 0.5) / SUPERSAMPLE, sy)) n++;
  }
  return n === SUPERSAMPLE * SUPERSAMPLE ? 255 : floorOf((n * 255) / (SUPERSAMPLE * SUPERSAMPLE) + 0.5);
}

/** The SkRRect of a shape (radii in Skia corner order UL, UR, LR, LL), through SkRRect::setRectRadii. */
function skRRect(s: ShadowShape): SkRRect {
  const radii: Radius[] = [];
  for (let k = 0; k < 4; k++) {
    const r: Radius = { x: at(s.radii, k), y: at(s.radii, k + 4) };
    radii.push(r);
  }
  return setRectRadii({ left: s.left, top: s.top, right: s.right, bottom: s.bottom }, radii, NO_AA_FAULTS);
}

/** The path Skia fills for a shape: SkCanvas::drawRRect's oval delegation, else SkPath::RRect; with a hole, SkDevice::drawDRRect's. */
function shapePath(s: ShadowShape, hole: ShadowShape | null): AaPath {
  const rr = skRRect(s);
  if (hole !== null) return drrectPath(rr, skRRect(hole));
  return rr.type === 'oval' ? ovalPath(rr.rect) : rrectPath(rr);
}

/**
 * The device path of a shape (minus a hole) given in the canvas's coordinates: the path is built there and its points moved by
 * the canvas translate (dx, dy), as SkDraw::drawPath maps a path (SkPath::transform, float adds).
 */
function devicePath(s: ShadowShape, hole: ShadowShape | null, m: ShadowTransform): AaPath {
  const p = shapePath(s, hole);
  return isTranslate(m) ? translatePath(p, m.tx, m.ty) : scaleTranslatePath(p, m.sx, m.sy, m.tx, m.ty);
}

/**
 * An A8 mask over bounds b of a device path, a shape minus an optional hole (the even-odd rect-with-hole of an inset shadow), whose
 * device shapes are s and hole, filled by Skia's analytic AA (paint-aa.ts AntiFillPath): masked, as SkDraw draw_into_mask fills a
 * mask (in its own coordinates, SkA8_Blitter), else straight onto the tile within clip (the coverage read back from the black
 * blitter over white). A small line-only path, which would take try_blit_fat_anti_rect, is supersampled.
 */
function rasterMask(path: AaPath, s: ShadowShape, hole: ShadowShape | null, b: IRect, clip: IRect, masked: boolean): A8Mask {
  const rounded = hasRoundedCorner(s.radii) || (hole !== null && hasRoundedCorner(hole.radii));
  // A small line-only path would take try_blit_fat_anti_rect, which paint-aa.ts does not model.
  const analytic = rounded || !(aaRoute(path) === 'mask-convex' || aaRoute(path) === 'mask-edges');
  if (analytic && masked && width(b) > 0 && height(b) > 0) {
    // SkDraw draw_into_mask: the path moved into the mask's coordinates, filled with the mask as its clip.
    const maskRect: AaIRect = { left: 0, top: 0, right: width(b), bottom: height(b) };
    const dev: Device = a8Device(maskRect);
    antiFillPath(dev, translatePath(path, -b.left, -b.top), maskRect, NO_AA_FAULTS);
    return { bounds: b, data: bytesOf(devicePixels(dev)) };
  }
  if (analytic && !masked && width(b) > 0 && height(b) > 0) {
    // Drawn straight onto the tile, in its coordinates, clipped to clip.
    const devBounds: AaIRect = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    const aaClip: AaIRect = { left: clip.left, top: clip.top, right: clip.right, bottom: clip.bottom };
    const dev: Device = whiteDevice(devBounds);
    antiFillPath(dev, path, aaClip, NO_AA_FAULTS);
    const px = devicePixels(dev);
    const data = new Uint8Array(px.length);
    for (let i = 0; i < px.length; i++) setByte(data, i, 255 - at(px, i));
    return { bounds: b, data };
  }
  const data = new Uint8Array(width(b) * height(b));
  let k = 0;
  for (let y = b.top; y < b.bottom; y++) {
    for (let x = b.left; x < b.right; x++) {
      const c = shapeCoverage(s, x, y);
      setByte(data, k, hole === null ? c : maxNum(0, c - shapeCoverage(hole, x, y)));
      k++;
    }
  }
  return { bounds: b, data };
}

// ---------------------------------------------------------------------------------------------------------------------
// Skia's blur paths.

/** SkRRect types as SkRRect::computeType classifies a shape (empty, rect, oval, simple, nine-patch, complex). */
export function shapeType(s: ShadowShape): string {
  if (!(s.left < s.right && s.top < s.bottom)) return 'empty';
  if (!hasRoundedCorner(s.radii)) return 'rect';
  let allEqual = true;
  for (let k = 1; k < 4; k++) if (at(s.radii, k) !== at(s.radii, 0) || at(s.radii, k + 4) !== at(s.radii, 4)) allEqual = false;
  if (allEqual) return at(s.radii, 0) >= f32(f32(s.right - s.left) * 0.5) && at(s.radii, 4) >= f32(f32(s.bottom - s.top) * 0.5) ? 'oval' : 'simple';
  const ul = at(s.radii, 0);
  const ur = at(s.radii, 1);
  const lr = at(s.radii, 2);
  const ll = at(s.radii, 3);
  const uly = at(s.radii, 4);
  const ury = at(s.radii, 5);
  const lry = at(s.radii, 6);
  const lly = at(s.radii, 7);
  return ul === ll && uly === ury && ur === lr && lly === lry ? 'nine-patch' : 'complex';
}

/**
 * SkMaskFilterBase draw_nine: the small mask expanded over outer, repeating column cx and row cy, the centre at 255. Only the part
 * of outer inside need is made, when there is one: the pixels the caller reads, each the value the whole expansion has there.
 */
function drawNine(mask: A8Mask, outer: IRect, cx: number, cy: number, need: IRect | null): A8Mask {
  const mw = width(mask.bounds);
  const mh = height(mask.bounds);
  const innerLeft = outer.left + cx;
  const innerTop = outer.top + cy;
  const innerRight = outer.right + (cx + 1 - mw);
  const innerBottom = outer.bottom + (cy + 1 - mh);
  const left = need === null ? outer.left : maxNum(outer.left, need.left);
  const top = need === null ? outer.top : maxNum(outer.top, need.top);
  const right = need === null ? outer.right : maxNum(left, minNum(outer.right, need.right));
  const bottom = need === null ? outer.bottom : maxNum(top, minNum(outer.bottom, need.bottom));
  const data = new Uint8Array((right - left) * (bottom - top));
  let k = 0;
  for (let y = top; y < bottom; y++) {
    const my = y < innerTop ? y - outer.top : y >= innerBottom ? y - outer.bottom + mh : cy;
    for (let x = left; x < right; x++) {
      const mx = x < innerLeft ? x - outer.left : x >= innerRight ? x - outer.right + mw : cx;
      const centre = x >= innerLeft && x < innerRight && y >= innerTop && y < innerBottom;
      setByte(data, k, centre ? 255 : byteAt(mask.data, my * mw + mx));
      k++;
    }
  }
  return { bounds: { left, top, right, bottom }, data };
}

/** A small nine-patch source blurred once, kept for every tile of one shadow (its radii and sigma are the same in each tile). */
type NineSource = { readonly radii: readonly number[]; readonly sigma: number; readonly w: number; readonly h: number; readonly mask: A8Mask };

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (at(a, i) !== at(b, i)) return false;
  return true;
}

/** The blurred small rrect of filterRRectToNine, from sources when one already holds it. */
function blurredSmall(sources: NineSource[], radii: readonly number[], sigma: number, w: number, h: number): A8Mask {
  for (const src of sources) if (src.sigma === sigma && src.w === w && src.h === h && sameNumbers(src.radii, radii)) return src.mask;
  const small: ShadowShape = { left: 0, top: 0, right: w, bottom: h, radii };
  const smallBounds: IRect = { left: 0, top: 0, right: w, bottom: h };
  const blurred = boxBlur(rasterMask(shapePath(small, null), small, null, smallBounds, smallBounds, true), sigma, NO_BLUR);
  const mask: A8Mask = { bounds: { left: 0, top: 0, right: width(blurred.bounds), bottom: height(blurred.bounds) }, data: blurred.data };
  sources.push({ radii, sigma, w, h, mask });
  return mask;
}

/** SkBlurMaskFilterImpl::filterRRectToNine, or null when the rrect has no stretchable middle (Skia then takes the path). */
function rrectNine(s: ShadowShape, sigma: number, need: IRect | null, sources: NineSource[]): A8Mask | null {
  const margin = boxBlurMargin(sigma);
  const leftUnstretched = ceilInt(maxNum(at(s.radii, 0), at(s.radii, 3))) + margin;
  const rightUnstretched = ceilInt(maxNum(at(s.radii, 1), at(s.radii, 2))) + margin;
  const totalW = leftUnstretched + rightUnstretched + 1;
  if (totalW >= f32(s.right - s.left)) return null;
  const topUnstretched = ceilInt(maxNum(at(s.radii, 4), at(s.radii, 5))) + margin;
  const bottomUnstretched = ceilInt(maxNum(at(s.radii, 7), at(s.radii, 6))) + margin;
  const totalH = topUnstretched + bottomUnstretched + 1;
  if (totalH >= f32(s.bottom - s.top)) return null;
  const local = blurredSmall(sources, s.radii, sigma, totalW, totalH);
  const src = roundOut(s.left, s.top, s.right, s.bottom);
  const outer: IRect = { left: src.left - margin, top: src.top - margin, right: src.right + margin, bottom: src.bottom + margin };
  return drawNine(local, outer, margin + leftUnstretched, margin + topUnstretched, need);
}

/**
 * SkDraw::DrawToMask then SkBlurMask::BoxBlur: the shape (minus a hole), in the canvas's coordinates moved by (dx, dy) into the
 * device, rastered over its mask bounds, trimmed to the tile clip.
 */
function pathBlur(s: ShadowShape, hole: ShadowShape | null, m: ShadowTransform, sigma: number, clip: IRect): A8Mask {
  const path = devicePath(s, hole, m);
  const pb = path.bounds;
  const b = maskBounds({ left: pb.left, top: pb.top, right: pb.right, bottom: pb.bottom }, clip, boxBlurMargin(sigma));
  return boxBlur(rasterMask(path, mapShape(s, m), hole === null ? null : mapShape(hole, m), b, b, true), sigma, NO_BLUR);
}

/** The coverage of a filled shape drawn with a normal blur of sigma, through the path Skia picks, rastered into a tile at clip. */
export function blurredCoverage(s: ShadowShape, sigma: number, clip: IRect): A8Mask {
  return coverageOf(s, IDENTITY_SHADOW_TRANSFORM, sigma, clip, null, []);
}

/**
 * blurredCoverage of a shape in the canvas's coordinates under the device matrix m, sigma being the device sigma: a rect or rrect is
 * mapped to the device (SkMatrix::mapRect, SkRRect::transform), a path is built first and its points mapped (SkPath::transform).
 * need, when given, holds every pixel the caller reads; a nine-patch is expanded over those only, from a source in sources if one fits.
 */
function coverageOf(s: ShadowShape, m: ShadowTransform, sigma: number, clip: IRect, need: IRect | null, sources: NineSource[]): A8Mask {
  const type = shapeType(s);
  if (type === 'empty') return { bounds: { left: 0, top: 0, right: 0, bottom: 0 }, data: new Uint8Array(0) };
  const ds = mapShape(s, m);
  if (!(sigma > 0) || hasNoBlur(sigma)) {
    // Drawn with no blur: its antialiased coverage over its rounded-out bounds.
    const b = roundOut(ds.left, ds.top, ds.right, ds.bottom);
    return rasterMask(devicePath(s, null, m), ds, null, b, clip, false);
  }
  if (type === 'rect') {
    const cov = rectShadowCoverage({ left: ds.left, top: ds.top, right: ds.right, bottom: ds.bottom }, sigma, clip, NO_BLUR);
    if (cov.path === 'nine-patch-rect') return cov.mask;
    return pathBlur(s, null, m, sigma, clip);
  }
  if (type !== 'oval') {
    const nine = rrectNine(ds, sigma, need, sources);
    if (nine !== null) return nine;
  }
  return pathBlur(s, null, m, sigma, clip);
}

// ---------------------------------------------------------------------------------------------------------------------
// The layers.

/** The zoomed shadow lengths and sigma of one shadow at a device scale (Blink ShadowData stores float(css px x zoom)). */
function zoomed(sh: ShadowInput, dpr: number, faults: ShadowFaults): readonly number[] {
  const blur = f32(sh.blur * dpr);
  const sigma = faults.sigmaHalfBlur ? shadowSigma(f32(sh.blur), NO_BLUR) : shadowSigma(blur, NO_BLUR);
  return [f32(sh.x * dpr), f32(sh.y * dpr), blur, f32(sh.spread * dpr), sigma];
}

/** The tile clip of tile (i, j). */
function tileClip(i: number, j: number): IRect {
  return { left: ccTileStart(i, TILE), top: ccTileStart(j, TILE), right: ccTileEnd(i, TILE), bottom: ccTileEnd(j, TILE) };
}

/** Coverage of a mask at page pixel (x, y), 0 outside it. */
function maskAt(m: A8Mask, x: number, y: number): number {
  const b = m.bounds;
  if (x < b.left || x >= b.right || y < b.top || y >= b.bottom) return 0;
  return byteAt(m.data, (y - b.top) * width(b) + (x - b.left));
}

/** Sk4px::approxMulDiv255: (a * (b + 1)) >> 8, the multiply Skia's NEON mask blit uses. */
function approxMulDiv255(a: number, b: number): number {
  return floorOf((a * (b + 1)) / 256);
}

/**
 * Composites one shadow of colour (r, g, b, a) and per-pixel coverage onto a premultiplied layer with Skia's A8 colour mask blit
 * (SkOpts blit_mask_d32_a8_general, measured exact against Chrome 145): left = approxMulDiv255(premul colour, coverage), then
 * left + ((layer * (256 - left alpha)) >> 8). The colour is premultiplied with SkMulDiv255Round (SkPreMultiplyColor). The same
 * blit goes onto over (the opaque backdrop, as Chrome's tile holds it) unless over is empty. Only the pixels of region are blitted.
 */
function compositeOnto(layer: Uint8Array, over: Uint8Array, bounds: IRect, region: IRect, sh: ShadowInput, coverageAt: (x: number, y: number) => number): void {
  if (sh.wide) {
    lerpOnto(layer, over, bounds, region, sh, coverageAt);
    return;
  }
  const pr = mulDiv255Round(sh.r, sh.a);
  const pg = mulDiv255Round(sh.g, sh.a);
  const pb = mulDiv255Round(sh.b, sh.a);
  const y0 = maxNum(bounds.top, region.top);
  const y1 = minNum(bounds.bottom, region.bottom);
  const x0 = maxNum(bounds.left, region.left);
  const x1 = minNum(bounds.right, region.right);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const c = coverageAt(x, y);
      if (c === 0) continue;
      const i = 4 * ((y - bounds.top) * width(bounds) + (x - bounds.left));
      const la = approxMulDiv255(sh.a, c);
      const keep = 256 - la;
      setByte(layer, i, approxMulDiv255(pr, c) + floorOf((byteAt(layer, i) * keep) / 256));
      setByte(layer, i + 1, approxMulDiv255(pg, c) + floorOf((byteAt(layer, i + 1) * keep) / 256));
      setByte(layer, i + 2, approxMulDiv255(pb, c) + floorOf((byteAt(layer, i + 2) * keep) / 256));
      setByte(layer, i + 3, la + floorOf((byteAt(layer, i + 3) * keep) / 256));
      if (over.length === 0) continue;
      setByte(over, i, approxMulDiv255(pr, c) + floorOf((byteAt(over, i) * keep) / 256));
      setByte(over, i + 1, approxMulDiv255(pg, c) + floorOf((byteAt(over, i + 1) * keep) / 256));
      setByte(over, i + 2, approxMulDiv255(pb, c) + floorOf((byteAt(over, i + 2) * keep) / 256));
    }
  }
}

/** Skia's lowp div255 on NEON (vrsraq_n_u16 then vrshrq_n_u16): v / 255 rounded to nearest. */
function div255Round(v: number): number {
  const s = v + floorOf((v + 128) / 256);
  return floorOf((s + 128) / 256);
}

/**
 * The raster pipeline's blit of an opaque colour outside sRGB (SkRasterPipelineBlitter, Skia 2ab8add5): the colour clamped to its
 * bytes (uniform_color), srcover strength-reduced to src since it is opaque, then lerp_u8 by the coverage in lowp:
 * div255(dst (255 - c) + colour c) per channel, alpha included, rounded where the legacy blit floors.
 */
function lerpOnto(layer: Uint8Array, over: Uint8Array, bounds: IRect, region: IRect, sh: ShadowInput, coverageAt: (x: number, y: number) => number): void {
  if (sh.a !== 255) throw new Error(`paint-shadow: a shadow colour outside sRGB is opaque, not alpha ${sh.a}`);
  const y0 = maxNum(bounds.top, region.top);
  const y1 = minNum(bounds.bottom, region.bottom);
  const x0 = maxNum(bounds.left, region.left);
  const x1 = minNum(bounds.right, region.right);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const c = coverageAt(x, y);
      if (c === 0) continue;
      const i = 4 * ((y - bounds.top) * width(bounds) + (x - bounds.left));
      const keep = 255 - c;
      setByte(layer, i, div255Round(byteAt(layer, i) * keep + sh.r * c));
      setByte(layer, i + 1, div255Round(byteAt(layer, i + 1) * keep + sh.g * c));
      setByte(layer, i + 2, div255Round(byteAt(layer, i + 2) * keep + sh.b * c));
      setByte(layer, i + 3, div255Round(byteAt(layer, i + 3) * keep + 255 * c));
      if (over.length === 0) continue;
      setByte(over, i, div255Round(byteAt(over, i) * keep + sh.r * c));
      setByte(over, i + 1, div255Round(byteAt(over, i + 1) * keep + sh.g * c));
      setByte(over, i + 2, div255Round(byteAt(over, i + 2) * keep + sh.b * c));
    }
  }
}

/** Whether a value is an 8-bit channel: an integer from 0 to 255. */
function isByte(v: number): boolean {
  return v >= 0 && v <= 255 && floorOf(v) === v;
}

/**
 * The backdrop at the centre of pixel (x, y): the white root, then each fill holding the centre, blitted as Skia blits a solid
 * colour (Skia 2ab8add5 src/opts/SkBlitRow_opts.h:243-270 blit_row_color32): SkMulDiv255Round(colour, a) + ((dst * (256 - a)) >> 8),
 * measured equal in Chrome 145 for 6003 translucent fills over opaque and translucent backdrops.
 */
export function backdropAt(fills: readonly BackdropFill[], x: number, y: number): number[] {
  let r = 255;
  let g = 255;
  let b = 255;
  for (const f of fills) {
    if (f.radii.length !== 8) throw new Error(`paint-shadow: a backdrop fill has ${f.radii.length} radii, not 8`);
    if (!isByte(f.r) || !isByte(f.g) || !isByte(f.b) || !isByte(f.a)) throw new Error(`paint-shadow: a backdrop fill colour ${f.r},${f.g},${f.b},${f.a} is not RGBA8`);
    const shape: ShadowShape = { left: f.left, top: f.top, right: f.right, bottom: f.bottom, radii: f.radii };
    if (f.a === 0 || !insideShape(shape, x + 0.5, y + 0.5)) continue;
    if (f.a === 255) {
      r = f.r;
      g = f.g;
      b = f.b;
      continue;
    }
    const k = 256 - f.a;
    r = mulDiv255Round(f.r, f.a) + floorOf((r * k) / 256);
    g = mulDiv255Round(f.g, f.a) + floorOf((g * k) / 256);
    b = mulDiv255Round(f.b, f.a) + floorOf((b * k) / 256);
  }
  return [r, g, b];
}

/** The backdrop over bounds as an opaque layer, filled in the regions only (the rest stays 0), or no bytes without fills. */
function backdropBytes(fills: readonly BackdropFill[] | null, bounds: IRect, regions: readonly IRect[]): Uint8Array {
  if (fills === null) return new Uint8Array(0);
  const out = new Uint8Array(4 * width(bounds) * height(bounds));
  for (const r of regions) {
    for (let y = r.top; y < r.bottom; y++) {
      for (let x = r.left; x < r.right; x++) {
        const c = backdropAt(fills, x, y);
        const i = 4 * ((y - bounds.top) * width(bounds) + (x - bounds.left));
        setByte(out, i, at(c, 0));
        setByte(out, i + 1, at(c, 1));
        setByte(out, i + 2, at(c, 2));
        setByte(out, i + 3, 255);
      }
    }
  }
  return out;
}

/** The platform's source-over of a premultiplied channel s at alpha a onto an opaque backdrop channel d: s + d (255 - a) / 255, rounded to nearest. */
export function platformOver(s: number, a: number, d: number): number {
  // d (255 - a) / 255 is never an odd multiple of 1/2, so the rounding has no ties.
  return s + floorOf((2 * d * (255 - a) + 255) / 510);
}

/**
 * The premultiplied pixel (each channel between 0 and its alpha) whose platform composite over backdrop (br, bg, bb) is Chrome's
 * (cr, cg, cb): the alpha nearest the layer's own alpha a that allows it, the higher first (alpha 255, the colour itself, always does).
 */
export function encodeOver(cr: number, cg: number, cb: number, br: number, bg: number, bb: number, a: number): number[] {
  if (!isByte(cr) || !isByte(cg) || !isByte(cb) || !isByte(br) || !isByte(bg) || !isByte(bb) || !isByte(a)) throw new Error(`paint-shadow: ${cr},${cg},${cb} over ${br},${bg},${bb} at alpha ${a} is not 8-bit`);
  for (let d = 0; d <= 255; d++) {
    for (let side = 0; side < 2; side++) {
      const a2 = side === 0 ? a + d : a - d;
      if ((d === 0 && side === 1) || a2 < 0 || a2 > 255) continue;
      const r = cr - platformOver(0, a2, br);
      const g = cg - platformOver(0, a2, bg);
      const b = cb - platformOver(0, a2, bb);
      if (r >= 0 && r <= a2 && g >= 0 && g <= a2 && b >= 0 && b <= a2) return [r, g, b, a2];
    }
  }
  throw new Error(`paint-shadow: no layer pixel composites to ${cr},${cg},${cb} over ${br},${bg},${bb}`);
}

/**
 * A composited layer's values over bounds, in place; with a backdrop (back not empty), each pixel of the regions encoded over it
 * from Chrome's colour in over. A pixel outside them took no blit, so over is its backdrop and it encodes to 0, as it is.
 */
function layerValues(layer: Uint8Array, over: Uint8Array, back: Uint8Array, bounds: IRect, regions: readonly IRect[]): Uint8Array {
  if (back.length === 0) return layer;
  for (const r of regions) {
    for (let y = r.top; y < r.bottom; y++) {
      for (let x = r.left; x < r.right; x++) {
        const i = 4 * ((y - bounds.top) * width(bounds) + (x - bounds.left));
        const px = encodeOver(byteAt(over, i), byteAt(over, i + 1), byteAt(over, i + 2), byteAt(back, i), byteAt(back, i + 1), byteAt(back, i + 2), byteAt(layer, i + 3));
        for (let k = 0; k < 4; k++) setByte(layer, i + k, at(px, k));
      }
    }
  }
  return layer;
}

/** The page device-px extent a shadow can reach: its shape bounds outset by 3 sigma, rounded out, plus one pixel. */
function reach(s: ShadowShape, sigma: number): IRect {
  const pad = sigma > 0 ? ceilInt(f32(3 * sigma)) + 1 : 1;
  const r = roundOut(s.left, s.top, s.right, s.bottom);
  return { left: r.left - pad, top: r.top - pad, right: r.right + pad, bottom: r.bottom + pad };
}

function union(a: IRect | null, b: IRect): IRect {
  if (a === null) return b;
  return { left: minNum(a.left, b.left), top: minNum(a.top, b.top), right: maxNum(a.right, b.right), bottom: maxNum(a.bottom, b.bottom) };
}

/** A per-tile cache of one shadow's coverage mask. */
type TileMask = { readonly i: number; readonly j: number; readonly mask: A8Mask };

/** A mask moved by whole pixels. */
function moveMask(m: A8Mask, dx: number, dy: number): A8Mask {
  return { bounds: { left: m.bounds.left + dx, top: m.bounds.top + dy, right: m.bounds.right + dx, bottom: m.bounds.bottom + dy }, data: m.data };
}

/** The part of tile (i, j)'s mask its own pixels read (those ccTileIndex places in it), so the masks a layer caches are no larger than it. */
function tileCrop(m: A8Mask, i: number, j: number): A8Mask {
  const b = m.bounds;
  let left = b.right;
  let right = b.left;
  let top = b.bottom;
  let bottom = b.top;
  for (let x = b.left; x < b.right; x++) {
    if (ccTileIndex(x, TILE) !== i) continue;
    left = minNum(left, x);
    right = x + 1;
  }
  for (let y = b.top; y < b.bottom; y++) {
    if (ccTileIndex(y, TILE) !== j) continue;
    top = minNum(top, y);
    bottom = y + 1;
  }
  if (left >= right || top >= bottom) return { bounds: { left: b.left, top: b.top, right: b.left, bottom: b.top }, data: new Uint8Array(0) };
  if (left === b.left && right === b.right && top === b.top && bottom === b.bottom) return m;
  const w = right - left;
  const data = new Uint8Array(w * (bottom - top));
  for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) setByte(data, (y - top) * w + (x - left), maskAt(m, x, y));
  return { bounds: { left, top, right, bottom }, data };
}

/** Tile (i, j)'s clip in its own bitmap's coordinates. */
function localClip(i: number, j: number): IRect {
  const c = tileClip(i, j);
  const x0 = ccTileStart(i, TILE);
  const y0 = ccTileStart(j, TILE);
  return { left: c.left - x0, top: c.top - y0, right: c.right - x0, bottom: c.bottom - y0 };
}

/**
 * The coverage of the tile holding page pixel (x, y), cached per tile. cc rasters each tile with its bitmap origin subtracted
 * (a canvas translate the looper's offset is added to in float), so the shape is placed in the tile's coordinates as Skia maps
 * it, f32(edge + f32(offset - origin)), which decides the float rounding of the path, and the mask is moved back.
 */
function tileMaskAt(cache: TileMask[], sources: NineSource[], spread: ShadowShape, ox: number, oy: number, sigma: number, x: number, y: number, map: ShadowTransform): A8Mask {
  const i = ccTileIndex(x, TILE);
  const j = ccTileIndex(y, TILE);
  for (const t of cache) if (t.i === i && t.j === j) return t.mask;
  const x0 = ccTileStart(i, TILE);
  const y0 = ccTileStart(j, TILE);
  // The tile translate concatenated with the box's matrix, then the looper's offset pre-translated (SkM44 preTranslate).
  const m: ShadowTransform = { sx: map.sx, sy: map.sy, tx: f32(f32(map.sx * ox) + f32(map.tx - x0)), ty: f32(f32(map.sy * oy) + f32(map.ty - y0)), layered: map.layered };
  const own = ownPixels(i, j);
  const need: IRect = { left: own.left - x0, top: own.top - y0, right: own.right - x0, bottom: own.bottom - y0 };
  const mask = tileCrop(moveMask(coverageOf(spread, m, sigma, localClip(i, j), need, sources), x0, y0), i, j);
  cache.push({ i, j, mask });
  return mask;
}

/** Tile 0 of an axis holds every pixel before its first boundary, so its own pixels reach this far back. */
const TILE_ZERO_REACH = 1073741824;

/** The first pixel ccTileIndex places in tile i of an axis. */
function firstPixelOf(i: number): number {
  let v = ccTileStart(i, TILE);
  while (ccTileIndex(v, TILE) < i) v++;
  return v;
}

/** The page pixels ccTileIndex places in tile (i, j): the only ones tileCrop keeps of its mask. */
function ownPixels(i: number, j: number): IRect {
  return {
    left: i === 0 ? -TILE_ZERO_REACH : firstPixelOf(i),
    top: j === 0 ? -TILE_ZERO_REACH : firstPixelOf(j),
    right: firstPixelOf(i + 1),
    bottom: firstPixelOf(j + 1),
  };
}

/**
 * The outer shadows of a snapped border box (edges in page device px, outer radii from paint-radius.ts), composited into one
 * premultiplied layer in reverse list order (the first shadow on top), clipped out of the border box (inset 1 device px when the
 * background is opaque). Inset shadows and fully obscured ones (no offset, blur or spread) are skipped.
 */
export function outerShadowLayer(left: number, top: number, right: number, bottom: number, radii: readonly number[], opaqueBackground: boolean, shadows: readonly ShadowInput[], dpr: number, faults: ShadowFaults): ShadowLayer {
  return outerLayer(left, top, right, bottom, radii, opaqueBackground, shadows, dpr, faults, null, IDENTITY_SHADOW_TRANSFORM);
}

/** outerShadowLayer as the device shows it: each shadow blitted onto the backdrop as Chrome blits it, encoded over it. */
export function outerShadowLayerOver(left: number, top: number, right: number, bottom: number, radii: readonly number[], opaqueBackground: boolean, shadows: readonly ShadowInput[], dpr: number, faults: ShadowFaults, backdrop: readonly BackdropFill[]): ShadowLayer {
  return outerLayer(left, top, right, bottom, radii, opaqueBackground, shadows, dpr, faults, backdrop, IDENTITY_SHADOW_TRANSFORM);
}

/**
 * outerShadowLayer of a box drawn under its own scale and translate (BoxPainterBase's looper respects transforms: the offset is a
 * canvas translate in the box's coordinates and the blur mask filter maps its sigma by the CTM), in page device px.
 */
export function outerShadowLayerMapped(left: number, top: number, right: number, bottom: number, radii: readonly number[], opaqueBackground: boolean, shadows: readonly ShadowInput[], dpr: number, faults: ShadowFaults, map: ShadowTransform): ShadowLayer {
  return outerLayer(left, top, right, bottom, radii, opaqueBackground, shadows, dpr, faults, null, map);
}

/** outerShadowLayerMapped as the device shows it, encoded over the backdrop as outerShadowLayerOver is. */
export function outerShadowLayerOverMapped(left: number, top: number, right: number, bottom: number, radii: readonly number[], opaqueBackground: boolean, shadows: readonly ShadowInput[], dpr: number, faults: ShadowFaults, backdrop: readonly BackdropFill[], map: ShadowTransform): ShadowLayer {
  return outerLayer(left, top, right, bottom, radii, opaqueBackground, shadows, dpr, faults, backdrop, map);
}

function outerLayer(left: number, top: number, right: number, bottom: number, radii: readonly number[], opaqueBackground: boolean, shadows: readonly ShadowInput[], dpr: number, faults: ShadowFaults, backdrop: readonly BackdropFill[] | null, map: ShadowTransform): ShadowLayer {
  if (!(map.sx > 0) || !(map.sy > 0)) throw new Error('paint-shadow: a shadow transform scale is not positive');
  const rounded = hasRoundedCorner(radii);
  const border: ShadowShape = { left, top, right, bottom, radii: rounded ? radii : [0, 0, 0, 0, 0, 0, 0, 0] };
  const shapes: ShadowShape[] = [];
  const spreads: ShadowShape[] = [];
  const offsets: number[] = [];
  const sigmas: number[] = [];
  let bounds: IRect | null = null;
  for (const sh of shadows) {
    const z = zoomed(sh, dpr, faults);
    const spread = spreadShape(left, top, right, bottom, border.radii, at(z, 3), faults);
    const shape = offsetShape(spread, at(z, 0), at(z, 1));
    shapes.push(shape);
    spreads.push(spread);
    offsets.push(at(z, 0));
    offsets.push(at(z, 1));
    const sigma = xformedSigma(at(z, 4), map);
    sigmas.push(sigma);
    const obscured = sh.x === 0 && sh.y === 0 && sh.blur === 0 && sh.spread === 0;
    if (!sh.inset && !obscured && shapeType(shape) !== 'empty') bounds = union(bounds, reach(mapShape(shape, map), sigma));
  }
  if (bounds === null) return { left: 0, top: 0, right: 0, bottom: 0, rgba: new Uint8Array(0) };
  const b = bounds;
  // ClipToBorderEdge: the border box, inset by one device px when the background is opaque, clipped out.
  const inset = opaqueBackground ? 1 : 0;
  const clipOut = spreadShape(left, top, right, bottom, border.radii, -inset, NO_SHADOW_FAULTS);
  const identity = isTranslate(map) && map.tx === 0 && map.ty === 0;
  const deviceClipOut = mapShape(clipOut, map);
  // Every shadow leaves the wholly clipped-out middle at 0 and its backdrop unblitted, which encodes to 0: none of it is computed.
  const skip = faults.shadowNotClippedOut ? [] : clippedMiddle(identity ? clipOut : deviceClipOut, b);
  const band = bandOf(b, skip);
  const layer = new Uint8Array(4 * width(b) * height(b));
  const back = backdropBytes(backdrop, b, band);
  const over = backdropBytes(backdrop, b, band);
  for (let k = shadows.length - 1; k >= 0; k--) {
    const sh = shadows[k] as ShadowInput;
    const shape = shapes[k] as ShadowShape;
    const sigma = at(sigmas, k);
    if (sh.inset || (sh.x === 0 && sh.y === 0 && sh.blur === 0 && sh.spread === 0) || shapeType(shape) === 'empty' || sh.a === 0) continue;
    const spread = spreads[k] as ShadowShape;
    const ox = at(offsets, 2 * k);
    const oy = at(offsets, 2 * k + 1);
    const cache: TileMask[] = [];
    const sources: NineSource[] = [];
    const coverage = (x: number, y: number): number => {
      const m = tileMaskAt(cache, sources, spread, ox, oy, sigma, x, y, map);
      const c = maskAt(m, x, y);
      if (c === 0 || faults.shadowNotClippedOut) return c;
      if (!rounded && identity) return x >= clipOut.left && x < clipOut.right && y >= clipOut.top && y < clipOut.bottom ? 0 : c;
      return mulDiv255Round(c, 255 - shapeCoverage(deviceClipOut, x, y));
    };
    for (const region of band) compositeOnto(layer, over, b, region, sh, coverage);
  }
  // A layered box's shadows reach the backdrop in one platform composite, which rounds as Chrome's layer composite does.
  return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, rgba: map.layered ? layer : layerValues(layer, over, back, b, band) };
}

/**
 * The pixels of bounds a clip-out shape covers wholly, as rects: inside its edges and outside every rounded corner's box (a pixel
 * is in one only when it is near both of the corner's edges), so the coverage callback answers 0 there for every shadow
 * (shapeCoverage 255, or the rect test). The rows clear of the corners at full width, and the columns clear of them at full height.
 */
function clippedMiddle(s: ShadowShape, bounds: IRect): IRect[] {
  const left = ceilInt(s.left);
  const right = floorOf(s.right);
  const top = ceilInt(s.top);
  const bottom = floorOf(s.bottom);
  const innerLeft = ceilInt(s.left + maxNum(at(s.radii, 0), at(s.radii, 3)));
  const innerRight = floorOf(s.right - maxNum(at(s.radii, 1), at(s.radii, 2)));
  const innerTop = ceilInt(s.top + maxNum(at(s.radii, 4), at(s.radii, 5)));
  const innerBottom = floorOf(s.bottom - maxNum(at(s.radii, 7), at(s.radii, 6)));
  const out: IRect[] = [];
  const rows: IRect = { left, top: innerTop, right, bottom: innerBottom };
  const columns: IRect = { left: innerLeft, top, right: innerRight, bottom };
  for (const r of [rows, columns]) {
    const c = intersectRect(r, bounds);
    if (c.left < c.right && c.top < c.bottom) out.push(c);
  }
  return out;
}

function intersectRect(a: IRect, b: IRect): IRect {
  return { left: maxNum(a.left, b.left), top: maxNum(a.top, b.top), right: minNum(a.right, b.right), bottom: minNum(a.bottom, b.bottom) };
}

/** bounds less each rect of skip, as non-overlapping rects: what remains of each piece above, below, left and right of a skip rect. */
function bandOf(bounds: IRect, skip: readonly IRect[]): IRect[] {
  let pieces: IRect[] = [bounds];
  for (const s of skip) {
    const next: IRect[] = [];
    for (const p of pieces) {
      const c = intersectRect(p, s);
      if (!(c.left < c.right && c.top < c.bottom)) {
        next.push(p);
        continue;
      }
      const above: IRect = { left: p.left, top: p.top, right: p.right, bottom: c.top };
      const below: IRect = { left: p.left, top: c.bottom, right: p.right, bottom: p.bottom };
      const before: IRect = { left: p.left, top: c.top, right: c.left, bottom: c.bottom };
      const after: IRect = { left: c.right, top: c.top, right: p.right, bottom: c.bottom };
      for (const r of [above, below, before, after]) {
        if (r.left < r.right && r.top < r.bottom) next.push(r);
      }
    }
    pieces = next;
  }
  return pieces;
}

/**
 * The inset shadows of a box (snapped border box edges and border widths in device px, padding-edge radii from paint-radius.ts),
 * composited into one premultiplied layer over the padding box in reverse list order, each clipped to the padding box: the
 * blurred rect-with-hole of AreaCastingShadowInHole around the hole (the padding box shrunk by the spread and offset), or the
 * whole padding box when the hole is empty.
 */
export function insetShadowLayer(left: number, top: number, right: number, bottom: number, borders: readonly number[], innerRadii: readonly number[], shadows: readonly ShadowInput[], dpr: number, faults: ShadowFaults): ShadowLayer {
  return insetLayer(left, top, right, bottom, borders, innerRadii, shadows, dpr, faults, null);
}

/** insetShadowLayer as the device shows it: each shadow blitted onto the backdrop (with the box's own background) as Chrome blits it, encoded over it. */
export function insetShadowLayerOver(left: number, top: number, right: number, bottom: number, borders: readonly number[], innerRadii: readonly number[], shadows: readonly ShadowInput[], dpr: number, faults: ShadowFaults, backdrop: readonly BackdropFill[]): ShadowLayer {
  return insetLayer(left, top, right, bottom, borders, innerRadii, shadows, dpr, faults, backdrop);
}

function insetLayer(left: number, top: number, right: number, bottom: number, borders: readonly number[], innerRadii: readonly number[], shadows: readonly ShadowInput[], dpr: number, faults: ShadowFaults, backdrop: readonly BackdropFill[] | null): ShadowLayer {
  if (borders.length !== 4) throw new Error(`paint-shadow: ${borders.length} border widths, not 4`);
  const pl = left + at(borders, 3);
  const pt = top + at(borders, 0);
  const pr = maxNum(pl, right - at(borders, 1));
  const pb = maxNum(pt, bottom - at(borders, 2));
  const b: IRect = { left: pl, top: pt, right: pr, bottom: pb };
  const rounded = hasRoundedCorner(innerRadii);
  const bounds: ShadowShape = { left: pl, top: pt, right: pr, bottom: pb, radii: rounded ? innerRadii : [0, 0, 0, 0, 0, 0, 0, 0] };
  if (width(b) === 0 || height(b) === 0) return { left: pl, top: pt, right: pl, bottom: pt, rgba: new Uint8Array(0) };
  const layer = new Uint8Array(4 * width(b) * height(b));
  const back = backdropBytes(backdrop, b, [b]);
  const over = backdropBytes(backdrop, b, [b]);
  const clipAt = (x: number, y: number): number => (rounded ? shapeCoverage(bounds, x, y) : 255);
  for (let k = shadows.length - 1; k >= 0; k--) {
    const sh = shadows[k] as ShadowInput;
    if (!sh.inset || (sh.x === 0 && sh.y === 0 && sh.blur === 0 && sh.spread === 0) || sh.a === 0) continue;
    const z = zoomed(sh, dpr, faults);
    const ox = at(z, 0);
    const oy = at(z, 1);
    const blur = at(z, 2);
    const spread = at(z, 3);
    const sigma = at(z, 4);
    const hole = spreadShape(pl, pt, pr, pb, bounds.radii, faults.spreadIgnored ? 0 : -spread, NO_SHADOW_FAULTS);
    if (shapeType(hole) === 'empty') {
      compositeOnto(layer, over, b, b, sh, (x, y) => mulDiv255Round(shapeCoverage(bounds, x, y), 255));
      continue;
    }
    // AreaCastingShadowInHole: the padding box outset by the blur (and by a negative spread), united with itself moved back
    // by the offset.
    const grow = spread < 0 ? f32(blur - spread) : blur;
    const l0 = f32(pl - grow);
    const t0 = f32(pt - grow);
    const r0 = f32(pr + grow);
    const b0 = f32(pb + grow);
    const outer: ShadowShape = { left: minNum(l0, f32(l0 - ox)), top: minNum(t0, f32(t0 - oy)), right: maxNum(r0, f32(r0 - ox)), bottom: maxNum(b0, f32(b0 - oy)), radii: [0, 0, 0, 0, 0, 0, 0, 0] };
    const cache: TileMask[] = [];
    compositeOnto(layer, over, b, b, sh, (x, y) => {
      const i = ccTileIndex(x, TILE);
      const j = ccTileIndex(y, TILE);
      let m: A8Mask | null = null;
      for (const t of cache) if (t.i === i && t.j === j) m = t.mask;
      if (m === null) {
        // In the tile's coordinates, as tileMaskAt places an outer shadow.
        const x0 = ccTileStart(i, TILE);
        const y0 = ccTileStart(j, TILE);
        const dx = f32(ox - x0);
        const dy = f32(oy - y0);
        const shape = offsetShape(outer, dx, dy);
        const lb: IRect = { left: b.left - x0, top: b.top - y0, right: b.right - x0, bottom: b.bottom - y0 };
        // The raster clip: the padding box (ClipContouredRect or Clip) within the tile.
        const lc = localClip(i, j);
        const clip: IRect = { left: maxNum(lb.left, lc.left), top: maxNum(lb.top, lc.top), right: minNum(lb.right, lc.right), bottom: minNum(lb.bottom, lc.bottom) };
        const tm: ShadowTransform = { sx: 1, sy: 1, tx: dx, ty: dy, layered: false };
        const local = !(sigma > 0) || hasNoBlur(sigma) ? rasterMask(devicePath(outer, hole, tm), shape, offsetShape(hole, dx, dy), lb, clip, false) : pathBlur(outer, hole, tm, sigma, clip);
        m = tileCrop(moveMask(local, x0, y0), i, j);
        cache.push({ i, j, mask: m });
      }
      return mulDiv255Round(maskAt(m, x, y), clipAt(x, y));
    });
  }
  return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, rgba: layerValues(layer, over, back, b, [b]) };
}

// ---------------------------------------------------------------------------------------------------------------------
// text-shadow (TXT-FX) on one line of Ahem text.

/** An Ahem glyph's source A8 mask: each pixel's area coverage of the ink box (Core Text's fringe is not modelled; see textShadowLayerOver). */
function glyphMask(left: number, top: number, right: number, bottom: number): A8Mask {
  const b = roundOut(left, top, right, bottom);
  const data = new Uint8Array(width(b) * height(b));
  let k = 0;
  for (let y = b.top; y < b.bottom; y++) {
    const cy = minNum(y + 1, bottom) - maxNum(y, top);
    for (let x = b.left; x < b.right; x++) {
      const cx = minNum(x + 1, right) - maxNum(x, left);
      setByte(data, k, cx > 0 && cy > 0 ? floorOf(cx * cy * 255 + 0.5) : 0);
      k++;
    }
  }
  return { bounds: b, data };
}

/**
 * The text shadows of one line of Ahem text (its code points, pen xs and baseline in page device px, its zoomed font size), composited
 * as the device shows them: over the backdrop, as outerShadowLayerOver encodes a layer. Blink draws the line once per shadow, last
 * first, through cc::DrawLooper (text_painter.cc CreateDrawLooper, draw_looper.cc Layer::Apply): translated by the zoomed offset, in
 * the shadow colour, and with a blur mask filter of sigma = blur / 2 when the blur is not zero. Skia's CPU text path
 * (SkGlyphRunPainter.cpp prepare_for_direct_mask_drawing) places each glyph at x rounded down to a quarter pixel after adding 1/8 and
 * at y rounded to a whole pixel; the strike's scaler context blurs each glyph's own A8 image (SkScalerContext::getImage, filterMask,
 * SkBlurMask::BoxBlur, without the gamma preblend), and Draw::paintMasks blits each glyph's mask on its own. Core Text grows a glyph's
 * left, right and top edges by a size-dependent fringe that is not modelled, so only pixels whose blur reads none of those edges
 * equal Chrome's (packages/parity/test/text-shadow-native.test.ts).
 */
export function textShadowLayerOver(cps: readonly number[], xs: readonly number[], size: number, baseline: number, shadows: readonly ShadowInput[], dpr: number, faults: ShadowFaults, backdrop: readonly BackdropFill[]): ShadowLayer {
  return textShadowLayerOverTexts(cps, xs, size, baseline, shadows, dpr, faults, backdrop, []);
}

/**
 * One line of Ahem text that paints before a shadowed line and may lie under its shadows (TXT-FX): its code points, pens and baseline
 * in page device px, its zoomed font size, its shadows in list order, and its glyphs' opaque sRGB colour.
 */
export type TextLinePaint = {
  readonly cps: readonly number[];
  readonly xs: readonly number[];
  readonly size: number;
  readonly baseline: number;
  readonly shadows: readonly ShadowInput[];
  readonly r: number;
  readonly g: number;
  readonly b: number;
  /** The glyph colour lies outside sRGB (ShadowInput.wide). */
  readonly wide: boolean;
};

/** The masks of one shadow of a line of Ahem ink, a glyph each, as Skia's text path blits them (see textShadowLayerOver). */
function lineShadowMasks(ink: readonly GlyphInk[], baseline: number, sh: ShadowInput, dpr: number, faults: ShadowFaults): A8Mask[] {
  const z = zoomed(sh, dpr, faults);
  const sigma = at(z, 4);
  const y = floorOf(f32(f32(baseline + at(z, 1)) + 0.5));
  const out: A8Mask[] = [];
  for (const g of ink) {
    const x = floorOf(f32(f32(g.left + at(z, 0)) + 0.125) * 4) / 4;
    const src = glyphMask(x, y - (baseline - g.top), x + (g.right - g.left), y + (g.bottom - baseline));
    out.push(sigma > 0 && !hasNoBlur(sigma) ? boxBlur(src, sigma, NO_BLUR) : src);
  }
  return out;
}

/**
 * textShadowLayerOver over the backdrop and the lines of text painted before it (under, in paint order): Chrome paints each of
 * those lines' shadows, last first, then its glyphs (a glyph is drawn as a shadow of no offset or blur in its colour) over the
 * backdrop, and then this line's shadows over all of that. The device shows the earlier lines' own layers (encoded over what lies
 * under them) and their text views beneath this layer, so each pixel is encoded over Chrome's bytes there, and where an earlier
 * glyph has ink and this layer paints, as the opaque Chrome colour: the text view's glyph edge is the platform's, not Skia's.
 * The earlier glyphs are area coverage of their ink boxes, like this line's masks (glyphMask), so the bytes are Chrome's in their
 * interiors and on their bottom edges; within the Core Text fringe on their left, right and top edges (docs/decisions.md, the
 * T093 glyph-edge ruling, up to 1.5 device px) they are not, as no native glyph is, and the parity samples keep SAMPLE_INSET_DEVICE_PX
 * clear of every glyph box there.
 */
export function textShadowLayerOverTexts(cps: readonly number[], xs: readonly number[], size: number, baseline: number, shadows: readonly ShadowInput[], dpr: number, faults: ShadowFaults, backdrop: readonly BackdropFill[], under: readonly TextLinePaint[]): ShadowLayer {
  const ink = ahemLineInk(cps, xs, size, baseline);
  const masks: A8Mask[] = [];
  let bounds: IRect | null = null;
  for (let k = shadows.length - 1; k >= 0; k--) {
    const sh = shadows[k] as ShadowInput;
    if (sh.inset) throw new Error('paint-shadow: a text shadow is never inset');
    if (sh.a === 0) continue;
    for (const m of lineShadowMasks(ink, baseline, sh, dpr, faults)) {
      masks.push(m);
      if (width(m.bounds) > 0 && height(m.bounds) > 0) bounds = union(bounds, m.bounds);
    }
  }
  if (bounds === null) return { left: 0, top: 0, right: 0, bottom: 0, rgba: new Uint8Array(0) };
  const b = bounds;
  const layer = new Uint8Array(4 * width(b) * height(b));
  const back = backdropBytes(backdrop, b, [b]);
  const glyphInk = new Uint8Array(under.length === 0 ? 0 : width(b) * height(b));
  for (const u of under) {
    if (!isByte(u.r) || !isByte(u.g) || !isByte(u.b)) throw new Error(`paint-shadow: a text colour ${u.r},${u.g},${u.b} is not RGB8`);
    const uInk = ahemLineInk(u.cps, u.xs, u.size, u.baseline);
    for (let k = u.shadows.length - 1; k >= 0; k--) {
      const sh = u.shadows[k] as ShadowInput;
      if (sh.inset) throw new Error('paint-shadow: a text shadow is never inset');
      if (sh.a === 0) continue;
      const shMasks = lineShadowMasks(uInk, u.baseline, sh, dpr, faults);
      for (let n = 0; n < shMasks.length; n++) {
        const m = shMasks[n] as A8Mask;
        compositeOnto(back, new Uint8Array(0), b, m.bounds, sh, (x, y) => maskAt(m, x, y));
      }
    }
    const glyph: ShadowInput = { inset: false, x: 0, y: 0, blur: 0, spread: 0, r: u.r, g: u.g, b: u.b, a: 255, wide: u.wide };
    const glyphMasks = lineShadowMasks(uInk, u.baseline, glyph, dpr, faults);
    for (let n = 0; n < glyphMasks.length; n++) {
      const m = glyphMasks[n] as A8Mask;
      compositeOnto(back, new Uint8Array(0), b, m.bounds, glyph, (x, y) => maskAt(m, x, y));
      markInk(glyphInk, b, m);
    }
  }
  const over = copyBytes(back);
  let i = 0;
  for (let k = shadows.length - 1; k >= 0; k--) {
    const sh = shadows[k] as ShadowInput;
    if (sh.a === 0) continue;
    for (let n = 0; n < ink.length; n++) {
      const m = masks[i] as A8Mask;
      i++;
      compositeOnto(layer, over, b, m.bounds, sh, (x, y) => maskAt(m, x, y));
    }
  }
  if (under.length === 0) return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, rgba: layerValues(layer, over, back, b, [b]) };
  // Where an earlier glyph has ink, the layer pixel is opaque wherever it paints at all.
  for (let p = 0; p < glyphInk.length; p++) if (byteAt(glyphInk, p) !== 0 && byteAt(layer, 4 * p + 3) !== 0) setByte(layer, 4 * p + 3, 255);
  return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, rgba: layerValues(layer, over, back, b, [b]) };
}

/** Marks every pixel of bounds where a mask has coverage. */
function markInk(marks: Uint8Array, bounds: IRect, m: A8Mask): void {
  const y0 = maxNum(bounds.top, m.bounds.top);
  const y1 = minNum(bounds.bottom, m.bounds.bottom);
  const x0 = maxNum(bounds.left, m.bounds.left);
  const x1 = minNum(bounds.right, m.bounds.right);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) if (maskAt(m, x, y) !== 0) setByte(marks, (y - bounds.top) * width(bounds) + (x - bounds.left), 1);
  }
}

function copyBytes(xs: Uint8Array): Uint8Array {
  const out = new Uint8Array(xs.length);
  for (let i = 0; i < xs.length; i++) setByte(out, i, byteAt(xs, i));
  return out;
}
