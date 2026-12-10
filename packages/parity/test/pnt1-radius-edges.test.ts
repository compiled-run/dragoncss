// PNT1 radius sampling: an edge scanline that comes near another box's rounded arc, or that its own box's arc bends away from the
// side by more than half the edge gate, is dropped whole, since an arc's antialiasing decides its colours. radius-clip's f6 overflows its clipping box c6 and its right edge falls on the bottom-left
// arc of c7's nested n7 at every DPR (found on the android 2.625 device run: Chrome saw n7's arc 5 px along the scanline).
import { describe, expect, it } from 'vitest';
import { nativePrograms } from 'dragon';
import { casesOf, fixtureInput } from '../src/cases.ts';
import { DPRS } from '../src/dpr.ts';
import { FIXTURE_GROUPS } from '../src/fixtures.ts';
import { nativeCompile } from '../src/native-host.ts';
import { casePoints } from '../src/pixel-reference.ts';
import { ARC_DEPARTURE_LIMIT, arcDeparture } from '../src/paint-samples/radius.ts';

describe('radius sampling: edge scanlines near another box\'s arc', () => {
  const spec = FIXTURE_GROUPS.flatMap((g) => g.fixtures).find((f) => f.id === 'radius-clip');
  it('drops the scanline of f6\'s right edge and keeps its left edge at every DPR, in both directions', () => {
    if (spec === undefined) throw new Error('no radius-clip fixture');
    for (const c of casesOf(spec, fixtureInput(spec))) {
      const p = nativePrograms(nativeCompile(spec, c.environment.direction), c.assignment);
      if (p.kind !== 'ready') throw new Error(p.reason);
      for (const dpr of DPRS) {
        const rules = new Set(casePoints(p.programs.uikit, c.environment.viewport, dpr).map((q) => q.rule));
        const [dropped, kept] = c.environment.direction === 'rtl' ? ['edge:f6:left', 'edge:f6:right'] : ['edge:f6:right', 'edge:f6:left'];
        expect(rules.has(dropped), `${c.id}@${dpr} ${dropped}`).toBe(false);
        expect(rules.has(kept), `${c.id}@${dpr} ${kept}`).toBe(true);
      }
    }
  });
});

describe("radius sampling: edge scanlines their own box's arc bends", () => {
  it('measures the departure at the pixel end nearer the corner, as across × (1 − √(1 − t²))', () => {
    const arc = { cx: 10, cy: 10, rx: 10, ry: 6, sx: -1, sy: -1, corner: 'top-left' } as const;
    expect(ARC_DEPARTURE_LIMIT).toBe(0.5);
    expect(arcDeparture([arc], 'top', 10)).toBe(0);
    expect(arcDeparture([arc], 'top', 4)).toBeCloseTo(6 * (1 - Math.sqrt(1 - 0.36)), 12);
    expect(arcDeparture([arc], 'top', -5)).toBe(6);
    expect(arcDeparture([arc], 'bottom', 4)).toBe(0);
  });

  const rules = (id: string, dpr: number): Set<string> => {
    const spec = FIXTURE_GROUPS.flatMap((g) => g.fixtures).find((f) => f.id === id);
    if (spec === undefined) throw new Error(`no ${id} fixture`);
    const c = casesOf(spec, fixtureInput(spec)).find((x) => x.environment.direction === 'ltr');
    if (c === undefined) throw new Error(`no ltr case of ${id}`);
    const p = nativePrograms(nativeCompile(spec, 'ltr'), c.assignment);
    if (p.kind !== 'ready') throw new Error(p.reason);
    return new Set(casePoints(p.programs.uikit, c.environment.viewport, dpr).map((q) => q.rule));
  };

  it('drops a scanline its own arc bends by more than 1/2 device px, and keeps one bent by less', () => {
    // radius-longhands' wk3 right side: its arc departs 0.492 device px at DPR 2 and 0.569 at 2.625.
    expect(rules('radius-longhands', 2).has('edge:wk3:right')).toBe(true);
    expect(rules('radius-longhands', 2.625).has('edge:wk3:right')).toBe(false);
    // radius-infinity's single rounded corner reaches mid-side (3.270 device px at 2.625), the Android pixel this rule clears.
    expect(rules('radius-infinity', 2.625).has('edge:corner:top')).toBe(false);
  });
});
