// env(titlebar-area-*) in a Markless export: a host passes its titlebar area on the layout line ("titlebarArea": {x, y, width,
// height} in CSS px), and the plan lays out each name at that value; without the key, or with null, each name takes its fallback.
// A page session keeps the layouts of each area apart.
import { describe, expect, it } from 'vitest';
import { marklessStyleExport } from '../src/markless-style-input.ts';

type Parsed = { readonly plan: unknown };
type Session = unknown;
const harness = (await import(new URL('../../translate/harness/harness.ts', import.meta.url).href)) as {
  runMarklessLayout(line: string): string;
  parseMarklessPlan(text: string): Parsed;
  newMarklessSession(sent: Parsed): Session;
  runMarklessLayoutInSession(line: string, session: Session): string;
};
const { hexBits } = (await import(new URL('../../translate/harness/host.ts', import.meta.url).href)) as { hexBits(s: string): number };

const INPUT = JSON.stringify({
  version: 'markless.native-style-input/0',
  component: 'App',
  nodes: [
    { kind: 'element', id: 'h0', element: 'main', parent: null, attributes: { class: 'bar' } },
    { kind: 'element', id: 'h1', element: 'div', parent: 'h0', attributes: { class: 'title' } },
  ],
  css: 'body { margin: 0; }\n.bar { height: env(titlebar-area-height, 30px); padding-left: env(titlebar-area-x, 0px); padding-top: env(titlebar-area-y, 0px); }\n.title { height: 10px; width: calc(env(titlebar-area-width, 300px) / 2); }',
  states: [],
  slots: [],
});
const AREA = { x: 78, y: 4, width: 1022, height: 38 };
const TARGETS = ['ios', 'android'] as const;

/** Each node's frame [x, y, width, height] relative to its parent, in device px, by id, from a layout answer. */
function frames(answer: string): Map<string, readonly number[]> {
  const parsed = JSON.parse(answer) as unknown[];
  if (parsed[0] !== 'ok') throw new Error(answer.slice(0, 300));
  const out = new Map<string, readonly number[]>();
  for (const n of parsed[2] as unknown[][]) out.set(n[0] as string, (n[1] as string[]).map(hexBits));
  return out;
}

describe('env(titlebar-area-*) on a Markless layout line', () => {
  const { exported } = marklessStyleExport(INPUT, 'titlebar.native-style-input.json', undefined, 'system', undefined, true);

  for (const t of TARGETS) {
    it(`${t}: the area's values with a titlebarArea, each fallback without one or with null`, () => {
      const x = exported.targets[t];
      if (x === undefined) throw new Error(`no ${t} export`);
      const line = { assignment: 0, dpr: x.dpr, viewport: x.viewport, safeArea: { top: 0, right: 0, bottom: 0, left: 0 }, plan: x.plan };
      const none = frames(harness.runMarklessLayout(JSON.stringify(line)));
      expect(frames(harness.runMarklessLayout(JSON.stringify({ ...line, titlebarArea: null })))).toEqual(none);
      const set = frames(harness.runMarklessLayout(JSON.stringify({ ...line, titlebarArea: AREA })));
      const d = x.dpr;
      expect(none.get('h0')?.[3]).toBeCloseTo(30 * d, 6);
      expect(none.get('h1')?.[0]).toBeCloseTo(0, 6);
      expect(none.get('h1')?.[2]).toBeCloseTo(150 * d, 6);
      expect(none.get('h1')?.[1]).toBeCloseTo(0, 6);
      // content-box: the bar is its height plus the padding-top the area's y gives it.
      expect(set.get('h0')?.[3]).toBeCloseTo((AREA.height + AREA.y) * d, 6);
      expect(set.get('h1')?.[0]).toBeCloseTo(AREA.x * d, 6);
      expect(set.get('h1')?.[1]).toBeCloseTo(AREA.y * d, 6);
      expect(set.get('h1')?.[2]).toBeCloseTo((AREA.width / 2) * d, 6);
    });

    it(`${t}: a session lays out each area apart, as fresh layouts do`, () => {
      const x = exported.targets[t];
      if (x === undefined) throw new Error(`no ${t} export`);
      const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
      const session = harness.newMarklessSession(sent);
      // A session line carries no plan: the session holds the one sent.
      const line = { assignment: 0, dpr: x.dpr, viewport: x.viewport, safeArea: { top: 0, right: 0, bottom: 0, left: 0 } };
      const fresh = (extra: object): string => harness.runMarklessLayout(JSON.stringify({ ...line, plan: x.plan, ...extra }));
      for (const extra of [{}, { titlebarArea: AREA }, {}, { titlebarArea: { ...AREA, x: 90 } }, { titlebarArea: AREA }]) {
        expect(harness.runMarklessLayoutInSession(JSON.stringify({ ...line, ...extra }), session), JSON.stringify(extra)).toBe(fresh(extra));
      }
    });

    it(`${t}: a titlebarArea that is not four numbers is refused`, () => {
      const x = exported.targets[t];
      if (x === undefined) throw new Error(`no ${t} export`);
      const line = { assignment: 0, dpr: x.dpr, viewport: x.viewport, safeArea: { top: 0, right: 0, bottom: 0, left: 0 }, plan: x.plan };
      expect(harness.runMarklessLayout(JSON.stringify({ ...line, titlebarArea: { x: 1, y: 2, width: 3 } }))).toMatch(/^\["harness-error",".*titlebarArea/);
    });
  }
});
