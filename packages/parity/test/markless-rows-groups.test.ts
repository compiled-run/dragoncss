// A list's rows on a page whose states are in groups: each row takes its variant from the entry of the group that owns the list,
// and the device lays the rows out exactly as it lays out the same page exported without groups.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { marklessStyleExport } from '../src/markless-style-input.ts';
import type { ExportAssignment, ExportGroup } from '../src/native-style-export.ts';
import { repoPath } from '../src/paths.ts';
import { systemFontsFor } from '../src/system-fonts/provider.ts';

const { runMarklessRowsLayout } = (await import(new URL('../../translate/harness/harness.ts', import.meta.url).href)) as { runMarklessRowsLayout(line: string, shaper: never): string };

const PATH = 'examples/markless-styles/input/rows.native-style-input.json';
const ROW = 'h5#class';
const PAGE = 'h7#class';
const BRANCH = 'branch-site:0';
const TITLE = 'h6:text0';
const BITS = ['0', '1'] as const;

/** The rows example with a page state beside the row's: "Add note" widens, which no element of the list reads. */
function inputText(): string {
  const input = JSON.parse(readFileSync(repoPath(PATH), 'utf8')) as { css: string; states: object[]; nodes: { id: string; attributes?: Record<string, string>; classByState?: object[] }[] };
  for (const n of input.nodes) {
    if (n.id === 'h7') {
      delete n.attributes?.['class'];
      n.classByState = BITS.flatMap((r) => BITS.map((p) => ({ when: { [ROW]: r, [PAGE]: p }, value: p === '0' ? 'action mk-1gmxfth' : 'action wide mk-1gmxfth' })));
    }
    if (n.id === 'h5') n.classByState = BITS.flatMap((r) => BITS.map((p) => ({ when: { [ROW]: r, [PAGE]: p }, value: r === '0' ? 'note pinned mk-1gmxfth' : 'note mk-1gmxfth' })));
  }
  input.states.push({ cell: PAGE, domain: ['0', '1'], initial: '0' });
  input.css += '\n.wide.mk-1gmxfth { padding: 20px; }';
  return JSON.stringify(input);
}

type Row = { readonly key: string; readonly option: string; readonly title: string };
const ROWS: readonly Row[] = [{ key: 'a', option: '0', title: 'Groceries' }, { key: 'b', option: '1', title: 'Call the plumber about the kitchen sink' }, { key: 'c', option: '1', title: 'Tea' }];

describe('rows on a page whose states are in groups', () => {
  let was: string | undefined;
  beforeAll(() => {
    was = process.env['DRAGON_STATE_GROUPS'];
  });
  afterAll(() => {
    if (was === undefined) delete process.env['DRAGON_STATE_GROUPS'];
    else process.env['DRAGON_STATE_GROUPS'] = was;
  });
  const exportWith = (groups: 'always' | null) => {
    if (groups === null) delete process.env['DRAGON_STATE_GROUPS'];
    else process.env['DRAGON_STATE_GROUPS'] = groups;
    return marklessStyleExport(inputText(), repoPath(PATH), undefined, 'system', undefined, true).exported;
  };

  it("exports the list's rows with the group that owns them, and lays them out as the page without groups does", () => {
    const factored = exportWith('always');
    const flat = exportWith(null);
    for (const t of ['ios', 'android'] as const) {
      const x = factored.targets[t]!;
      const f = flat.targets[t]!;
      const groups = x.groups as readonly ExportGroup[] | undefined;
      expect(groups, t).toBeDefined();
      expect(f.groups, t).toBeUndefined();
      expect(x.planRepeats, t).toEqual(f.planRepeats);
      const owner = groups!.findIndex((g) => g.groupStates.includes(ROW));
      expect(owner, t).toBeGreaterThanOrEqual(0);
      const planGroups = (x.plan as unknown as { groups: readonly { first: number }[] }).groups;
      const entry = (k: number, values: Readonly<Record<string, string>>): number => {
        // A group's entry holds the other groups' states at their initial values, so it is found by its own states.
        const g = groups![k] as ExportGroup;
        const j = g.assignments.findIndex((a: ExportAssignment) => g.groupStates.every((key) => a.values[key] === values[key]));
        if (j < 0) throw new Error(`${t}: group ${k} has no entry ${JSON.stringify(values)}`);
        return j;
      };
      const flatAt = (values: Readonly<Record<string, string>>): number => f.assignments.findIndex((a) => Object.entries(values).every(([key, v]) => a.values[key] === v));
      for (const page of BITS) {
        for (const rows of [ROWS, ROWS.slice(0, 1), []]) {
          const shown = rows.length === 0 ? '0' : '1';
          const base = { [BRANCH]: shown, [ROW]: '0', [PAGE]: page };
          const layout = (line: object): unknown => {
            const out = JSON.parse(runMarklessRowsLayout(JSON.stringify({ dpr: x.dpr, viewport: x.viewport, safeArea: { top: 0, right: 0, bottom: 0, left: 0 }, ...line }), systemFontsFor(t, x.dpr).shaper as never)) as unknown[];
            if (out[0] !== 'ok') throw new Error(`${t}: ${JSON.stringify(out).slice(0, 400)}`);
            return out[2];
          };
          const lists = (assignmentOf: (row: Row) => number) => x.planRepeats!.map((r) => ({ parent: r.parent, template: r.template, rows: rows.map((row) => ({ key: row.key, assignment: assignmentOf(row), texts: [[TITLE, row.title]] })) }));
          const want = layout({ assignment: flatAt(base), plan: f.plan, rows: lists((row) => flatAt({ ...base, [ROW]: row.option })) });
          const got = layout({
            assignment: 0,
            plan: x.plan,
            groups: groups!.map((_, k) => entry(k, base)),
            rows: lists((row) => (planGroups[owner] as { first: number }).first + entry(owner, { ...base, [ROW]: row.option })),
          });
          expect(got, `${t} page ${page}, ${rows.length} rows`).toEqual(want);
        }
      }
    }
  });
});
