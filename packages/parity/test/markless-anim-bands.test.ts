// Transitions on a Markless page with @media bands: the export's animator tables cover every band's assignments, run by the
// animator the hosts call (runMarklessAnimation). A transitioned value is the same in every band (refuseSizeTransitions), so a band
// change starts no transition and leaves a running one as it was, and a state change transitions in each band.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BAND_KEY } from 'dragon';
import { marklessStyleExport } from '../src/markless-style-input.ts';
import { repoPath } from '../src/paths.ts';

const { runMarklessAnimation } = (await import(new URL('../../translate/harness/harness.ts', import.meta.url).href)) as { runMarklessAnimation(line: string): string };
const { hexBits } = (await import(new URL('../../translate/harness/host.ts', import.meta.url).href)) as { hexBits(s: string): number };

const SETTINGS = 'examples/markless-styles/input/app-settings.native-style-input.json';
const CSS = '.toggle.mk-1pv9424 { transition: background-color 200ms linear; } @media (prefers-color-scheme: dark) { .heading.mk-1pv9424 { color: #e9ecef; } }';
const withCss = (css: string): string => {
  const input = JSON.parse(readFileSync(repoPath(SETTINGS), 'utf8')) as { css: string };
  return JSON.stringify({ ...input, css: `${input.css}\n${css}` });
};

type Answer = { readonly colors: readonly (readonly [string, string, number, number, number, number])[]; readonly busy: boolean };

describe('transitions on a Markless page with @media bands', () => {
  const { exported } = marklessStyleExport(withCss(CSS), SETTINGS, undefined, 'system', undefined, true);
  for (const t of ['ios', 'android'] as const) {
    const x = exported.targets[t];
    if (x === undefined) throw new Error(`no ${t} target`);
    const { anim, plan } = x;
    if (anim === undefined || plan === undefined) throw new Error(`${t}: the export has no animator tables or no plan`);
    const on = (k: number): unknown => Object.entries(x.assignments[k]?.values ?? {}).find(([key]) => key.endsWith('state:on'))?.[1];
    const at = (state: boolean, band: number): number => {
      const k = x.assignments.findIndex((a, i) => on(i) === state && a.values[BAND_KEY] === band);
      if (k < 0) throw new Error(`${t}: no assignment with on ${state} in band ${band}`);
      return k;
    };
    const run = (initial: number, steps: readonly (readonly [string, number])[]): Answer => {
      const answer = JSON.parse(runMarklessAnimation(JSON.stringify({ dpr: x.dpr, viewport: x.viewport, plan, anim, initial, steps }))) as unknown[];
      if (answer[0] !== 'ok') throw new Error(`${t}: the animator answered ${JSON.stringify(answer).slice(0, 300)}`);
      const colors = (answer[2] as [string, string, string, string, string, string][]).map(([n, p, r, g, b, a]) => [n, p, hexBits(r), hexBits(g), hexBits(b), hexBits(a)] as const);
      return { colors, busy: answer[5] as boolean };
    };

    it(`${t}: the tables hold every band's assignments, two states in each of two bands`, () => {
      expect(x.assignments.length).toBe(4);
      expect((anim as { assignments: number }).assignments).toBe(x.assignments.length);
    });

    it(`${t}: a band change alone starts no transition`, () => {
      for (const state of [false, true]) {
        expect(run(at(state, 0), [['event', at(state, 1)], ['advance', 50]])).toEqual({ colors: [], busy: false });
        expect(run(at(state, 1), [['event', at(state, 0)], ['advance', 50]])).toEqual({ colors: [], busy: false });
      }
    });

    it(`${t}: a state change transitions the toggle's background in each band, halfway at 100 ms`, () => {
      for (const band of [0, 1]) {
        const mid = run(at(false, band), [['event', at(true, band)], ['advance', 100]]);
        expect(mid.busy).toBe(true);
        const bg = mid.colors.filter((c) => c[1] === 'background-color');
        expect(bg.length).toBe(1);
        // #ffffff to #264653 at half of a linear 200 ms: each channel halfway, as Chrome interpolates premultiplied opaque sRGB.
        expect(bg[0]?.slice(2)).toEqual([Math.round((255 + 0x26) / 2), Math.round((255 + 0x46) / 2), Math.round((255 + 0x53) / 2), 255]);
        expect(run(at(false, band), [['event', at(true, band)], ['advance', 200]])).toEqual({ colors: [], busy: false });
      }
    });

    it(`${t}: a band change during the transition leaves it running as it was`, () => {
      const plain = run(at(false, 0), [['event', at(true, 0)], ['advance', 100]]);
      const moved = run(at(false, 0), [['event', at(true, 0)], ['advance', 50], ['event', at(true, 1)], ['advance', 50]]);
      expect(moved).toEqual(plain);
    });
  }
});
