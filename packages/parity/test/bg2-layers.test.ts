// BG2 R4 (notes/T074-bg2-spec.md): the composited layer each gradient box rasters in, which starts the cc tiles, the dither and
// the shader matrix, is the one the compiler predicts. Every gradient case opens in Chrome 145 at DPR 2; CDP LayerTree lists the
// composited layers with the DOM node each paints for. The compiler puts every box Dragon draws in the root scroller's layer
// (gradientLayerOf, origin 0, 0, in the write), so no gradient box may own a layer of its own, and the root layer must start at the
// page origin. The planted prediction (each box in a layer of its own) must be caught. The root scroller's scrolling contents start
// at its scroll origin: in a right-to-left document overflowing to the left, Chrome's contents layer is wider than the viewport by
// that overflow, which must equal the origin the device computes (paint-samples/gradient.ts rootScrollX); the planted origin 0 must
// be caught on a case that overflows.
import type { CDPSession, Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { launchChrome, openPage } from '../src/chrome.ts';
import { atDpr } from '../src/dpr.ts';
import { borderDevicePx, programInput } from 'dragon';
import { BACKEND_OF, expectedEngine, nativeCases } from '../src/native-host.ts';
import { backgroundPlans, caseRootX } from '../src/paint-samples/gradient.ts';

type Layer = { readonly layerId: string; readonly parentLayerId?: string; readonly backendNodeId?: number; readonly offsetX: number; readonly offsetY: number; readonly width?: number; readonly drawsContent: boolean; readonly transform?: readonly number[] };
/** own: the write's ownLayer, so Chrome composites the box in a layer of its own at origin (compositedLayerOrigin). */
type Prediction = { readonly id: string; readonly origin: readonly [number, number]; readonly own: boolean };

/** The composited layers of the page once LayerTree has reported them; two frames make Chrome commit, and 20 s without a report fails. */
async function layers(cdp: CDPSession, page: Page): Promise<readonly Layer[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const got = new Promise<readonly Layer[]>((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('LayerTree reported no layers within 20 s')), 20_000);
    cdp.on('LayerTree.layerTreeDidChange', (e: { layers?: Layer[] }) => {
      if (e.layers !== undefined && e.layers.length > 0) resolve(e.layers);
    });
  });
  await cdp.send('LayerTree.enable');
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  try {
    return await got;
  } finally {
    clearTimeout(timer);
  }
}

/** A layer's origin in its parent: its offset plus its transform's translation (a fixed box's layer is placed by the transform), or null for any other transform. */
function layerOrigin(l: Layer): readonly [number, number] | null {
  const t = l.transform;
  if (t === undefined) return [l.offsetX, l.offsetY];
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  if (t.length !== 16 || identity.some((v, k) => t[k] !== v) || t[14] !== 0 || t[15] !== 1) return null;
  return [l.offsetX + (t[12] as number), l.offsetY + (t[13] as number)];
}

/** The problems of a page's layers against the predictions: a gradient box in a layer of its own, or a root layer off the origin. */
export function layerProblems(found: readonly Layer[], nodeOf: ReadonlyMap<string, number>, predictions: readonly Prediction[]): string[] {
  const problems: string[] = [];
  const root = found.find((l) => l.parentLayerId === undefined);
  if (root === undefined) return ['no root layer'];
  for (const p of predictions) {
    const node = nodeOf.get(p.id);
    if (node === undefined) {
      problems.push(`${p.id}: no DOM node`);
      continue;
    }
    const own = found.find((l) => l.backendNodeId === node && l.drawsContent);
    const at = own === undefined ? null : layerOrigin(own);
    if (!p.own && p.origin[0] === 0 && p.origin[1] === 0) {
      if (own !== undefined) problems.push(`${p.id}: Chrome gives it a layer of its own at ${at === null ? 'a non-translation transform' : at.join(', ')}; the compiler predicts the root layer`);
    } else if (at === null || at[0] !== p.origin[0] || at[1] !== p.origin[1]) problems.push(`${p.id}: the compiler predicts a layer at ${p.origin.join(', ')}, Chrome has ${own === undefined ? 'none' : at === null ? 'a non-translation transform' : at.join(', ')}`);
  }
  if (root.offsetX !== 0 || root.offsetY !== 0) problems.push(`the root layer starts at ${root.offsetX}, ${root.offsetY}`);
  return problems;
}

describe('BG2 R4: each gradient box rasters in the layer the compiler predicts (CDP LayerTree, Chrome 145 at DPR 2)', () => {
  const cases = nativeCases().filter((n) => n.programs[BACKEND_OF.android].nodes.some((node) => node.writes.some((w) => w.kind === 'background-layers')));
  it('opens every gradient case and finds no gradient box composited apart from the root layer', async () => {
    expect(cases.length).toBeGreaterThanOrEqual(10);
    const browser = await launchChrome(2);
    const engine = expectedEngine();
    let boxes = 0;
    let overflowing = 0;
    try {
      for (const n of cases) {
        const page = await openPage(browser, n.case.authoredHtml, atDpr(n.case.environment, 2));
        try {
          const cdp = await page.context().newCDPSession(page);
          const found = await layers(cdp, page);
          const program = n.programs[BACKEND_OF.android];
          const viewport = n.case.environment.viewport;
          const ownPlans = new Map(backgroundPlans(program, viewport, 2, borderDevicePx(engine, programInput(program, viewport, 2), engine.measurer)).map(({ id, plan }) => [id, [plan.originX, plan.originY] as const]));
          const predictions: Prediction[] = program.nodes.flatMap((node) => node.writes.filter((w) => w.kind === 'background-layers').map((w) => {
            const write = w as unknown as { layerOrigin: readonly [number, number]; ownLayer: unknown };
            const own = write.ownLayer !== null;
            const origin = own ? ownPlans.get(node.id) : write.layerOrigin;
            if (origin === undefined) throw new Error(`${n.case.id}: ${node.id} has no background plan`);
            return { id: node.id, origin, own };
          }));
          const nodeOf = new Map<string, number>();
          const doc = (await cdp.send('DOM.getDocument', { depth: -1 })) as { root: { nodeId: number } };
          for (const p of predictions) {
            const q = (await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: `[data-dragon-id="${p.id}"]` })) as { nodeId: number };
            if (q.nodeId === 0) continue;
            const d = (await cdp.send('DOM.describeNode', { nodeId: q.nodeId })) as { node: { backendNodeId: number } };
            nodeOf.set(p.id, d.node.backendNodeId);
          }
          // The root scroller's contents origin: in rtl, the contents layer's width beyond the viewport layer's is the overflow on the left.
          const reasons = await Promise.all(found.map(async (l) => ((await cdp.send('LayerTree.compositingReasons', { layerId: l.layerId })) as { compositingReasonIds: string[] }).compositingReasonIds));
          const contents = found.find((_l, k) => (reasons[k] as string[]).includes('RootScroller'));
          const viewportLayer = found.find((_l, k) => (reasons[k] as string[]).includes('Viewport'));
          if (contents === undefined || viewportLayer === undefined) throw new Error(`${n.case.id}: no root scroller contents or viewport layer`);
          const chromeRootX = n.case.environment.direction === 'rtl' ? (viewportLayer.width ?? 0) - (contents.width ?? 0) : 0;
          const predictedRootX = caseRootX(n.programs[BACKEND_OF.android], n.case.environment.viewport, 2);
          expect(predictedRootX, `${n.case.id} root scroll origin`).toBe(chromeRootX);
          if (chromeRootX !== 0) overflowing++;
          boxes += predictions.length;
          expect(layerProblems(found, nodeOf, predictions), n.case.id).toEqual([]);
          // The plant: predicting each box in a layer of its own at its page origin must be caught.
          if (predictions.length > 0) expect(layerProblems(found, nodeOf, predictions.map((p) => ({ ...p, origin: [1, 1] as const }))).length, `${n.case.id} plant`).toBeGreaterThan(0);
        } finally {
          await page.context().close();
        }
      }
    } finally {
      await browser.close();
    }
    console.log(`bg2-layers: ${cases.length} cases, ${boxes} gradient boxes, each in the layer predicted (own layers by compositedLayerOrigin); ${overflowing} rtl cases scrolled to their origin`);
    expect(boxes).toBeGreaterThan(50);
    // The plant: the origin 0 on a case that overflows to the left must differ from Chrome's (gradient-rounded-rtl).
    expect(overflowing).toBeGreaterThan(0);
  }, 1_800_000);
  it('reports a box Chrome composites apart from a root prediction', () => {
    const found: Layer[] = [{ layerId: 'r', offsetX: 0, offsetY: 0, drawsContent: true }, { layerId: 'a', parentLayerId: 'r', backendNodeId: 7, offsetX: 10, offsetY: 4, drawsContent: true }];
    expect(layerProblems(found, new Map([['box', 7]]), [{ id: 'box', origin: [0, 0], own: false }])).toEqual(['box: Chrome gives it a layer of its own at 10, 4; the compiler predicts the root layer']);
    expect(layerProblems(found, new Map([['box', 7]]), [{ id: 'box', origin: [10, 4], own: false }])).toEqual([]);
    expect(layerProblems(found, new Map([['other', 8]]), [{ id: 'other', origin: [0, 0], own: false }])).toEqual([]);
    expect(layerProblems(found, new Map([['box', 7]]), [{ id: 'box', origin: [0, 0], own: true }])).toEqual(['box: the compiler predicts a layer at 0, 0, Chrome has 10, 4']);
    expect(layerProblems([found[0] as Layer], new Map([['box', 7]]), [{ id: 'box', origin: [0, 0], own: true }])).toEqual(['box: the compiler predicts a layer at 0, 0, Chrome has none']);
    const fixed: Layer[] = [found[0] as Layer, { layerId: 'f', parentLayerId: 'r', backendNodeId: 7, offsetX: 0, offsetY: 0, drawsContent: true, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 477, 0, 1] }];
    expect(layerProblems(fixed, new Map([['box', 7]]), [{ id: 'box', origin: [0, 477], own: true }])).toEqual([]);
    expect(layerProblems(fixed, new Map([['box', 7]]), [{ id: 'box', origin: [0, 478], own: true }])).toEqual(['box: the compiler predicts a layer at 0, 478, Chrome has 0, 477']);
  });
});
