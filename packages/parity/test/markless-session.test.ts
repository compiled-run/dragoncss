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
type KeptTextLines = { readonly measured: string; readonly available: number; readonly lines: readonly unknown[]; written: unknown };
type Session = { readonly json: { now: { boxes: Map<unknown, unknown>; rowCopies: Map<unknown, Map<string, KeptRowCopy>> } }; textMemos: Map<{ readonly id: string }, KeptTextLines> };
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

  it('lays pages out at every width of a window dragged wider and back, past the kept environments, as fresh layouts do', () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const widths = [...Array.from({ length: 16 }, (_, k) => 320 + k * 67), ...Array.from({ length: 16 }, (_, k) => 1385 - k * 61)];
    let compared = 0;
    for (const file of ['rows.native-style-input.json', 'fluid.native-style-input.json']) {
      const x0 = exportOf(file);
      for (const t of ['ios', 'android'] as const) {
        const x = x0.targets[t]!;
        const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
        const shaper = systemFontsFor(t, x.dpr).shaper as never;
        const repeat = x.planRepeats?.[0];
        const session = harness.newMarklessSession(sent);
        for (const width of widths) {
          const viewport = { width, height: x.viewport.height };
          const safeArea = { ...SAFE, left: width % 5 };
          const rows = repeat === undefined ? {} : { rows: [{ parent: repeat.parent, template: repeat.template, rows: rowsJourney()[4]!.map((r) => ({ key: r.key, assignment: r.assignment, texts: [['h6:text0', r.title]] })) }] };
          const line = JSON.stringify({ assignment: repeat === undefined ? 0 : 1, dpr: x.dpr, viewport, safeArea, ...rows, sticky: true, textAreas: true });
          const want = repeat === undefined ? harness.runMarklessLayoutWithPlan(line, sent) : harness.runMarklessRowsLayoutWithPlan(line, sent, shaper);
          const got = repeat === undefined ? harness.runMarklessLayoutInSession(line, session) : harness.runMarklessRowsLayoutInSession(line, session, shaper);
          expect(got, `${file} ${t} at ${width}`).toBe(want);
          if (want.startsWith('["ok"')) compared++;
        }
      }
    }
    expect(compared).toBe(128);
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

  it("PLANTED: a session whose kept lines of an unchanged row's text are emptied answers that text without its lines", () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const x = exportOf('rows.native-style-input.json').targets.ios!;
    const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
    const shaper = systemFontsFor('ios', x.dpr).shaper as never;
    const repeat = x.planRepeats![0]!;
    const session = harness.newMarklessSession(sent);
    const line = (second: string): string => JSON.stringify({ assignment: 1, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, rows: [{ parent: repeat.parent, template: repeat.template, rows: [{ key: 'a', assignment: 1, texts: [['h6:text0', 'Groceries']] }, { key: 'b', assignment: 1, texts: [['h6:text0', second]] }] }], sticky: true, textAreas: true });
    const first = line('Bread');
    const want = harness.runMarklessRowsLayoutWithPlan(first, sent, shaper);
    expect(want.startsWith('["ok"')).toBe(true);
    expect(harness.runMarklessRowsLayoutInSession(first, session, shaper)).toBe(want);
    // The fault: row a's kept lines are emptied, so a session that reuses them writes row a with no glyph runs.
    let planted = 0;
    for (const [leaf, memo] of session.textMemos) {
      if (leaf.id !== 'h6:text0@a') continue;
      session.textMemos.set(leaf, { ...memo, lines: [], written: null });
      planted++;
    }
    expect(planted).toBe(1);
    // Row b's text changes and row a's doesn't, so row a's lines come from the session.
    const typed = line('Bread and milk');
    const stale = harness.runMarklessRowsLayoutInSession(typed, session, shaper);
    expect(stale.startsWith('["ok"')).toBe(true);
    expect(stale).not.toBe(harness.runMarklessRowsLayoutWithPlan(typed, sent, shaper));
  });

  it("does not reuse a text's kept lines made by another measurer or at another width", () => {
    delete process.env['DRAGON_STATE_GROUPS'];
    const x = exportOf('rows.native-style-input.json').targets.ios!;
    const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
    const shaper = systemFontsFor('ios', x.dpr).shaper as never;
    const repeat = x.planRepeats![0]!;
    const line = (second: string): string => JSON.stringify({ assignment: 1, dpr: x.dpr, viewport: x.viewport, safeArea: SAFE, rows: [{ parent: repeat.parent, template: repeat.template, rows: [{ key: 'a', assignment: 1, texts: [['h6:text0', 'Groceries']] }, { key: 'b', assignment: 1, texts: [['h6:text0', second]] }] }], sticky: true, textAreas: true });
    // Row a's kept lines are emptied but named as made by another measurer, or at another width: a session must lay them out again.
    for (const stale of [{ measured: 'another measurer' }, { available: -1 }]) {
      const session = harness.newMarklessSession(sent);
      expect(harness.runMarklessRowsLayoutInSession(line('Bread'), session, shaper)).toBe(harness.runMarklessRowsLayoutWithPlan(line('Bread'), sent, shaper));
      let planted = 0;
      for (const [leaf, memo] of session.textMemos) {
        if (leaf.id !== 'h6:text0@a') continue;
        session.textMemos.set(leaf, { ...memo, ...stale, lines: [], written: null });
        planted++;
      }
      expect(planted, JSON.stringify(stale)).toBe(1);
      const typed = line('Bread and milk');
      expect(harness.runMarklessRowsLayoutInSession(typed, session, shaper), JSON.stringify(stale)).toBe(harness.runMarklessRowsLayoutWithPlan(typed, sent, shaper));
    }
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
