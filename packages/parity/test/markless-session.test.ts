// A page session (harness.ts MarklessSession): every layout made in one session answers byte for byte as a fresh layout from the
// plan sent once (runMarklessLayoutWithPlan, runMarklessRowsLayoutWithPlan), whatever was laid out in it before.
import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { marklessStyleExport } from '../src/markless-style-input.ts';
import type { ExportGroup } from '../src/native-style-export.ts';
import { repoPath } from '../src/paths.ts';
import { systemFontsFor } from '../src/system-fonts/provider.ts';

type Shaper = never;
type Parsed = { readonly plan: unknown };
type KeptRowCopy = { texts: Map<string, string> };
type Session = { readonly json: { now: { boxes: Map<unknown, unknown>; rowCopies: Map<unknown, Map<string, KeptRowCopy>> } }; rowTokens: Map<string, unknown> };
const harness = (await import(new URL('../../translate/harness/harness.ts', import.meta.url).href)) as {
  parseMarklessPlan(text: string): Parsed;
  runMarklessLayoutWithPlan(line: string, sent: Parsed): string;
  runMarklessRowsLayoutWithPlan(line: string, sent: Parsed, shaper: Shaper): string;
  newMarklessSession(sent: Parsed): Session;
  runMarklessLayoutInSession(line: string, session: Session): string;
  runMarklessRowsLayoutInSession(line: string, session: Session, shaper: Shaper): string;
};

const { bitsHex } = (await import(new URL('../../translate/harness/host.ts', import.meta.url).href)) as { bitsHex(x: number): string };

const DIR = 'examples/markless-styles/input';
const INPUTS = readdirSync(repoPath(DIR)).filter((f) => f.endsWith('.native-style-input.json')).sort();
const SAFE = { top: 0, right: 0, bottom: 0, left: 0 };
const NOTCH = { top: 47, right: 0, bottom: 34, left: 0 };

// Exporting an example is most of this file's time: each one is exported once, keyed by the state-groups setting it reads.
const exports = new Map<string, ReturnType<typeof marklessStyleExport>['exported']>();
function exportOf(file: string): ReturnType<typeof marklessStyleExport>['exported'] {
  const path = `${DIR}/${file}`;
  const key = `${process.env['DRAGON_STATE_GROUPS'] ?? ''} ${path}`;
  let x = exports.get(key);
  if (x === undefined) {
    x = marklessStyleExport(readFileSync(repoPath(path), 'utf8'), path, undefined, 'system', undefined, true).exported;
    exports.set(key, x);
  }
  return x;
}

type RowsFields = { readonly key: string; readonly assignment: number; readonly title: string };

/**
 * The rows example's lines in a host's order: rows added, a title typed, rows reordered and removed, a row's state changed. Its
 * rows take the example's assignments 1 and 3, whose trees hold the row's boxes.
 */
function rowsJourney(): RowsFields[][] {
  const a = (k: number): number => (k % 2 === 0 ? 1 : 3);
  return [
    [],
    [{ key: 'a', assignment: a(0), title: 'Groceries' }],
    [{ key: 'a', assignment: a(0), title: 'Groceries' }, { key: 'b', assignment: a(1), title: 'Call the plumber' }],
    [{ key: 'a', assignment: a(0), title: 'Groceries and bread' }, { key: 'b', assignment: a(1), title: 'Call the plumber' }],
    [{ key: 'a', assignment: a(0), title: 'Groceries and bread' }, { key: 'b', assignment: a(1), title: 'Call the plumber' }, { key: 'c', assignment: a(2), title: ' Water the plants ' }],
    [{ key: 'c', assignment: a(2), title: ' Water the plants ' }, { key: 'a', assignment: a(0), title: 'Groceries and bread' }, { key: 'b', assignment: a(1), title: 'Call the plumber' }],
    [{ key: 'c', assignment: a(1), title: ' Water the plants ' }, { key: 'a', assignment: a(0), title: 'Groceries and bread' }],
    [{ key: 'a', assignment: a(0), title: 'Groceries' }],
    [{ key: 'a', assignment: a(0), title: 'Groceries' }, { key: 'b', assignment: a(1), title: 'Call the plumber' }],
  ];
}

describe('a Markless page session', () => {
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
    it(`lays every assignment of ${file} out, forward, back and at a second safe area, as fresh layouts do`, () => {
      delete process.env['DRAGON_STATE_GROUPS'];
      const exported = exportOf(file);
      for (const t of ['ios', 'android'] as const) {
        const x = exported.targets[t];
        if (x === undefined || x.plan === undefined || x.plan === null) continue;
        const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
        const session = harness.newMarklessSession(sent);
        const slots = exported.slots === undefined || exported.slots.length === 0 ? {} : { slots: exported.slots.map((s) => bitsHex(s.initial)) };
        const order = [...x.assignments.keys(), ...[...x.assignments.keys()].reverse()];
        for (const safeArea of [SAFE, NOTCH, SAFE]) {
          for (const k of order) {
            const line = JSON.stringify({ assignment: k, dpr: x.dpr, viewport: x.viewport, safeArea, ...slots, sticky: true, textAreas: true });
            const want = harness.runMarklessLayoutWithPlan(line, sent);
            expect(harness.runMarklessLayoutInSession(line, session), `${file} ${t} assignment ${k}`).toBe(want);
            if (want.startsWith('["ok"')) compared++;
          }
        }
      }
    });
  }

  it('laid out more than 300 assignments across the example pages', () => {
    expect(compared).toBeGreaterThan(300);
  });

  it("lays a list's rows out through additions, typing, reordering, removals and row state changes as fresh layouts do", () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const x0 = exportOf('rows.native-style-input.json');
    let compared = 0;
    for (const t of ['ios', 'android'] as const) {
      const x = x0.targets[t]!;
      const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
      const shaper = systemFontsFor(t, x.dpr).shaper as never;
      const repeat = x.planRepeats![0]!;
      const session = harness.newMarklessSession(sent);
      for (let k = 0; k < x.assignments.length; k++) {
        for (const rows of rowsJourney()) {
          const line = JSON.stringify({ assignment: k, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, rows: [{ parent: repeat.parent, template: repeat.template, rows: rows.map((r) => ({ key: r.key, assignment: r.assignment, texts: [['h6:text0', r.title]] })) }], sticky: true, textAreas: true });
          const want = harness.runMarklessRowsLayoutWithPlan(line, sent, shaper);
          expect(harness.runMarklessRowsLayoutInSession(line, session, shaper), `${t} assignment ${k}, rows ${rows.map((r) => r.key).join('')}`).toBe(want);
          if (want.startsWith('["ok"')) compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(30);
  });

  it('lays a long list out through changes to one row (its text, its state, rows added, removed and moved) as fresh layouts do, at 50 and 500 rows', () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const x0 = exportOf('rows.native-style-input.json');
    let compared = 0;
    for (const t of ['ios', 'android'] as const) {
      const x = x0.targets[t]!;
      const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
      const shaper = systemFontsFor(t, x.dpr).shaper as never;
      const repeat = x.planRepeats![0]!;
      for (const n of [50, 500]) {
        const session = harness.newMarklessSession(sent);
        const mid = Math.floor(n / 2);
        let rows: RowsFields[] = Array.from({ length: n }, (_, i) => ({ key: `k${i}`, assignment: i % 2 === 0 ? 1 : 3, title: `Note number ${i} about the groceries` }));
        const edit = (i: number, change: Partial<RowsFields>): RowsFields[] => rows.map((r, j) => (j === i ? { ...r, ...change } : r));
        const steps: [string, () => RowsFields[]][] = [
          ['first', () => rows],
          ['typed', () => edit(mid, { title: `${rows[mid]!.title} and bread` })],
          ['typed until it wraps', () => edit(mid, { title: `${rows[mid]!.title}, eggs, milk and a very long list of other things to buy tonight` })],
          ['state', () => edit(mid, { assignment: rows[mid]!.assignment === 1 ? 3 : 1 })],
          ['added', () => [...rows.slice(0, mid), { key: 'new', assignment: 1, title: 'A row added in the middle' }, ...rows.slice(mid)]],
          ['removed', () => rows.filter((r) => r.key !== `k${mid + 1}`)],
          ['moved', () => [rows[rows.length - 1]!, ...rows.slice(0, rows.length - 1)]],
          ['emptied', () => edit(mid, { title: '' })],
          ['typed again', () => edit(mid, { title: 'Groceries' })],
        ];
        for (const [name, next] of steps) {
          rows = next();
          const line = JSON.stringify({ assignment: 1, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, rows: [{ parent: repeat.parent, template: repeat.template, rows: rows.map((r) => ({ key: r.key, assignment: r.assignment, texts: [['h6:text0', r.title]] })) }], sticky: true, textAreas: true });
          const want = harness.runMarklessRowsLayoutWithPlan(line, sent, shaper);
          expect(want.startsWith('["ok"'), `${t} ${n} rows, ${name}: ${want.slice(0, 200)}`).toBe(true);
          expect(harness.runMarklessRowsLayoutInSession(line, session, shaper), `${t} ${n} rows, ${name}`).toBe(want);
          compared++;
        }
      }
    }
    expect(compared).toBe(36);
  });

  // A host's rows line in a session: only the rows that changed since the line `base` named, or every row when many changed.
  const rowEntry = (r: RowsFields): Record<string, unknown> => ({ key: r.key, assignment: r.assignment, texts: [['h6:text0', r.title]] });
  const sameRow = (a: RowsFields | undefined, b: RowsFields): boolean => a !== undefined && a.key === b.key && a.assignment === b.assignment && a.title === b.title;
  function hostRows(parent: string, template: readonly string[], before: RowsFields[] | null, rows: RowsFields[], base: number, token: number): { rows: unknown[]; token: number; base?: number; edited: boolean } {
    const changed = rows.flatMap((r, i) => (before !== null && sameRow(before[i], r) ? [] : [[i, rowEntry(r)]]));
    if (before === null || changed.length > rows.length / 4) return { rows: [{ parent, template, rows: rows.map(rowEntry) }], token, edited: false };
    return { rows: [{ parent, template, count: rows.length, edits: changed }], token, base, edited: true };
  }

  it('lays a long list out from lines that give only the rows that changed, as fresh layouts of the whole line do, at 50 and 500 rows', () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const x0 = exportOf('rows.native-style-input.json');
    let compared = 0;
    let edited = 0;
    for (const t of ['ios', 'android'] as const) {
      const x = x0.targets[t]!;
      const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
      const shaper = systemFontsFor(t, x.dpr).shaper as never;
      const repeat = x.planRepeats![0]!;
      for (const n of [50, 500]) {
        const session = harness.newMarklessSession(sent);
        const mid = Math.floor(n / 2);
        let rows: RowsFields[] = Array.from({ length: n }, (_, i) => ({ key: `k${i}`, assignment: i % 2 === 0 ? 1 : 3, title: `Note number ${i} about the groceries` }));
        let before: RowsFields[] | null = null;
        let token = 0;
        const edit = (i: number, change: Partial<RowsFields>): RowsFields[] => rows.map((r, j) => (j === i ? { ...r, ...change } : r));
        const steps: [string, () => RowsFields[]][] = [
          ['first', () => rows],
          ['typed', () => edit(mid, { title: `${rows[mid]!.title} and bread` })],
          ['typed until it wraps', () => edit(mid, { title: `${rows[mid]!.title}, eggs, milk and a very long list of other things to buy tonight` })],
          ['state', () => edit(mid, { assignment: rows[mid]!.assignment === 1 ? 3 : 1 })],
          ['appended', () => [...rows, { key: 'end', assignment: 1, title: 'A row added at the end' }]],
          ['last removed', () => rows.slice(0, rows.length - 1)],
          ['added', () => [...rows.slice(0, mid), { key: 'new', assignment: 1, title: 'A row added in the middle' }, ...rows.slice(mid)]],
          ['removed', () => rows.filter((r) => r.key !== `k${mid + 1}`)],
          ['moved', () => [rows[rows.length - 1]!, ...rows.slice(0, rows.length - 1)]],
          ['two typed', () => edit(mid, { title: '' }).map((r, j) => (j === 1 ? { ...r, title: 'Groceries' } : r))],
          ['typed again', () => edit(mid, { title: 'Groceries' })],
          ['the same', () => rows],
        ];
        for (const [name, next] of steps) {
          rows = next();
          const sentRows = hostRows(repeat.parent, repeat.template, before, rows, token, token + 1);
          token++;
          const { edited: wasEdited, ...fields } = sentRows;
          const line = JSON.stringify({ assignment: 1, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, ...fields, sticky: true, textAreas: true });
          const whole = JSON.stringify({ assignment: 1, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, rows: [{ parent: repeat.parent, template: repeat.template, rows: rows.map(rowEntry) }], sticky: true, textAreas: true });
          const want = harness.runMarklessRowsLayoutWithPlan(whole, sent, shaper);
          expect(want.startsWith('["ok"'), `${t} ${n} rows, ${name}: ${want.slice(0, 200)}`).toBe(true);
          expect(harness.runMarklessRowsLayoutInSession(line, session, shaper), `${t} ${n} rows, ${name}`).toBe(want);
          before = rows;
          compared++;
          if (wasEdited) edited++;
        }
      }
    }
    expect(compared).toBe(48);
    // Every step but the first, the middle insertion, removal and the move gives its changed rows only.
    expect(edited).toBe(32);
  });

  it("answers [\"resend\"] to edits on a base the session does not keep, and refuses edits that don't name every new row", () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const x = exportOf('rows.native-style-input.json').targets.ios!;
    const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
    const shaper = systemFontsFor('ios', x.dpr).shaper as never;
    const repeat = x.planRepeats![0]!;
    const rows: RowsFields[] = Array.from({ length: 8 }, (_, i) => ({ key: `k${i}`, assignment: 1, title: `Row ${i}` }));
    const at = (fields: Record<string, unknown>): string => JSON.stringify({ assignment: 1, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, ...fields });
    const list = { parent: repeat.parent, template: repeat.template };
    const typed = { ...list, count: 8, edits: [[3, rowEntry({ ...rows[3]!, title: 'Typed' })]] };
    const session = harness.newMarklessSession(sent);
    expect(harness.runMarklessRowsLayoutInSession(at({ rows: [typed], base: 1, token: 2 }), session, shaper)).toBe('["resend"]');
    const first = at({ rows: [{ ...list, rows: rows.map(rowEntry) }], token: 1 });
    expect(harness.runMarklessRowsLayoutInSession(first, session, shaper)).toBe(harness.runMarklessRowsLayoutWithPlan(at({ rows: [{ ...list, rows: rows.map(rowEntry) }] }), sent, shaper));
    expect(harness.runMarklessRowsLayoutInSession(at({ rows: [typed], base: 9, token: 2 }), session, shaper)).toBe('["resend"]');
    const refused = [
      { ...list, count: 9, edits: [] },
      { ...list, count: 8, edits: [[8, rowEntry(rows[0]!)]] },
      { ...list, count: 8, edits: [[4, rowEntry(rows[4]!)], [3, rowEntry(rows[3]!)]] },
      { ...list, parent: 'body', count: 8, edits: [] },
    ];
    for (const r of refused) expect(harness.runMarklessRowsLayoutInSession(at({ rows: [r], base: 1, token: 3 }), session, shaper), JSON.stringify(r).slice(0, 120)).toMatch(/^\["harness-error"/);
    expect(harness.runMarklessRowsLayoutInSession(at({ rows: [{ ...list, count: 8.5, edits: [] }], base: 1, token: 3 }), session, shaper)).toMatch(/^\["harness-error"/);
    expect(harness.runMarklessRowsLayoutInSession(at({ rows: [typed], token: 3 }), session, shaper)).toMatch(/^\["harness-error"/);
    expect(harness.runMarklessRowsLayoutInSession(at({ rows: [typed], base: 1, token: 1 }), session, shaper)).toMatch(/^\["harness-error"/);
    const typedWhole = at({ rows: [{ ...list, rows: rows.map((r, i) => rowEntry(i === 3 ? { ...r, title: 'Typed' } : r)) }] });
    expect(harness.runMarklessRowsLayoutInSession(at({ rows: [typed], base: 1 }), session, shaper)).toBe(harness.runMarklessRowsLayoutWithPlan(typedWhole, sent, shaper));
    expect(harness.runMarklessRowsLayoutWithPlan(first, sent, shaper)).toMatch(/^\["harness-error"/);
    // A malformed whole list in a line with a token is refused as the same whole line is.
    const missing = { rows: [{ parent: repeat.parent, rows: rows.map(rowEntry) }] };
    expect(harness.runMarklessRowsLayoutInSession(at({ ...missing, token: 4 }), session, shaper)).toBe(harness.runMarklessRowsLayoutWithPlan(at(missing), sent, shaper));
    // Rows kept under a token turn as answers do: after two generations of other tokens, edits on it ask for the whole line.
    for (let t = 10; t < 140; t++) {
      const r = rows.map((row, i) => rowEntry(i === 0 ? { ...row, title: `Row 0, line ${t}` } : row));
      expect(harness.runMarklessRowsLayoutInSession(at({ rows: [{ ...list, rows: r }], token: t }), session, shaper).startsWith('["ok"')).toBe(true);
    }
    expect(harness.runMarklessRowsLayoutInSession(at({ rows: [typed], base: 1, token: 200 }), session, shaper)).toBe('["resend"]');
    expect(harness.runMarklessRowsLayoutInSession(at({ rows: [typed], base: 139, token: 201 }), session, shaper)).toBe(harness.runMarklessRowsLayoutWithPlan(at({ rows: [{ ...list, rows: rows.map((r, i) => rowEntry(i === 0 ? { ...r, title: 'Row 0, line 139' } : i === 3 ? { ...r, title: 'Typed' } : r)) }] }), sent, shaper));
  });

  it('PLANTED: a session that applies edits to the first rows it kept, whatever base the line names, answers a typed title stale', () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const x = exportOf('rows.native-style-input.json').targets.ios!;
    const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
    const shaper = systemFontsFor('ios', x.dpr).shaper as never;
    const repeat = x.planRepeats![0]!;
    const session = harness.newMarklessSession(sent);
    // The fault: every base reads as the rows of the first line kept.
    let first: unknown;
    const tokens = session.rowTokens;
    const get = tokens.get.bind(tokens);
    const set = tokens.set.bind(tokens);
    tokens.set = (k: string, v: unknown) => {
      if (first === undefined) first = v;
      return set(k, v);
    };
    tokens.get = (k: string) => (get(k) === undefined ? undefined : first);
    const list = { parent: repeat.parent, template: repeat.template };
    const at = (fields: Record<string, unknown>): string => JSON.stringify({ assignment: 1, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, ...fields });
    let rows: RowsFields[] = Array.from({ length: 8 }, (_, i) => ({ key: `k${i}`, assignment: 1, title: `Row ${i}` }));
    expect(harness.runMarklessRowsLayoutInSession(at({ rows: [{ ...list, rows: rows.map(rowEntry) }], token: 1 }), session, shaper).startsWith('["ok"')).toBe(true);
    rows = rows.map((r, i) => (i === 2 ? { ...r, title: 'Groceries, bread, eggs, milk and a very long list of things to buy on the way home tonight' } : r));
    expect(harness.runMarklessRowsLayoutInSession(at({ rows: [{ ...list, count: 8, edits: [[2, rowEntry(rows[2]!)]] }], base: 1, token: 2 }), session, shaper).startsWith('["ok"')).toBe(true);
    const typed = rows.map((r, i) => (i === 5 ? { ...r, title: 'Typed' } : r));
    const stale = harness.runMarklessRowsLayoutInSession(at({ rows: [{ ...list, count: 8, edits: [[5, rowEntry(typed[5]!)]] }], base: 2, token: 3 }), session, shaper);
    expect(stale.startsWith('["ok"')).toBe(true);
    expect(stale).not.toBe(harness.runMarklessRowsLayoutWithPlan(at({ rows: [{ ...list, rows: typed.map(rowEntry) }] }), sent, shaper));
  });

  it("lays a factored page's entries out in every order a host can move between them as fresh layouts do", () => {
    process.env['DRAGON_STATE_GROUPS'] = 'always';
    const x0 = exportOf('groups.native-style-input.json');
    let compared = 0;
    for (const t of ['ios', 'android'] as const) {
      const x = x0.targets[t]!;
      expect(x.groups as readonly ExportGroup[] | undefined, t).toBeDefined();
      const plan = x.plan as unknown as { assignments: readonly unknown[]; groups: readonly ({ first: number; count: number } & Record<string, unknown>)[] } & Record<string, unknown>;
      const oneEach = plan.groups.map((g, i) => ({ ...g, first: i + 1, count: 1 }));
      const sent = harness.parseMarklessPlan(JSON.stringify({ ...plan, groups: oneEach }));
      const session = harness.newMarklessSession(sent);
      const pages = plan.groups.length === 0 ? 0 : plan.groups[0]!.first;
      let combos: number[][] = [];
      for (let page = 0; page < pages; page++) {
        let more: number[][] = [[page]];
        for (const g of plan.groups) more = more.flatMap((c) => Array.from({ length: g.count }, (_, j) => [...c, g.first + j]));
        combos = [...combos, ...more];
      }
      for (const entries of [...combos, ...[...combos].reverse(), ...combos]) {
        const line = JSON.stringify({ assignment: 0, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, groups: plan.groups.map(() => 0), sticky: true, textAreas: true, entries });
        const want = harness.runMarklessLayoutWithPlan(line, sent);
        expect(harness.runMarklessLayoutInSession(line, session), `${t} entries ${entries.join(',')}`).toBe(want);
        if (want.startsWith('["ok"')) compared++;
      }
    }
    expect(compared).toBeGreaterThan(12);
  });

  it('answers a refused line as a fresh layout does, and the session still answers the next line', () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const x = exportOf('fluid.native-style-input.json').targets.ios!;
    const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
    const session = harness.newMarklessSession(sent);
    const good = JSON.stringify({ assignment: 0, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE });
    for (const line of [good, JSON.stringify({ assignment: 0, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, plan: {} }), JSON.stringify({ assignment: 0, dpr: 7, viewport: x.viewport, safeArea: SAFE }), '[]', good]) {
      expect(harness.runMarklessLayoutInSession(line, session), line).toBe(harness.runMarklessLayoutWithPlan(line, sent));
    }
  });

  it('answers a line it has answered from that answer, and lays it out again for another shaper', () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const x = exportOf('rows.native-style-input.json').targets.ios!;
    const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
    const real = systemFontsFor('ios', x.dpr).shaper as unknown as { shape(...a: unknown[]): number[]; fallback(...a: unknown[]): string };
    // Another shaper: every glyph twice as wide, so a row's typed title breaks and measures differently.
    const wide = { shape: (...a: unknown[]): number[] => real.shape(...a).map((v, i) => (i % 7 === 2 ? v * 2 : v)), fallback: (...a: unknown[]): string => real.fallback(...a) };
    const repeat = x.planRepeats![0]!;
    const line = JSON.stringify({ assignment: 1, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, rows: [{ parent: repeat.parent, template: repeat.template, rows: [{ key: 'a', assignment: 1, texts: [['h6:text0', 'Groceries, bread, eggs, milk and a very long list of other things to buy tonight']] }] }] });
    const session = harness.newMarklessSession(sent);
    const narrow = harness.runMarklessRowsLayoutWithPlan(line, sent, real as never);
    const wider = harness.runMarklessRowsLayoutWithPlan(line, sent, wide as never);
    expect(narrow.startsWith('["ok"')).toBe(true);
    expect(wider).not.toBe(narrow);
    expect(harness.runMarklessRowsLayoutInSession(line, session, real as never)).toBe(narrow);
    expect(harness.runMarklessRowsLayoutInSession(line, session, real as never)).toBe(narrow);
    expect(harness.runMarklessRowsLayoutInSession(line, session, wide as never)).toBe(wider);
    expect(harness.runMarklessRowsLayoutInSession(line, session, real as never)).toBe(narrow);
  });

  it('still answers as fresh layouts do across the turns a long-lived session makes (past 256 calls)', () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const x = exportOf('rows.native-style-input.json').targets.ios!;
    const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
    const shaper = systemFontsFor('ios', x.dpr).shaper as never;
    const repeat = x.planRepeats![0]!;
    const session = harness.newMarklessSession(sent);
    let compared = 0;
    for (let i = 0; i < 300; i++) {
      // A title typed one character at a time, every tenth call a refused line, and the safe area moving now and then.
      const rows = i % 10 === 9 ? [{ key: 'a', assignment: 1, texts: [['no-such-leaf', 'x']] }] : [{ key: 'a', assignment: 1, texts: [['h6:text0', `Groceries ${'x'.repeat(i % 40)}`]] }, { key: 'b', assignment: 3, texts: [['h6:text0', 'Call the plumber']] }];
      const line = JSON.stringify({ assignment: 1, dpr: x.dpr, viewport: x.viewport, safeArea: i % 50 < 25 ? SAFE : NOTCH, rows: [{ parent: repeat.parent, template: repeat.template, rows }] });
      const want = harness.runMarklessRowsLayoutWithPlan(line, sent, shaper);
      expect(harness.runMarklessRowsLayoutInSession(line, session, shaper), `call ${i}`).toBe(want);
      if (want.startsWith('["ok"')) compared++;
    }
    expect(compared).toBe(270);
  });

  it("PLANTED: a session that keeps a row's box by its id rather than by the node it was decoded from answers a typed title stale", () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const x = exportOf('rows.native-style-input.json').targets.ios!;
    const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
    const shaper = systemFontsFor('ios', x.dpr).shaper as never;
    const repeat = x.planRepeats![0]!;
    const session = harness.newMarklessSession(sent);
    // The fault: a box is found again by the id of the JSON node it came from, so a row whose title changed keeps its old box.
    const byId = new Map<string, unknown>();
    const idOf = (o: unknown): string => {
      const v = o as { kind: string; values?: Map<string, { kind: string; text?: string }> };
      const id = v.kind === 'obj' ? v.values?.get('id') : undefined;
      return id !== undefined && id.kind === 'str' ? (id.text as string) : '';
    };
    const boxes = session.json.now.boxes;
    const get = boxes.get.bind(boxes);
    const set = boxes.set.bind(boxes);
    boxes.get = (o: unknown) => get(o) ?? byId.get(idOf(o));
    boxes.set = (o: unknown, b: unknown) => {
      if (idOf(o) !== '') byId.set(idOf(o), b);
      return set(o, b);
    };
    const line = (title: string): string => JSON.stringify({ assignment: 1, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, rows: [{ parent: repeat.parent, template: repeat.template, rows: [{ key: 'a', assignment: 1, texts: [['h6:text0', title]] }] }] });
    const first = line('Groceries');
    const want = harness.runMarklessRowsLayoutWithPlan(first, sent, shaper);
    expect(want.startsWith('["ok"')).toBe(true);
    expect(harness.runMarklessRowsLayoutInSession(first, session, shaper)).toBe(want);
    const typed = line('Groceries, bread, eggs, milk and a very long list of other things to buy on the way home tonight');
    const stale = harness.runMarklessRowsLayoutInSession(typed, session, shaper);
    expect(stale.startsWith('["ok"')).toBe(true);
    expect(stale).not.toBe(harness.runMarklessRowsLayoutWithPlan(typed, sent, shaper));
  });

  it("PLANTED: a session that reuses a row's copy by the row's key without comparing its texts answers a typed title stale", () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const x = exportOf('rows.native-style-input.json').targets.ios!;
    const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
    const shaper = systemFontsFor('ios', x.dpr).shaper as never;
    const repeat = x.planRepeats![0]!;
    const session = harness.newMarklessSession(sent);
    // The fault: every kept copy's texts read as the same as the row's (none of its own differ, and it holds each of the row's).
    const anyTexts = (): Map<string, string> => {
      const m = new Map<string, string>();
      m.has = () => true;
      return m;
    };
    const copies = session.json.now.rowCopies;
    const setCopies = copies.set.bind(copies);
    copies.set = (source: unknown, inner: Map<string, KeptRowCopy>) => {
      const get = inner.get.bind(inner);
      inner.get = (key: string) => {
        const had = get(key);
        return had === undefined ? undefined : { ...had, texts: anyTexts() };
      };
      return setCopies(source, inner);
    };
    const line = (title: string): string => JSON.stringify({ assignment: 1, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, rows: [{ parent: repeat.parent, template: repeat.template, rows: [{ key: 'a', assignment: 1, texts: [['h6:text0', title]] }, { key: 'b', assignment: 3, texts: [['h6:text0', 'Call the plumber']] }] }] });
    const first = line('Groceries');
    const want = harness.runMarklessRowsLayoutWithPlan(first, sent, shaper);
    expect(want.startsWith('["ok"')).toBe(true);
    expect(harness.runMarklessRowsLayoutInSession(first, session, shaper)).toBe(want);
    const typed = line('Groceries, bread, eggs, milk and a very long list of other things to buy on the way home tonight');
    const stale = harness.runMarklessRowsLayoutInSession(typed, session, shaper);
    expect(stale.startsWith('["ok"')).toBe(true);
    expect(stale).not.toBe(harness.runMarklessRowsLayoutWithPlan(typed, sent, shaper));
  });
});
