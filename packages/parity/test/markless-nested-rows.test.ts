// A styled @for inside another @for's row: projects, each with its own list of tasks, both rows with a state of their own. A phone
// copies the inner list into each copy of the outer row (harness.ts runMarklessRowsLayout, a list whose parent is "<parent>@<outer
// key>"), and names each task's copy "<id>@<project key>@<task key>". Each layout below is compared with the build's layout of the
// page written out, and with Chrome.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Browser } from 'playwright';
import { launchChrome } from '../src/chrome.ts';
import { captureMarklessAssignment } from '../src/markless-style-compare.ts';
import type { MarklessRow, MarklessStyleInput } from '../src/markless-style-input.ts';
import { marklessStyleExport, marklessWithRows, parseMarklessStyleInput } from '../src/markless-style-input.ts';
import { repoPath } from '../src/paths.ts';
import { systemFontReference } from '../src/system-fonts/reference.ts';
import { systemFontsFor } from '../src/system-fonts/provider.ts';
import { GATE_DEVICE_PX } from '../src/compare.ts';

type Parsed = { readonly plan: unknown };
const harness = (await import(new URL('../../translate/harness/harness.ts', import.meta.url).href)) as {
  runMarklessRowsLayout(line: string, shaper: never): string;
  parseMarklessPlan(text: string): Parsed;
  runMarklessRowsLayoutWithPlan(line: string, sent: Parsed, shaper: never): string;
  newMarklessSession(sent: Parsed): unknown;
  runMarklessRowsLayoutInSession(line: string, session: unknown, shaper: never): string;
};
const { runMarklessRowsLayout } = harness;
const { hexBits } = (await import(new URL('../../translate/harness/host.ts', import.meta.url).href)) as { hexBits(s: string): number };
const decode = (v: unknown): unknown => (typeof v === 'string' && /^[0-9a-f]{16}$/.test(v) ? hexBits(v) : Array.isArray(v) ? v.map(decode) : v);

const PATH = 'examples/markless-styles/input/nested-rows.native-style-input.json';
const TEXT = readFileSync(repoPath(PATH), 'utf8');
const input = parseMarklessStyleInput(TEXT);
const [projects, tasks] = input.repeats! as [NonNullable<MarklessStyleInput['repeats']>[number], NonNullable<MarklessStyleInput['repeats']>[number]];
const OPEN = 'h3#class';
const DONE = 'h6#class';

type Task = { readonly key: string; readonly label: string; readonly done: boolean };
type Project = { readonly key: string; readonly name: string; readonly open: boolean; readonly tasks: readonly Task[] };
const PROJECTS: readonly Project[] = [
  { key: 'a', name: 'Garden', open: true, tasks: [{ key: 'x', label: 'Water the plants', done: false }, { key: 'y', label: 'Weed the beds before the rain comes on Thursday afternoon', done: true }] },
  { key: 'b', name: 'Kitchen', open: false, tasks: [] },
  { key: 'c', name: 'Taxes and all the paperwork the accountant asked for in March', open: false, tasks: [{ key: 'x', label: 'Find the receipts', done: true }, { key: 'z', label: 'Call', done: false }, { key: 'w', label: 'Send the forms', done: false }] },
];

/** A class by state over both row states, as the input lists one entry per combination: `on` when `cell` is "0". */
const byBoth = (cell: string, on: string, off: string): { when: Record<string, string>; value: string }[] =>
  ['0', '1'].flatMap((open) => ['0', '1'].map((done) => ({ when: { [OPEN]: open, [DONE]: done }, value: (cell === OPEN ? open : done) === '0' ? on : off })));

const openValue = (open: boolean): string => (open ? '0' : '1');
const doneValue = (done: boolean): string => (done ? '0' : '1');

/** The page as the web renders it with these projects and tasks. */
function writtenOut(rows: readonly Project[], css = ''): MarklessStyleInput {
  const map = new Map<string, MarklessRow[]>([[projects.id, rows.map((p) => ({ key: p.key, states: { [OPEN]: openValue(p.open) }, texts: new Map([['h4:text0', p.name]]) }))]]);
  for (const p of rows) map.set(`${tasks.id}@${p.key}`, p.tasks.map((t) => ({ key: t.key, states: { [DONE]: doneValue(t.done) }, texts: new Map([['h7:text0', t.label]]) })));
  const written = marklessWithRows(input, map);
  return { ...written, css: `${written.css}${css}` };
}

/** Each box of a variant tree (plan JSON) with its parent box. */
function parents(v: unknown, parent: string | null, out: Map<string, string | null>): void {
  if (Array.isArray(v)) {
    for (const item of v) parents(item, parent, out);
    return;
  }
  if (v === null || typeof v !== 'object') return;
  const o = v as Record<string, unknown>;
  const id = typeof o['id'] === 'string' ? (o['id'] as string) : null;
  if (id !== null) out.set(id, parent);
  for (const [k, value] of Object.entries(o)) if (k !== 'style') parents(value, id ?? parent, out);
}

type Target = NonNullable<ReturnType<typeof marklessStyleExport>['exported']['targets']['ios']>;
const assignmentOf = (x: Target, open: boolean, done: boolean): number => x.assignments.findIndex((a) => a.values[OPEN] === openValue(open) && a.values[DONE] === doneValue(done));

/** A rows layout line for these projects: the projects' list, then one list of tasks per project, in its copy of the tasks' parent. */
function rowsLineOf(x: Target, rows: readonly Project[], withPlan = false): string {
  const page = assignmentOf(x, true, false);
  const names = new Map((x.planNames?.[page] ?? []).map(([d, m]) => [m, d]));
  const leaf = (id: string): string => names.get(id) ?? id;
  const [outer, inner] = x.planRepeats! as [NonNullable<Target['planRepeats']>[number], NonNullable<Target['planRepeats']>[number]];
  return JSON.stringify({
    assignment: page,
    dpr: x.dpr,
    viewport: x.viewport,
    safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
    ...(withPlan ? { plan: x.plan } : {}),
    rows: [
      { parent: outer.parent, template: outer.template, rows: rows.map((p) => ({ key: p.key, assignment: assignmentOf(x, p.open, false), texts: [[leaf('h4:text0'), p.name]] })) },
      ...rows.map((p) => ({ parent: `${inner.parent}@${p.key}`, template: inner.template, rows: p.tasks.map((k) => ({ key: k.key, assignment: assignmentOf(x, p.open, k.done), texts: [[leaf('h7:text0'), k.label]] })) })),
    ],
  });
}

describe('a styled @for inside another @for\'s row', () => {
  const { exported } = marklessStyleExport(TEXT, PATH, undefined, 'system', undefined, true);

  it('exports the inner list after the outer one, its parent the box in the outer row\'s template, and names the outer list', () => {
    for (const t of ['ios', 'android'] as const) {
      expect(exported.targets[t]!.planRepeats).toEqual([
        { id: projects.id, parent: 'h2', template: ['h3'] },
        { id: tasks.id, parent: 'h5', template: ['h6'], in: projects.id },
      ]);
    }
  });

  /** The device's layout of these projects on a target: its boxes in device px, absolute, by id. */
  function deviceBoxes(t: 'ios' | 'android', rows: readonly Project[], x = exported.targets[t]!): { readonly abs: (id: string) => number[]; readonly ids: readonly string[]; readonly names: ReadonlyMap<string, string> } {
    const page = assignmentOf(x, true, false);
    const names = new Map((x.planNames?.[page] ?? []).map(([d, m]) => [m, d]));
    const out = JSON.parse(runMarklessRowsLayout(rowsLineOf(x, rows, true), systemFontsFor(t, x.dpr).shaper as never)) as unknown[];
    if (out[0] !== 'ok') throw new Error(JSON.stringify(out));
    const boxes = new Map((out[2] as unknown[][]).map((n) => [n[0] as string, decode(n[1]) as number[]]));
    const tree = new Map<string, string | null>();
    parents((x.plan!.variants[x.plan!.assignments[page]!.variant] as { root: unknown }).root, null, tree);
    const listParents = new Set(x.planRepeats!.map((r) => r.parent));
    // A copy's parent: its template box's parent in the copy it sits in; a row's top box hangs from its list's parent in the copy around it.
    const parentOf = (id: string): string | null => {
      const cut = id.indexOf('@');
      if (cut < 0) return tree.get(id) ?? null;
      const base = tree.get(id.slice(0, cut)) ?? null;
      const suffix = id.slice(cut);
      return base !== null && listParents.has(base) ? `${base}${suffix.slice(0, suffix.lastIndexOf('@'))}` : `${base}${suffix}`;
    };
    const abs = (id: string): number[] => {
      const own = boxes.get(id)!;
      const p = parentOf(id);
      if (p === null || !boxes.has(p)) return own;
      const pa = abs(p);
      return [pa[0]! + own[0]!, pa[1]! + own[1]!, own[2]!, own[3]!];
    };
    return { abs, ids: [...boxes.keys()], names };
  }

  function expectAsBuilt(t: 'ios' | 'android', rows: readonly Project[]): void {
    const device = deviceBoxes(t, rows);
    const written = writtenOut(rows);
    const built = marklessStyleExport(JSON.stringify(written), PATH, undefined, 'system').exported.targets[t]!;
    const a = built.assignments[0]!;
    const byId = new Map(a.nodes.map((n) => [n.id, n]));
    const absBuilt = (id: string): number[] => {
      const n = byId.get(id)!;
      const f = n.frame!;
      if (n.parent === null || !byId.has(n.parent) || byId.get(n.parent)!.frame === null) return [f.x, f.y, f.width, f.height];
      const p = absBuilt(n.parent);
      return [p[0]! + f.x, p[1]! + f.y, f.width, f.height];
    };
    const elements = written.nodes.filter((n) => n.kind === 'element').map((n) => n.id);
    let compared = 0;
    for (const id of elements) {
      const n = byId.get(id);
      if (n === undefined || n.frame === null) continue;
      expect(device.abs(device.names.get(id) ?? id), `${t} ${id}`).toEqual(absBuilt(id));
      compared++;
    }
    expect(compared).toBe(elements.filter((id) => (byId.get(id)?.frame ?? null) !== null).length);
    expect(compared).toBeGreaterThanOrEqual(5 + rows.length * 4);
  }

  for (const t of ['ios', 'android'] as const) {
    it(`lays 3 projects with 2, 0 and 3 tasks out on the ${t} device exactly as the build lays out the page written out`, () => expectAsBuilt(t, PROJECTS));
    it(`lays 1 project out on the ${t} device exactly as the build does`, () => expectAsBuilt(t, PROJECTS.slice(0, 1)));
  }

  it('answers each change in a page session as a fresh layout of the same line: a task typed into, added, removed and moved, a project moved', () => {
    for (const t of ['ios', 'android'] as const) {
      const x = exported.targets[t]!;
      const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
      const session = harness.newMarklessSession(sent);
      const shaper = systemFontsFor(t, x.dpr).shaper as never;
      const garden = PROJECTS[0]!;
      const taxes = PROJECTS[2]!;
      const steps: (readonly Project[])[] = [
        PROJECTS,
        [{ ...garden, tasks: [{ ...garden.tasks[0]!, label: `${garden.tasks[0]!.label} and the roses` }, garden.tasks[1]!] }, PROJECTS[1]!, taxes],
        [garden, { ...PROJECTS[1]!, tasks: [{ key: 'n', label: 'Fix the tap', done: false }] }, taxes],
        [garden, PROJECTS[1]!, { ...taxes, tasks: [taxes.tasks[2]!, taxes.tasks[0]!] }],
        // Only one task's own state, its project unchanged.
        [garden, PROJECTS[1]!, { ...taxes, tasks: [{ ...taxes.tasks[2]!, done: true }, taxes.tasks[0]!] }],
        [taxes, garden, PROJECTS[1]!],
        [{ ...garden, open: false, tasks: [{ ...garden.tasks[0]!, done: true }] }, taxes],
        PROJECTS,
      ];
      for (const [i, rows] of steps.entries()) {
        const line = rowsLineOf(x, rows);
        const fresh = harness.runMarklessRowsLayoutWithPlan(line, sent, shaper);
        expect(fresh.startsWith('["ok"'), `${t} step ${i}: ${fresh.slice(0, 200)}`).toBe(true);
        expect(harness.runMarklessRowsLayoutInSession(line, session, shaper), `${t} step ${i}`).toBe(fresh);
      }
    }
  });

  it('names each task\'s copy by its project\'s key and its own, so tasks with one key in two projects are two boxes', () => {
    const { ids } = deviceBoxes('android', PROJECTS);
    for (const id of ['h6@a@x', 'h6@a@y', 'h6@c@x', 'h6@c@z', 'h6@c@w', 'h5@a', 'h5@b', 'h5@c', 'h3@a', 'h3@b', 'h3@c']) expect(ids, id).toContain(id);
    expect(ids.filter((id) => id.startsWith('h6@b@'))).toEqual([]);
  });

  it('refuses an inner list given for an outer row the page does not have, and a task key given twice in one project', () => {
    const x = exported.targets.android!;
    const page = x.assignments.findIndex((a) => a.values[OPEN] === '0' && a.values[DONE] === '1');
    const line = (rows: unknown): unknown[] => JSON.parse(runMarklessRowsLayout(JSON.stringify({ assignment: page, dpr: x.dpr, viewport: x.viewport, safeArea: { top: 0, right: 0, bottom: 0, left: 0 }, plan: x.plan, rows }), systemFontsFor('android', x.dpr).shaper as never)) as unknown[];
    const outer = { parent: 'h2', template: ['h3'], rows: [{ key: 'a', assignment: page, texts: [] }] };
    const task = (key: string): unknown => ({ key, assignment: page, texts: [] });
    expect(line([outer, { parent: 'h5@a', template: ['h6'], rows: [] }, { parent: 'h5@q', template: ['h6'], rows: [task('x')] }])).toEqual(['harness-error', '$.rows: the page has no box h5@q to hold its list\'s rows']);
    expect((line([outer, { parent: 'h5@a', template: ['h6'], rows: [task('x'), task('x')] }])[1] as string)).toContain('row key x is listed twice');
    expect(line([outer, { parent: 'h5@a', template: ['h6'], rows: [task('x'), task('y')] }])[0]).toBe('ok');
    // A project the line gives no tasks list for would keep the template's one task.
    const two = { ...outer, rows: [...outer.rows, { key: 'b', assignment: page, texts: [] }] };
    expect(line([two, { parent: 'h5@a', template: ['h6'], rows: [task('x')] }])).toEqual(['harness-error', '$.rows: h5@b holds a list inside a row, and the line gives no rows for it']);
    expect(line([two, { parent: 'h5@a', template: ['h6'], rows: [task('x')] }, { parent: 'h5@b', template: ['h6'], rows: [] }])[0]).toBe('ok');
  });

  it('refuses an outer row or a box outside the rows whose style follows a task\'s own state', () => {
    const withByState = (id: string): string => {
      const o = JSON.parse(TEXT) as { nodes: Record<string, unknown>[] };
      const n = o.nodes.find((m) => m['id'] === id)!;
      const cls = (n['attributes'] as Record<string, string>)['class']!;
      delete (n['attributes'] as Record<string, string>)['class'];
      n['classByState'] = byBoth(DONE, `${cls} dim`, cls);
      return JSON.stringify(o);
    };
    expect(() => parseMarklessStyleInput(withByState('h4'))).toThrow(`follows ${DONE}, a state of each row of ${tasks.id}, outside those rows`);
    expect(() => parseMarklessStyleInput(withByState('h9'))).toThrow(`follows ${DONE}, a state of each row of ${tasks.id}, outside those rows`);
  });

  it('keeps a task whose style follows its project\'s own state', () => {
    const o = JSON.parse(TEXT) as { nodes: Record<string, unknown>[]; css: string };
    const label = o.nodes.find((m) => m['id'] === 'h7')!;
    delete (label['attributes'] as Record<string, string>)['class'];
    label['classByState'] = byBoth(OPEN, 'label strong', 'label');
    o.css += '.label.strong { font-weight: 700; }\n';
    expect(() => marklessStyleExport(JSON.stringify(o), PATH, undefined, 'system', undefined, true)).not.toThrow();
  });

  it('refuses a task hanging from a box of its project\'s row other than its list\'s parent', () => {
    const o = JSON.parse(TEXT) as { nodes: Record<string, unknown>[] };
    o.nodes.find((m) => m['id'] === 'h6')!['parent'] = 'h3';
    expect(() => parseMarklessStyleInput(JSON.stringify(o))).toThrow('its parent h3 is in a row of repeat:0, and it is not');
  });

  it('refuses a style that depends on a task\'s position among its project\'s tasks', () => {
    const o = JSON.parse(TEXT) as { css: string };
    o.css += '.task:first-child { padding-top: 12px; }\n';
    expect(() => marklessStyleExport(JSON.stringify(o), PATH, undefined, 'system', undefined, true)).toThrow("a style that depends on a row's position");
  });

  for (const count of [0, 1, 3]) {
    it(`lays ${count} project(s) and their tasks out on the device where Chrome does, within 1 device px (Android)`, async () => {
      const x = exported.targets.android!;
      const rows = PROJECTS.slice(0, count);
      const device = deviceBoxes('android', rows);
      const written = writtenOut(rows);
      const browser: Browser = await launchChrome(x.dpr);
      try {
        const capture = await captureMarklessAssignment(browser, written, x, {}, 'light', { mode: 'system', files: new Map(), prepare: systemFontReference('android', exported.systemFonts ?? []) });
        const elements = written.nodes.filter((n) => n.kind === 'element').map((n) => n.id);
        const off: string[] = [];
        const seen: string[] = [];
        for (const c of capture.nodes) {
          if (c.kind !== 'element' || !c.hasBox || !elements.includes(c.id)) continue;
          seen.push(c.id);
          const own = device.names.get(c.id) ?? c.id;
          if (!device.ids.includes(own)) {
            off.push(`${c.id}: Chrome has a box, the device none`);
            continue;
          }
          const d = device.abs(own);
          const chrome = [c.x, c.y, c.width, c.height].map((v) => v * x.dpr);
          const delta = Math.max(...chrome.map((v, i) => Math.abs(v - d[i]!)));
          if (delta > GATE_DEVICE_PX) off.push(`${c.id}: Chrome ${JSON.stringify(chrome.map((v) => Math.round(v * 100) / 100))}, device ${JSON.stringify(d)}`);
        }
        expect(off).toEqual([]);
        expect(seen.length).toBe(elements.length);
      } finally {
        await browser.close();
      }
    });
  }
});
