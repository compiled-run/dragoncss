// A page session's layouts at many viewports share what reads neither the viewport nor the safe area (block.ts SharedLayouts): each
// answers as a fresh layout does, a viewport-free grid item's intrinsic sizes are measured once, and an item that reads either is not shared.
import { describe, expect, it } from 'vitest';
import { newKeptLayouts, newSharedLayouts, NO_ENGINE_FAULTS, type IntrinsicMemo, type SharedLayouts } from '../src/block.ts';
import { NO_GRID_FAULTS } from '../src/grid.ts';
import type { ControlBox, GridContainerStyle, GridItemStyle, LayoutBox, LayoutInput, TrackSize } from '../src/index.ts';
import { ahemMeasurer } from '../src/index.ts';
import { layoutWithInflow, layoutWithInflowKept, resolvedInput, resolvedInputKept } from '../src/layout.ts';
import { box, neutralEnvironment, px, text } from './helpers.ts';

const fr: TrackSize = { kind: 'breadth', breadth: { kind: 'fr', value: 1 } };
const AUTO: TrackSize = { kind: 'breadth', breadth: { kind: 'auto' } };
const item: GridItemStyle = { column: { kind: 'auto', span: 1 }, row: { kind: 'auto', span: 1 }, justifySelf: 'auto' };
const grid: GridContainerStyle = {
  templateColumns: [{ count: 4, sizes: [fr] }], templateRows: [], autoColumns: [AUTO], autoRows: [AUTO], explicitColumnCount: 4, explicitRowCount: 0,
  autoRepeatColumns: null, autoRepeatRows: null, autoFlow: 'row', dense: false, justifyItems: 'normal',
};
type Padding = LayoutBox['style']['paddingLeft'];
const vw = (value: number): Padding => ({ kind: 'calc', range: 'non-negative', expr: { kind: 'viewport', value, axis: 'width', size: 'large' } });
const safeLeft: Padding = { kind: 'calc', range: 'non-negative', expr: { kind: 'env', value: 1, side: 'left' } };

function card(i: number, over: Partial<LayoutBox['style']> = {}): LayoutBox {
  return box(`card${i}`, { gridItem: item, paddingLeft: px(8), paddingRight: px(8), ...over }, [box(`title${i}`, {}, [text(`text${i}`, `XX XXXX ${'X'.repeat(3 + (i % 5))} XXX`)])]);
}

/** Eight cards in four 1fr columns; with `reads`, card 2 is padded in vw and card 5 by the left safe-area inset. */
function page(reads: boolean): LayoutBox {
  const cards = Array.from({ length: 8 }, (_, i) => card(i, reads && i === 2 ? { paddingLeft: vw(2) } : reads && i === 5 ? { paddingRight: safeLeft } : {}));
  return box('root', { paddingLeft: px(16), paddingRight: px(16) }, [box('grid', { display: 'grid', columnGap: px(12), grid }, cards)]);
}

function at(root: LayoutBox, width: number, dpr: number): LayoutInput {
  const viewport = { width, height: 700 };
  return { viewport, devicePixelRatio: dpr, ...neutralEnvironment(viewport), safeArea: { top: 0, right: 0, bottom: 0, left: width % 7 }, root };
}

/** Widths a window is dragged through: up past the session's eight environments and back down. */
const WIDTHS = [...Array.from({ length: 24 }, (_, k) => 320 + k * 53), ...Array.from({ length: 24 }, (_, k) => 1539 - k * 47)];

class Counted extends Map<LayoutBox | ControlBox, IntrinsicMemo[]> {
  hits = 0;
  override get(k: LayoutBox | ControlBox): IntrinsicMemo[] | undefined {
    const v = super.get(k);
    if (v !== undefined) this.hits++;
    return v;
  }
}

/** Lays the page out at each width with one kept layouts per width, all sharing `shared`, and the same with nothing kept. */
function sweep(root: LayoutBox, dpr: number, shared: SharedLayouts): { readonly kept: string[]; readonly fresh: string[] } {
  const kept: string[] = [];
  const fresh: string[] = [];
  for (const width of WIDTHS) {
    const input = at(root, width, dpr);
    const k = newKeptLayouts(shared);
    kept.push(JSON.stringify([layoutWithInflowKept(input, ahemMeasurer, k).result, resolvedInputKept(input, ahemMeasurer, k)]));
    fresh.push(JSON.stringify([layoutWithInflow(input, ahemMeasurer, NO_ENGINE_FAULTS, NO_GRID_FAULTS).result, resolvedInput(input, ahemMeasurer, NO_ENGINE_FAULTS)]));
  }
  return { kept, fresh };
}

describe('layouts at many viewports sharing what reads neither the viewport nor the safe area', () => {
  for (const dpr of [1, 2]) {
    it(`DPR ${dpr}: a grid of viewport-free cards answers as fresh layouts at every width, its cards measured once`, () => {
      const intrinsics = new Counted();
      const shared = { ...newSharedLayouts(), intrinsics };
      const root = page(false);
      const { kept, fresh } = sweep(root, dpr, shared);
      for (let i = 0; i < WIDTHS.length; i++) expect(kept[i], `width ${WIDTHS[i]}`).toBe(fresh[i]);
      expect(kept[0]).toContain('"ok"');
      const measured = intrinsics.size;
      expect(measured).toBeGreaterThan(0);
      expect(intrinsics.hits).toBeGreaterThan(measured * (WIDTHS.length - 2));
    });

    it(`DPR ${dpr}: a card padded in vw or by the safe area is not shared, and every width still answers as a fresh layout`, () => {
      const shared = newSharedLayouts();
      const root = page(true);
      const { kept, fresh } = sweep(root, dpr, shared);
      for (let i = 0; i < WIDTHS.length; i++) expect(kept[i], `width ${WIDTHS[i]}`).toBe(fresh[i]);
      const grid = root.children[0] as LayoutBox;
      expect(shared.readsViewport.get(grid.children[2] as LayoutBox)).toBe(true);
      expect(shared.readsViewport.get(grid.children[5] as LayoutBox)).toBe(true);
      expect(shared.readsViewport.get(grid.children[0] as LayoutBox)).toBe(false);
      expect(shared.resolved.has(grid.children[2] as LayoutBox)).toBe(false);
    });
  }

  it('the comparison sees a wrong share: a vw card taken as viewport-free answers otherwise than a fresh layout', () => {
    const shared = newSharedLayouts();
    const root = page(true);
    shared.readsViewport.set((root.children[0] as LayoutBox).children[2] as LayoutBox, false);
    const { kept, fresh } = sweep(root, 2, shared);
    expect(kept.some((k, i) => k !== fresh[i])).toBe(true);
  });
});
