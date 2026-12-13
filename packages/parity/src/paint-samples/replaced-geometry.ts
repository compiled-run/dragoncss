// REPL-a: the paint rects of a case's replaced boxes at one DPR (absolute device px), from the engine as the device computes them
// (dragon expected-dump.ts replacedGeometries), and the decoded image of each image write. Computed once per sample context.
import type { ReplacedPaint, SnappedRect } from '@dragon/layout';
import { hasRoundedCorner, LU_PER_PX, NO_RADIUS_FAULTS, roundedShape, snapEdges } from '@dragon/layout';
import { borderDevicePx, programInput, replacedGeometries } from 'dragon';
import { expectedEngine } from '../expected-engine.ts';
import { inflateSync } from 'node:zlib';
import { decodePng } from '../../../dragon/src/images/png.ts';
import type { RgbaImage } from '../native-compare.ts';
import type { Arc } from './radius.ts';
import { radiusFacts, rectArcs } from './radius.ts';
import type { PaintSampleContext } from './types.ts';

/**
 * A replaced box: its paint rects, its decoded image (null for a web view) and the snapped rects of every box and line laid out
 * after it, which paint over it (CSS2 Appendix E: later boxes in tree order paint later; positioned boxes are placed last).
 */
export type ReplacedSamplesBox = {
  readonly paint: ReplacedPaint;
  readonly image: RgbaImage | null;
  /** MEDIA-EL: whether the box holds a video player, which covers its drawn rect only (foreign-view.ts maskedAt). */
  readonly video: boolean;
  readonly later: readonly SnappedRect[];
  /** The later boxes that hide whatever is under them: an opaque background-color over the border box, and no clipping ancestor. */
  readonly cover: readonly SnappedRect[];
  /**
   * The rounded corners of a rounded img's image clip, its padding-edge curve (paint_property_tree_builder.cc
   * UpdateInnerBorderRadiusClip; a rounded img has no padding), from the TS paint-radius.ts; empty for square corners.
   */
  readonly clip: readonly Arc[];
  /** Whether the image is drawn nearest-neighbour (image-rendering: pixelated, the image write's pixelated). */
  readonly pixelated: boolean;
};

const cache = new WeakMap<PaintSampleContext, ReadonlyMap<string, ReplacedSamplesBox>>();

/** The replaced boxes of a sample context by id: their paint rects and, for an image, its decoded pixels. */
export function replacedBoxes(ctx: PaintSampleContext): ReadonlyMap<string, ReplacedSamplesBox> {
  const hit = cache.get(ctx);
  if (hit !== undefined) return hit;
  // A case with no image, foreign view or video player needs no geometry, and runs no layout for it.
  if (!ctx.program.nodes.some((n) => n.writes.some((w) => w.kind === 'replaced-image' || w.kind === 'foreign-view' || w.kind === 'video-view' || w.kind === 'svg-shapes'))) {
    const none = new Map<string, ReplacedSamplesBox>();
    cache.set(ctx, none);
    return none;
  }
  const engine = expectedEngine();
  const input = programInput(ctx.program, ctx.viewport, ctx.dpr);
  const out = engine.layout(input, engine.measurer);
  if (out.kind !== 'ok') throw new Error(`the engine refused the program at ${ctx.dpr}`);
  const paints = replacedGeometries(engine, input, out.boxes, engine.measurer);
  const snapped = snapEdges(out.boxes);
  const borders = borderDevicePx(engine, input, engine.measurer);
  const order = new Map(out.boxes.map((b, i) => [b.id, i]));
  const byId = new Map(ctx.program.nodes.map((n) => [n.id, n]));
  const clipped = (id: string | null): boolean => {
    for (let a = id === null ? undefined : byId.get(id); a !== undefined; a = a.parent === null ? undefined : byId.get(a.parent)) {
      if (a.writes.some((w) => w.kind === 'padding-box-clip')) return true;
    }
    return false;
  };
  const opaque = (id: string): boolean => {
    const n = byId.get(id);
    return n !== undefined && n.writes.some((w) => w.kind === 'background-color' && w.color.alpha === 255) && !clipped(n.parent);
  };
  const boxes = new Map<string, ReplacedSamplesBox>();
  for (const n of ctx.program.nodes) {
    const paint = paints.get(n.id);
    if (paint === undefined) continue;
    const w = n.writes.find((x) => x.kind === 'replaced-image');
    const image = w === undefined || w.kind !== 'replaced-image' ? null : decodePng(new Uint8Array(Buffer.from(w.data, 'base64')), (d) => new Uint8Array(inflateSync(d)));
    const at = order.get(n.id) as number;
    const later = snapped.slice(at + 1);
    boxes.set(n.id, { paint, image, video: n.writes.some((x) => x.kind === 'video-view'), later, cover: later.filter((r) => opaque(r.id)), clip: imageClip(ctx, n.id, snapped[at] as SnappedRect, out.boxes[at] as { width: number; height: number }, borders.get(n.id) ?? [0, 0, 0, 0]), pixelated: w !== undefined && w.kind === 'replaced-image' && w.pixelated });
  }
  cache.set(ctx, boxes);
  return boxes;
}

/** The rounded corners of a replaced box's padding edge (device px), or none when its border box has no rounded corner. */
function imageClip(ctx: PaintSampleContext, id: string, s: SnappedRect, layout: { readonly width: number; readonly height: number }, border: readonly [number, number, number, number]): readonly Arc[] {
  const f = radiusFacts(ctx.program, id);
  if (f === null) return [];
  const r = roundedShape(s.left, s.top, s.right, s.bottom, layout.width / LU_PER_PX, layout.height / LU_PER_PX, border, f.lengths, ctx.dpr, NO_RADIUS_FAULTS);
  if (!hasRoundedCorner(r.slice(0, 8))) return [];
  const [bt, br, bb, bl] = border;
  const l = s.left + bl;
  const t = s.top + bt;
  return rectArcs(l, t, Math.max(l, s.right - br), Math.max(t, s.bottom - bb), r.slice(8, 16));
}
