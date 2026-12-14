// BG2 two-stage paint proof, host stage (notes/T074-bg2-spec.md §7 item 3): the TS reference raster of every gradient box
// (paint-gradient.ts, the code the device runs translated) against the committed Chrome 145 screenshots, at every pixel a
// gradient layer paints exactly and the background alone decides in Chrome (inside the inner border edge, clear of rounded arcs:
// paint-samples/gradient.ts backgroundOnly), at DPR 2, 3 and 2.625. The measured maximum per-channel difference is printed and must not
// exceed the gradient allowance (allowances/gradient.ts, GATE_CHANNEL_DELTA: no allowance, R2). Planted faults, each a Chrome
// behaviour the reference must model, must each make some pixel differ: the libm table ignored (R3, fdlibm slopes), unpremultiplied
// stops, no dither, the page origin for a composited layer (R4), the single-tile models swapped (R5), an obscuring border ignored
// and the root scroll origin of a right-to-left page ignored (R4).
import { backgroundPixelExact, backgroundRow, gradientFaults } from '@dragon/layout';
import type { GradientFaults } from '@dragon/layout';
import { borderDevicePx, programInput } from 'dragon';
import { describe, expect, it } from 'vitest';
import { GRADIENT_CHANNEL_DELTA } from '../src/allowances/gradient.ts';
import { GATE_CHANNEL_DELTA } from '../src/compare.ts';
import { DPRS } from '../src/dpr.ts';
import { expectedEngine, nativeCases } from '../src/native-host.ts';
import { backgroundOnly, backgroundPlans, caseRootX } from '../src/paint-samples/gradient.ts';
import { linearSlope } from '../../dragon/src/analysis/paint-values/gradient.ts';
import type { NativeProgram } from 'dragon';
import { caseBoxes, committedPixels, glyphLines } from '../src/pixel-reference.ts';
import type { Rgba } from './paint-model.ts';
import { boxes, modelAt } from './paint-model.ts';
import { DORMANT_PLANTS, PLANT_CASES } from '../src/device-run.ts';
import { imageItem, translucencyRefusal } from '../../dragon/src/analysis/paint-values/gradient.ts';
import type { ElementLayer } from '../../dragon/src/analysis/paint-values/gradient.ts';
import { parse } from 'css-tree';
import type { CssNode } from 'css-tree';

type Tally = { pixels: number; differing: number; maxDelta: number; first: string | null };

/** The program with every linear slope taken from fdlibm alone (the libmTableIgnored plant, R3). */
function withFdlibmSlopes(p: NativeProgram): NativeProgram {
  const nodes = p.nodes.map((n) => ({
    ...n,
    writes: n.writes.map((w) => {
      if (w.kind !== 'background-layers') return w;
      const layers = (w as unknown as { layers: { gradient: { radial: boolean; direction: string; angleDeg: number; slope: number } }[] }).layers.map((l) => ({ ...l, gradient: { ...l.gradient, slope: !l.gradient.radial && l.gradient.direction === 'angle' ? (linearSlope(l.gradient.angleDeg, { libmTableIgnored: true }) as number) : l.gradient.slope } }));
      return { ...w, layers } as unknown as typeof w;
    }),
  }));
  return { ...p, nodes };
}

/** The program with each write's layer origin moved back by the root scroll origin, which cancels it (the rootScrollIgnored plant). */
function withRootScrollIgnored(p: NativeProgram, rootX: number): NativeProgram {
  const nodes = p.nodes.map((n) => ({ ...n, writes: n.writes.map((w) => (w.kind === 'background-layers' ? ({ ...w, layerOrigin: [-rootX, 0] } as unknown as typeof w) : w)) }));
  return { ...p, nodes };
}

/** Every exact painted pixel of every gradient box of every case, at every DPR, against the committed Chrome PNG. */
function compareAll(faults: GradientFaults, libmTableIgnored = false, rootScrollIgnored = false): { tally: Tally; cases: number; boxes: number } {
  const tally: Tally = { pixels: 0, differing: 0, maxDelta: 0, first: null };
  let cases = 0;
  let boxes = 0;
  const engine = expectedEngine();
  for (const n of nativeCases()) {
    const base = libmTableIgnored ? withFdlibmSlopes(n.programs['android-views']) : n.programs['android-views'];
    if (!base.nodes.some((node) => node.writes.some((w) => w.kind === 'background-layers'))) continue;
    cases++;
    for (const dpr of DPRS) {
      const program = rootScrollIgnored ? withRootScrollIgnored(base, caseRootX(base, n.case.environment.viewport, dpr)) : base;
      const chrome = committedPixels(n.case.id, dpr);
      if (chrome === null) throw new Error(`${n.case.id}: no committed Chrome PNG at DPR ${dpr} (pnpm run parity:pixel-capture)`);
      const viewport = n.case.environment.viewport;
      const borders = borderDevicePx(engine, programInput(program, viewport, dpr), engine.measurer);
      // Chrome's border and rounded clip decide the pixels under a border and near or past a rounded corner, not the background.
      const only = backgroundOnly(program, viewport, caseBoxes(program, viewport, dpr), dpr);
      for (const { id, plan } of backgroundPlans(program, viewport, dpr, borders, faults)) {
        boxes++;
        for (let y = plan.top; y < plan.bottom; y++) {
          const row = backgroundRow(plan, y, faults);
          for (let x = plan.left; x < plan.right; x++) {
            const k = (x - plan.left) * 4;
            if (row[k + 3] !== 255 || !backgroundPixelExact(plan, x, y) || !only(id, x, y) || x < 0 || y < 0 || x >= chrome.width || y >= chrome.height) continue;
            tally.pixels++;
            const i = (y * chrome.width + x) * 4;
            let d = 0;
            for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs((chrome.data[i + c] as number) - (row[k + c] as number)));
            if (d > 0) {
              tally.differing++;
              if (tally.first === null) tally.first = `${n.case.id}@${dpr} ${id} (${x},${y}): Chrome ${[...chrome.data.subarray(i, i + 3)].join(',')}, reference ${row.slice(k, k + 3).join(',')}`;
            }
            tally.maxDelta = Math.max(tally.maxDelta, d);
          }
        }
      }
    }
  }
  return { tally, cases, boxes };
}

describe('BG2 reference raster against Chrome 145 (host stage of the two-stage paint proof)', () => {
  it('equals Chrome at every exactly painted gradient pixel, at DPR 2, 3 and 2.625; the gradient allowance is none', () => {
    expect(GRADIENT_CHANNEL_DELTA).toBe(GATE_CHANNEL_DELTA);
    const { tally, cases, boxes } = compareAll(gradientFaults('none'));
    console.log(`bg2-reference: ${cases} cases, ${boxes} box rasters, ${tally.pixels} pixels compared, ${tally.differing} differing, max per-channel difference ${tally.maxDelta}${tally.first === null ? '' : `; first ${tally.first}`}`);
    expect(cases).toBeGreaterThanOrEqual(10);
    expect(tally.pixels).toBeGreaterThan(1_000_000);
    expect(tally.maxDelta).toBeLessThanOrEqual(GRADIENT_CHANNEL_DELTA);
  }, 600_000);
  for (const plant of ['offsetOne', 'unpremultiplied', 'ditherOff', 'singleTileModelSwapped', 'obscuredBorderIgnored'] as const) {
    it(`catches the ${plant} plant`, () => {
      const { tally } = compareAll(gradientFaults(plant));
      console.log(`bg2-reference --plant ${plant}: ${tally.differing} of ${tally.pixels} pixels differ, max ${tally.maxDelta}`);
      expect(tally.differing).toBeGreaterThan(0);
    }, 600_000);
  }
  it('catches the rootScrollIgnored plant: the root layer of a right-to-left page overflowing to the left starts at its scroll origin (R4)', () => {
    const { tally } = compareAll(gradientFaults('none'), false, true);
    console.log(`bg2-reference --plant rootScrollIgnored: ${tally.differing} of ${tally.pixels} pixels differ, max ${tally.maxDelta}`);
    expect(tally.differing).toBeGreaterThan(0);
  }, 600_000);
  it('catches the libmTableIgnored plant: fdlibm slopes move Chrome pixels on the table\'s angles (R3)', () => {
    const { tally } = compareAll(gradientFaults('none'), true);
    console.log(`bg2-reference --plant libmTableIgnored: ${tally.differing} of ${tally.pixels} pixels differ, max ${tally.maxDelta}`);
    expect(tally.differing).toBeGreaterThan(0);
  }, 600_000);
});

describe('BG2 own-layer stacks over their backdrop (a position: fixed box, composited by the platform as Chrome composites its layer)', () => {
  it('equal Chrome at every clean pixel of gradient-fixed-fade: the raster over transparent, then over the backdrop rounded to nearest', () => {
    const engine = expectedEngine();
    const tally: Tally = { pixels: 0, differing: 0, maxDelta: 0, first: null };
    let cases = 0;
    for (const n of nativeCases()) {
      if (n.spec.id !== 'gradient-fixed-fade') continue;
      cases++;
      const program = n.programs['android-views'];
      const viewport = n.case.environment.viewport;
      for (const dpr of DPRS) {
        const chrome = committedPixels(n.case.id, dpr);
        if (chrome === null) throw new Error(`${n.case.id}: no committed Chrome PNG at DPR ${dpr} (pnpm run parity:pixel-capture)`);
        const list = boxes(program, viewport, dpr);
        const glyphs = glyphLines(program, viewport, dpr).flatMap((l) => l.glyphs);
        const nearGlyph = (x: number, y: number): boolean => glyphs.some((g) => x + 1 > g.left - 1 && x < g.right + 1 && y + 1 > g.top - 1 && y < g.bottom + 1);
        const flat = (x: number, y: number, c: Rgba): boolean => [[-1, 0], [1, 0], [0, -1], [0, 1]].every(([dx, dy]) => modelAt(list, x + (dx as number), y + (dy as number)).every((v, k) => v === c[k]));
        for (const { id, plan } of backgroundPlans(program, viewport, dpr, borderDevicePx(engine, programInput(program, viewport, dpr), engine.measurer))) {
          for (let y = plan.top; y < plan.bottom; y++) {
            const row = backgroundRow(plan, y, gradientFaults('none'));
            for (let x = plan.left; x < plan.right; x++) {
              if (!backgroundPixelExact(plan, x, y) || x < 0 || y < 0 || x >= chrome.width || y >= chrome.height || nearGlyph(x, y)) continue;
              const under = modelAt(list, x, y);
              if (!flat(x, y, under)) continue;
              const k = (x - plan.left) * 4;
              const a = row[k + 3] as number;
              const i = (y * chrome.width + x) * 4;
              tally.pixels++;
              let d = 0;
              for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(Math.round((row[k + c] as number) + ((under[c] as number) * (255 - a)) / 255) - (chrome.data[i + c] as number)));
              if (d > 0) {
                tally.differing++;
                if (tally.first === null) tally.first = `${n.case.id}@${dpr} ${id} (${x},${y}): Chrome ${[...chrome.data.subarray(i, i + 3)].join(',')}, layer ${row.slice(k, k + 4).join(',')} over ${under.slice(0, 3).join(',')}`;
              }
              tally.maxDelta = Math.max(tally.maxDelta, d);
            }
          }
        }
      }
    }
    console.log(`bg2-reference own layers: ${cases} cases, ${tally.pixels} pixels compared, ${tally.differing} differing, max per-channel difference ${tally.maxDelta}${tally.first === null ? '' : `; first ${tally.first}`}`);
    expect(cases).toBe(2);
    expect(tally.pixels).toBeGreaterThan(100_000);
    expect(tally.maxDelta).toBe(GATE_CHANNEL_DELTA);
  }, 600_000);
});

describe('the reference keeps to the pixels the background alone decides (backgroundOnly)', () => {
  it('leaves out the glyphs and the nested box Chrome paints over background-blend-initial\'s gradients, and keeps the rest of each box', () => {
    const n = nativeCases().find((c) => c.case.id === 'background-blend-initial');
    if (n === undefined) throw new Error('background-blend-initial is not a native case');
    const program = n.programs['android-views'];
    const viewport = n.case.environment.viewport;
    for (const dpr of DPRS) {
      const chrome = committedPixels(n.case.id, dpr);
      if (chrome === null) throw new Error(`background-blend-initial: no committed Chrome PNG at DPR ${dpr}`);
      const boxes = caseBoxes(program, viewport, dpr);
      const only = backgroundOnly(program, viewport, boxes, dpr);
      const at = (x: number, y: number): string => [...chrome.data.subarray((y * chrome.width + x) * 4, (y * chrome.width + x) * 4 + 3)].join(',');
      const engine = expectedEngine();
      const plans = backgroundPlans(program, viewport, dpr, borderDevicePx(engine, programInput(program, viewport, dpr), engine.measurer));
      let glyphsOver = 0;
      for (const g of glyphLines(program, viewport, dpr).flatMap((l) => l.glyphs)) {
        const x = Math.floor((g.left + g.right) / 2);
        const y = Math.floor((g.top + g.bottom) / 2);
        for (const { id, plan } of plans) {
          if (x < plan.left || x >= plan.right || y < plan.top || y >= plan.bottom) continue;
          glyphsOver++;
          // The fixture's text colour, rgb(20, 40, 160), is what Chrome paints there, not the gradient.
          expect(at(x, y), `${id}@${dpr} (${x},${y})`).toBe('20,40,160');
          expect(only(id, x, y), `${id}@${dpr} (${x},${y})`).toBe(false);
        }
      }
      expect(glyphsOver, `DPR ${dpr}`).toBeGreaterThan(0);
      const child = boxes.find((b) => b.id === 'n6c');
      if (child === undefined) throw new Error('background-blend-initial has no n6c box');
      const cx = child.left + child.border.left + 1;
      const cy = child.bottom - child.border.bottom - 2;
      expect(at(cx, cy), `n6c@${dpr}`).toBe('153,170,221');
      expect(only('n6', cx, cy), `n6@${dpr} under n6c`).toBe(false);
      for (const { id, plan } of plans) {
        let kept = 0;
        for (let y = plan.top; y < plan.bottom; y++) for (let x = plan.left; x < plan.right; x++) if (only(id, x, y)) kept++;
        expect(kept, `${id}@${dpr}`).toBeGreaterThan(0);
      }
    }
  }, 600_000);
});

describe('the gradient-unpremultiplied-upload plant is live on the fixed boxes, the only translucent rasters the native targets draw', () => {
  const layer = (text: string): ElementLayer => {
    const tokens = (parse(text, { context: 'value' } as never) as unknown as { children: { toArray(): CssNode[] } }).children.toArray().filter((n) => n.type !== 'WhiteSpace');
    const item = imageItem(tokens);
    if (!item.ok) throw new Error(item.refusal.reason);
    return { image: item.value, geometry: { sizeKind: 'length', sizeX: { unit: 'auto', value: 0 }, sizeY: { unit: 'auto', value: 0 }, positionX: { unit: 'percent', value: 0 }, positionY: { unit: 'percent', value: 0 }, repeatX: 'repeat', repeatY: 'repeat', origin: 'padding-box', clip: 'border-box' } };
  };
  it('runs on gradient-fixed-fade, and a translucent stack in no layer of its own stays refused (R6(c))', () => {
    expect(DORMANT_PLANTS['gradient-unpremultiplied-upload']).toBeUndefined();
    expect(PLANT_CASES['gradient-unpremultiplied-upload']).toEqual(['gradient-fixed-fade']);
    expect(translucencyRefusal([layer('linear-gradient(red, transparent)')], { r: 0, g: 0, b: 0, alpha: 0 }, { r: 255, g: 0, b: 0, alpha: 255 }, { borders: [0, 0, 0, 0], padding: [0, 0, 0, 0], obscures: [false, false, false, false] })).not.toBeNull();
  });
  it('rasters alpha strictly between 0 and 255 on the fixed fades (gradient-fixed-fade, gradient-fixed-fade-scroll) at every DPR, and only 0 or 255 on every other gradient case', () => {
    // CGImage premultipliedLast vs an unpremultiplied upload, and copyPixelsFromBuffer vs setPixels, read a pixel differently only
    // when its alpha is strictly between 0 and 255: an unpremultiplied reading of (r, g, b, a) composites r * a / 255.
    const engine = expectedEngine();
    const partialOn = new Map<string, number>();
    const elsewhere: string[] = [];
    for (const n of nativeCases()) {
      const program = n.programs['android-views'];
      if (!program.nodes.some((node) => node.writes.some((w) => w.kind === 'background-layers'))) continue;
      for (const dpr of DPRS) {
        const viewport = n.case.environment.viewport;
        for (const { id, plan } of backgroundPlans(program, viewport, dpr, borderDevicePx(engine, programInput(program, viewport, dpr), engine.measurer))) {
          for (let y = plan.top; y < plan.bottom; y++) {
            const row = backgroundRow(plan, y, gradientFaults('none'));
            for (let k = 3; k < row.length; k += 4) {
              const a = row[k] as number;
              if (a === 0 || a === 255) continue;
              const at = `${n.case.id}@${dpr}`;
              if (n.spec.id === 'gradient-fixed-fade' || n.spec.id === 'gradient-fixed-fade-scroll') partialOn.set(at, (partialOn.get(at) ?? 0) + 1);
              else if (elsewhere.length < 5) elsewhere.push(`${at} ${id} (${plan.left + (k - 3) / 4},${y}) alpha ${a}`);
            }
          }
        }
      }
    }
    expect([...partialOn.keys()].sort()).toEqual(DPRS.flatMap((d) => [`gradient-fixed-fade-rtl@${d}`, `gradient-fixed-fade-scroll@${d}`, `gradient-fixed-fade@${d}`]).sort());
    expect(elsewhere).toEqual([]);
  }, 600_000);
});
