// A plan sent once (harness.ts parseMarklessPlan): a host parses a page's plan once and then sends each layout without it
// (runMarklessLayoutWithPlan, runMarklessRowsLayoutWithPlan). Each answer is the one the whole line gets, byte for byte.
import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { marklessStyleExport } from '../src/markless-style-input.ts';
import type { ExportGroup } from '../src/native-style-export.ts';
import { repoPath } from '../src/paths.ts';
import { systemFontsFor } from '../src/system-fonts/provider.ts';

type Shaper = never;
type Parsed = { readonly plan: unknown };
const harness = (await import(new URL('../../translate/harness/harness.ts', import.meta.url).href)) as {
  runMarklessLayout(line: string): string;
  runMarklessRowsLayout(line: string, shaper: Shaper): string;
  parseMarklessPlan(text: string): Parsed;
  runMarklessLayoutWithPlan(line: string, sent: Parsed): string;
  runMarklessRowsLayoutWithPlan(line: string, sent: Parsed, shaper: Shaper): string;
  parseMarklessPlanScanned(ops: number[], strs: string[], nums: number[], places: number[]): Parsed & { readonly fault: string; readonly lazy: Map<string, { made: Map<string, unknown> }> };
};
const scan = (await import(new URL('../../translate/harness/plan-scan.ts', import.meta.url).href)) as {
  writeMarklessPlanScan(text: string, version?: 1 | 2): Uint8Array;
  readMarklessPlanScan(bytes: Uint8Array, strs: string[], nums: number[], places: number[]): number[];
};

const { bitsHex } = (await import(new URL('../../translate/harness/host.ts', import.meta.url).href)) as { bitsHex(x: number): string };

const DIR = 'examples/markless-styles/input';
const INPUTS = readdirSync(repoPath(DIR)).filter((f) => f.endsWith('.native-style-input.json')).sort();
const SAFE = { top: 0, right: 0, bottom: 0, left: 0 };

// Exporting an example is most of this file's time: each one is exported once, keyed by the state-groups setting it reads.
const exports = new Map<string, ReturnType<typeof marklessStyleExport>['exported']>();
function exportOf(path: string): ReturnType<typeof marklessStyleExport>['exported'] {
  const key = `${process.env['DRAGON_STATE_GROUPS'] ?? ''} ${path}`;
  let x = exports.get(key);
  if (x === undefined) {
    x = marklessStyleExport(readFileSync(repoPath(path), 'utf8'), path, undefined, 'system', undefined, true).exported;
    exports.set(key, x);
  }
  return x;
}

/** A plan's text as the build reads it flat (plan-scan.ts), then read back as a phone reads it. */
function scanned(text: string): Parsed & { readonly fault: string; readonly lazy: Map<string, { made: Map<string, unknown> }> } {
  const strs: string[] = [];
  const nums: number[] = [];
  const places: number[] = [];
  return harness.parseMarklessPlanScanned(scan.readMarklessPlanScan(scan.writeMarklessPlanScan(text), strs, nums, places), strs, nums, places);
}

/** A layout line's fields without its plan, as JSON text: the line the keyed path reads. */
const without = (fields: Readonly<Record<string, unknown>>): string => JSON.stringify(fields);
/** The same fields with the plan in place, where a host puts it today (after safeArea). */
const whole = (fields: Readonly<Record<string, unknown>>, plan: unknown): string => {
  const { assignment, dpr, viewport, safeArea, ...rest } = fields;
  return JSON.stringify({ assignment, dpr, viewport, safeArea, plan, ...rest });
};

describe('a Markless plan sent once', () => {
  let was: string | undefined;
  beforeAll(() => {
    was = process.env['DRAGON_STATE_GROUPS'];
  });
  afterAll(() => {
    if (was === undefined) delete process.env['DRAGON_STATE_GROUPS'];
    else process.env['DRAGON_STATE_GROUPS'] = was;
  });

  // One test per example page, so no single test pays for exporting all of them.
  let compared = 0;
  for (const file of INPUTS) {
    it(`lays every assignment of ${file} out exactly as the whole line does, from its text and as the build read it, on both targets`, () => {
      delete process.env['DRAGON_STATE_GROUPS'];
      const exported = exportOf(`${DIR}/${file}`);
      for (const t of ['ios', 'android'] as const) {
        const x = exported.targets[t];
        if (x === undefined || x.plan === undefined || x.plan === null) continue;
        const text = JSON.stringify(x.plan);
        const sent = harness.parseMarklessPlan(text);
        expect(sent.plan, `${file} ${t}`).not.toBeNull();
        const read = scanned(text);
        expect(read.fault, `${file} ${t}`).toBe('');
        // A slotted page is laid out at each slot's initial value, as the build lays it out.
        const slots = exported.slots === undefined || exported.slots.length === 0 ? {} : { slots: exported.slots.map((s) => bitsHex(s.initial)) };
        for (let k = 0; k < x.assignments.length; k++) {
          for (const flags of [{}, { sticky: true, textAreas: true }]) {
            const fields = { assignment: k, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, ...slots, ...flags };
            const want = harness.runMarklessLayout(whole(fields, x.plan));
            expect(harness.runMarklessLayoutWithPlan(without(fields), sent), `${file} ${t} assignment ${k}`).toBe(want);
            expect(harness.runMarklessLayoutWithPlan(without(fields), read), `${file} ${t} assignment ${k}, read by the build`).toBe(want);
            if (want.startsWith('["ok"')) compared++;
          }
        }
      }
    });
  }

  it('laid out more than 100 assignments across the example pages', () => {
    expect(compared).toBeGreaterThan(100);
  });

  it("lays a list's rows and the page's own texts out exactly as the whole line does", () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const exported = exportOf(`${DIR}/rows.native-style-input.json`);
    let compared = 0;
    for (const t of ['ios', 'android'] as const) {
      const x = exported.targets[t]!;
      const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
      const shaper = systemFontsFor(t, x.dpr).shaper as never;
      const repeat = x.planRepeats![0]!;
      for (let k = 0; k < x.assignments.length; k++) {
        for (const rows of [[], [{ key: 'a', title: 'Groceries' }], [{ key: 'a', title: 'Buy milk ' }, { key: 'b', title: '\n  Call the plumber\t' }, { key: 'c', title: '' }]]) {
          const fields = {
            assignment: k,
            dpr: x.dpr,
            viewport: x.viewport,
            safeArea: SAFE,
            rows: [{ parent: repeat.parent, template: repeat.template, rows: rows.map((r, i) => ({ key: r.key, assignment: (k + i) % x.assignments.length, texts: [['h6:text0', r.title]] })) }],
            sticky: true,
            textAreas: true,
          };
          const want = harness.runMarklessRowsLayout(whole(fields, x.plan), shaper);
          expect(harness.runMarklessRowsLayoutWithPlan(without(fields), sent, shaper), `${t} assignment ${k}, ${rows.length} rows`).toBe(want);
          if (want.startsWith('["ok"')) compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(4);
  });

  it("lays a factored page out from the entries a line names exactly as from a plan holding only those entries", () => {
    process.env['DRAGON_STATE_GROUPS'] = 'always';
    const exported = exportOf(`${DIR}/groups.native-style-input.json`);
    let compared = 0;
    for (const t of ['ios', 'android'] as const) {
      const x = exported.targets[t]!;
      const groups = x.groups as readonly ExportGroup[] | undefined;
      expect(groups, t).toBeDefined();
      const plan = x.plan as unknown as { assignments: readonly unknown[]; groups: readonly ({ first: number; count: number } & Record<string, unknown>)[] } & Record<string, unknown>;
      // As a host sends it: each group holds one entry, the one after the page's; the plan sent once holds every entry.
      const oneEach = plan.groups.map((g, i) => ({ ...g, first: i + 1, count: 1 }));
      const sent = harness.parseMarklessPlan(JSON.stringify({ ...plan, groups: oneEach }));
      const pages = plan.groups.length === 0 ? 0 : plan.groups[0]!.first;
      for (let page = 0; page < pages; page++) {
        // Each combination of the page's entry with one entry of each group.
        let combos: number[][] = [[page]];
        for (const g of plan.groups) combos = combos.flatMap((c) => Array.from({ length: g.count }, (_, j) => [...c, g.first + j]));
        for (const entries of combos) {
          const fields = { assignment: 0, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, groups: plan.groups.map(() => 0), sticky: true, textAreas: true };
          const trimmed = { ...plan, assignments: entries.map((e) => plan.assignments[e]), groups: oneEach };
          const want = harness.runMarklessLayout(whole(fields, trimmed));
          expect(harness.runMarklessLayoutWithPlan(without({ ...fields, entries }), sent), `${t} entries ${entries.join(',')}`).toBe(want);
          if (want.startsWith('["ok"')) compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(4);
  });

  it('refuses a line that gives the plan again, a plan that did not parse and an entry the plan sent does not hold', () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const x = exportOf(`${DIR}/fluid.native-style-input.json`).targets.ios!;
    const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
    const fields = { assignment: 0, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE };
    expect(harness.runMarklessLayoutWithPlan(whole(fields, x.plan), sent)).toBe('["harness-error","$.plan: the plan was sent once, and the line gives it again"]');
    const broken = harness.parseMarklessPlan(JSON.stringify(x.plan).slice(1));
    expect(broken.plan).toBeNull();
    expect(harness.runMarklessLayoutWithPlan(without(fields), broken)).toBe('["harness-error","$.plan: the plan sent once is not JSON: trailing characters"]');
    expect(harness.runMarklessLayoutWithPlan(without({ ...fields, entries: [x.assignments.length] }), sent)).toBe(`["harness-error","$.entries[0]: ${x.assignments.length} is not an assignment of the plan sent"]`);
    expect(harness.runMarklessLayoutWithPlan('[]', sent)).toBe('["harness-error","$: expected an object"]');
  });

  it("builds a plan's variants and assignments only when a line names them, and refuses a plan wherever the whole reading would", () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    let checked = 0;
    for (const input of INPUTS) {
      const x = exportOf(`${DIR}/${input}`).targets.ios!;
      const plan = x.plan as unknown as { variants: unknown[]; assignments: { variant: number }[] };
      if (plan.variants.length < 2 || plan.assignments.length < 2) continue;
      const k = plan.assignments.length - 1;
      const fields = { assignment: 0, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, entries: [k] };
      const want = harness.runMarklessLayoutWithPlan(without(fields), harness.parseMarklessPlan(JSON.stringify(plan)));
      for (const sent of [harness.parseMarklessPlan(JSON.stringify(plan)) as Parsed & { lazy: Map<string, { made: Map<string, unknown> }> }, scanned(JSON.stringify(plan))]) {
        const made = (key: string): number[] => [...sent.lazy.get(key)!.made.keys()].map(Number).sort((a, b) => a - b);
        expect(made('variants')).toEqual([]);
        expect(made('assignments')).toEqual([]);
        expect(harness.runMarklessLayoutWithPlan(without(fields), sent)).toBe(want);
        expect(made('assignments')).toEqual([k]);
        expect(made('variants')).toEqual([plan.assignments[k]!.variant]);
      }
      // A fault inside a list item, which no layout has named yet, is the plan's fault from the start, as reading it whole gives.
      const text = JSON.stringify(plan);
      const last = text.lastIndexOf('"variant":');
      expect(harness.parseMarklessPlan(`${text.slice(0, last)}"variant":0,${text.slice(last)}`).plan).toBeNull();
      expect((harness.parseMarklessPlan(`${text.slice(0, last)}"variant":0,${text.slice(last)}`) as Parsed & { fault: string }).fault).toBe('duplicate key variant');
      expect((harness.parseMarklessPlan(`${text.slice(0, last)}"variant":tru${text.slice(last + 10)}`) as Parsed & { fault: string }).plan).toBeNull();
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

  it('writes each repeated value without an id once, lays every assignment out as from the text, and reads a version 1 file the same', () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const read = (bytes: Uint8Array): { readonly ops: number[]; readonly sent: Parsed } => {
      const strs: string[] = [];
      const nums: number[] = [];
      const places: number[] = [];
      const ops = scan.readMarklessPlanScan(bytes, strs, nums, places);
      return { ops, sent: harness.parseMarklessPlanScanned(ops, strs, nums, places) };
    };
    let shared = 0;
    let compared = 0;
    for (const input of INPUTS) {
      for (const t of ['ios', 'android'] as const) {
        const x = exportOf(`${DIR}/${input}`).targets[t];
        if (x === undefined || x.plan === undefined || x.plan === null) continue;
        const text = JSON.stringify(x.plan);
        const v1 = read(scan.writeMarklessPlanScan(text, 1));
        const v2 = read(scan.writeMarklessPlanScan(text));
        expect(v1.ops.includes(10), `${input} ${t}`).toBe(false);
        expect(scan.writeMarklessPlanScan(text).length, `${input} ${t}`).toBeLessThanOrEqual(scan.writeMarklessPlanScan(text, 1).length);
        shared += v2.ops.filter((o) => o === 10).length;
        const fromText = harness.parseMarklessPlan(text);
        for (let k = 0; k < x.assignments.length; k++) {
          const fields = { assignment: k, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, sticky: true, textAreas: true };
          const want = harness.runMarklessLayoutWithPlan(without(fields), fromText);
          expect(harness.runMarklessLayoutWithPlan(without(fields), v2.sent), `${input} ${t} assignment ${k}`).toBe(want);
          expect(harness.runMarklessLayoutWithPlan(without(fields), v1.sent), `${input} ${t} assignment ${k}, version 1`).toBe(want);
          compared++;
        }
      }
    }
    expect(shared).toBeGreaterThan(0);
    expect(compared).toBeGreaterThan(100);
  });

  it('refuses a shared value named at or after the op that names it', () => {
    const bytes = scan.writeMarklessPlanScan('{"faces":[{"a":[1]},{"a":[1]}],"variants":[],"assignments":[]}');
    const strs: string[] = [];
    const nums: number[] = [];
    const places: number[] = [];
    const ops = scan.readMarklessPlanScan(bytes, strs, nums, places);
    const at = ops.indexOf(10);
    expect(at).toBeGreaterThan(0);
    expect(harness.parseMarklessPlanScanned(ops, strs, nums, places).fault).toBe('');
    // The op 10's three numbers follow every number read before it: one per op 3, three per earlier op 10.
    const first = ops.slice(0, at).reduce((n, o) => n + (o === 3 ? 1 : o === 10 ? 3 : 0), 0);
    const forward = [...nums];
    forward[first] = at;
    expect(harness.parseMarklessPlanScanned(ops, strs, forward, places).fault).toBe(`the JSON reading names a shared value at op ${at}, not before op ${at}`);
  });
});
