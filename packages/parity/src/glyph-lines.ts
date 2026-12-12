import { readFileSync } from 'node:fs';
import { AHEM_FONT_DATA, coveredCodePoints, coveredIndex, ELLIPSIS, pieceGlyphs, platformFontSize, smallCapsCodePoint, zoomFontSize } from '@dragon/layout';
import type { NativeProgram } from 'dragon';
import { programInput, syntheticBoldStroke } from 'dragon';
import { cssFontSizes } from './ahem-lines.ts';
import { glyphMeasurer } from './expected-engine.ts';
import { engineTextLines } from './line-breaks.ts';
import { repoPath } from './paths.ts';
import type { GlyphBox, GlyphLine } from './samples.ts';
import { shapedInk } from './text-shaper-host.ts';

// ---------------------------------------------------------------- the font's glyph boxes

/** A glyph's ink box in font units (glyf xMin, yMin, xMax, yMax), or null for a glyph without contours. */
export type FontBox = { readonly xMin: number; readonly yMin: number; readonly xMax: number; readonly yMax: number };

let ahemBoxes: Map<number, FontBox | null> | null = null;

/** Ahem's glyph boxes by code point, read from vendor/fonts/Ahem.ttf (cmap format 4, loca, glyf); covered code points only. */
export function ahemGlyphBoxes(): ReadonlyMap<number, FontBox | null> {
  if (ahemBoxes !== null) return ahemBoxes;
  const f = readFileSync(repoPath('vendor/fonts/Ahem.ttf'));
  const tables = new Map<string, number>();
  const n = f.readUInt16BE(4);
  for (let i = 0; i < n; i++) tables.set(f.toString('ascii', 12 + 16 * i, 16 + 16 * i), f.readUInt32BE(20 + 16 * i));
  const at = (tag: string): number => {
    const o = tables.get(tag);
    if (o === undefined) throw new Error(`Ahem.ttf has no ${tag} table`);
    return o;
  };
  const head = at('head');
  const longLoca = f.readInt16BE(head + 50) === 1;
  const loca = at('loca');
  const glyf = at('glyf');
  const cmap = at('cmap');
  let f4 = -1;
  for (let i = 0; i < f.readUInt16BE(cmap + 2); i++) {
    const sub = cmap + f.readUInt32BE(cmap + 4 + 8 * i + 4);
    if (f.readUInt16BE(sub) === 4) f4 = sub;
  }
  if (f4 < 0) throw new Error('Ahem.ttf has no cmap format 4');
  const segX2 = f.readUInt16BE(f4 + 6);
  const glyphOf = (cp: number): number => {
    for (let k = 0; k < segX2 / 2; k++) {
      const end = f.readUInt16BE(f4 + 14 + 2 * k);
      const start = f.readUInt16BE(f4 + 16 + segX2 + 2 * k);
      if (cp < start || cp > end) continue;
      const delta = f.readInt16BE(f4 + 16 + 2 * segX2 + 2 * k);
      const rangeAt = f4 + 16 + 3 * segX2 + 2 * k;
      const range = f.readUInt16BE(rangeAt);
      if (range === 0) return (cp + delta) & 0xffff;
      const g = f.readUInt16BE(rangeAt + range + 2 * (cp - start));
      return g === 0 ? 0 : (g + delta) & 0xffff;
    }
    return 0;
  };
  const offset = (g: number): number => (longLoca ? f.readUInt32BE(loca + 4 * g) : 2 * f.readUInt16BE(loca + 2 * g));
  const out = new Map<number, FontBox | null>();
  // TXT2-f: U+2026, the ellipsis text-overflow draws, beside the covered code points.
  for (const cp of [...coveredCodePoints(), ELLIPSIS]) {
    const g = glyphOf(cp);
    const o = offset(g);
    const len = offset(g + 1) - o;
    if (len === 0 || f.readInt16BE(glyf + o) === 0) {
      out.set(cp, null);
      continue;
    }
    const b = glyf + o;
    out.set(cp, { xMin: f.readInt16BE(b + 2), yMin: f.readInt16BE(b + 4), xMax: f.readInt16BE(b + 6), yMax: f.readInt16BE(b + 8) });
  }
  ahemBoxes = out;
  return out;
}

// ---------------------------------------------------------------- the points of a case



/**
 * The glyph lines of a program at a DPR, as the device places them: each Ahem glyph at the line's absolute x plus its pen position
 * from the shaped item (pieceGlyphs, HarfBuzz's 16.16 advances), with size = platformFontSize(zoomFontSize(css size, DPR)); the
 * baseline is the snapped line top plus the engine's ascent. Each Ahem glyph's box is its font box scaled by size / unitsPerEm; a real
 * face's are its shaped glyphs' HarfBuzz extents (TXT1a-2). A text with a synthetic-bold write strokes each outline at Skia's fake-bold
 * width for the size, so its box grows by half that width on every side (an Ahem box keeps its right-angled corners under a miter join);
 * a text-stroke write grows it by half the zoomed stroke width the same way.
 * A text with a synthetic-oblique write draws each glyph sheared about its baseline origin, so its box is the bounding box of the sheared
 * box and carries the slanted sides (shearedBox).
 */
export function glyphLines(p: NativeProgram, viewport: { readonly width: number; readonly height: number }, dpr: number): GlyphLine[] {
  const sheared = glyphShears(p);
  return uprightGlyphLines(p, viewport, dpr).map((l) => {
    const k = sheared.get(l.id.slice(0, l.id.lastIndexOf(':line')));
    return k === undefined ? { id: l.id, glyphs: l.glyphs } : { id: l.id, glyphs: l.glyphs.map((g) => shearedBox(g, l.baseline, k)) };
  });
}

/** The shear of each text node a synthetic-oblique write shears, by node id. */
export function glyphShears(p: NativeProgram): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  for (const n of p.nodes) for (const w of n.writes) if (w.kind === 'synthetic-oblique') out.set(n.id, w.shear);
  return out;
}

/**
 * A glyph box sheared about the baseline (device y down) by k: x moves by k times the height above it. Its box is the bounding box of
 * the sheared ink and its slant the sheared sides, which the clearance and the glyph scanlines follow (samples.ts glyphClearance).
 */
export function shearedBox(g: GlyphBox, baseline: number, k: number): GlyphBox {
  const lo = k * (baseline - g.bottom);
  const hi = k * (baseline - g.top);
  const box: GlyphBox = { left: g.left + Math.min(lo, hi), right: g.right + Math.max(lo, hi), top: g.top, bottom: g.bottom, slant: { k, baseline, left: g.left, right: g.right } };
  return g.inner === undefined ? box : { ...box, inner: shearedBox(g.inner, baseline, k) };
}

/** A glyph line with its baseline in device px. */
export type BaselineLine = GlyphLine & { readonly baseline: number };

/** glyphLines before any shear: each glyph's upright box (grown by a synthetic bold), and each line's baseline. */
export function uprightGlyphLines(p: NativeProgram, viewport: { readonly width: number; readonly height: number }, dpr: number): BaselineLine[] {
  const input = programInput(p, viewport, dpr);
  const sizes = cssFontSizes(input.root);
  const m = glyphMeasurer();
  const texts = engineTextLines(input, m);
  const boxes = ahemGlyphBoxes();
  const upem = AHEM_FONT_DATA.unitsPerEm;
  const bolds = glyphBolds(p);
  const strokes = glyphStrokes(p);
  const out: BaselineLine[] = [];
  for (const t of texts) {
    const css = sizes.get(t.id);
    if (css === undefined) throw new Error(`no text leaf ${t.id}`);
    const size = platformFontSize(zoomFontSize(css.size, dpr));
    const bold = bolds.get(t.id);
    if (bold !== undefined && css.family !== 'Ahem') throw new Error(`${t.id}: a synthetic-bold write on ${css.family}, which native draws only over Ahem`);
    // A text stroke reaches half its zoomed width past the outline, at every size of the line (native-program.ts text-stroke).
    const stroke = ((strokes.get(t.id) ?? 0) * dpr) / 2;
    // Half the fake-bold stroke at a size: how far the stroked outline reaches past the upright one.
    const grow = (at: number): number => (bold === undefined ? 0 : syntheticBoldStroke(at, bold.keys, bold.values) / 2) + stroke;
    // A glyph's ink box: its outline grown by h, and with a text stroke the ring's inner edge, 2 * stroke inside it (samples.ts GlyphBox).
    const ink = (left: number, right: number, top: number, bottom: number, h: number): GlyphBox => {
      const box = { left: left - h, right: right + h, top: top - h, bottom: bottom + h };
      const d = h - 2 * stroke;
      return stroke === 0 ? box : { ...box, inner: { left: left - d, right: right + d, top: top - d, bottom: bottom + d } };
    };
    const metrics = m.metrics(t.textFont);
    for (const [j, line] of t.lines.entries()) {
      const baseline = line.snapped.top + metrics.ascent / 64;
      if (css.family !== 'Ahem') {
        // TXT1a-2: a real face's glyph boxes are HarfBuzz's extents of the shaped line (text-shaper-host.ts shapedInk), from its left.
        const x0 = line.rect.x / 64;
        // A justified line moves each glyph by its cluster's code point shift (the line's code points are in the BMP).
        const shift = (shifts: readonly number[], cluster: number): number => (shifts.length === 0 ? 0 : (shifts[cluster] as number));
        const inkAt = (x: number, ink: ReturnType<typeof shapedInk>, shifts: readonly number[]): GlyphBox[] =>
          ink.flatMap((g) => (g === null ? [] : [{ left: x + shift(shifts, g.cluster) + g.left, right: x + shift(shifts, g.cluster) + g.right, top: baseline - g.top, bottom: baseline - g.bottom }]));
        const e = line.ellipsis;
        const dots = e === null ? [] : inkAt(e.x / 64, shapedInk(css.family, platformFontSize(e.font.size), String.fromCodePoint(...e.cps), e.font.letterSpacing, e.font.wordSpacing), []);
        out.push({ id: `${t.id}:line${j}`, baseline, glyphs: [...inkAt(x0, shapedInk(css.family, size, String.fromCodePoint(...line.cps), t.textFont.letterSpacing, t.textFont.wordSpacing), line.shifts), ...dots] });
        continue;
      }
      // The piece's code points: the leaf's code points before its UTF-16 start, then the shown ones.
      const start = [...css.text.slice(0, line.start)].length;
      const shaped = pieceGlyphs(m, css.text, t.textFont, start, start + line.cps.length);
      if (!shaped.ok) throw new Error(`${t.id} line ${j}: ${shaped.reason}`);
      // Ahem shapes one glyph per code point, so each glyph's box is its code point's.
      if (shaped.xs.length !== line.cps.length) throw new Error(`${t.id} line ${j}: ${shaped.xs.length} glyphs for ${line.cps.length} code points`);
      const glyphs: GlyphBox[] = [];
      for (const [n, cp] of line.cps.entries()) {
        if (coveredIndex(cp) < 0) throw new Error(`${t.id}: U+${cp.toString(16)} is not covered by Ahem`);
        // Small caps: a glyph at the small-caps size is its code point's uppercase, drawn at that size (the shaped run's size).
        const at = shaped.sizes[n] as number;
        const small = t.textFont.smallCaps && at !== size;
        const b = boxes.get(small ? smallCapsCodePoint(cp) : cp);
        const s = small ? at : size;
        const x = line.rect.x / 64 + (shaped.xs[n] as number) + (line.shifts.length === 0 ? 0 : (line.shifts[n] as number));
        const h = grow(s);
        if (b !== null && b !== undefined) glyphs.push(ink(x + (b.xMin * s) / upem, x + (b.xMax * s) / upem, baseline - (b.yMax * s) / upem, baseline - (b.yMin * s) / upem, h));
      }
      // TXT2-f: the ellipsis glyphs after the painted text, in the line's font, on the same baseline.
      const e = line.ellipsis;
      if (e !== null) {
        const dots = String.fromCodePoint(...e.cps);
        const eSize = platformFontSize(e.font.size);
        const eShaped = pieceGlyphs(m, dots, e.font, 0, e.cps.length);
        if (!eShaped.ok) throw new Error(`${t.id} line ${j} ellipsis: ${eShaped.reason}`);
        for (const [n, cp] of e.cps.entries()) {
          const b = boxes.get(cp);
          const x = e.x / 64 + (eShaped.xs[n] as number);
          const h = grow(eSize);
          if (b !== null && b !== undefined) glyphs.push(ink(x + (b.xMin * eSize) / upem, x + (b.xMax * eSize) / upem, baseline - (b.yMax * eSize) / upem, baseline - (b.yMin * eSize) / upem, h));
        }
      }
      out.push({ id: `${t.id}:line${j}`, baseline, glyphs });
    }
  }
  return out;
}

/** The css px width of each text node a text-stroke write strokes, by node id. */
export function glyphStrokes(p: NativeProgram): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  for (const n of p.nodes) for (const w of n.writes) if (w.kind === 'text-stroke') out.set(n.id, w.width);
  return out;
}

/** The fake-bold keys and values of each text node a synthetic-bold write emboldens, by node id. */
export function glyphBolds(p: NativeProgram): ReadonlyMap<string, { readonly keys: readonly [number, number]; readonly values: readonly [number, number] }> {
  const out = new Map<string, { readonly keys: readonly [number, number]; readonly values: readonly [number, number] }>();
  for (const n of p.nodes) for (const w of n.writes) if (w.kind === 'synthetic-bold') out.set(n.id, { keys: w.keys, values: w.values });
  return out;
}
