// Transitions on a Markless page whose states Dragon factors into groups: the export composes every table's animator tables over
// the product's combinations (state-groups.ts composedAnim), and the animator the hosts call runs them with each combination laid
// out from its tables' entries. Each button's background transition belongs to the group of its own state, in every @media band.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BAND_KEY } from 'dragon';
import { marklessStyleExport } from '../src/markless-style-input.ts';
import type { ExportAssignment, ExportGroup } from '../src/native-style-export.ts';
import { repoPath } from '../src/paths.ts';

const { runMarklessAnimation } = (await import(new URL('../../translate/harness/harness.ts', import.meta.url).href)) as { runMarklessAnimation(line: string): string };
const { hexBits } = (await import(new URL('../../translate/harness/host.ts', import.meta.url).href)) as { hexBits(s: string): number };

const GROUPS = 'examples/markless-styles/input/groups.native-style-input.json';
const CSS = [
  '.page.mk-g { display: flex; flex-direction: column; gap: 6px; padding: 8px; }',
  '.t.mk-g { font-family: inherit; font-size: 16px; padding: 8px 12px; border: 2px solid #22223b; background-color: #ffffff; color: #22223b; transition: background-color 200ms linear; }',
  '.t.mk-g[aria-pressed="true"] { background-color: #264653; }',
  '.panel.mk-g { margin: 4px 0; padding: 6px; background-color: #f4e9cd; }',
  '.note.mk-g { margin: 0; color: #444444; }',
  '.other.mk-g { color: #aa2222; }',
  '@media (min-width: 500px) { .t.mk-g { padding: 12px 16px; } }',
].join('\n');

type Answer = { readonly colors: readonly (readonly [string, string, number, number, number, number])[]; readonly busy: boolean };
const HALF = [Math.round((255 + 0x26) / 2), Math.round((255 + 0x46) / 2), Math.round((255 + 0x53) / 2), 255];

describe('transitions on a Markless page whose states are in groups', () => {
  let was: string | undefined;
  beforeAll(() => {
    was = process.env['DRAGON_STATE_GROUPS'];
    process.env['DRAGON_STATE_GROUPS'] = 'always';
  });
  afterAll(() => {
    if (was === undefined) delete process.env['DRAGON_STATE_GROUPS'];
    else process.env['DRAGON_STATE_GROUPS'] = was;
  });
  const exported = () => {
    const input = JSON.parse(readFileSync(repoPath(GROUPS), 'utf8')) as { css: string };
    return marklessStyleExport(JSON.stringify({ ...input, css: CSS }), GROUPS, undefined, 'system', undefined, true).exported;
  };
  it('leaves out animator tables that start nothing: a transition on a property no state changes', () => {
    const input = JSON.parse(readFileSync(repoPath(GROUPS), 'utf8')) as { css: string };
    // Pressing changes the background; the transition listed is on opacity, which no state changes, so nothing ever runs.
    const css = CSS.replace('transition: background-color 200ms linear;', 'transition: opacity 200ms linear;');
    for (const groups of ['always', undefined]) {
      if (groups === undefined) delete process.env['DRAGON_STATE_GROUPS'];
      const { exported } = marklessStyleExport(JSON.stringify({ ...input, css }), GROUPS, undefined, 'system', undefined, true);
      if (groups === 'always') expect(exported.targets.ios?.groups).toBeDefined();
      for (const t of ['ios', 'android'] as const) expect(exported.targets[t], `${t}, groups ${groups ?? 'by analysis'}`).not.toHaveProperty('anim');
    }
    process.env['DRAGON_STATE_GROUPS'] = 'always';
  });

  it('refuses a state that changes only an animation, which leaves no group owning the node it animates (PR #785 review)', () => {
    const input = JSON.parse(readFileSync(repoPath(GROUPS), 'utf8')) as { css: string };
    // Pressing changes the button's animation and nothing of its static style.
    const css = [
      '.page.mk-g { display: flex; flex-direction: column; gap: 6px; padding: 8px; }',
      '.t.mk-g { font-family: inherit; font-size: 16px; padding: 8px 12px; border: 2px solid #22223b; background-color: #ffffff; color: #22223b; }',
      '@keyframes pulse { to { color: #ff0000; } }',
      '.t.mk-g[aria-pressed="true"] { animation: pulse 1s infinite; }',
    ].join('\n');
    expect(() => marklessStyleExport(JSON.stringify({ ...input, css }), GROUPS, undefined, 'system', undefined, true)).toThrow(/changes the animations of h1, which its group does not own/);
  });

  it('refuses a state that changes only the transition listing of a node another table owns (PR #785 review)', () => {
    const input = JSON.parse(readFileSync(repoPath(GROUPS), 'utf8')) as { css: string };
    // The page owns h1 (only the band changes its padding); pressing it (state:a) changes only its transition duration.
    const css = [
      '.page.mk-g { display: flex; flex-direction: column; gap: 6px; padding: 8px; }',
      '.t.mk-g { font-family: inherit; font-size: 16px; padding: 8px 12px; border: 2px solid #22223b; background-color: #ffffff; color: #22223b; transition: padding-left 200ms linear; }',
      '.t.mk-g[aria-pressed="true"] { transition-duration: 1s; }',
      '@media (min-width: 500px) { .t.mk-g { padding: 12px 16px; } }',
    ].join('\n');
    expect(() => marklessStyleExport(JSON.stringify({ ...input, css }), GROUPS, undefined, 'system', undefined, true)).toThrow(/changes the transition of padding-left on h1, which its group does not own/);
  });

  it('takes a node\'s slot from its owner when its transitioned value differs between bands, and a band change runs it (PR #785 review)', () => {
    const input = JSON.parse(readFileSync(repoPath(GROUPS), 'utf8')) as { css: string };
    const css = CSS.replace('transition: background-color 200ms linear;', 'transition: padding-left 200ms linear;');
    const x = marklessStyleExport(JSON.stringify({ ...input, css }), GROUPS, undefined, 'system', undefined, true).exported.targets.ios;
    const { anim, plan, product } = x ?? {};
    if (x === undefined || anim === undefined || plan === undefined || product === undefined) throw new Error('the export is not factored with animator tables');
    expect(anim.slots.map((s) => [s.node, s.property]).sort()).toEqual([['h1', 'padding-left'], ['h3', 'padding-left']]);
    const groups = x.groups as readonly ExportGroup[];
    const valueIn = (c: number, key: string): unknown => {
      const tuple = product.assignments[c] as readonly number[];
      const k = key === BAND_KEY ? -1 : groups.findIndex((g) => g.groupStates.includes(key));
      return ((k < 0 ? x.assignments[tuple[0] as number] : groups[k]?.assignments[tuple[k + 1] as number]) as ExportAssignment).values[key];
    };
    const from = product.initial;
    const keys = ['state:a', 'state:b', 'branch-site:0'];
    const to = product.assignments.findIndex((_, c) => valueIn(c, BAND_KEY) !== valueIn(from, BAND_KEY) && keys.every((key) => valueIn(c, key) === valueIn(from, key)));
    expect(to).toBeGreaterThanOrEqual(0);
    const answer = JSON.parse(runMarklessAnimation(JSON.stringify({ dpr: x.dpr, viewport: x.viewport, plan, anim, initial: from, steps: [['event', to], ['advance', 100]], combinations: product.assignments }))) as unknown[];
    expect(answer[0]).toBe('ok');
    // 12px and 16px, halfway at 100 ms of a linear 200 ms, on both buttons.
    const lengths = (answer[4] as [string, string, string, string, string][]).filter((l) => l[1] === 'padding-left').map((l) => [l[0], hexBits(l[3])]);
    expect(lengths.sort()).toEqual([['h1', 14], ['h3', 14]]);
  });

  for (const t of ['ios', 'android'] as const) {
    it(`${t}: one set of animator tables over the product; each button's transition runs alone and beside the other's, in each band`, () => {
      const x = exported().targets[t];
      if (x === undefined) throw new Error(`no ${t} target`);
      const { anim, plan, product } = x;
      const groups = x.groups as readonly ExportGroup[] | undefined;
      if (anim === undefined || plan === undefined || product === undefined || groups === undefined) throw new Error(`${t}: the export is not factored with animator tables and a plan`);
      // state:a, state:b and the example's branch each have their own group.
      expect(groups.length).toBe(3);
      expect(anim.slots.map((s) => s.node).sort()).toEqual(['h1', 'h3']);
      expect(groups.every((g) => (g as { anim?: unknown }).anim === undefined)).toBe(true);
      expect(anim.assignments).toBe(product.assignments.length);
      // The combination with each state's value in the given band.
      const valueIn = (tuple: readonly number[], key: string): unknown => {
        const k = groups.findIndex((g) => g.groupStates.includes(key));
        return ((k < 0 ? x.assignments[tuple[0] as number] : groups[k]?.assignments[tuple[k + 1] as number]) as ExportAssignment).values[key];
      };
      const combo = (a: boolean, b: boolean, band: number): number => {
        const c = product.assignments.findIndex((tuple) => valueIn(tuple, 'state:a') === a && valueIn(tuple, 'state:b') === b && valueIn(tuple, 'branch-site:0') === '0' && (x.assignments[tuple[0] as number] as ExportAssignment).values[BAND_KEY] === band);
        if (c < 0) throw new Error(`${t}: no combination a=${a} b=${b} band ${band}`);
        return c;
      };
      const run = (initial: number, steps: readonly (readonly [string, number])[]): Answer => {
        const answer = JSON.parse(runMarklessAnimation(JSON.stringify({ dpr: x.dpr, viewport: x.viewport, plan, anim, initial, steps, combinations: product.assignments }))) as unknown[];
        if (answer[0] !== 'ok') throw new Error(`${t}: the animator answered ${JSON.stringify(answer).slice(0, 300)}`);
        const colors = (answer[2] as [string, string, string, string, string, string][]).map(([n, p, r, g, b, al]) => [n, p, hexBits(r), hexBits(g), hexBits(b), hexBits(al)] as const);
        return { colors, busy: answer[5] as boolean };
      };
      const backgrounds = (a: Answer) => a.colors.filter((c) => c[1] === 'background-color');
      for (const band of [0, 1]) {
        const alone = backgrounds(run(combo(false, false, band), [['event', combo(true, false, band)], ['advance', 100]]));
        expect(alone.length, `band ${band}`).toBe(1);
        expect(alone[0]?.slice(2), `band ${band}`).toEqual(HALF);
        const other = backgrounds(run(combo(false, false, band), [['event', combo(false, true, band)], ['advance', 100]]));
        expect(other.length, `band ${band}`).toBe(1);
        expect(other[0]?.[0], `band ${band}`).not.toBe(alone[0]?.[0]);
        // b starts halfway through a's: a is done at 200 ms, b halfway.
        const both = run(combo(false, false, band), [['event', combo(true, false, band)], ['advance', 100], ['event', combo(true, true, band)], ['advance', 100]]);
        expect(backgrounds(both).map((c) => [c[0], ...c.slice(2)]), `band ${band}`).toEqual([[other[0]?.[0], ...HALF]]);
        expect(both.busy, `band ${band}`).toBe(true);
        expect(run(combo(false, false, band), [['event', combo(true, true, band)], ['advance', 200]])).toEqual({ colors: [], busy: false });
      }
    });
  }
});
