// planSameLayout in the Markless style export: per plan entry, the earliest entry of its table whose layout input is the same,
// derived from the inputs. A state that changes only paint lays out as its assignment; one that changes a box never does.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BAND_KEY } from 'dragon';
import type { ExportAssignment, ExportTarget } from '../src/native-style-export.ts';
import { parseNativeStyleExport, samePlanLayout, serializeNativeStyleExport } from '../src/native-style-export.ts';
import { checkSamePlanLayout, marklessStyleExport, parseMarklessStyleInput, SAME_LAYOUT_WIDTHS, schemeOf } from '../src/markless-style-input.ts';
import type { MarklessPlan } from '../src/markless-plan.ts';
import { planAnswers, planRowsAnswers } from '../src/markless-plan.ts';
import { repoPath } from '../src/paths.ts';
import { systemFontsFor } from '../src/system-fonts/provider.ts';

const FLUID = 'examples/markless-styles/input/fluid.native-style-input.json';
const withCss = (css: string): string => {
  const input = JSON.parse(readFileSync(repoPath(FLUID), 'utf8')) as { css: string };
  return JSON.stringify({ ...input, css: `${input.css}\n${css}` });
};
const AT = { viewport: { width: 402, height: 778 }, dpr: 2 };
const CELLS = ['h5', 'h6'];
const CHIPS = ['h9', 'h10', 'h11', 'h12', 'h13'];
const BAR = 'h7';

// Per pressed element, whether its state lays out as its assignment, over every level of every target.
function pressedSame(x: ExportTarget): Map<string, boolean[]> {
  const same = x.planSameLayout as readonly number[];
  const out = new Map<string, boolean[]>();
  x.interaction?.levels.forEach((l, i) => l.states.forEach((_, k) => {
    const entry = (l.planAssignments as readonly number[])[k] as number;
    for (const id of l.matches[k]?.active ?? []) out.set(id, [...(out.get(id) ?? []), same[entry] === same[i]]);
  }));
  return out;
}

describe('planSameLayout: plan entries whose layout input is the same', () => {
  const css = [
    '.cell:active { background: #e63946; border-color: #1d3557; color: #ffffff; }',
    '.chip:active { padding: 9px 0; }',
    '.bar { border: 1px solid #1d3557; } .bar:active { border-width: 3px; }',
    '@media (prefers-color-scheme: dark) { body { color: #f1faee; } .cell { background: #1d3557; border-color: #a8dadc; } }',
  ].join('\n');
  const { exported } = marklessStyleExport(withCss(css), FLUID, undefined, 'system', { ios: AT, android: AT }, true);

  it('marks a state that changes only colours as its assignment, and a state that changes padding or a border width never', () => {
    for (const t of ['ios', 'android'] as const) {
      const pressed = pressedSame(exported.targets[t]!);
      for (const id of CELLS) expect(pressed.get(id), `${t} ${id}`).toEqual(expect.arrayContaining([true]));
      for (const id of CELLS) expect(pressed.get(id)?.every((s) => s), `${t} ${id}`).toBe(true);
      for (const id of [...CHIPS, BAR]) {
        expect(pressed.get(id)?.length, `${t} ${id}`).toBeGreaterThan(0);
        expect(pressed.get(id)?.some((s) => s), `${t} ${id}`).toBe(false);
      }
    }
  });

  it('marks the dark twin of each assignment as the light one, as only colours differ', () => {
    for (const t of ['ios', 'android'] as const) {
      const x = exported.targets[t]!;
      const scheme = (i: number): unknown => schemeOf(x.bands, (x.assignments[i] as ExportAssignment).values[BAND_KEY] as number);
      const dark = x.assignments.map((_, i) => i).filter((i) => scheme(i) === 'dark');
      expect(dark.length, t).toBeGreaterThan(0);
      for (const i of dark) expect(scheme((x.planSameLayout as readonly number[])[i] as number), `${t} assignment ${i}`).toBe('light');
    }
  });

  it('pairs only entries the phone lays out byte for byte alike, at several widths', () => {
    let compared = 0;
    for (const t of ['ios', 'android'] as const) {
      const x = exported.targets[t]!;
      const plan = x.plan as MarklessPlan;
      const answer = planAnswers(plan, x.dpr, []);
      const same = x.planSameLayout as readonly number[];
      for (const [e, r] of same.entries()) {
        if (r === e) continue;
        for (const width of [x.viewport.width, ...SAME_LAYOUT_WIDTHS]) {
          expect(answer(e, { width, height: x.viewport.height }), `${t} entry ${e} as ${r} at ${width}`).toBe(answer(r, { width, height: x.viewport.height }));
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(0);
  });

  it('fails the build when it pairs two entries the phone lays out differently', () => {
    const x = exported.targets.ios!;
    const same = [...(x.planSameLayout as readonly number[])];
    const chipState = x.interaction!.levels[0]!.matches.findIndex((m) => m.active.some((id) => CHIPS.includes(id)));
    const entry = (x.interaction!.levels[0]!.planAssignments as readonly number[])[chipState] as number;
    expect(same[entry]).toBe(entry);
    same[entry] = 0;
    expect(() => checkSamePlanLayout('ios', x as ExportTarget, same, [])).toThrow(/lays them out differently/);
  });

  it('keeps the field consistent with the plan entries the file shares, and reads it back as the export had it', () => {
    const text = serializeNativeStyleExport(exported as never);
    const written = JSON.parse(text) as { targets: Record<string, ExportTarget> };
    for (const t of ['ios', 'android'] as const) {
      const file = written.targets[t]!;
      expect(file.planSameLayout, t).toEqual(samePlanLayout(file));
      expect(file.planSameLayout?.length, t).toBe(file.plan?.assignments.length);
    }
    const read = parseNativeStyleExport(text);
    for (const t of ['ios', 'android'] as const) expect(read.targets[t]?.planSameLayout, t).toEqual(exported.targets[t]?.planSameLayout);
  });

  it('counts a dashed border colour, which the layout answer draws, and a solid one not', () => {
    const plan = (dashed: unknown[][]): MarklessPlan => ({ version: 'dragon.markless-plan/1', faces: [], densities: [], variants: [{ root: {}, rootFontSize: 16 }] as never, assignments: [{ variant: 0, dashed: [], scroll: [] }, { variant: 0, dashed, scroll: [] }] });
    const red = [255, 0, 0, 255];
    expect(samePlanLayout({ plan: plan([['b', ['solid', 'solid', 'solid', 'solid'], [...red, ...red, ...red, ...red]]]) })).toEqual([0, 0]);
    expect(samePlanLayout({ plan: plan([['b', ['solid', 'dashed', 'solid', 'solid'], [...red, ...red, ...red, ...red]]]) })).toEqual([0, 1]);
    expect(samePlanLayout({ plan: plan([]), planNames: [[], [['h1', 'other']]] })).toEqual([0, 1]);
    // A field the plan entry gains later counts until it is shown to change no layout.
    expect(samePlanLayout({ plan: { ...plan([]), assignments: [{ variant: 0, dashed: [], scroll: [] }, { variant: 0, dashed: [], scroll: [], checkboxes: ['c'] }] } })).toEqual([0, 1]);
  });
});

describe('planSameLayout on a page with lists, laid out as a host lays its rows', () => {
  const ROWS = 'examples/markless-styles/input/rows.native-style-input.json';
  const text = (css: string): string => {
    const input = JSON.parse(readFileSync(repoPath(ROWS), 'utf8')) as { css: string };
    return JSON.stringify({ ...input, css: `${input.css}\n${css}` });
  };
  const input = parseMarklessStyleInput(readFileSync(repoPath(ROWS), 'utf8'));
  const cell = input.states.find((s) => s.row !== undefined)!.cell;
  const branch = input.branches![0]!.id;
  // The assignments that show the list, grouped by every value but the row's own state: a group differs only in how a row is pinned.
  const rowTwins = (x: ExportTarget): number[][] => {
    const byPage = new Map<string, number[]>();
    x.assignments.forEach((a, i) => {
      if (a.values[branch] !== '1') return;
      const key = JSON.stringify(Object.entries(a.values).filter(([k]) => k !== cell).sort());
      byPage.set(key, [...(byPage.get(key) ?? []), i]);
    });
    return [...byPage.values()].filter((g) => g.length > 1);
  };

  it('pairs a row pinned only by colour with the unpinned row, and the rows layout answers each pair alike', () => {
    const { exported } = marklessStyleExport(readFileSync(repoPath(ROWS), 'utf8'), ROWS, undefined, 'system', undefined, true);
    for (const t of ['ios', 'android'] as const) {
      const x = exported.targets[t]!;
      expect(x.planRepeats?.length, t).toBeGreaterThan(0);
      const same = x.planSameLayout as readonly number[];
      const twins = rowTwins(x);
      expect(twins.length, t).toBeGreaterThan(0);
      for (const g of twins) expect(new Set(g.map((i) => same[i])).size, `${t} ${g.join(',')}`).toBe(1);
      const rows = planRowsAnswers(x.plan as MarklessPlan, x.dpr, [], x.planRepeats!, systemFontsFor(t, x.dpr).shaper);
      for (const [e, r] of same.entries()) {
        if (r === e) continue;
        for (const width of [x.viewport.width, ...SAME_LAYOUT_WIDTHS]) {
          const want = rows(r, { width, height: x.viewport.height });
          expect(want.startsWith('["ok"'), `${t} entry ${r} at ${width}`).toBe(true);
          expect(rows(e, { width, height: x.viewport.height }), `${t} entry ${e} as ${r} at ${width}`).toBe(want);
        }
      }
    }
  });

  it('never pairs a pinned row whose padding differs with the unpinned row', () => {
    const { exported } = marklessStyleExport(text('.note.pinned.mk-1gmxfth { padding: 20px 16px; }'), ROWS, undefined, 'system', undefined, true);
    for (const t of ['ios', 'android'] as const) {
      const x = exported.targets[t]!;
      const same = x.planSameLayout as readonly number[];
      const twins = rowTwins(x);
      expect(twins.length, t).toBeGreaterThan(0);
      for (const g of twins) expect(new Set(g.map((i) => same[i])).size, `${t} ${g.join(',')}`).toBe(g.length);
    }
  });
});
