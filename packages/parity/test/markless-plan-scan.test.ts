// A plan the build read flat (plan-scan.ts): a phone reads it with parseMarklessPlanScanned and lays out exactly as from its text.
import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { marklessStyleExport } from '../src/markless-style-input.ts';
import { repoPath } from '../src/paths.ts';

type Parsed = { readonly plan: unknown; readonly fault: string; readonly lazy: Map<string, { made: Map<string, unknown> }> };
const harness = (await import(new URL('../../translate/harness/harness.ts', import.meta.url).href)) as {
  parseMarklessPlan(text: string): Parsed;
  parseMarklessPlanScanned(ops: number[], strs: string[], nums: number[], places: number[]): Parsed;
  runMarklessLayoutWithPlan(line: string, sent: Parsed): string;
};
const scan = (await import(new URL('../../translate/harness/plan-scan.ts', import.meta.url).href)) as {
  writeMarklessPlanScan(text: string): Uint8Array;
  readMarklessPlanScan(bytes: Uint8Array, strs: string[], nums: number[], places: number[]): number[];
};
const { bitsHex } = (await import(new URL('../../translate/harness/host.ts', import.meta.url).href)) as { bitsHex(x: number): string };

const DIR = 'examples/markless-styles/input';
const INPUTS = readdirSync(repoPath(DIR)).filter((f) => f.endsWith('.native-style-input.json')).sort();
const SAFE = { top: 0, right: 0, bottom: 0, left: 0 };

function scanned(bytes: Uint8Array): Parsed {
  const strs: string[] = [];
  const nums: number[] = [];
  const places: number[] = [];
  return harness.parseMarklessPlanScanned(scan.readMarklessPlanScan(bytes, strs, nums, places), strs, nums, places);
}

describe('a Markless plan the build read flat', () => {
  let was: string | undefined;
  beforeAll(() => {
    was = process.env['DRAGON_STATE_GROUPS'];
    delete process.env['DRAGON_STATE_GROUPS'];
  });
  afterAll(() => {
    if (was === undefined) delete process.env['DRAGON_STATE_GROUPS'];
    else process.env['DRAGON_STATE_GROUPS'] = was;
  });

  it('lays every assignment of every example page out exactly as its text does, on both targets', () => {
    let compared = 0;
    for (const file of INPUTS) {
      const path = `${DIR}/${file}`;
      const exported = marklessStyleExport(readFileSync(repoPath(path), 'utf8'), path, undefined, 'system', undefined, true).exported;
      for (const t of ['ios', 'android'] as const) {
        const x = exported.targets[t];
        if (x === undefined || x.plan === undefined || x.plan === null) continue;
        const text = JSON.stringify(x.plan);
        const fromText = harness.parseMarklessPlan(text);
        const fromScan = scanned(scan.writeMarklessPlanScan(text));
        expect(fromScan.fault, `${file} ${t}`).toBe('');
        const slots = exported.slots === undefined || exported.slots.length === 0 ? {} : { slots: exported.slots.map((s) => bitsHex(s.initial)) };
        for (let k = 0; k < x.assignments.length; k++) {
          for (const flags of [{}, { sticky: true, textAreas: true }]) {
            const line = JSON.stringify({ assignment: k, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, ...slots, ...flags });
            expect(harness.runMarklessLayoutWithPlan(line, fromScan), `${file} ${t} assignment ${k}`).toBe(harness.runMarklessLayoutWithPlan(line, fromText));
            compared++;
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(0);
  });

  it('builds only the variants and assignments a line names', () => {
    let checked = 0;
    for (const input of INPUTS) {
      const path = `${DIR}/${input}`;
      const x = marklessStyleExport(readFileSync(repoPath(path), 'utf8'), path, undefined, 'system', undefined, true).exported.targets.ios!;
      const plan = x.plan as unknown as { variants: unknown[]; assignments: { variant: number }[] };
      if (plan.variants.length < 2 || plan.assignments.length < 2) continue;
      const sent = scanned(scan.writeMarklessPlanScan(JSON.stringify(plan)));
      const made = (key: string): number[] => [...sent.lazy.get(key)!.made.keys()].map(Number).sort((a, b) => a - b);
      expect(made('variants')).toEqual([]);
      expect(made('assignments')).toEqual([]);
      const k = plan.assignments.length - 1;
      const line = JSON.stringify({ assignment: 0, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, entries: [k] });
      expect(harness.runMarklessLayoutWithPlan(line, sent)).toBe(harness.runMarklessLayoutWithPlan(line, harness.parseMarklessPlan(JSON.stringify(plan))));
      expect(made('assignments')).toEqual([k]);
      expect(made('variants')).toEqual([plan.assignments[k]!.variant]);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('refuses at build a plan a phone would refuse, and a phone refuses places that do not match the reading', () => {
    expect(() => scan.writeMarklessPlanScan('{"variants":[{"a":1,"a":2}],"assignments":[]}')).toThrow('duplicate key a');
    expect(() => scan.writeMarklessPlanScan('{"variants":[tru]}')).toThrow('not one a phone reads');
    const strs: string[] = [];
    const nums: number[] = [];
    const places: number[] = [];
    const ops = scan.readMarklessPlanScan(scan.writeMarklessPlanScan('{"variants":[{"a":1},{"a":2}],"assignments":[]}'), strs, nums, places);
    expect(harness.parseMarklessPlanScanned(ops, strs, nums, places).fault).toBe('');
    expect(harness.parseMarklessPlanScanned(ops, strs, nums, places.slice(0, 4)).fault).toBe('the plan places ended early');
    const moved = [...places];
    moved[7] = (moved[7] as number) - 1;
    expect(harness.parseMarklessPlanScanned(ops, strs, nums, moved).fault).toBe('the plan places do not end variants where its reading does');
  });
});
