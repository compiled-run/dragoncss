// The Chrome pixel reference and the points protocol (notes/T015-p4-review-p5-plan.md section 4 item 5): PNG reading and the raster
// size rule, the committed Chrome screenshots and their manifest, the sample points of a case at a DPR generated from the snapped
// engine geometry and the program's paint facts (samples.ts, the glyph rule from engine advances and the font's glyph boxes), the
// run file the device reads, and check (c) of a dump against the committed PNG.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import type { ControlBox, LayoutBox, LayoutRect } from '@dragon/layout';
import { LU_PER_PX, snapEdges } from '@dragon/layout';
import type { NativeProgram } from 'dragon';
import { borderDevicePx, programInput } from 'dragon';
import { CHROME_VERSION, pixelArgsAt } from './chrome.ts';
import { dprLabel } from './dpr.ts';
import type { CheckResult, RgbaImage } from './native-compare.ts';
import { checkPixels } from './native-compare.ts';
import type { DumpSample } from './native-dump.ts';
import { expectedEngine, referenceMeasurer } from './expected-engine.ts';
import { repoPath } from './paths.ts';
import { REFERENCE_PLATFORM } from './platform.ts';
import type { ImageSize, SampleBox, SamplePoint, SampleResult } from './samples.ts';
import { SAMPLE_INSET_DEVICE_PX, sampleBoxes, sampleGlyphs } from './samples.ts';
import { withPaintSamples } from './paint-samples/registry.ts';
import { ahemGlyphBoxes, glyphBolds, glyphLines, glyphShears, glyphStrokes, shearedBox, uprightGlyphLines } from './glyph-lines.ts';
import type { FontBox } from './glyph-lines.ts';

export { ahemGlyphBoxes, glyphBolds, glyphLines, glyphShears, glyphStrokes, shearedBox, uprightGlyphLines };
export type { FontBox };

const isLine = (r: LayoutRect): boolean => r.parent !== null && r.id.startsWith(`${r.parent}:line`);

// ---------------------------------------------------------------- PNG

/** A PNG's width and height from its IHDR chunk, without inflating the pixels. */
export function pngSize(buf: Uint8Array): ImageSize {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(4) !== 0x0d0a1a0a || b.toString('ascii', 12, 16) !== 'IHDR') throw new Error('not a PNG with a leading IHDR chunk');
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

/** Decodes a non-interlaced 8-bit greyscale, RGB or RGBA PNG (Chrome, simctl io and screencap write these) into RGBA8. */
export function decodePng(buf: Uint8Array): RgbaImage {
  const b = Buffer.from(buf);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let at = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let colour = 0;
  let interlace = 0;
  const idat: Buffer[] = [];
  while (at < b.length) {
    const len = b.readUInt32BE(at);
    const type = b.toString('ascii', at + 4, at + 8);
    const data = b.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      depth = data[8] as number;
      colour = data[9] as number;
      interlace = data[12] as number;
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  const channels = colour === 0 ? 1 : colour === 2 ? 3 : colour === 4 ? 2 : colour === 6 ? 4 : 0;
  if (depth !== 8 || channels === 0 || interlace !== 0) throw new Error(`unsupported PNG: bit depth ${depth}, colour type ${colour}, interlace ${interlace}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = new Uint8Array(width * height * channels);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)] as number;
    const src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const v = raw[src + x] as number;
      const a = x >= channels ? (px[y * stride + x - channels] as number) : 0;
      const up = y > 0 ? (px[(y - 1) * stride + x] as number) : 0;
      const ul = y > 0 && x >= channels ? (px[(y - 1) * stride + x - channels] as number) : 0;
      let p: number;
      if (f === 0) p = v;
      else if (f === 1) p = v + a;
      else if (f === 2) p = v + up;
      else if (f === 3) p = v + ((a + up) >> 1);
      else if (f === 4) {
        const q = a + up - ul;
        const pa = Math.abs(q - a);
        const pb = Math.abs(q - up);
        const pc = Math.abs(q - ul);
        p = v + (pa <= pb && pa <= pc ? a : pb <= pc ? up : ul);
      } else throw new Error(`bad PNG filter ${f}`);
      px[y * stride + x] = p & 0xff;
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = i * channels;
    const g = px[s] as number;
    data[i * 4] = g;
    data[i * 4 + 1] = channels >= 3 ? (px[s + 1] as number) : g;
    data[i * 4 + 2] = channels >= 3 ? (px[s + 2] as number) : g;
    data[i * 4 + 3] = channels === 4 ? (px[s + 3] as number) : channels === 2 ? (px[s + 1] as number) : 255;
  }
  return { width, height, data };
}

/**
 * The raster size of a case (O4): ceil(viewport css px x DPR) in each dimension. A 400x300 viewport at 2.625 is 1050x787.5 device
 * px; Chrome's screenshot of it is 1050x788 and the Android root's snapped frame is 1050x788. Chrome, iOS and Android captures
 * must all be this size.
 */
export function rasterSize(viewport: { readonly width: number; readonly height: number }, dpr: number): ImageSize {
  return { width: Math.ceil(viewport.width * dpr), height: Math.ceil(viewport.height * dpr) };
}
export const RASTER_RULE = 'ceil(viewport css px x DPR) in each dimension; 400x300 at 2.625 is 1050x788';

// ---------------------------------------------------------------- committed Chrome pixels

export const expectedPixelsDir = (dpr: number, platform: string = REFERENCE_PLATFORM): string => repoPath(`packages/parity/expected-pixels/${platform}/${dprLabel(dpr)}`);
export const expectedPixelsPath = (caseId: string, dpr: number, platform: string = REFERENCE_PLATFORM): string => `${expectedPixelsDir(dpr, platform)}/${caseId}.png`;
export const PIXEL_MANIFEST = (platform: string = REFERENCE_PLATFORM): string => repoPath(`packages/parity/expected-pixels/${platform}/manifest.json`);

/** Chrome's raster path as CDP SystemInfo.getInfo reports it (gpu.featureStatus). */
export type RasterPath = { readonly rasterization: string; readonly gpu_compositing: string };

/**
 * The software-raster precondition (T085, P6a): Chrome must raster and composite on the CPU with Skia, the path the Skia ports
 * reproduce (docs/decisions.md, "Chrome rasterises in software with Skia"). Every pixel capture proves it first.
 */
export const SOFTWARE_RASTER: RasterPath = { rasterization: 'disabled_software', gpu_compositing: 'disabled_software' };

/** What keeps a SystemInfo featureStatus (or a manifest's raster record) from proving the software raster path; empty when it does. */
export function rasterPathProblems(featureStatus: unknown): string[] {
  if (typeof featureStatus !== 'object' || featureStatus === null) return ['no SystemInfo featureStatus record'];
  const fs = featureStatus as Record<string, unknown>;
  return (Object.keys(SOFTWARE_RASTER) as (keyof RasterPath)[]).flatMap((k) => (fs[k] === SOFTWARE_RASTER[k] ? [] : [`SystemInfo featureStatus.${k} is ${JSON.stringify(fs[k])}, not ${SOFTWARE_RASTER[k]} (Chrome is not rastering on the CPU with Skia)`]));
}

/** Reads Chrome's raster path through a CDP SystemInfo.getInfo call and refuses anything but the software path. */
export async function requireSoftwareRaster(getInfo: () => Promise<unknown>): Promise<RasterPath> {
  const info = await getInfo();
  const gpu = typeof info === 'object' && info !== null ? (info as { gpu?: unknown }).gpu : undefined;
  const fs = typeof gpu === 'object' && gpu !== null ? (gpu as { featureStatus?: unknown }).featureStatus : undefined;
  const problems = rasterPathProblems(fs);
  if (problems.length > 0) throw new Error(`the software-raster precondition failed: ${problems.join('; ')}`);
  const status = fs as Record<string, string>;
  return { rasterization: status.rasterization as string, gpu_compositing: status.gpu_compositing as string };
}

export type PixelManifest = {
  readonly chrome: string;
  readonly capture: string;
  readonly rasterRule: string;
  readonly sets: readonly { readonly dpr: number; readonly flags: readonly string[]; readonly raster: RasterPath; readonly cases: readonly { readonly case: string; readonly width: number; readonly height: number; readonly sha256: string }[] }[];
};

export const PIXEL_CAPTURE = 'CDP Page.captureScreenshot {format: png}, the viewport at the forced device scale factor';

export function pixelManifest(sets: readonly { dpr: number; raster: RasterPath; cases: { case: string; png: Uint8Array }[] }[]): PixelManifest {
  return {
    chrome: CHROME_VERSION,
    capture: PIXEL_CAPTURE,
    rasterRule: RASTER_RULE,
    sets: sets.map((s) => ({
      dpr: s.dpr,
      flags: pixelArgsAt(s.dpr),
      raster: { rasterization: s.raster.rasterization, gpu_compositing: s.raster.gpu_compositing },
      // The size from the IHDR chunk: inflating every PNG only to read it took most of a warm run (about 100 s of 125 s).
      cases: s.cases.map((c) => {
        const img = pngSize(c.png);
        return { case: c.case, width: img.width, height: img.height, sha256: createHash('sha256').update(c.png).digest('hex') };
      }),
    })),
  };
}

export function manifestText(m: PixelManifest): string {
  const sets = m.sets.map((s) => `    {\n      "dpr": ${JSON.stringify(s.dpr)},\n      "flags": ${JSON.stringify(s.flags)},\n      "raster": ${JSON.stringify(s.raster)},\n      "cases": [\n${s.cases.map((c) => `        ${JSON.stringify(c)}`).join(',\n')}\n      ]\n    }`).join(',\n');
  return `{\n  "chrome": ${JSON.stringify(m.chrome)},\n  "capture": ${JSON.stringify(m.capture)},\n  "rasterRule": ${JSON.stringify(m.rasterRule)},\n  "sets": [\n${sets}\n  ]\n}\n`;
}

/** What keeps the committed pixel manifest from proving every set was captured on the software raster path; empty when it does. */
export function pixelManifestRasterProblems(manifest: unknown): string[] {
  const sets = typeof manifest === 'object' && manifest !== null ? (manifest as { sets?: unknown }).sets : undefined;
  if (!Array.isArray(sets) || sets.length === 0) return ['the pixel manifest has no capture sets'];
  return sets.flatMap((s: unknown, i: number) => {
    const set = typeof s === 'object' && s !== null ? (s as { dpr?: unknown; raster?: unknown }) : {};
    return rasterPathProblems(set.raster).map((p) => `pixel manifest set ${i} (DPR ${JSON.stringify(set.dpr)}): ${p}`);
  });
}

/** The committed pixel manifest's raster-path problems; a missing or unreadable manifest is one. */
export function committedPixelManifestProblems(platform: string = REFERENCE_PLATFORM): string[] {
  const path = PIXEL_MANIFEST(platform);
  if (!existsSync(path)) return [`no pixel manifest at ${path}`];
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    return [`the pixel manifest ${path} is not JSON: ${(e as Error).message}`];
  }
  return pixelManifestRasterProblems(parsed);
}

const pngCache = new Map<string, RgbaImage>();
/** A committed Chrome PNG, decoded; null when it is absent. */
export function committedPixels(caseId: string, dpr: number): RgbaImage | null {
  const p = expectedPixelsPath(caseId, dpr);
  const hit = pngCache.get(p);
  if (hit !== undefined) return hit;
  if (!existsSync(p)) return null;
  const img = decodePng(readFileSync(p));
  pngCache.set(p, img);
  return img;
}

/**
 * The sample points of a program at a DPR: generateSamples over every element and anonymous box (snapped edges, the engine's
 * border widths in device px, no radius, the program's clip), then the glyph rule over every text line, then the paint modules' points.
 * Every base point stays SAMPLE_INSET_DEVICE_PX clear of every glyph box edge (T093 ruling A); the glyph boxes come from engine data only.
 */
export function casePoints(p: NativeProgram, viewport: { readonly width: number; readonly height: number }, dpr: number): SamplePoint[] {
  return caseSamples(p, viewport, dpr).points;
}

/**
 * casePoints with the rules whose point no along-position could keep clear of the glyph boxes. clearance false gives the P5 points,
 * before the glyph clearance and the vertical glyph-edge scanlines, to read failure lists of runs from before them.
 */
export function caseSamples(p: NativeProgram, viewport: { readonly width: number; readonly height: number }, dpr: number, clearance = true): SampleResult {
  const boxes = caseBoxes(p, viewport, dpr);
  const size = rasterSize(viewport, dpr);
  const lines = glyphLines(p, viewport, dpr);
  const box = sampleBoxes(boxes, size, clearance ? lines.flatMap((l) => l.glyphs) : []);
  const glyph = sampleGlyphs(lines, size, SAMPLE_INSET_DEVICE_PX, clearance);
  const base = [...box.points, ...glyph.points];
  // The paint modules' points follow the base points; a module may suppress base points its paint replaces (paint-samples/).
  const points = withPaintSamples({ program: p, viewport, dpr, size, boxes, base });
  return { points, dropped: [...box.dropped, ...glyph.dropped], rescued: box.rescued };
}

/** The sample boxes of a case at a DPR: every element box's snapped device-px edges and device-px borders, from the engine. */
export function caseBoxes(p: NativeProgram, viewport: { readonly width: number; readonly height: number }, dpr: number): SampleBox[] {
  const input = programInput(p, viewport, dpr);
  const engine = expectedEngine();
  const out = engine.layout(input, engine.measurer);
  if (out.kind !== 'ok') throw new Error(`the engine refused the program at ${dpr}`);
  const snapped = snapEdges(out.boxes);
  const borders = borderDevicePx(engine, input, engine.measurer);
  const nodes = new Map(p.nodes.map((n) => [n.id, n]));
  const boxes: SampleBox[] = [];
  out.boxes.forEach((r, i) => {
    if (isLine(r)) return;
    const n = nodes.get(r.id);
    if (n === undefined || n.kind === 'text') return;
    const s = snapped[i] as { left: number; top: number; right: number; bottom: number };
    const b = borders.get(r.id) ?? [0, 0, 0, 0];
    boxes.push({ id: r.id, left: s.left, top: s.top, right: s.right, bottom: s.bottom, border: { top: b[0], right: b[1], bottom: b[2], left: b[3] }, radius: 0, clips: n.clips, size: [r.width / LU_PER_PX, r.height / LU_PER_PX] });
  });
  return boxes;
}

/**
 * The points the device pixel lanes compare: casePoints, without those of a translucent paint native refuses (translucentPaintKept)
 * and those a translucent group (an opacity write strictly between 0 and 1) paints. Native refuses such a group (dragon analysis/paint-values/effects.ts, PNT1-opacity-b), and only a lane-only case reaches
 * a device with one: its pixels are proven against Chrome on the host (pnt1-effects.test), and the platforms composite it with
 * their own rounding. A group native pre-composites itself (an opacity-group write: layout paint-group.ts, the bytes Chrome
 * gives) keeps its points, so the device lanes compare its interior. A point is the group's when its rule names a node of the
 * group's subtree or it lies in a snapped box of one.
 */
export function devicePoints(p: NativeProgram, viewport: { readonly width: number; readonly height: number }, dpr: number): SamplePoint[] {
  const points = translucentPaintKept(p, casePoints(p, viewport, dpr));
  const groups = p.nodes.filter((n) => n.writes.some((w) => w.kind === 'opacity' && w.opacity > 0 && w.opacity < 1));
  if (groups.length === 0) return points;
  const children = new Map<string, string[]>();
  for (const n of p.nodes) if (n.parent !== null) children.set(n.parent, [...(children.get(n.parent) ?? []), n.id]);
  const inside = new Set<string>();
  const add = (id: string): void => {
    inside.add(id);
    for (const c of children.get(id) ?? []) add(c);
  };
  for (const g of groups) add(g.id);
  const out = expectedEngine().layout(programInput(p, viewport, dpr), referenceMeasurer());
  if (out.kind !== 'ok') throw new Error(`the engine refused the program at ${dpr}`);
  const snapped = snapEdges(out.boxes);
  const rects = out.boxes.flatMap((r, i) => (inside.has(r.id) ? [snapped[i] as { left: number; top: number; right: number; bottom: number }] : []));
  const ids = [...inside];
  return points.filter((q) => {
    const named = q.rule.slice(q.rule.indexOf(':') + 1);
    if (ids.some((id) => named === id || named.startsWith(`${id}:`))) return false;
    return !rects.some((r) => q.x + 1 > r.left && q.x < r.right && q.y + 1 > r.top && q.y < r.bottom);
  });
}

/** The outline styles the native side painter draws (dragon lower/paint/outline.ts), each through a layer when translucent. */
const SIDE_PAINTER_OUTLINES: readonly string[] = ['dotted', 'dashed', 'groove', 'ridge', 'inset', 'outset'];
const translucent = (alpha: number): boolean => alpha > 0 && alpha < 255;

/**
 * points without those a translucent paint native refuses would draw (dragon analysis/paint-values outline.ts and radius.ts, PNT1):
 * a dotted, dashed or 3D outline's points (rules naming the node's outline) and every point naming a rounded double border's box.
 * Only a lane-only case (outline-web, radius-double-web) reaches a device with one; its pixels are proven against Chrome on the host
 * (pnt1-outline.test, pnt1-radius.test), and the platforms blend it with their own rounding.
 */
function translucentPaintKept(p: NativeProgram, points: SamplePoint[]): SamplePoint[] {
  const outlines = new Set<string>();
  const boxes = new Set<string>();
  for (const n of p.nodes) {
    for (const w of n.writes) if (w.kind === 'outline' && SIDE_PAINTER_OUTLINES.includes(w.style) && translucent(w.color.alpha)) outlines.add(n.id);
    const styles = n.writes.find((w) => w.kind === 'border-styles');
    const colors = n.writes.find((w) => w.kind === 'border-colors');
    const rounded = n.writes.some((w) => w.kind === 'border-radius');
    if (rounded && styles?.kind === 'border-styles' && styles.styles.every((st) => st === 'double') && colors?.kind === 'border-colors' && colors.colors.some((c) => translucent(c.alpha))) boxes.add(n.id);
  }
  if (outlines.size === 0 && boxes.size === 0) return points;
  return points.filter((q) => {
    const named = q.rule.slice(q.rule.indexOf(':') + 1);
    return ![...boxes].some((id) => named === id || named.startsWith(`${id}:`)) && ![...outlines].some((id) => named.startsWith(`${id}:outline-`));
  });
}

/** Per target, device DPR and case: [lines with a glyph-bottom scanline, lines with glyphs] (T093 addendum F1), in corpus order. */
export type BottomScanlines = { readonly [target: string]: { readonly [dpr: string]: { readonly [caseId: string]: readonly [number, number] } } };
export const BOTTOM_SCANLINES_PATH = (): string => repoPath('packages/parity/expected-glyphs/bottom-scanlines.json');

/** The bottom-scanline counts of one program at one DPR: [lines with a glyph-bottom scanline, lines with glyphs]. */
export function bottomScanlines(p: NativeProgram, viewport: { readonly width: number; readonly height: number }, dpr: number): [number, number] {
  const lines = glyphLines(p, viewport, dpr).filter((l) => l.glyphs.length > 0);
  const rules = new Set(casePoints(p, viewport, dpr).map((q) => q.rule));
  return [lines.filter((l) => rules.has(`edge:${l.id}:glyph-bottom`)).length, lines.length];
}

/** The run file the device app reads (native-support.ts dragonReadRun): the cases in order, their points, and the hold flag. */
export function runFileText(cases: readonly { readonly id: string; readonly points: readonly SamplePoint[] }[], hold: boolean): string {
  const lines: string[] = [];
  for (const c of cases) {
    if (/[\t\n]/.test(c.id)) throw new Error(`case id ${JSON.stringify(c.id)} holds a tab or newline`);
    lines.push(`case\t${c.id}`);
    for (const p of c.points) lines.push(`point\t${c.id}\t${p.x}\t${p.y}\t${p.rule}`);
  }
  if (hold) lines.push('hold\t1');
  return `${lines.join('\n')}\n`;
}

/** Check (c) of a dump's samples against the committed Chrome PNG at the dump's DPR, with the size rule checked first. */
export function checkCasePixels(samples: readonly DumpSample[], points: readonly SamplePoint[], chrome: RgbaImage, want: ImageSize, native: ImageSize): CheckResult {
  const problems: string[] = [];
  if (chrome.width !== want.width || chrome.height !== want.height) problems.push(`the Chrome PNG is ${chrome.width}x${chrome.height}, the raster rule ${want.width}x${want.height}`);
  if (native.width !== want.width || native.height !== want.height) problems.push(`the native capture is ${native.width}x${native.height}, the raster rule ${want.width}x${want.height}`);
  if (problems.length > 0) return { pass: false, compared: 0, problems };
  return checkPixels(samples, points, chrome);
}
