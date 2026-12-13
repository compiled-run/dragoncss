// SELD-R1b (notes/T047-runtime-spec.md §3.3 items 2 and 5, amendment T063J): the host hit lane. Chrome's elementFromPoint, committed
// in packages/parity/expected-hit for every layout case at every point of its derived grid, must equal the TypeScript hit test
// (packages/layout/src/rt-hit.ts) over the engine's boxes at every point; each hit plant must fail it; a tap activates the
// nearest ancestor of Chrome's element that has an activation handler.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hitTransformRefusal, NO_HIT_FAULTS, NO_HIT_TABLE_FAULTS } from '../../layout/src/rt-hit.ts';
import { capturedIds, caseHitTable, chromeHitPoint, committedHits, committedHitsAt, compareHits, compareHitsAt, gridSha256, HIT_DPR_CAPTURES, HIT_FACTS_PATH, hitCases, hitFactsJson, hitGrid, hitGridAt, hitRefusal, hitRefusedCases, tapTarget } from '../src/hit-capture.ts';
import type { NativeCase } from '../src/native-host.ts';
import { deviceCheckCases, nativeCases } from '../src/native-host.ts';
import { repoPath } from '../src/paths.ts';
import { hitCaseIds, nativeTargets } from '../src/targets.ts';
import { CLAMP_OUT, CLAMP_REASON, FLOAT_OUT, FLOAT_REASON, INLINE_OUT, INLINE_REASON, MARKER_OUT, MARKER_REASON, SHAPED_REASON, STACKING_OUT, STACKING_REASON, SVG_OUT, SVG_REASON, TRANSFORM_REASON } from './hit-refusals.ts';
import { shapedCaseIds } from '../src/text-latin-run.ts';
import { GRID_OUT, GRID_REASON } from './hit-refusals-grid.ts';
import { CONTROLS_OUT, CONTROLS_REASON } from './hit-refusals-controls.ts';
import { CLIP_PATH_OUT, CLIP_PATH_REASON, CLIP_RECT_OUT, CLIP_RECT_REASON } from './hit-refusals-clip-rect.ts';

const cases = hitCases();

describe('the host hit lane', () => {
  // The hit lane leaves out the union of the refusals in hit-refusals*.ts; taking any alone would bring the others' cases back.
  const transformed = (): string[] => nativeCases().filter((n) => n.programs.uikit.nodes.some((x) => x.writes.some((w) => w.kind === 'transform' && hitTransformRefusal(x.id, w.ops) !== null))).map((n) => n.case.id);
  it('leaves out exactly the union of the rotated transform cases, the PNT1 stacking cases, the INL1a inline-box and <br> fixtures, the GRID fixtures, the MASK-CLIP clip and clip-path fixtures, the svg fixtures, the TXT2-g line-clamp fixtures, the FORM-a controls fixtures, the FLT float fixtures and the TXT1a-2 shaped cases, each with a named reason', () => {
    const hit = new Set(cases.map((n) => n.case.id));
    const out = nativeCases().filter((n) => !hit.has(n.case.id));
    const union = new Set([...shapedCaseIds(), ...transformed(), ...STACKING_OUT, ...INLINE_OUT, ...GRID_OUT, ...CLIP_RECT_OUT, ...CLIP_PATH_OUT, ...SVG_OUT, ...CLAMP_OUT, ...MARKER_OUT, ...CONTROLS_OUT, ...FLOAT_OUT]);
    expect(out.map((n) => n.case.id)).toEqual(nativeCases().map((n) => n.case.id).filter((id) => union.has(id)));
    for (const n of out.filter((x) => INLINE_OUT.includes(x.case.id))) expect(() => caseHitTable(n), n.case.id).toThrow(INLINE_REASON);
    for (const n of out.filter((x) => CLAMP_OUT.includes(x.case.id))) expect(() => caseHitTable(n), n.case.id).toThrow(CLAMP_REASON);
    for (const n of out.filter((x) => GRID_OUT.includes(x.case.id))) expect(() => caseHitTable(n), n.case.id).toThrow(GRID_REASON);
    for (const n of out.filter((x) => CONTROLS_OUT.includes(x.case.id))) expect(() => caseHitTable(n), n.case.id).toThrow(CONTROLS_REASON);
    for (const n of out.filter((x) => FLOAT_OUT.includes(x.case.id))) expect(() => caseHitTable(n), n.case.id).toThrow(FLOAT_REASON);
    // The device-hit lane declares exactly the hit cases at every device DPR (targets.ts hitCaseIds), so P5 counts them, not all.
    expect(hitCaseIds()).toEqual(cases.map((n) => n.case.id));
    for (const t of nativeTargets()) for (const s of t.lanes.find((l) => l.lane === 'device-hit')?.sets ?? []) expect(s.ids, `${t.target} ${s.dpr}`).toEqual(hitCaseIds());
    // SELD-R2 PR 5: the device check lanes run the forced device cases too, which have no hit facts of their own.
    for (const t of nativeTargets()) for (const s of t.lanes.find((l) => l.lane === 'device-frames')?.sets ?? []) expect(s.ids.length, `${t.target} ${s.dpr}`).toBe(deviceCheckCases().length);
  });

  it('has a capture of every layout case, on the grid its hit table derives', () => {
    // Derived-count pin: every layout case, including the 10 hit-* cases.
    expect(cases.filter((n) => n.case.id.startsWith('hit-')).map((n) => n.case.id)).toEqual(['hit-line-strip-a', 'hit-line-strip-a-rtl', 'hit-line-strip-b', 'hit-line-strip-b-rtl', 'hit-order', 'hit-order-rtl', 'hit-pointer-events', 'hit-pointer-events-rtl', 'hit-z-index-positive', 'hit-z-index-positive-rtl', 'hit-visibility', 'hit-visibility-rtl', 'hit-svg-icon', 'hit-svg-icon-rtl', 'hit-atomic-inline', 'hit-atomic-inline-rtl', 'hit-atomic-inline-context', 'hit-atomic-inline-context-rtl', 'hit-atomic-inline-context-nest', 'hit-atomic-inline-context-nest-rtl', 'hit-atomic-inline-notes', 'hit-atomic-inline-notes-rtl', 'hit-object-fit-rows', 'hit-object-fit-rows-rtl']);
    for (const n of cases) {
      const c = committedHits(n.case.id);
      const grid = hitGrid(caseHitTable(n), n.case.environment.viewport);
      expect([n.case.id, c.points, c.gridSha256]).toEqual([n.case.id, grid.length, gridSha256(grid)]);
    }
  });

  it('refuses by name every case whose program writes a rotated transform (T064 R13; SELD-R2b T146 lifts it), and the PNT1 stacking, INL1a inline, GRID, MASK-CLIP clip and clip-path, svg (SVG-a2 lifts it), FORM-a controls, FLT float and shaped cases (TXT1a-2 phase R) with their own reasons', () => {
    const refused = hitRefusedCases();
    const moved = new Set(transformed());
    expect(refused.filter((r) => moved.has(r.id)).map((r) => r.id)).toEqual(transformed());
    expect(refused.filter((r) => GRID_OUT.includes(r.id)).map((r) => r.id).sort()).toEqual([...GRID_OUT].sort());
    expect(refused.filter((r) => CLIP_RECT_OUT.includes(r.id)).map((r) => r.id).sort()).toEqual([...CLIP_RECT_OUT].sort());
    expect(refused.filter((r) => CLIP_PATH_OUT.includes(r.id)).map((r) => r.id).sort()).toEqual([...CLIP_PATH_OUT].sort());
    expect(refused.filter((r) => CLAMP_OUT.includes(r.id)).map((r) => r.id).sort()).toEqual([...CLAMP_OUT].sort());
    expect(refused.filter((r) => MARKER_OUT.includes(r.id)).map((r) => r.id).sort()).toEqual([...MARKER_OUT].sort());
    expect(refused.filter((r) => CONTROLS_OUT.includes(r.id)).map((r) => r.id).sort()).toEqual([...CONTROLS_OUT].sort());
    expect(refused.filter((r) => FLOAT_OUT.includes(r.id)).map((r) => r.id).sort()).toEqual([...FLOAT_OUT].sort());
    expect(moved.size).toBeGreaterThan(0);
    // TXT1a-2: every shaped case is refused first, with its own reason.
    expect(refused.filter((r) => shapedCaseIds().has(r.id)).map((r) => r.id).sort()).toEqual([...shapedCaseIds()].sort());
    for (const r of refused) {
      if (shapedCaseIds().has(r.id)) expect(r.reason, r.id).toMatch(SHAPED_REASON);
      else if (moved.has(r.id)) expect(r.reason, r.id).toMatch(TRANSFORM_REASON);
      else if (STACKING_OUT.includes(r.id)) expect(r.reason, r.id).toMatch(STACKING_REASON);
      else if (SVG_OUT.includes(r.id)) expect(r.reason, r.id).toMatch(SVG_REASON);
      else if (CLAMP_OUT.includes(r.id)) expect(r.reason, r.id).toMatch(CLAMP_REASON);
      else if (GRID_OUT.includes(r.id)) expect(r.reason, r.id).toMatch(GRID_REASON);
      else if (CLIP_RECT_OUT.includes(r.id)) expect(r.reason, r.id).toMatch(CLIP_RECT_REASON);
      else if (CLIP_PATH_OUT.includes(r.id)) expect(r.reason, r.id).toMatch(CLIP_PATH_REASON);
      else if (MARKER_OUT.includes(r.id)) expect(r.reason, r.id).toMatch(MARKER_REASON);
      else if (CONTROLS_OUT.includes(r.id)) expect(r.reason, r.id).toMatch(CONTROLS_REASON);
      else if (FLOAT_OUT.includes(r.id)) expect(r.reason, r.id).toMatch(FLOAT_REASON);
      else expect([INLINE_OUT.includes(r.id), r.reason], r.id).toEqual([true, expect.stringMatching(INLINE_REASON)]);
    }
    const covered = new Set(cases.map((n) => n.case.id));
    for (const r of refused) expect(covered.has(r.id), r.id).toBe(false);
    expect(cases.length + refused.length).toBe(nativeCases().length);
  });

  it('pairs the layout vectors with the hit facts every case compiles to now', () => {
    // packages/layout/rt-vectors/hit/facts.json feeds the P1 hit suite on the devices; a stale file would test old facts there.
    expect(readFileSync(repoPath(HIT_FACTS_PATH), 'utf8'), 'run pnpm run parity:hit-capture -- --vectors').toBe(hitFactsJson(cases));
  });

  it('names Chrome\'s element at every point of every case', () => {
    let points = 0;
    const mismatches: string[] = [];
    for (const n of cases) {
      const r = compareHits(n, committedHits(n.case.id));
      expect(r.stale, n.case.id).toBe(false);
      points += r.points;
      for (const m of r.mismatches.slice(0, 3)) mismatches.push(`${m.case} (${m.x / 64}, ${m.y / 64}): Chrome ${m.chrome}, Dragon ${m.dragon}`);
    }
    expect(mismatches).toEqual([]);
    expect(points).toBeGreaterThan(600000);
  });
});

describe('the host hit lane at a fractional device DPR', () => {
  // Chrome at --force-device-scale-factor=2.625 lays out in device px and snaps text rects there, as rt-hit.ts does at that DPR: the
  // device-hit lane's expectedHitRuns and the device-traces reference hit test with that model, so it must name Chrome's element too.
  it('names Chrome\'s element at every point of every DPR capture, on the grid its table derives at that DPR', () => {
    const byId = new Map(cases.map((n) => [n.case.id, n]));
    const fieldIds = ['controls-textarea', 'grid-controls-fields', 'hit-object-fit-rows', 'hit-object-fit-rows-rtl', 'replaced-fit', 'replaced-fit-rtl'];
    const fittedIds = ['controls-textarea', 'grid-controls-fields', 'replaced-fit', 'replaced-fit-rtl'];
    const visibilityIds = ['hit-visibility', 'hit-visibility-rtl'];
    const contextIds = ['hit-atomic-inline-context', 'hit-atomic-inline-context-rtl', 'hit-atomic-inline-context-nest', 'hit-atomic-inline-context-nest-rtl', 'hit-atomic-inline-notes', 'hit-atomic-inline-notes-rtl'];
    const zIds = ['hit-z-index-positive', 'hit-z-index-positive-rtl'];
    expect(HIT_DPR_CAPTURES.map((d) => [d.dpr, d.ids])).toEqual([[2, [...visibilityIds, ...contextIds, ...fieldIds, ...zIds]], [2.625, [...visibilityIds, 'interaction-combo', 'interaction-combo-rtl', 'radius-basic', 'radius-clip', 'transform-hit-scale', 'transform-hit-subpixel', 'transform-hit-snap', 'opacity-group-transform', ...contextIds, ...fittedIds, ...zIds]], [3, [...visibilityIds, ...contextIds, ...fieldIds, ...zIds]]]);
    for (const { dpr, ids } of HIT_DPR_CAPTURES) {
      const mismatches: string[] = [];
      for (const id of ids) {
        const n = byId.get(id);
        if (n === undefined) throw new Error(`${id} is not a hit case`);
        const c = committedHitsAt(id, dpr);
        const grid = hitGridAt(caseHitTable(n, undefined, dpr), n.case.environment.viewport, dpr);
        expect([id, c.dpr, c.points, c.gridSha256]).toEqual([id, dpr, grid.length, gridSha256(grid)]);
        const r = compareHitsAt(n, c, dpr);
        expect(r.stale, id).toBe(false);
        for (const m of r.mismatches.slice(0, 3)) mismatches.push(`${m.case} (${m.x / (dpr * 64)}, ${m.y / (dpr * 64)}): Chrome ${m.chrome}, Dragon ${m.dragon}`);
        if (!id.startsWith('interaction-combo')) continue;
        // The device-traces step (2, 30) is on c's bottom edge, y 30, over d: c's text rect snapped to device px (53
        // to 79) holds the band from 78.75 to 79 device px at 2.625, so Chrome names c there, where DPR 1 names d.
        const w = n.case.environment.viewport.width;
        // c's 10 px X, snapped to device px: 0 to 26 at 2.625 (390 to 400 in rtl: 1024 to 1050).
        const [x0, x1] = id.endsWith('-rtl') ? [Math.round((w - 10) * dpr) * 64, Math.round(w * dpr) * 64] : [0, Math.round(10 * dpr) * 64];
        const chrome = capturedIds(c);
        const [y0, y1] = [30 * dpr * 64, Math.ceil(30 * dpr) * 64];
        const row = grid.flatMap(([gx, gy], i) => (gy >= y0 && gy < y1 && gx >= x0 && gx < x1 ? [[gx, gy, chrome[i]]] : []));
        expect(row.length, id).toBeGreaterThan(1);
        expect(row.filter(([, , h]) => h !== 'c'), id).toEqual([]);
      }
      expect(mismatches).toEqual([]);
    }
  });

  it('captures every row of the HIT-INL2c fixtures at DPR 1, 2, 2.625 and 3, ltr and rtl: Chrome names each element but the pointer-events: none one', () => {
    const rows: Record<string, string[]> = {
      'hit-atomic-inline-context': ['a', 'a1', 'b', 'b0', 'b01', 'b1', 'blk', 'body', 'c', 'c1', 'c2', 'd', 'd1', 'd2', 'e', 'e1', 'f', 'f1', 'g', 'g1', 'h', 'html', 'i', 'i1', 'i2', 'ib', 'w'],
      'hit-atomic-inline-context-nest': ['body', 'html', 'l', 'l1', 'm', 'm1', 'n', 'n1', 'n2', 'o', 'o1', 'o2'],
      'hit-atomic-inline-notes': ['html', 'p', 'p1', 'p2', 'q', 'q1', 'q2'],
    };
    for (const [fixture, ids] of Object.entries(rows)) {
      for (const id of [fixture, `${fixture}-rtl`]) {
        const n = cases.find((x) => x.case.id === id);
        if (n === undefined) throw new Error(`${id} is not a hit case`);
        for (const dpr of [1, 2, 2.625, 3]) {
          const c = dpr === 1 ? committedHits(id) : committedHitsAt(id, dpr);
          expect([id, dpr, [...new Set(capturedIds(c))].sort()]).toEqual([id, dpr, ids]);
          if (dpr === 1) expect(compareHits(n, c).mismatches, id).toEqual([]);
        }
      }
    }
  });

  it('compares at the point Chrome hit tests: the identity at DPR 1 and 2, up to 1 LU lower at 2.625', () => {
    for (const n of cases.filter((x) => HIT_DPR_CAPTURES.some((d) => d.ids.includes(x.case.id)))) {
      for (const dpr of [1, 2]) for (const [x, y] of hitGridAt(caseHitTable(n, undefined, dpr), n.case.environment.viewport, dpr)) expect([chromeHitPoint(x, dpr), chromeHitPoint(y, dpr)]).toEqual([x, y]);
      const moved = hitGridAt(caseHitTable(n, undefined, 2.625), n.case.environment.viewport, 2.625).flatMap((p) => p).filter((v) => chromeHitPoint(v, 2.625) !== v);
      for (const v of moved) expect(v - chromeHitPoint(v, 2.625), n.case.id).toBe(1);
    }
    // radius-basic's (720, 10.984375) device px, where the ellipse's arc crosses the top-left corner pixel: Chrome tests y 702 LU.
    expect(chromeHitPoint(703, 2.625)).toBe(702);
    expect(chromeHitPoint(46080, 2.625)).toBe(46080);
  });

  it('refuses a DPR capture compared at another DPR, and a DPR-1 capture read as a DPR one', () => {
    const n = cases.find((x) => x.case.id === 'interaction-combo');
    if (n === undefined) throw new Error('no interaction-combo hit case');
    expect(() => compareHitsAt(n, committedHits('interaction-combo'), 2.625)).toThrow(/a capture at DPR 1 compared at DPR 2.625/);
    expect(() => compareHitsAt(n, committedHitsAt('interaction-combo', 2.625), 1)).toThrow(/a capture at DPR 2.625 compared at DPR 1/);
  });
});

describe('planted hit faults (T047 §3.3 item 12, host half)', () => {
  const failing = (run: (n: (typeof cases)[number]) => number): string[] => cases.filter((n) => run(n) > 0).map((n) => n.case.id);
  it('hitIgnoresPointerEventsNone fails the pointer-events cases', () => {
    const f = failing((n) => compareHits(n, committedHits(n.case.id), { ...NO_HIT_FAULTS, ignorePointerEventsNone: true }).mismatches.length);
    expect(f).toEqual(expect.arrayContaining(['hit-pointer-events', 'hit-pointer-events-rtl']));
  });
  it('hitReversedOrder fails the paint-order cases', () => {
    const f = failing((n) => compareHits(n, committedHits(n.case.id), { ...NO_HIT_FAULTS, reversedOrder: true }).mismatches.length);
    expect(f).toEqual(expect.arrayContaining(['hit-order', 'hit-order-rtl', 'hit-line-strip-a', 'hit-pointer-events']));
  });
  it('pointerEventsNotInherited fails the inherited none cases', () => {
    const f = failing((n) => compareHits(n, committedHits(n.case.id), NO_HIT_FAULTS, { ...NO_HIT_TABLE_FAULTS, pointerEventsNotInherited: true }).mismatches.length);
    expect(f).toEqual(['hit-pointer-events', 'hit-pointer-events-rtl']);
  });
  it('visibilityIgnored fails exactly the cases where a box that is not visible covers a point', () => {
    const count = (n: (typeof cases)[number], visibilityIgnored: boolean): number => compareHits(n, committedHits(n.case.id), NO_HIT_FAULTS, NO_HIT_TABLE_FAULTS, { visibilityIgnored }).mismatches.length;
    expect(cases.filter((n) => count(n, true) > count(n, false)).map((n) => n.case.id)).toEqual(['hit-visibility', 'hit-visibility-rtl', 'svg-hidden', 'svg-hidden-rtl', 'visibility-basic', 'visibility-basic-rtl', 'visibility-paint', 'visibility-paint-rtl', 'visibility-flex', 'visibility-flex-rtl', 'visibility-text', 'visibility-text-rtl', 'visibility-root', 'visibility-root-rtl', 'visibility-outline', 'visibility-outline-rtl']);
  });
  // Each table plant is judged by the cases it fails beyond those the clean table fails.
  const beyondClean = (tableFaults: Partial<typeof NO_HIT_TABLE_FAULTS>): string[] => {
    const count = (n: (typeof cases)[number], t: typeof NO_HIT_TABLE_FAULTS): number => compareHits(n, committedHits(n.case.id), NO_HIT_FAULTS, t).mismatches.length;
    return cases.filter((n) => count(n, { ...NO_HIT_TABLE_FAULTS, ...tableFaults }) > count(n, NO_HIT_TABLE_FAULTS)).map((n) => n.case.id);
  };
  it('transformIgnored fails exactly the scale and translate transform cases', () => {
    expect(beyondClean({ transformIgnored: true })).toEqual(['hit-atomic-inline-context', 'hit-atomic-inline-context-rtl', 'hit-atomic-inline-notes', 'hit-atomic-inline-notes-rtl', 'opacity-group-transform', 'opacity-group-transform-rtl', 'opacity-group-sticky', 'opacity-group-sticky-rtl', 'opacity-group-sticky-short', 'opacity-group-sticky-short-rtl', 'opacity-group-after-sticky', 'opacity-group-after-sticky-rtl', 'opacity-group-after-sticky-short', 'opacity-group-after-sticky-short-rtl', 'opacity-group-button', 'opacity-group-button-rtl', 'opacity-group-modal', 'opacity-group-modal-rtl', 'opacity-group-modal-sticky', 'opacity-group-modal-sticky-rtl', 'stacking-transform', 'stacking-transform-rtl', 'shadow-transform', 'shadow-transform-rtl', 'shadow-transform-order', 'shadow-transform-order-rtl', 'transform-translate', 'transform-hit-scale', 'transform-hit-subpixel', 'transform-hit-snap', 'transform-hit-translate']);
  });
  it('zIndexIgnored fails exactly the cases where a positive z-index lifts a context over a later layer', () => {
    expect(beyondClean({ zIndexIgnored: true })).toEqual(['hit-z-index-positive', 'hit-z-index-positive-rtl', 'stacking-escape', 'stacking-escape-rtl', 'stacking-transform', 'stacking-transform-rtl']);
  });
  it('contextNotLayered fails exactly the cases where a stacking context overlaps later flow content', () => {
    expect(beyondClean({ contextNotLayered: true })).toEqual(['hit-atomic-inline-context', 'hit-atomic-inline-context-rtl', 'hit-atomic-inline-context-nest', 'hit-atomic-inline-context-nest-rtl', 'opacity-basic', 'opacity-basic-rtl', 'opacity-cascade', 'opacity-cascade-rtl', 'opacity-web', 'opacity-web-rtl', 'opacity-fold', 'opacity-fold-rtl', 'opacity-group-text', 'opacity-group-text-rtl', 'opacity-group-border', 'opacity-group-border-rtl', 'opacity-group-border-only', 'opacity-group-border-only-rtl', 'opacity-group-over-rects', 'opacity-group-over-rects-rtl', 'opacity-group-over-group', 'opacity-group-over-group-rtl', 'opacity-group-clipped', 'opacity-group-clipped-rtl', 'opacity-group-nested', 'opacity-group-nested-rtl', 'opacity-group-translucent', 'opacity-group-translucent-rtl', 'opacity-group-rounded', 'opacity-group-rounded-rtl', 'stacking-transform', 'stacking-transform-rtl', 'filter-matrix-text', 'filter-matrix-text-rtl', 'filter-matrix-over-rects', 'filter-matrix-over-rects-rtl', 'transform-hit-scale', 'transform-hit-subpixel']);
  });
});

describe('tap dispatch', () => {
  // The controls fixtures' buttons are the layout fixtures' activation elements, so these taps walk to them on Chrome's elements.
  it('activates the nearest activation ancestor of Chrome\'s element at every captured point', () => {
    let taps = 0;
    for (const n of cases) {
      const t = caseHitTable(n);
      const chrome = capturedIds(committedHits(n.case.id));
      const index = new Map(t.ids.map((id, i) => [id, i]));
      hitGrid(t, n.case.environment.viewport).forEach(([x, y], i) => {
        let at = index.get(chrome[i] as string);
        while (at !== undefined && at >= 0 && t.activation[at] !== true) at = t.nodes[at]?.parent;
        const want = at === undefined || at < 0 ? null : t.ids[at];
        expect([n.case.id, x, y, tapTarget(t, x, y)]).toEqual([n.case.id, x, y, want]);
        if (want !== null) taps++;
      });
    }
    expect(taps).toBeGreaterThan(0);
  });
});

describe('the PNT1 stacking and radius hit refusals fire independently (merge of #198 into #196)', () => {
  type Node = NativeCase['programs']['uikit']['nodes'][number];
  const edit = (n: NativeCase, f: (x: Node) => Node): NativeCase => ({ ...n, programs: { uikit: { ...n.programs.uikit, nodes: n.programs.uikit.nodes.map(f) }, 'android-views': n.programs['android-views'] } });
  const caseOf = (id: string): NativeCase => {
    const n = nativeCases().find((x) => x.case.id === id);
    if (n === undefined) throw new Error(`no case ${id}`);
    return n;
  };
  const flat = (x: Node): Node => ({ ...x, facts: { ...x.facts, stacking: { ...(x.facts['stacking'] as object), createsContext: false } } });
  it('a stacking case refuses with the stacking reason, with or without a rounded corner, and is in the lane once its contexts go', () => {
    const stacking = caseOf('stacking-basic');
    const radius = stacking.programs.uikit.nodes.find((x) => x.parent !== null && x.kind !== 'text');
    if (radius === undefined) throw new Error('no box');
    const rounded = (x: Node): Node => (x.id === radius.id ? { ...x, writes: [...x.writes, { kind: 'border-radius' } as unknown as Node['writes'][number]] } : x);
    expect(hitRefusal(stacking)).toMatch(STACKING_REASON);
    expect(hitRefusal(edit(stacking, rounded))).toMatch(STACKING_REASON);
    expect(hitRefusal(edit(stacking, (x) => rounded(flat(x))))).toBeNull();
  });
  it('a radius case is in the hit lane (SELD-R2b), and refuses with the stacking reason once one of its boxes makes a context', () => {
    const radius = caseOf('radius-basic');
    expect(hitRefusal(radius)).toBeNull();
    const box = radius.programs.uikit.nodes.find((x) => x.parent !== null && x.kind !== 'text');
    if (box === undefined) throw new Error('no box');
    expect(hitRefusal(edit(radius, (x) => (x.id === box.id ? { ...x, facts: { ...x.facts, stacking: { ...(x.facts['stacking'] as object), createsContext: true } } } : x)))).toMatch(STACKING_REASON);
  });
});
