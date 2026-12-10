// PNT1 paint-shadow.ts: the shadow shapes (Blink's corner correction with the coverage factor, ConstrainRadii), the Skia path a
// shape takes, the A8 colour blit (measured exact against Chrome 145: approxMulDiv255 of the premultiplied colour, then the
// destination scaled by 256 - alpha), the clip-out of outer shadows, the inset layer, the planted faults, and the committed paint
// vectors the translated Swift and Kotlin reproduce bit for bit (translate/test/paint-roots.test.ts).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { BackdropFill, ShadowInput, ShadowLayer } from '../src/paint-shadow.ts';
import { backdropAt, blurredCoverage, encodeOver, IDENTITY_SHADOW_TRANSFORM, insetShadowLayer, insetShadowLayerOver, NO_SHADOW_FAULTS, outerShadowLayer, outerShadowLayerMapped, outerShadowLayerOver, outerShadowLayerOverMapped, platformOver, shadowTransform, shapeCoverage, shapeType, spreadShape, textShadowLayerOver, textShadowLayerOverTexts } from '../src/paint-shadow.ts';
import type { TransformOp } from '../src/rt-interpolate.ts';
import { opacityAlpha8 } from '../src/paint.ts';

const SQUARE = [0, 0, 0, 0, 0, 0, 0, 0];
const shadow = (o: Partial<ShadowInput>): ShadowInput => ({ inset: false, x: 0, y: 0, blur: 0, spread: 0, r: 0, g: 0, b: 0, a: 255, wide: false, ...o });
const px = (l: ShadowLayer, x: number, y: number): number[] => {
  const i = 4 * ((y - l.top) * (l.right - l.left) + (x - l.left));
  return Array.from(l.rgba.slice(i, i + 4));
};

describe('paint-shadow: shapes', () => {
  it('outsets a rect by the spread and keeps it square', () => {
    expect(spreadShape(10, 10, 30, 22, SQUARE, 2, NO_SHADOW_FAULTS)).toEqual({ left: 8, top: 8, right: 32, bottom: 24, radii: SQUARE });
    expect(spreadShape(10, 10, 30, 22, SQUARE, -1.5, NO_SHADOW_FAULTS)).toEqual({ left: 11.5, top: 11.5, right: 28.5, bottom: 20.5, radii: SQUARE });
  });
  it('corrects each rounded corner by css-backgrounds-3 §7.1.1 with the coverage factor (ShadowContourFollowsBorder, stable at 145)', () => {
    // A 10 px radius on a 100 x 100 box spread by 20: coverage 0.2, ratio 0.5: 10 + 20 (1 - 0.125 (1 - 0.008)) = 27.52.
    const s = spreadShape(0, 0, 100, 100, [10, 10, 10, 10, 10, 10, 10, 10], 20, NO_SHADOW_FAULTS);
    expect(s.radii[0]).toBe(Math.fround(10 + 20 * (1 - 0.125 * (1 - 0.2 ** 3))));
    // A radius above the spread grows by the spread; a negative spread (an inset hole) shrinks it and never below 0.
    expect(spreadShape(0, 0, 100, 100, [30, 30, 30, 30, 30, 30, 30, 30], 20, NO_SHADOW_FAULTS).radii[0]).toBe(50);
    expect(spreadShape(0, 0, 100, 100, [4, 4, 4, 4, 4, 4, 4, 4], -6, NO_SHADOW_FAULTS).radii[0]).toBe(0);
  });
  it('classifies shapes as Skia does: rect, simple, oval, nine-patch and complex', () => {
    expect(shapeType({ left: 0, top: 0, right: 10, bottom: 8, radii: SQUARE })).toBe('rect');
    expect(shapeType({ left: 0, top: 0, right: 10, bottom: 8, radii: [2, 2, 2, 2, 2, 2, 2, 2] })).toBe('simple');
    expect(shapeType({ left: 0, top: 0, right: 10, bottom: 10, radii: [5, 5, 5, 5, 5, 5, 5, 5] })).toBe('oval');
    expect(shapeType({ left: 0, top: 0, right: 20, bottom: 10, radii: [4, 2, 2, 4, 3, 3, 1, 1] })).toBe('nine-patch');
    expect(shapeType({ left: 0, top: 0, right: 20, bottom: 10, radii: [4, 1.5, 0, 2, 2, 1.5, 0, 3] })).toBe('complex');
  });
  it('covers whole pixels fully, fractional edges by area and corners by their arc', () => {
    const r = { left: 0.5, top: 0, right: 4, bottom: 4, radii: SQUARE };
    expect(shapeCoverage(r, 1, 1)).toBe(255);
    expect(shapeCoverage(r, 0, 1)).toBe(128);
    expect(shapeCoverage(r, 5, 1)).toBe(0);
    const c = { left: 0, top: 0, right: 8, bottom: 8, radii: [4, 4, 4, 4, 4, 4, 4, 4] };
    expect(shapeCoverage(c, 0, 0)).toBe(0);
    expect(shapeCoverage(c, 3, 3)).toBe(255);
  });
  it('answers a corner pixel wholly inside or outside its arc without sampling it, as all 256 samples would', () => {
    // Each sample inside the rect and every rounded corner's ellipse, counted as the supersampled coverage counts them.
    type Shape = { left: number; top: number; right: number; bottom: number; radii: readonly number[] };
    const inside = (s: Shape, x: number, y: number): boolean => {
      if (x < s.left || x >= s.right || y < s.top || y >= s.bottom) return false;
      for (let k = 0; k < 4; k++) {
        const rx = s.radii[k] as number;
        const ry = s.radii[k + 4] as number;
        if (!(rx > 0 && ry > 0)) continue;
        const cx = k === 1 || k === 2 ? s.right - rx : s.left + rx;
        const cy = k === 2 || k === 3 ? s.bottom - ry : s.top + ry;
        const beyond = (k === 1 || k === 2 ? x > cx : x < cx) && (k === 2 || k === 3 ? y > cy : y < cy);
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (beyond && nx * nx + ny * ny > 1) return false;
      }
      return true;
    };
    const sampled = (s: Shape, x: number, y: number): number => {
      let n = 0;
      for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) if (inside(s, x + (i + 0.5) / 16, y + (j + 0.5) / 16)) n++;
      return n === 256 ? 255 : Math.floor((n * 255) / 256 + 0.5);
    };
    const shapes: Shape[] = [
      { left: 0, top: 0, right: 90, bottom: 60, radii: [42, 42, 42, 42, 42, 42, 42, 42] },
      { left: 0.25, top: 1.5, right: 70.75, bottom: 50.5, radii: [30.5, 12, 0, 7.25, 20, 12, 0, 33.75] },
      { left: -3.1, top: 2.7, right: 40.9, bottom: 30.2, radii: [22, 22, 22, 22, 13.75, 13.75, 13.75, 13.75] },
      { left: 0, top: 0, right: 9, bottom: 9, radii: [0.5, 3, 4.5, 4.5, 0.5, 3, 4.5, 4.5] },
    ];
    for (const s of shapes) {
      for (let y = Math.floor(s.top) - 1; y <= Math.ceil(s.bottom); y++) {
        for (let x = Math.floor(s.left) - 1; x <= Math.ceil(s.right); x++) expect(shapeCoverage(s, x, y), `${JSON.stringify(s)} at ${x},${y}`).toBe(sampled(s, x, y));
      }
    }
  });
});

describe('paint-shadow: layers', () => {
  it('blits a colour through the coverage as Chrome 145 does (SkOpts blit_mask_d32_a8_general, measured exact)', () => {
    // A 1 px blur of a 20 x 20 box: a black shadow at alpha 128 over coverage c gives premultiplied alpha (128 (c + 1)) >> 8.
    const l = outerShadowLayer(10, 10, 30, 30, SQUARE, true, [shadow({ blur: 1, a: 128 })], 1, NO_SHADOW_FAULTS);
    const cov = blurredCoverage({ left: 10, top: 10, right: 30, bottom: 30, radii: SQUARE }, 0.5, { left: -1e6, top: -1e6, right: 1e6, bottom: 1e6 });
    const c = cov.data[(20 - cov.bounds.top) * (cov.bounds.right - cov.bounds.left) + (9 - cov.bounds.left)] as number;
    expect(c).toBeGreaterThan(0);
    expect(px(l, 9, 20)).toEqual([0, 0, 0, Math.floor((128 * (c + 1)) / 256)]);
  });
  it('clips an outer shadow out of the border box, inset by one device px when the background is opaque', () => {
    const opaque = outerShadowLayer(10, 10, 30, 30, SQUARE, true, [shadow({ spread: 3 })], 1, NO_SHADOW_FAULTS);
    expect(px(opaque, 10, 20)[3]).toBe(255);
    expect(px(opaque, 11, 20)[3]).toBe(0);
    const clear = outerShadowLayer(10, 10, 30, 30, SQUARE, false, [shadow({ spread: 3 })], 1, NO_SHADOW_FAULTS);
    expect(px(clear, 10, 20)[3]).toBe(0);
    expect(px(clear, 9, 20)[3]).toBe(255);
  });
  it('paints the first shadow on top', () => {
    const l = outerShadowLayer(10, 10, 30, 30, SQUARE, false, [shadow({ spread: 2, r: 255 }), shadow({ spread: 4, b: 255 })], 1, NO_SHADOW_FAULTS);
    expect(px(l, 9, 20)).toEqual([255, 0, 0, 255]);
    expect(px(l, 7, 20)).toEqual([0, 0, 255, 255]);
  });
  it('an inset shadow fills the padding box around its hole; an empty hole fills it all', () => {
    const l = insetShadowLayer(10, 10, 40, 30, [2, 2, 2, 2], SQUARE, [shadow({ inset: true, spread: 4 })], 1, NO_SHADOW_FAULTS);
    expect([l.left, l.top, l.right, l.bottom]).toEqual([12, 12, 38, 28]);
    expect(px(l, 13, 20)[3]).toBe(255);
    expect(px(l, 25, 20)[3]).toBe(0);
    const full = insetShadowLayer(10, 10, 40, 30, [0, 0, 0, 0], SQUARE, [shadow({ inset: true, spread: 30 })], 1, NO_SHADOW_FAULTS);
    expect(px(full, 25, 20)[3]).toBe(255);
  });
  it('each planted fault changes a layer that exercises it', () => {
    const one = [shadow({ x: 2, y: 3, blur: 4, spread: 2, a: 200 })];
    const base = outerShadowLayer(10, 10, 30, 30, SQUARE, true, one, 2, NO_SHADOW_FAULTS);
    for (const f of ['spreadIgnored', 'sigmaHalfBlur', 'shadowNotClippedOut'] as const) {
      expect(outerShadowLayer(10, 10, 30, 30, SQUARE, true, one, 2, { ...NO_SHADOW_FAULTS, [f]: true }), f).not.toEqual(base);
    }
  });
});

const fill = (left: number, top: number, right: number, bottom: number, radii: readonly number[], r: number, g: number, b: number, a: number): BackdropFill => ({ left, top, right, bottom, radii, r, g, b, a });

/** Chrome's pixel: every shadow's own layer (the single-shadow plain layer holds exactly its blit terms) blitted onto the backdrop in reverse order. */
function chromeOver(layers: readonly ShadowLayer[], back: readonly number[], x: number, y: number): number[] {
  const d = [...back];
  for (let k = layers.length - 1; k >= 0; k--) {
    const l = layers[k] as ShadowLayer;
    if (x < l.left || x >= l.right || y < l.top || y >= l.bottom) continue;
    const s = px(l, x, y);
    for (let c = 0; c < 3; c++) d[c] = (s[c] as number) + Math.floor(((d[c] as number) * (256 - (s[3] as number))) / 256);
  }
  return d;
}

describe('paint-shadow: a colour outside sRGB', () => {
  it('blits through the raster pipeline lerp, each channel colour x coverage / 255 rounded, where the legacy blit floors', () => {
    const blue = { x: 2, y: 2, blur: 6, r: 43, g: 127, b: 255 };
    const wide = outerShadowLayer(4, 4, 24, 20, SQUARE, true, [shadow({ ...blue, wide: true })], 2, NO_SHADOW_FAULTS);
    const legacy = outerShadowLayer(4, 4, 24, 20, SQUARE, true, [shadow(blue)], 2, NO_SHADOW_FAULTS);
    let partial = 0;
    let differ = 0;
    for (let y = wide.top; y < wide.bottom; y++) for (let x = wide.left; x < wide.right; x++) {
      const [r, g, b, c] = px(wide, x, y) as [number, number, number, number];
      if (c === 0 || c === 255) continue;
      partial++;
      expect([r, g, b], `${x},${y}`).toEqual([43, 127, 255].map((v) => Math.round((v * c) / 255)));
      if (px(legacy, x, y).some((v, k) => v !== [r, g, b, c][k])) differ++;
    }
    expect(partial).toBeGreaterThan(100);
    expect(differ).toBeGreaterThan(0);
  });

  it('refuses a translucent one, which the colour parse refuses before it', () => {
    expect(() => outerShadowLayer(4, 4, 24, 20, SQUARE, true, [shadow({ blur: 4, b: 255, a: 128, wide: true })], 2, NO_SHADOW_FAULTS)).toThrow(/outside sRGB is opaque, not alpha 128/);
  });
});

describe('paint-shadow: the device layers over a backdrop', () => {
  it('rounds the platform composite to nearest, never on a tie', () => {
    expect(platformOver(0, 128, 200)).toBe(100);
    expect(platformOver(40, 90, 17)).toBe(40 + Math.round((17 * 165) / 255));
    expect(platformOver(0, 255, 255)).toBe(0);
    expect(platformOver(0, 0, 255)).toBe(255);
    for (let a = 0; a < 256; a++) for (let d = 0; d < 256; d++) expect(((2 * d * (255 - a)) % 510) === 255, `${a},${d}`).toBe(false);
  });
  it('encodes any colour over any backdrop as a valid premultiplied pixel that composites to it, the alpha nearest the layer', () => {
    let seed = 7;
    const rand = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % 256;
    };
    for (let n = 0; n < 20000; n++) {
      const c = [rand(), rand(), rand()];
      const b = [rand(), rand(), rand()];
      const a = rand();
      const e = encodeOver(c[0] as number, c[1] as number, c[2] as number, b[0] as number, b[1] as number, b[2] as number, a);
      const ea = e[3] as number;
      for (let k = 0; k < 3; k++) {
        expect(e[k]).toBeGreaterThanOrEqual(0);
        expect(e[k]).toBeLessThanOrEqual(ea);
        expect(platformOver(e[k] as number, ea, b[k] as number)).toBe(c[k]);
      }
    }
    // A black shadow at alpha 49 over 255: Chrome floors to 255 * 207 >> 8 = 206, the platform rounds 255 * 206 / 255 to 206 only
    // at alpha 49; at a darker Chrome colour the alpha moves up by one.
    expect(encodeOver(206, 206, 206, 255, 255, 255, 49)).toEqual([0, 0, 0, 49]);
    expect(encodeOver(205, 205, 205, 255, 255, 255, 49)).toEqual([0, 0, 0, 50]);
    expect(encodeOver(255, 255, 255, 255, 255, 255, 0)).toEqual([0, 0, 0, 0]);
    expect(() => encodeOver(256, 0, 0, 0, 0, 0, 0)).toThrow(/not 8-bit/);
    expect(() => encodeOver(0, 0, 0, 0, 0, -1, 0)).toThrow(/not 8-bit/);
    expect(() => encodeOver(0, 0, 0, 0, 0, 0, 0.5)).toThrow(/not 8-bit/);
  });
  it('paints the backdrop fills in order over the white root, each at its pixel centre, with Skia\'s solid-colour blit', () => {
    const stage = fill(0, 0, 40, 30, SQUARE, 43, 58, 74, 255);
    const tint = fill(2, 2, 14, 10, [3, 3, 3, 3, 3, 3, 3, 3], 200, 100, 20, 128);
    expect(backdropAt([], 5, 5)).toEqual([255, 255, 255]);
    expect(backdropAt([stage], 5, 5)).toEqual([43, 58, 74]);
    expect(backdropAt([stage], 45, 5)).toEqual([255, 255, 255]);
    // SkMulDiv255Round(200, 128) + ((43 * 128) >> 8) = 100 + 21.
    expect(backdropAt([stage, tint], 6, 6)).toEqual([121, 50 + 29, 10 + 37]);
    // The rounded corner leaves its corner pixel to the fill beneath; a clear fill paints nothing.
    expect(backdropAt([stage, tint], 2, 2)).toEqual([43, 58, 74]);
    expect(backdropAt([stage, fill(0, 0, 40, 30, SQUARE, 0, 0, 0, 0)], 5, 5)).toEqual([43, 58, 74]);
    expect(() => backdropAt([fill(0, 0, 4, 4, [1, 1], 0, 0, 0, 255)], 1, 1)).toThrow(/2 radii/);
    expect(() => backdropAt([fill(0, 0, 4, 4, SQUARE, 0, 0, 0, 255.5)], 1, 1)).toThrow(/not RGBA8/);
    expect(() => backdropAt([fill(0, 0, 4, 4, SQUARE, 256, 0, 0, 255)], 1, 1)).toThrow(/not RGBA8/);
  });
  // PNT1-opacity-b: native draws a folded fill as backdropAt over its ancestors and the fill itself. Device batch 3 (bf377f0a
  // packages/parity/out/device-failures-*.json) recorded Chrome's interior bytes for opacity-fold and opacity-web over the stage
  // rgb(40, 60, 80), and the native ones when the platform blended the translucent colour itself.
  it('gives the Chrome bytes device batch 3 recorded for the folded fills, which the platform blends missed', () => {
    const stage = fill(0, 0, 40, 40, SQUARE, 40, 60, 80, 255);
    const cases: readonly { id: string; c: readonly number[]; o: number; chrome: readonly number[]; ios: readonly number[]; android: readonly number[] }[] = [
      { id: 'of-a, ow-fold', c: [230, 80, 40], o: 0.3, chrome: [96, 65, 67], ios: [97, 66, 68], android: [97, 66, 68] },
      { id: 'of-d', c: [250, 220, 60], o: 1 / 3, chrome: [109, 113, 73], ios: [110, 113, 73], android: [110, 113, 73] },
      { id: 'of-j', c: [90, 200, 230], o: 0.62549, chrome: [71, 147, 173], ios: [71, 147, 174], android: [71, 148, 173] },
    ];
    const mdr = (a: number, b: number): number => {
      const p = a * b + 128;
      return (p + (p >> 8)) >> 8;
    };
    for (const k of cases) {
      const a = opacityAlpha8(k.o);
      expect(backdropAt([stage, fill(4, 4, 12, 12, SQUARE, k.c[0] as number, k.c[1] as number, k.c[2] as number, a)], 5, 5), k.id).toEqual(k.chrome);
      // UIKit blends the colour in float, rounding once; Android premultiplies to bytes, then blends in float. Chrome floors dst * (256 - a) / 256.
      const d = [40, 60, 80];
      expect([0, 1, 2].map((i) => Math.round(((k.c[i] as number) * a + (d[i] as number) * (255 - a)) / 255)), `${k.id} ios`).toEqual(k.ios);
      expect([0, 1, 2].map((i) => mdr(k.c[i] as number, a) + Math.round(((d[i] as number) * (255 - a)) / 255)), `${k.id} android`).toEqual(k.android);
    }
  });
  it('gives the bytes Chrome 145 painted for a translucent fill over a translucent fill over an opaque one', () => {
    // [opaque rgb, middle rgb, middle alpha, top rgb, top alpha, Chrome 145.0.7632.6 at DPR 1], from a sweep of 3000 such stacks
    // (rgba() backgrounds of nested 4 px boxes), all of which backdropAt matched; SkMulDiv255Round of dst matched 795.
    const shot: readonly (readonly number[])[] = [
      [231, 238, 231, 97, 94, 243, 162, 95, 48, 228, 78, 130, 117, 235],
      [64, 119, 165, 103, 125, 151, 40, 254, 54, 110, 139, 169, 83, 134],
      [108, 52, 211, 88, 173, 177, 36, 252, 91, 28, 104, 164, 77, 133],
      [184, 194, 149, 122, 243, 75, 44, 76, 214, 228, 93, 138, 206, 169],
      [90, 50, 183, 11, 185, 25, 113, 16, 222, 154, 247, 16, 218, 152],
      [14, 221, 142, 181, 227, 164, 115, 191, 124, 81, 87, 123, 189, 128],
      [115, 25, 113, 94, 239, 226, 130, 58, 103, 29, 18, 100, 131, 160],
      [15, 109, 22, 210, 14, 188, 73, 150, 141, 204, 116, 106, 108, 130],
    ];
    for (const v of shot) {
      const n = (i: number): number => v[i] as number;
      const fills = [fill(0, 0, 4, 4, SQUARE, n(0), n(1), n(2), 255), fill(0, 0, 4, 4, SQUARE, n(3), n(4), n(5), n(6)), fill(0, 0, 4, 4, SQUARE, n(7), n(8), n(9), n(10))];
      expect(backdropAt(fills, 1, 1), v.join()).toEqual([n(11), n(12), n(13)]);
    }
  });
  it('composites every pixel of the Over layers over their backdrop to Chrome\'s per-shadow blits', () => {
    const two = [shadow({ spread: 1, r: 255, a: 255 }), shadow({ x: -1, y: 1, blur: 3, spread: 0.5, r: 20, g: 40, b: 200, a: 77 })];
    const back = [fill(0, 0, 40, 30, SQUARE, 43, 58, 74, 255)];
    const over = outerShadowLayerOver(4, 4, 16, 12, SQUARE, true, two, 2, NO_SHADOW_FAULTS, back);
    const plain = outerShadowLayer(4, 4, 16, 12, SQUARE, true, two, 2, NO_SHADOW_FAULTS);
    const each = two.map((s) => outerShadowLayer(4, 4, 16, 12, SQUARE, true, [s], 2, NO_SHADOW_FAULTS));
    expect([over.left, over.top, over.right, over.bottom]).toEqual([plain.left, plain.top, plain.right, plain.bottom]);
    let differ = 0;
    for (let y = over.top; y < over.bottom; y++) {
      for (let x = over.left; x < over.right; x++) {
        const b = backdropAt(back, x, y);
        const want = chromeOver(each, b, x, y);
        const e = px(over, x, y);
        expect([0, 1, 2].map((k) => platformOver(e[k] as number, e[3] as number, b[k] as number)), `${x},${y}`).toEqual(want);
        const p = px(plain, x, y);
        if ([0, 1, 2].some((k) => platformOver(p[k] as number, p[3] as number, b[k] as number) !== want[k])) differ++;
      }
    }
    // The plain layer, one platform composite, misses Chrome's floors somewhere; the Over layer never does.
    expect(differ).toBeGreaterThan(0);
    const ins = [shadow({ inset: true, y: 1, blur: 2, a: 128 }), shadow({ inset: true, spread: 1, r: 255, g: 255, b: 255, a: 128 })];
    const own = [...back, fill(2, 2, 16, 12, SQUARE, 58, 110, 165, 255)];
    const io = insetShadowLayerOver(2, 2, 16, 12, [1, 2, 1, 2], SQUARE, ins, 2, NO_SHADOW_FAULTS, own);
    const ie = ins.map((s) => insetShadowLayer(2, 2, 16, 12, [1, 2, 1, 2], SQUARE, [s], 2, NO_SHADOW_FAULTS));
    for (let y = io.top; y < io.bottom; y++) {
      for (let x = io.left; x < io.right; x++) {
        const b = backdropAt(own, x, y);
        const e = px(io, x, y);
        expect([0, 1, 2].map((k) => platformOver(e[k] as number, e[3] as number, b[k] as number)), `${x},${y}`).toEqual(chromeOver(ie, b, x, y));
      }
    }
  });
});

describe('paint-shadow: a text layer over earlier texts', () => {
  it('composites over an earlier text\'s shadows and opaque glyphs as Chrome paints them in tree order', () => {
    const own = [shadow({ y: 2, blur: 4, a: 128 })];
    const under = { cps: [88, 88], xs: [4, 14], size: 10, baseline: 18, shadows: [shadow({ y: -2, blur: 3, r: 200, a: 160 })], r: 0, g: 0, b: 0, wide: false };
    // Far below the earlier text, nothing of it lies under the layer: the layer is textShadowLayerOver's.
    expect(textShadowLayerOverTexts([88, 88], [4, 14], 10, 70, own, 1, NO_SHADOW_FAULTS, [], [under])).toEqual(textShadowLayerOver([88, 88], [4, 14], 10, 70, own, 1, NO_SHADOW_FAULTS, []));
    const near = textShadowLayerOverTexts([88, 88], [4, 14], 10, 26, own, 1, NO_SHADOW_FAULTS, [], [under]);
    const below = textShadowLayerOver(under.cps, under.xs, under.size, under.baseline, under.shadows, 1, NO_SHADOW_FAULTS, []);
    // Chrome's pixel over a uniform colour: the layer encoded over a fill of it, composited.
    const refs = new Map<string, ShadowLayer>();
    const chrome = (c: readonly number[], x: number, y: number): number[] => {
      const key = c.join(',');
      const l = refs.get(key) ?? textShadowLayerOver([88, 88], [4, 14], 10, 26, own, 1, NO_SHADOW_FAULTS, [fill(-40, -40, 80, 80, SQUARE, c[0] as number, c[1] as number, c[2] as number, 255)]);
      refs.set(key, l);
      const e = px(l, x, y);
      return [0, 1, 2].map((k) => platformOver(e[k] as number, e[3] as number, c[k] as number));
    };
    let glyph = 0;
    let shadowed = 0;
    for (let y = near.top; y < near.bottom; y++) {
      for (let x = near.left; x < near.right; x++) {
        const e = px(near, x, y);
        if (e[3] === 0) continue;
        // Ahem's ink boxes: 8px above the baseline and 2px below, one per 10px pen.
        if (x >= 4 && x < 24 && y >= 10 && y < 20) {
          // The earlier text's opaque glyph: the layer covers it whole, in Chrome's colour over the glyph.
          glyph++;
          expect(e[3], `${x},${y}`).toBe(255);
          expect(e.slice(0, 3), `${x},${y}`).toEqual(chrome([0, 0, 0], x, y));
          continue;
        }
        // Elsewhere the device shows the earlier text's shadow view over white, and the layer over that.
        const inBelow = x >= below.left && x < below.right && y >= below.top && y < below.bottom;
        const b = inBelow ? [0, 1, 2].map((k) => platformOver(px(below, x, y)[k] as number, px(below, x, y)[3] as number, 255)) : [255, 255, 255];
        if (b.some((v) => v !== 255)) shadowed++;
        expect([0, 1, 2].map((k) => platformOver(e[k] as number, e[3] as number, b[k] as number)), `${x},${y}`).toEqual(chrome(b, x, y));
      }
    }
    expect(glyph).toBeGreaterThan(0);
    expect(shadowed).toBeGreaterThan(0);
  });
});

describe('paint-shadow: a box under its own scale and translate', () => {
  const TRIG = { sin: Math.sin, cos: Math.cos };
  const len = (v: number) => ({ kind: 'px' as const, px: v, percent: 0 });
  const pct = (v: number) => ({ kind: 'percent' as const, px: 0, percent: v });
  const scale = (sx: number, sy: number): TransformOp => ({ fn: 'scale', x: len(0), y: len(0), angle: 0, sx, sy });
  const translate = (x: number, y: number): TransformOp => ({ fn: 'translate', x: len(x), y: len(y), angle: 0, sx: 1, sy: 1 });
  const CENTRE = { x: pct(50), y: pct(50) };
  const ROUND = [6, 6, 6, 6, 6, 6, 6, 6];
  const two = [shadow({ y: 2, blur: 8, a: 115 }), shadow({ y: 1, blur: 2, a: 77 })];

  it('the identity transform gives the unmapped layers bit for bit', () => {
    expect(outerShadowLayerMapped(40, 40, 140, 90, ROUND, true, two, 2, NO_SHADOW_FAULTS, IDENTITY_SHADOW_TRANSFORM)).toEqual(outerShadowLayer(40, 40, 140, 90, ROUND, true, two, 2, NO_SHADOW_FAULTS));
    const fills: BackdropFill[] = [{ left: 0, top: 0, right: 200, bottom: 160, radii: SQUARE, r: 251, g: 248, b: 241, a: 255 }];
    expect(outerShadowLayerOverMapped(40, 40, 140, 90, ROUND, true, two, 2, NO_SHADOW_FAULTS, fills, IDENTITY_SHADOW_TRANSFORM)).toEqual(outerShadowLayerOver(40, 40, 140, 90, ROUND, true, two, 2, NO_SHADOW_FAULTS, fills));
  });

  it('maps a scale about the centre to device px, layered only when the functions scale with no translation', () => {
    const m = shadowTransform([scale(0.9, 0.9)], CENTRE, 40, 40, 140, 90, 2, TRIG);
    expect([m.sx, m.sy, m.layered]).toEqual([Math.fround(0.9), Math.fround(0.9), true]);
    // The centre (90, 65) stays put: x' = sx x + tx.
    expect(m.sx * 90 + m.tx).toBeCloseTo(90, 4);
    expect(m.sy * 65 + m.ty).toBeCloseTo(65, 4);
    expect([m.tx, m.ty]).toEqual([Math.fround(m.tx), Math.fround(m.ty)]);
    expect(shadowTransform([translate(0, 0), scale(0.9, 0.9)], CENTRE, 40, 40, 140, 90, 2, TRIG).layered).toBe(true);
    const c = shadowTransform([translate(4, 2), scale(0.94, 0.94)], { x: len(0), y: len(0) }, 40, 40, 140, 90, 2, TRIG);
    expect([c.sx, c.layered]).toEqual([Math.fround(0.94), false]);
    expect(c.sx * 40 + c.tx).toBeCloseTo(48, 4);
    expect(c.sy * 40 + c.ty).toBeCloseTo(44, 4);
    expect(shadowTransform([translate(3, 0)], CENTRE, 40, 40, 140, 90, 2, TRIG).layered).toBe(false);
    expect(() => shadowTransform([{ fn: 'rotate', x: len(0), y: len(0), angle: 10, sx: 1, sy: 1 }], CENTRE, 40, 40, 140, 90, 2, TRIG)).toThrow(/positive scale and translate/);
  });

  it('draws the shadow at the mapped geometry with its blur scaled, and a layered box\'s layer is the plain one', () => {
    const m = shadowTransform([scale(0.5, 0.5)], CENTRE, 40, 40, 140, 90, 2, TRIG);
    const plain = outerShadowLayer(40, 40, 140, 90, ROUND, true, [shadow({ blur: 8, a: 255 })], 2, NO_SHADOW_FAULTS);
    const mapped = outerShadowLayerMapped(40, 40, 140, 90, ROUND, true, [shadow({ blur: 8, a: 255 })], 2, NO_SHADOW_FAULTS, m);
    // The half-size box at the centre, blurred by half the sigma, reaches half as far past its edges.
    expect(mapped.right - mapped.left).toBeLessThan((plain.right - plain.left) / 2 + 4);
    expect((mapped.left + mapped.right) / 2).toBeCloseTo((plain.left + plain.right) / 2, 0);
    const fills: BackdropFill[] = [{ left: 0, top: 0, right: 200, bottom: 160, radii: SQUARE, r: 251, g: 248, b: 241, a: 255 }];
    expect(outerShadowLayerOverMapped(40, 40, 140, 90, ROUND, true, two, 2, NO_SHADOW_FAULTS, fills, m)).toEqual(outerShadowLayerMapped(40, 40, 140, 90, ROUND, true, two, 2, NO_SHADOW_FAULTS, m));
    expect(outerShadowLayerOverMapped(40, 40, 140, 90, ROUND, true, two, 2, NO_SHADOW_FAULTS, fills, { ...m, layered: false })).not.toEqual(outerShadowLayerMapped(40, 40, 140, 90, ROUND, true, two, 2, NO_SHADOW_FAULTS, m));
  });
});

describe('paint-shadow: an outer layer is computed only over the band that can carry shadow', () => {
  // sha256 of each layer as the painter made it before it skipped the clipped-out middle (master 3da70bc963b); the bytes must not move.
  const notes = [shadow({ y: 1, blur: 2, a: 15 }), shadow({ y: 4, blur: 14, a: 13 })];
  const backdrop: BackdropFill[] = [
    { left: -1e7, top: -1e7, right: 1e7, bottom: 1e7, radii: SQUARE, r: 251, g: 248, b: 241, a: 255 },
    { left: 0, top: 0, right: 1206, bottom: 2622, radii: SQUARE, r: 240, g: 236, b: 228, a: 128 },
  ];
  const r42 = [42, 42, 42, 42, 42, 42, 42, 42];
  const sha = (l: ShadowLayer): string => createHash('sha256').update(l.rgba).digest('hex');
  const cases: [string, () => ShadowLayer, string][] = [
    ['a notes card, opaque', () => outerShadowLayerOver(60, 230, 1146, 2016, r42, true, notes, 3, NO_SHADOW_FAULTS, backdrop), '2b9eef9806e4ab406a9497f5dc829b31517b4f3f6f6c07ab986518f103e8bcfa'],
    ['a notes card, translucent', () => outerShadowLayerOver(60, 230, 1146, 2016, r42, false, notes, 3, NO_SHADOW_FAULTS, backdrop), 'cf5c0e7a454f2b4c3db08e80649b41c1776d60856ab4b2e4da86cfcd2d978b2d'],
    [
      'a card under a scale',
      () => outerShadowLayerOverMapped(60, 230, 1146, 2016, r42, true, notes, 3, NO_SHADOW_FAULTS, backdrop, { sx: 0.97, sy: 0.97, tx: 3.5, ty: 2.25, layered: false }),
      'd48175a8b2ad28c954ec2e333f6153ac36ad8c8c7ac7c46943a00a9a9c295b0b',
    ],
    [
      'a square box with an offset shadow',
      () => outerShadowLayer(40, 40, 1240, 1640, SQUARE, true, [shadow({ x: 6, y: 12, blur: 30, spread: 4, r: 30, g: 20, b: 90, a: 140 })], 2, NO_SHADOW_FAULTS),
      '16260a7f5a155dbc825ebc0908af0e0b3ae5f87c0d2b0ec92d1d934a6029c4af',
    ],
    ['a box reaching through tile 0 into negative px', () => outerShadowLayer(-30, -20, 900, 1400, [24, 60, 24, 60, 24, 60, 24, 60], true, notes, 2.625, NO_SHADOW_FAULTS), 'b4ab344ac33cb1319e23c0be768b1338ce596caa9bd1cdc36dd5474be9198728'],
    [
      'a layered box with uneven radii',
      () => outerShadowLayerMapped(10, 10, 1100, 1300, [10, 50, 30, 0, 10, 50, 30, 0], false, notes, 3, NO_SHADOW_FAULTS, { sx: 1.5, sy: 1.25, tx: -7, ty: 0, layered: true }),
      '2e2082213f46763a9ac5a260d9aa209f5de0e17d1a4c381abc01d331345e6c83',
    ],
  ];
  for (const [name, layer, expected] of cases) it(`${name}: the same bytes`, () => expect(sha(layer())).toBe(expected));

  it('leaves the clipped-out middle of an opaque card at 0', () => {
    const l = outerShadowLayerOver(60, 230, 1146, 2016, r42, true, notes, 3, NO_SHADOW_FAULTS, backdrop);
    for (const [x, y] of [[600, 1100], [110, 1100], [1095, 1100], [600, 280], [600, 1965]] as const) expect(px(l, x, y)).toEqual([0, 0, 0, 0]);
  });
});

describe('paint-shadow vectors', () => {
  it('are committed and cover every exported function', () => {
    const v = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'paint-vectors', 'shadow', 'vectors.json'), 'utf8')) as { feature: string; lines: string[] };
    expect(v.feature).toBe('shadow');
    const names = new Set(v.lines.map((l) => (JSON.parse(l) as string[])[0]));
    expect([...names].sort()).toEqual(['paint:shadow:backdropAt', 'paint:shadow:blurredCoverage', 'paint:shadow:encodeOver', 'paint:shadow:insetShadowLayer', 'paint:shadow:insetShadowLayerOver', 'paint:shadow:outerShadowLayer', 'paint:shadow:outerShadowLayerMapped', 'paint:shadow:outerShadowLayerOver', 'paint:shadow:outerShadowLayerOverMapped', 'paint:shadow:platformOver', 'paint:shadow:shadowTransform', 'paint:shadow:shapeCoverage', 'paint:shadow:shapeType', 'paint:shadow:spreadShape', 'paint:shadow:textShadowLayerOver']);
  });
});
