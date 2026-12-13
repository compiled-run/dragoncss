// SELD-R1b (notes/T047-runtime-spec.md RT-9 and amendment T063J): the hit-test lane on the host. Every layout case gets a grid of
// points derived from its hit table (each box, line and text rect's edges, both sides of each edge's hit boundary and the
// centre), Chrome's document.elementFromPoint at each point is captured into packages/parity/expected-hit/, and the TypeScript
// hit test (packages/layout/src/rt-hit.ts) over the engine's boxes must name the same element at every point. Points are in
// LU (1/64 px), so every coordinate Chrome is given is exact.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Browser } from 'playwright';
import { hitFacts, insetClipsEverything, NO_HIT_FACT_FAULTS, programInput, shapeClipsEverything } from 'dragon';
import type { HitFactFaults } from 'dragon';
import type { ControlBox, LayoutBox } from '../../layout/src/input.ts';
import type { HitFaults, HitTable, HitTableFaults } from '../../layout/src/rt-hit.ts';
import { activationTarget, hitAt, hitGrid as rtHitGrid, hitFactsRefusal, hitRefusal as inputHitRefusal, hitRuns, hitTableOf, hitTest, hitTransformRefusal, NO_HIT_FAULTS, NO_HIT_TABLE_FAULTS, prepareHit } from '../../layout/src/rt-hit.ts';
import { CHROME_VERSION, injectHarness, launchArgsOf, openPage } from './chrome.ts';
import { type MemoStats, memoizedJson } from './chrome-memo.ts';
import type { NativeCase } from './native-host.ts';
import { nativeCases, referenceMeasurer } from './native-host.ts';
import { repoPath } from './paths.ts';
import { shapedCaseIds } from './text-latin-run.ts';
import { bitsHex } from './band-vectors.ts';
import type { TransformLength } from '../../layout/src/index.ts';

export const HIT_CAPTURE_VERSION = 'dragon.hit-capture/2';
const LU = 64;

export const expectedHitDir = (): string => repoPath('packages/parity/expected-hit');
export const expectedHitPath = (caseId: string): string => `${expectedHitDir()}/${caseId.replace(/#/g, '~')}.hit.json`;

/**
 * The hit captures at a device DPR beside the DPR-1 ones: Chrome launched at that forced device scale factor (launchChrome(dpr), as
 * every DPR capture is), so it lays out and snaps text rects in device px, against the TS hit test at that DPR (expectedHitRuns, the
 * device-hit lane's and the device-traces reference's model). interaction-combo's step point (2, 30) is on c's bottom edge, which at
 * 2.625 is 78.75 device px, inside c's text rect snapped to device px (53 to 79): Chrome names c there, not DPR 1's d. The radius
 * cases check that px radii (CSS px in the hit facts) scale to device px, on the border box and on a rounded clip's padding edge. The
 * transform cases check that a scaled box's paint offset rounds to whole device px, which at 2.625 is almost every box.
 * The HIT-INL2c cases pin the notes button's scaled edge (F13b), which Chrome hits differently at DPR 1 and above.
 * The SELD-R2b object-fit cases pin a replaced box's border-box hit at the device DPRs, wherever its image is fitted; the check-in
 * rows run at 2 and 3 only, as at 2.625 their centred grid item's text top is within a device px of Chrome's (the DPR lane's gate).
 */
export const HIT_DPR_CAPTURES: readonly { readonly dpr: number; readonly ids: readonly string[] }[] = [
  { dpr: 2, ids: ['hit-visibility', 'hit-visibility-rtl', 'hit-atomic-inline-context', 'hit-atomic-inline-context-rtl', 'hit-atomic-inline-context-nest', 'hit-atomic-inline-context-nest-rtl', 'hit-atomic-inline-notes', 'hit-atomic-inline-notes-rtl', 'controls-textarea', 'grid-controls-fields', 'hit-object-fit-rows', 'hit-object-fit-rows-rtl', 'replaced-fit', 'replaced-fit-rtl', 'hit-z-index-positive', 'hit-z-index-positive-rtl'] },
  { dpr: 2.625, ids: ['hit-visibility', 'hit-visibility-rtl', 'interaction-combo', 'interaction-combo-rtl', 'radius-basic', 'radius-clip', 'transform-hit-scale', 'transform-hit-subpixel', 'transform-hit-snap', 'opacity-group-transform', 'hit-atomic-inline-context', 'hit-atomic-inline-context-rtl', 'hit-atomic-inline-context-nest', 'hit-atomic-inline-context-nest-rtl', 'hit-atomic-inline-notes', 'hit-atomic-inline-notes-rtl', 'controls-textarea', 'grid-controls-fields', 'replaced-fit', 'replaced-fit-rtl', 'hit-z-index-positive', 'hit-z-index-positive-rtl'] },
  { dpr: 3, ids: ['hit-visibility', 'hit-visibility-rtl', 'hit-atomic-inline-context', 'hit-atomic-inline-context-rtl', 'hit-atomic-inline-context-nest', 'hit-atomic-inline-context-nest-rtl', 'hit-atomic-inline-notes', 'hit-atomic-inline-notes-rtl', 'controls-textarea', 'grid-controls-fields', 'hit-object-fit-rows', 'hit-object-fit-rows-rtl', 'replaced-fit', 'replaced-fit-rtl', 'hit-z-index-positive', 'hit-z-index-positive-rtl'] },
];
export const expectedHitDprDir = (dpr: number): string => `${expectedHitDir()}/dpr-${dpr}`;
export const expectedHitDprPath = (caseId: string, dpr: number): string => `${expectedHitDprDir(dpr)}/${caseId.replace(/#/g, '~')}.hit.json`;

/** A program's hit table at a DPR (rt-hit.ts hitTableOf, the function the device runs translated). */
export function programHitTable(program: NativeCase['programs']['uikit'], facts: NonNullable<ReturnType<typeof hitFacts>>, viewport: { readonly width: number; readonly height: number }, dpr: number, faults: HitTableFaults = NO_HIT_TABLE_FAULTS): HitTable {
  return hitTableOf(programInput(program, viewport, dpr), referenceMeasurer(), facts, faults);
}

/** A case's hit table at DPR 1 (the Chrome captures' ratio), from its uikit program and its compile's hit facts. */
export function caseHitTable(n: NativeCase, faults: HitTableFaults = NO_HIT_TABLE_FAULTS, dpr = 1, factFaults: HitFactFaults = NO_HIT_FACT_FAULTS): HitTable {
  const facts = factFaults === NO_HIT_FACT_FAULTS ? n.hitFacts() : hitFacts(n.compile(), n.case.assignment, null, factFaults);
  if (facts === null) throw new Error(`${n.case.id}: no hit facts`);
  return programHitTable(n.programs.uikit, facts, n.case.environment.viewport, dpr, faults);
}

/** The derived grid of a DPR-1 table in LU (rt-hit.ts hitGrid), as [x, y] pairs. */
export function hitGrid(t: HitTable, viewport: { readonly width: number; readonly height: number }): [number, number][] {
  return hitGridAt(t, viewport, 1);
}

/** The derived grid of a table laid out at a DPR, in that DPR's device LU (1/64 device px), as [x, y] pairs. */
export function hitGridAt(t: HitTable, viewport: { readonly width: number; readonly height: number }, dpr: number): [number, number][] {
  return rtHitGrid(t, viewport.width * dpr * LU, viewport.height * dpr * LU).map((p): [number, number] => [p.x, p.y]);
}

/**
 * A case's capture: the grid is not stored, since the hit table derives it; gridSha256 pins the grid it was taken on, and runs
 * holds Chrome's answer at each grid point in grid order, run-length encoded as [id index, count].
 */
export type HitCapture = { readonly case: string; readonly chrome: string; readonly version: string; readonly dpr?: number; readonly viewport: { readonly width: number; readonly height: number }; readonly direction: 'ltr' | 'rtl'; readonly points: number; readonly gridSha256: string; readonly ids: readonly string[]; readonly runs: readonly (readonly [number, number])[] };

export const gridSha256 = (grid: readonly (readonly [number, number])[]): string => createHash('sha256').update(grid.map(([x, y]) => `${x},${y}`).join(';')).digest('hex');

/** Chrome's elementFromPoint at every grid point of a case, on its authored rendering; each id is the element's data-dragon-id. */
export async function captureHits(browser: Browser, n: NativeCase): Promise<HitCapture> {
  return captureHitsAt(browser, n, 1);
}

/**
 * captureHits at a device DPR, on a browser launchChrome(dpr) started: the grid of the case's table at that DPR, in device LU, each
 * point given to Chrome in CSS px; a DPR capture names its DPR, a DPR-1 capture keeps the format it has always had.
 */
export async function captureHitsAt(browser: Browser, n: NativeCase, dpr: number): Promise<HitCapture> {
  if (!Number.isFinite(dpr) || dpr <= 0) throw new Error(`${n.case.id}: the hit capture's DPR ${dpr} is not a positive number`);
  const grid = hitGridAt(caseHitTable(n, NO_HIT_TABLE_FAULTS, dpr), n.case.environment.viewport, dpr);
  const hits = await elementsAtMemo(browser, n, grid, dpr);
  const ids = [...new Set(hits)].sort();
  const runs: [number, number][] = [];
  for (const h of hits) {
    const k = ids.indexOf(h);
    const last = runs[runs.length - 1];
    if (last !== undefined && last[0] === k) last[1]++;
    else runs.push([k, 1]);
  }
  return { case: n.case.id, chrome: CHROME_VERSION, version: HIT_CAPTURE_VERSION, ...(dpr === 1 ? {} : { dpr }), viewport: n.case.environment.viewport, direction: n.case.environment.direction, points: grid.length, gridSha256: gridSha256(grid), ids, runs };
}

/** The data-dragon-id Chrome hits at each grid point (1/64 device px at dpr) of a case's authored page, '#none' where none. */
async function elementsAt(browser: Browser, n: NativeCase, grid: readonly (readonly [number, number])[], dpr: number): Promise<string[]> {
  const page = await openPage(browser, n.case.authoredHtml, { ...n.case.environment, devicePixelRatio: dpr });
  try {
    return await page.evaluate(([pts, unit]) => pts.map(([x, y]) => {
      // The hit table has one box per <svg>, so a hit on a shape inside it names the outermost <svg>.
      let e: Element | null = document.elementFromPoint(x / unit, y / unit);
      while (e instanceof SVGElement && e.ownerSVGElement !== null) e = e.ownerSVGElement;
      const el = e === null ? null : e.closest('[data-dragon-id]');
      return el === null ? '#none' : (el.getAttribute('data-dragon-id') as string);
    }), [grid, dpr * 64] as const);
  } finally {
    await page.context().close();
  }
}

// The code that decides the hits beside the page and the grid: this module (elementsAt) and the page setup.
const HIT_CODE = ['packages/parity/src/hit-capture.ts', 'packages/parity/src/chrome.ts'];
/** Remembered and fresh hit captures of this process (chrome-memo.ts). */
export const HIT_MEMO: MemoStats = { hits: 0, misses: 0 };

/** elementsAt, remembered by its page and grid (chrome-memo.ts); a browser launchChrome did not start has flags the key cannot see. */
function elementsAtMemo(browser: Browser, n: NativeCase, grid: readonly (readonly [number, number])[], dpr: number): Promise<string[]> {
  const args = launchArgsOf(browser);
  if (args === null) return elementsAt(browser, n, grid, dpr);
  const env = dpr === 1 ? n.case.environment : { ...n.case.environment, devicePixelRatio: dpr };
  return memoizedJson('hit', { html: injectHarness(n.case.authoredHtml, env), env, args, grid: gridSha256(grid) }, HIT_CODE, HIT_MEMO, () => elementsAt(browser, n, grid, dpr));
}

export const hitCaptureJson = (c: HitCapture): string => `${JSON.stringify({ ...c, runs: undefined }, null, 2).replace(/\n}$/, ',')}\n  "runs": ${JSON.stringify(c.runs)}\n}\n`;

/** The committed capture of a case; a missing or malformed file throws, naming what is wrong. */
export function committedHits(caseId: string): HitCapture {
  return committedHitsAt(caseId, 1);
}

/** The committed capture of a case at a DPR (HIT_DPR_CAPTURES); one that names another DPR is malformed. */
export function committedHitsAt(caseId: string, dpr: number): HitCapture {
  const path = dpr === 1 ? expectedHitPath(caseId) : expectedHitDprPath(caseId, dpr);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    throw new Error(`${caseId}: no readable hit capture at ${path} (${e instanceof Error ? e.message : String(e)}); run pnpm run parity:hit-capture`);
  }
  const c = raw as Partial<HitCapture>;
  const ok = c.case === caseId && (dpr === 1 ? c.dpr === undefined : c.dpr === dpr) && c.chrome === CHROME_VERSION && c.version === HIT_CAPTURE_VERSION && Number.isInteger(c.points) && typeof c.gridSha256 === 'string' && Array.isArray(c.ids) && c.ids.every((x) => typeof x === 'string') && Array.isArray(c.runs)
    && c.runs.every((r) => Array.isArray(r) && r.length === 2 && Number.isInteger(r[0]) && Number.isInteger(r[1]) && (r[0] as number) >= 0 && (r[0] as number) < (c.ids as string[]).length && (r[1] as number) > 0)
    && c.runs.reduce((n, r) => n + (r[1] as number), 0) === c.points;
  if (!ok) throw new Error(`${caseId}: the hit capture at ${path} is malformed or from another Chrome or capture version`);
  return c as HitCapture;
}

/** Chrome's answer at each point of a capture, in grid order. */
export function capturedIds(c: HitCapture): string[] {
  return c.runs.flatMap(([k, count]) => Array.from({ length: count }, () => c.ids[k] as string));
}

export type HitMismatch = { readonly case: string; readonly x: number; readonly y: number; readonly chrome: string; readonly dragon: string };

/** The TS hit test against a capture at every captured point; the grid must be the one the table derives now. */
export function compareHits(n: NativeCase, c: HitCapture, faults: HitFaults = NO_HIT_FAULTS, tableFaults: HitTableFaults = NO_HIT_TABLE_FAULTS, factFaults: HitFactFaults = NO_HIT_FACT_FAULTS): { readonly points: number; readonly mismatches: readonly HitMismatch[]; readonly stale: boolean } {
  return compareHitsAt(n, c, 1, faults, tableFaults, factFaults);
}

/**
 * The device LU Chrome hit tests for elementFromPoint at the CSS px coordinate v / (dpr * 64) the capture gives it: the coordinate
 * and the zoom in float32, their product truncated to LU (measured against every point of the DPR 2.625 captures). The identity at
 * DPR 1 and 2; at 2.625 up to 1 LU below v, which decides points the grid puts on a rounded corner's arc.
 */
export function chromeHitPoint(v: number, dpr: number): number {
  return Math.floor(Math.fround(Math.fround(v / (dpr * LU)) * Math.fround(dpr)) * LU);
}

/** compareHits at the capture's DPR: the TS hit test of the case laid out at that DPR, at every grid point in device LU. */
export function compareHitsAt(n: NativeCase, c: HitCapture, dpr: number, faults: HitFaults = NO_HIT_FAULTS, tableFaults: HitTableFaults = NO_HIT_TABLE_FAULTS, factFaults: HitFactFaults = NO_HIT_FACT_FAULTS): { readonly points: number; readonly mismatches: readonly HitMismatch[]; readonly stale: boolean } {
  if ((c.dpr ?? 1) !== dpr) throw new Error(`${n.case.id}: a capture at DPR ${c.dpr ?? 1} compared at DPR ${dpr}`);
  const t = caseHitTable(n, tableFaults, dpr, factFaults);
  const grid = hitGridAt(caseHitTable(n, NO_HIT_TABLE_FAULTS, dpr), n.case.environment.viewport, dpr);
  const stale = grid.length !== c.points || gridSha256(grid) !== c.gridSha256;
  const mismatches: HitMismatch[] = [];
  if (stale) return { points: c.points, mismatches, stale };
  const chrome = capturedIds(c);
  const prepared = prepareHit(t.nodes, faults);
  grid.forEach(([x, y], i) => {
    // Chrome's elementFromPoint names a ::before or ::after box's originating element (GEN), which is also the node a tap there targets.
    const dragon = (t.ids[hitAt(prepared, chromeHitPoint(x, dpr), chromeHitPoint(y, dpr))] as string).replace(/::(before|after)$/, '');
    if (dragon !== chrome[i]) mismatches.push({ case: n.case.id, x, y, chrome: chrome[i] as string, dragon });
  });
  return { points: c.points, mismatches, stale };
}

/** Tap dispatch on the host: the element a tap at (x, y) in LU activates, or null when no ancestor has a handler. */
export function tapTarget(t: HitTable, x: number, y: number, faults: HitFaults = NO_HIT_FAULTS): string | null {
  const hit = hitTest(t.nodes, x, y, faults);
  const a = activationTarget(t.nodes, t.activation, hit);
  return a < 0 ? null : (t.ids[a] as string);
}

/**
 * Why the hit lane leaves a layout case out, or null when it covers it. The hit test models box geometry, overflow clips, positioned
 * layers, pointer-events, scale and translate transforms and stacking contexts in the z-index 0 and positive layers (T064 R13); a case whose program
 * writes a rotated transform is refused by name until SELD-R2b (T146) models it; so is a case with a stacking context below the root
 * that rt-hit.ts does not order (a negative z-index, a context its hit facts do not name, PNT1), a case with an <svg> whose hit needs its shapes until SVG-a2 models them, and one whose program
 * rounds a corner until the hit test models rounded borders (Blink clips a hit to the rounded border box), so none is ever silently
 * mis-hit; one holding an inline box or a <br> (INL1a) or a form control (FORM-a) is refused as rt-hit.ts hitRefusal names it, since
 * the hit table does not model them yet; so is a case with a box its empty clip rect hides, or with a clip-path (MASK-CLIP), and one
 * with an outside text ::marker (GEN-c), through whose box Chrome hits its list item.
 */
export function hitRefusal(n: NativeCase): string | null {
  // TXT1a-2 phase R: a shaped case is a device case, but the hit lane keeps to the plain ones until its real-face hit points are proven.
  if (shapedCaseIds().has(n.case.id)) return 'shaped text (text-latin-run.ts isShapedInput): the hit lane runs the plain cases until TXT1a-2 proves real-face hit points';
  const nodes = n.programs.uikit.nodes;
  const moved = nodes.filter((x) => x.writes.some((w) => w.kind === 'transform' && hitTransformRefusal(x.id, w.ops) !== null)).map((x) => x.id);
  if (moved.length > 0) return `transform on ${moved.join(', ')}: hit testing through a rotated transform is SELD-R2b (T146)`;
  const facts = n.hitFacts();
  // MASK-CLIP: Chrome's elementFromPoint passes over a box an empty clip rect or clip-path hides, and over its descendants; the hit
  // facts give each of them pointer-events none (internal.ts hitFacts), so the table passes over them too (MASK-CLIP-path-hidden).
  // MASK-CLIP: Chrome's elementFromPoint passes over the part of a box and its descendants that its clip-path clips away, which the
  // hit test does not model yet.
  // A shape empty at every size hides its box and subtree, which the hit facts leave out (MASK-CLIP-path-hidden).
  const clipped = nodes.filter((x) => x.writes.some((w) => (w.kind === 'clip-path-inset' && !insetClipsEverything(w.edges)) || (w.kind === 'clip-path-shape' && !shapeClipsEverything(w.shape)))).map((x) => x.id);
  if (clipped.length > 0) return `clip-path on ${clipped.join(', ')}: hit testing past what a clip-path clips away is not modelled yet (MASK-CLIP)`;
  // rt-hit.ts orders the z-index 0 and positive contexts its hit facts name (an applied z-index among them); negative layers, other
  // contexts and normal-flow layers stay refused.
  type Stack = { readonly createsContext?: boolean; readonly layer?: string; readonly z?: number | null };
  const ordered = (id: string, f: Stack): boolean => (f.layer === 'positioned' || f.layer === 'positive') && (facts?.get(id)?.context === true || (f.z !== undefined && f.z !== null));
  const contexts = nodes.filter((x) => x.parent !== null && ((f) => f !== undefined && ((f.createsContext === true && !ordered(x.id, f)) || f.layer === 'normal-flow'))(x.facts['stacking'] as Stack | undefined)).map((x) => x.id);
  if (contexts.length > 0) return `stacking context on ${contexts.join(', ')}: hit testing through negative z-index layers and stacking contexts in the normal flow is not modelled yet (rt-hit.ts orders z-index 0 and positive contexts and positioned boxes)`;
  // The table hits an <svg> as its border box; one whose hit needs its shapes (interaction.ts svgHitFact) waits for SVG-a2.
  const svgs = n.svgs();
  if (svgs.length > 0) return `<svg> ${svgs.join(', ')}: hit testing an svg's shapes comes with SVG-a2`;
  const input = programInput(n.programs.uikit, n.case.environment.viewport, 1);
  // GEN-c: Chrome hits a list item through its outside text ::marker box (beside the item's border box), which the hit test does not
  // model yet; Chrome hits no outside symbol marker at any captured point (list-markers-pseudo's disc and square items).
  const marked = textMarkerItems(input.root);
  if (marked.length > 0) return `outside text marker on ${marked.join(', ')}: Chrome hits a list item through its outside ::marker box, which rt-hit.ts does not model yet (GEN-c)`;
  // INL1a and FORM-a: hitTableOf refuses an inline box, a <br> or a form control by name (rt-hit.ts), so such a case is left out with that reason.
  // INL2c: hitTableOf also refuses an atomic inline its hit facts make a stacking context (rt-hit.ts hitFactsRefusal).
  return inputHitRefusal(input) ?? (facts === null ? null : hitFactsRefusal(input, facts));
}

/** The ids of the boxes under root, in tree order, that carry an outside text marker. */
function textMarkerItems(root: LayoutBox | ControlBox): string[] {
  const own = root.kind === 'box' && root.marker?.kind === 'text' ? [root.id] : [];
  return [...own, ...root.children.flatMap((c) => (c.kind === 'box' || c.kind === 'control' ? textMarkerItems(c) : []))];
}

/** Every layout case the hit lane covers: all of them but the refused ones (hitRefusal). */
export const hitCases = (): readonly NativeCase[] => nativeCases().filter((n) => hitRefusal(n) === null);

/** The layout cases the hit lane refuses, with the reason, in case order. */
export const hitRefusedCases = (): readonly { readonly id: string; readonly reason: string }[] =>
  nativeCases().flatMap((n) => {
    const reason = hitRefusal(n);
    return reason === null ? [] : [{ id: n.case.id, reason }];
  });

/** The hit facts of every layout case, which the P1 hit suite pairs with the layout vectors (parity:hit-capture -- --vectors). */
export const HIT_FACTS_PATH = 'packages/layout/rt-vectors/hit/facts.json';

/** A transform length as the translate harness reads one: [kind, px bits, percent bits]. */
const lengthBits = (l: TransformLength): [string, string, string] => [l.kind, bitsHex(l.px), bitsHex(l.percent)];

/**
 * The text of HIT_FACTS_PATH for these cases: each case's facts as [id, pointerEvents, inherited, activation, radii], radii the
 * eight [percent, value] border-radius components or empty, followed for a stacking context or a transformed box by [context,
 * transform, origin] and, when something else makes the context or the z-index is an integer, its name (or ''), then that z-index, sorted by id, and the refused cases with their reasons, which the P1 hit suite skips by name.
 */
export function hitFactsJson(cases: readonly NativeCase[], refused: readonly { readonly id: string; readonly reason: string }[] = hitRefusedCases()): string {
  const rows = cases.map((n) => {
    const facts = n.hitFacts();
    if (facts === null) throw new Error(`${n.case.id}: no hit facts`);
    const v = [...facts].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([id, f]) => {
      const flat = [id, f.pointerEvents, f.inherited, f.activation, f.radii.map((l) => [l.percent, l.value])];
      if (!f.context && f.transform.length === 0 && f.z === null) return flat;
      const painted = [...flat, f.context, f.transform.map((o) => [o.fn, lengthBits(o.x), lengthBits(o.y), bitsHex(o.angle), bitsHex(o.sx), bitsHex(o.sy)]), [lengthBits(f.origin.x), lengthBits(f.origin.y)]];
      if (f.z !== null) return [...painted, f.otherContext, f.z];
      return f.otherContext === '' ? painted : [...painted, f.otherContext];
    });
    return `    ${JSON.stringify(n.case.id)}: ${JSON.stringify(v)}`;
  });
  const no = refused.map((r) => `    ${JSON.stringify(r.id)}: ${JSON.stringify(r.reason)}`);
  return `{\n  "cases": {\n${rows.join(',\n')}\n  },\n  "refused": {${no.length === 0 ? '' : `\n${no.join(',\n')}\n  `}}\n}\n`;
}

export type HitCaptureArgs = { readonly mode: 'capture' } | { readonly mode: 'vectors' } | { readonly mode: 'identity-base'; readonly rev: string };

/** parity:hit-capture's arguments: nothing (the Chrome captures), --vectors, or --identity-base <rev>; anything else is refused. */
export function parseHitCaptureArgs(argv: readonly string[]): HitCaptureArgs {
  let out: HitCaptureArgs = { mode: 'capture' };
  const usage = 'usage: parity:hit-capture [-- --vectors | --identity-base <rev>]';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') continue;
    if (a !== '--vectors' && a !== '--identity-base') throw new Error(`unknown argument ${JSON.stringify(a)}; ${usage}`);
    if (out.mode !== 'capture') throw new Error(`give one of --vectors and --identity-base, once; ${usage}`);
    if (a === '--vectors') {
      out = { mode: 'vectors' };
      continue;
    }
    const rev = argv[i + 1];
    if (rev === undefined || rev.startsWith('--')) throw new Error('--identity-base needs a revision');
    out = { mode: 'identity-base', rev };
    i++;
  }
  return out;
}

// ---------------------------------------------------------------- the pointer-events identity (PM capture ruling, T063J)

/** The committed outputs that pointer-events may change only by its own key: the Chrome captures and the emitted CSS. */
export const IDENTITY_ROOTS: readonly string[] = ['packages/parity/expected', 'packages/parity/expected-dpr', 'packages/parity/expected-fonts', 'packages/parity/emitted'];
export const IDENTITY_MANIFEST = 'packages/parity/expected-hit/identity-base.json';
/**
 * Files that are new since the identity base: SELD-R1b's fixtures (hit-*, reject-pointer-events-*), SELD-R2a's (interaction-*,
 * reject-interaction-*), the fixtures of PNT2's transforms group (transform-*, reject-transform-*), CTX-PROOF's (ctx-proof-*),
 * PNT1's radius group (radius-*, reject-radius-*), PNT1's effects group (opacity-*, stacking-*, their rejects included), PNT1's
 * shadow group (shadow-*, calib-shadow-*, reject-shadow-*), PNT1's outline group (outline-*, reject-outline-*) and T150a's visibility
 * group (visibility-*), which landed after it.
 */
export const IDENTITY_NEW = /(^|\/)(hit-|reject-pointer-events-|interaction-|reject-interaction-|transform-|reject-transform-|ctx-proof-|radius-|reject-radius-|opacity-|stacking-|shadow-|calib-shadow-|reject-shadow-|outline-|reject-outline-|visibility-|user-select-|resize-|touch-action-|appearance-|ui-colors-|user-modify-|speak-|fragmentation-|container-inline-size|reject-container-type-inline|cq-|reject-cq-)[^/]*$/;
/** Base files a later ruling moves beyond the pointer-events key: each must hash (key removed) to its post-ruling sha256 instead. */
export const IDENTITY_RULED: Readonly<Record<string, { readonly sha256: string; readonly ruling: string }>> = {
  'packages/parity/emitted/media-range.css': { sha256: '3836abedb74609093db7d06cafb085aa04376d6ada3b20ed142eecf654b79226', ruling: 'MQ-R0 (PM 2026-10-04): the fractional-width @media bands are emitted' },
  'packages/parity/emitted/media-range-rtl.css': { sha256: '281d321b2c05e0d1a2b7d810eafdb11b3f5e3c76baba447b983f23716ae4bd1f', ruling: 'MQ-R0 (PM 2026-10-04): the fractional-width @media bands are emitted' },
  'packages/parity/emitted/background-shorthand-colors.css': { sha256: 'e90b930ed6d4e52dd6ce50dc627d86c0a6f59ff34020814daf20ee2e11bc0fc9', ruling: 'BG2 (#235): the background shorthand emits its layer longhands as written' },
  'packages/parity/emitted/block-elements-defaults.css': { sha256: '696839213b1a2705dff1aaf7f65d509b59ef72e08e485b506eeb41b1009612ad', ruling: 'TDEC-a (#281): a colour from the UA origin is emitted as color: revert' },
  'packages/parity/emitted/block-elements-defaults-rtl.css': { sha256: '390d7e3e153523d64636f997abaf84a730daf2b712d90a28797d00cd749ba425', ruling: 'TDEC-a (#281): a colour from the UA origin is emitted as color: revert' },
  'packages/parity/emitted/block-elements-font-size.css': { sha256: '39ae170da38fbb239e73f3e65a8c86b125447385c9eafe1fcd8172100c5bb011', ruling: 'TDEC-a (#281): a colour from the UA origin is emitted as color: revert' },
};

/**
 * The longhands added since the identity base, beside pointer-events: PNT1's four corner radii, box-shadow and the four outline
 * longhands, which every capture and emitted rule gained after the base was written, so the base files must differ from it by
 * exactly these keys and pointer-events.
 */
const KEYS_SINCE_BASE = ['pointer-events', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius', 'box-shadow', 'outline-color', 'outline-style', 'outline-width', 'outline-offset', 'font-weight', 'font-style'];
const JSON_KEYS = new RegExp(`,\\n[ ]*"(${KEYS_SINCE_BASE.join('|')})": "[^"]*"`, 'g');
const CSS_KEYS = new RegExp(`^[ ]*(${KEYS_SINCE_BASE.join('|')}): [^;\\n]*;\\n`, 'gm');
/**
 * PNT1's opacity and z-index, also added after the base, only at their neutral values (opacity 1, z-index auto), as GEN-b's below:
 * any other value stays in the text, so a base file that gained one no longer hashes to the base.
 */
const JSON_EFFECTS = /,\n[ ]*"(?:opacity": "1|z-index": "auto)"/g;
const CSS_EFFECTS = /^[ ]*(?:opacity: 1|z-index: auto);\n/gm;
/** T150a's visibility, also added after the base, at its initial value only: a base file whose element is not visible would still differ. */
const JSON_VISIBILITY = /,\n[ ]*"visibility": "visible"/g;
const CSS_VISIBILITY = /^[ ]*visibility: visible;\n/gm;
/** T154's user-select, also added after the base, at its initial auto or the none Chrome's UA sheet gives buttons: it changes no pixel or box. */
const JSON_USER_SELECT = /,\n[ ]*"user-select": "(?:auto|none)"/g;
const CSS_USER_SELECT = /^[ ]*user-select: (?:auto|none);\n/gm;
/** resize, also added after the base, at its initial none only: any other value stays in the text. */
const JSON_RESIZE = /,\n[ ]*"resize": "none"/g;
const CSS_RESIZE = /^[ ]*resize: none;\n/gm;
/**
 * The text longhands added after the base (TXT-W1's font-synthesis, TDEC-a's text-decoration, vertical-align, float, clear, the TXT2
 * spacing, wrap, indent and line-clamp longhands), each at its initial value only; text-decoration-color at any value, as it computes to color.
 */
const TEXT_SINCE_BASE: readonly (readonly [string, string])[] = [
  ['font-synthesis-weight', 'auto'], ['font-synthesis-style', 'auto'], ['font-synthesis-small-caps', 'auto'],
  ['text-decoration-line', 'none'], ['text-decoration-style', 'solid'], ['text-decoration-color', '[^"\\n;]*'], ['text-decoration-thickness', 'auto'],
  ['text-underline-offset', 'auto'], ['text-underline-position', 'auto'], ['text-decoration-skip-ink', 'auto'],
  ['vertical-align', 'baseline'], ['float', 'none'], ['clear', 'none'], ['letter-spacing', 'normal'], ['word-spacing', '0px'],
  ['text-overflow', 'clip'], ['text-transform', 'none'], ['text-indent', '0px'], ['overflow-wrap', 'normal'], ['word-break', 'normal'],
  ['-webkit-box-orient', 'horizontal'], ['-webkit-line-clamp', 'none'],
  ['font-variant-ligatures', 'normal'], ['font-variant-caps', 'normal'], ['font-variant-alternates', 'normal'], ['font-variant-numeric', 'normal'],
  ['font-variant-east-asian', 'normal'], ['font-variant-position', 'normal'], ['font-variant-emoji', 'normal'], ['font-kerning', 'auto'],
  ['font-optical-sizing', 'auto'], ['font-language-override', 'normal'], ['font-stretch', '100%'], ['font-feature-settings', 'normal'],
  ['font-variation-settings', 'normal'], ['-webkit-text-stroke-width', '0px'],
  // Batch 3: TXT2-lb's line-break, text-wrap-style, TXT2-tal's text-align-last, hyphens and tab-size.
  ['line-break', 'auto'], ['text-wrap-style', 'auto'], ['text-align-last', 'auto'], ['hyphens', 'manual'], ['tab-size', '8'],
  // TXT-FSA's font-size-adjust (never written to the web output, so only the captures gain it).
  ['font-size-adjust', 'none'],
];
/** The paint, transform, mask and border-image longhands added after the base, at their initial values (filter none, mask-image none and the like). */
const PAINT_SINCE_BASE: readonly (readonly [string, string])[] = [
  ['text-shadow', 'none'], ['filter', 'none'], ['backface-visibility', 'visible'], ['transform-style', 'flat'], ['transform-box', 'view-box'],
  ['clip', 'auto'], ['clip-path', 'none'], ['mask-image', 'none'], ['-webkit-mask-position-x', '0%'], ['-webkit-mask-position-y', '0%'],
  ['mask-size', 'auto'], ['mask-repeat', 'repeat'], ['mask-origin', 'border-box'], ['mask-clip', 'border-box'], ['mask-composite', 'add'],
  ['mask-mode', 'match-source'], ['border-image-source', 'none'], ['border-image-slice', '100%'], ['border-image-width', '1'],
  ['border-image-outset', '0'], ['border-image-repeat', 'stretch'],
  // Batch 3: #446's translate, rotate and scale, #459's background-blend-mode, #445's scrollbar longhands, #449's isolation,
  // #458's box-decoration-break and #455's color-scheme.
  ['translate', 'none'], ['rotate', 'none'], ['scale', 'none'], ['background-blend-mode', 'normal'], ['scrollbar-width', 'auto'],
  ['scrollbar-gutter', 'auto'], ['isolation', 'auto'], ['box-decoration-break', 'slice'], ['color-scheme', 'normal'],
];
/**
 * The table, counters, zoom, perspective, scrolling and containment longhands added after the base, at their initial values
 * (perspective-origin at 50% 50% in emitted CSS; in a capture JSON_PERSPECTIVE_ORIGIN strips it, since Chrome resolves it to px).
 */
const LAYOUT_SINCE_BASE: readonly (readonly [string, string])[] = [
  ['table-layout', 'auto'], ['border-collapse', 'separate'], ['-webkit-border-horizontal-spacing', '0px'], ['-webkit-border-vertical-spacing', '0px'],
  ['caption-side', 'top'], ['empty-cells', 'show'], ['quotes', 'auto'], ['counter-reset', 'none'], ['counter-set', 'none'],
  ['counter-increment', 'none'], ['zoom', '1'], ['perspective', 'none'], ['perspective-origin', '50% 50%'],
  ['overscroll-behavior-x', 'auto'], ['overscroll-behavior-y', 'auto'], ['overscroll-behavior-inline', 'auto'], ['overscroll-behavior-block', 'auto'],
  ['overflow-anchor', 'auto'], ['scroll-padding-(?:top|right|bottom|left|inline-start|inline-end|block-start|block-end)', 'auto'],
  ['scroll-margin-(?:top|right|bottom|left|inline-start|inline-end|block-start|block-end)', '0px'], ['scroll-snap-type', 'none'],
  ['scroll-snap-align', 'none'], ['scroll-snap-stop', 'normal'], ['contain', 'none'], ['content-visibility', 'visible'],
  ['contain-intrinsic-(?:width|height|inline-size|block-size)', 'none'], ['container-type', 'normal'], ['container-name', 'none'],
];
const JSON_TEXT = new RegExp(`,\\n[ ]*"(?:${[...TEXT_SINCE_BASE, ...PAINT_SINCE_BASE, ...LAYOUT_SINCE_BASE].map(([k, v]) => `${k}": "${v}`).join('|')})"`, 'g');
/** perspective-origin in a capture: Chrome's computed value is the resolved 50% 50% in px, which depends on the box's size. */
const JSON_PERSPECTIVE_ORIGIN = /,\n[ ]*"perspective-origin": "[^"\n]*"/g;
const CSS_TEXT = new RegExp(`^[ ]*(?:${[...TEXT_SINCE_BASE, ...PAINT_SINCE_BASE, ...LAYOUT_SINCE_BASE].map(([k, v]) => `${k}: ${v}`).join('|')});\\n`, 'gm');
/** touch-action, also added after the base, at its initial auto only: any other value stays in the text. */
const JSON_TOUCH_ACTION = /,\n[ ]*"touch-action": "auto"/g;
const CSS_TOUCH_ACTION = /^[ ]*touch-action: auto;\n/gm;
/** FX's backdrop-filter and mix-blend-mode, also added after the base, at their initial values only, in LONGHANDS order. */
const JSON_FX = /,\n[ ]*"backdrop-filter": "none",\n[ ]*"mix-blend-mode": "normal"/g;
const CSS_FX = /^[ ]*backdrop-filter: none;\n[ ]*mix-blend-mode: normal;\n/gm;
/**
 * The text fill and stroke colours, also added after the base, only where they draw what color draws: currentcolor in emitted CSS,
 * and in a capture's computed object the object's own color (Chrome resolves currentcolor). Any other colour stays in the text.
 */
const CSS_TEXT_COLORS = /^[ ]*-webkit-text-(?:fill|stroke)-color: currentcolor;\n/gm;
function withoutTextColors(json: string): string {
  return json.replace(/"computed": \{[^{}]*\}/g, (block) => {
    const color = /"color": "([^"]*)"/.exec(block)?.[1];
    if (color === undefined) return block;
    const own = color.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return block.replace(new RegExp(`,\\n[ ]*"-webkit-text-(?:fill|stroke)-color": "${own}"`, 'g'), '');
  });
}
/** appearance, also added after the base, at its initial none only: any other value stays in the text. */
const JSON_APPEARANCE = /,\n[ ]*"appearance": "none"/g;
const CSS_APPEARANCE = /^[ ]*appearance: none;\n/gm;
/**
 * caret-color and accent-color, also added after the base, at auto only (-webkit-user-modify at read-only, speak at normal): in a capture caret-color's auto is the computed object's
 * color (Chrome resolves it), so a caret-color is removed there only where it equals that color. Any other value stays in the text.
 */
const JSON_ACCENT = /,\n[ ]*"(?:accent-color": "auto|-webkit-user-modify": "read-only|speak": "normal)"/g;
const CSS_UI_COLORS = /^[ ]*(?:caret-color|accent-color): auto;\n/gm;
function withoutCaretColor(json: string): string {
  return json.replace(/"computed": \{[^{}]*\}/g, (block) => {
    const color = /"color": "([^"]*)"/.exec(block)?.[1];
    if (color === undefined) return block;
    return block.replace(new RegExp(`,\\n[ ]*"caret-color": "${color.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`, 'g'), '');
  });
}

/**
 * GEN-b's longhands (content, list-style-type, -position, -image), also added after the identity base, at their neutral values in
 * LONGHANDS order (docs/decisions.md, "Adding engine fields and CSS longhands"). list-style-type is decimal only where Chrome's UA
 * ol rule sets it, in GEN_B_DECIMAL_FIXTURES; any other value stays in the text, so the file no longer hashes to the base.
 */
const GEN_B_DECIMAL_FIXTURES: readonly string[] = ['block-elements-defaults'];
/**
 * SVG-a1's svg family (fill, stroke, stroke-width, SVG-opacity's fill-opacity and stroke-opacity, and SVG-stroke's stroke-linecap,
 * stroke-linejoin, stroke-miterlimit and fill-rule, SVG-dash's stroke-dasharray and stroke-dashoffset, SVG-geometry's cx, cy, r, x
 * and y, SVG-paint-order's paint-order, SVG-rrect's rx and ry, SVG-vector-effect's vector-effect, and SVG-inert's clip-rule,
 * marker-start, marker-mid and marker-end, and SVG-inert-b's stop, flood, lighting, mask-type, text-anchor and baseline longhands, and SVG-d's d), also added after the identity base, at its initial values only, in LONGHANDS order:
 * a base file has no SVG, so any other value stays in the text and the file no longer hashes to the base (svg.test.ts proves the
 * family's own values).
 */
const SVG_JSON = /,\n[ ]*"fill": "rgb\(0, 0, 0\)",\n[ ]*"stroke": "none",\n[ ]*"stroke-width": "1px"(?:,\n[ ]*"fill-opacity": "1",\n[ ]*"stroke-opacity": "1"(?:,\n[ ]*"stroke-linecap": "butt",\n[ ]*"stroke-linejoin": "miter",\n[ ]*"stroke-miterlimit": "4",\n[ ]*"fill-rule": "nonzero"(?:,\n[ ]*"stroke-dasharray": "none",\n[ ]*"stroke-dashoffset": "0px"(?:,\n[ ]*"cx": "0px",\n[ ]*"cy": "0px",\n[ ]*"r": "0px",\n[ ]*"x": "0px",\n[ ]*"y": "0px"(?:,\n[ ]*"paint-order": "normal"(?:,\n[ ]*"rx": "auto",\n[ ]*"ry": "auto"(?:,\n[ ]*"vector-effect": "none"(?:,\n[ ]*"clip-rule": "nonzero",\n[ ]*"marker-start": "none",\n[ ]*"marker-mid": "none",\n[ ]*"marker-end": "none"(?:,\n[ ]*"stop-color": "rgb\(0, 0, 0\)",\n[ ]*"stop-opacity": "1",\n[ ]*"flood-color": "rgb\(0, 0, 0\)",\n[ ]*"flood-opacity": "1",\n[ ]*"lighting-color": "rgb\(255, 255, 255\)",\n[ ]*"mask-type": "luminance",\n[ ]*"text-anchor": "start",\n[ ]*"dominant-baseline": "auto",\n[ ]*"alignment-baseline": "auto"(?:,\n[ ]*"d": "none")?)?)?)?)?)?)?)?)?)?/g;
const SVG_CSS = /^[ ]*fill: rgb\(0, 0, 0\);\n[ ]*stroke: none;\n[ ]*stroke-width: 1px;\n(?:[ ]*fill-opacity: 1;\n[ ]*stroke-opacity: 1;\n(?:[ ]*stroke-linecap: butt;\n[ ]*stroke-linejoin: miter;\n[ ]*stroke-miterlimit: 4;\n[ ]*fill-rule: nonzero;\n(?:[ ]*stroke-dasharray: none;\n[ ]*stroke-dashoffset: 0px;\n(?:[ ]*cx: 0px;\n[ ]*cy: 0px;\n[ ]*r: 0px;\n[ ]*x: 0px;\n[ ]*y: 0px;\n(?:[ ]*paint-order: normal;\n(?:[ ]*rx: auto;\n[ ]*ry: auto;\n(?:[ ]*vector-effect: none;\n(?:[ ]*clip-rule: nonzero;\n[ ]*marker-start: none;\n[ ]*marker-mid: none;\n[ ]*marker-end: none;\n(?:[ ]*stop-color: rgb\(0, 0, 0\);\n[ ]*stop-opacity: 1;\n[ ]*flood-color: rgb\(0, 0, 0\);\n[ ]*flood-opacity: 1;\n[ ]*lighting-color: rgb\(255, 255, 255\);\n[ ]*mask-type: luminance;\n[ ]*text-anchor: start;\n[ ]*dominant-baseline: auto;\n[ ]*alignment-baseline: auto;\n(?:[ ]*d: none;\n)?)?)?)?)?)?)?)?)?)?/gm;
const genBType = (path: string): string => (GEN_B_DECIMAL_FIXTURES.includes((path.split('/').pop() as string).split('.')[0]!.replace(/-rtl$/, '')) ? '(?:disc|decimal)' : 'disc');

/**
 * BG2's eight background layer longhands, also added after the identity base, at their initial values in LONGHANDS order. Any other
 * value stays in the text, so a file whose background moved no longer hashes to the base. The three captures in BG2_BASE_CAPTURES
 * already held these keys at the base, so they keep them.
 */
const BG2_BASE_CAPTURES: readonly string[] = ['background-important', 'background-shorthand-cascade', 'background-shorthand-colors'].map((f) => `packages/parity/expected/darwin-arm64/${f}.web.json`);
const BG2_LONGHANDS: readonly (readonly [string, string])[] = [
  ['background-image', 'none'],
  ['background-position-x', '0%'],
  ['background-position-y', '0%'],
  ['background-size', 'auto'],
  ['background-repeat', 'repeat'],
  ['background-attachment', 'scroll'],
  ['background-origin', 'padding-box'],
  ['background-clip', 'border-box'],
];
const JSON_BG2 = new RegExp(BG2_LONGHANDS.map(([k, v]) => `,\\n[ ]*"${k}": "${v}"`).join(''), 'g');
const CSS_BG2 = new RegExp(BG2_LONGHANDS.map(([k, v]) => `^[ ]*${k}: ${v};\\n`).join(''), 'gm');

/**
 * The fragmentation longhands (css-break-3), also added after the identity base, at their initial values only: web output writes
 * them only where a case sets them, so only captures carry them. Any other value stays in the text.
 */
const JSON_FRAGMENTATION = /,\n[ ]*"(?:break-before": "auto|break-after": "auto|break-inside": "auto|orphans": "2|widows": "2)"/g;

/**
 * A committed output with the pointer-events key (and the other KEYS_SINCE_BASE, and PNT1's, GEN-b's, BG2's and SVG-a1's neutral longhands) removed: the computed
 * value of every captured element, and the declaration of every emitted rule; an emitted file's compilation digest (its first line)
 * is masked, since every compilation digest moves with the compiler input.
 */
export function withoutPointerEvents(path: string, text: string): string {
  const type = genBType(path);
  if (path.endsWith('.json')) {
    const genB = new RegExp(`,\\n[ ]*"content": "normal",\\n[ ]*"list-style-type": "${type}",\\n[ ]*"list-style-position": "outside",\\n[ ]*"list-style-image": "none"`, 'g');
    const stripped = withoutCaretColor(withoutTextColors(text)).replace(JSON_KEYS, '').replace(JSON_EFFECTS, '').replace(JSON_VISIBILITY, '').replace(JSON_USER_SELECT, '').replace(JSON_RESIZE, '').replace(JSON_TEXT, '').replace(JSON_PERSPECTIVE_ORIGIN, '').replace(JSON_TOUCH_ACTION, '').replace(JSON_APPEARANCE, '').replace(JSON_ACCENT, '').replace(JSON_FX, '').replace(genB, '').replace(SVG_JSON, '');
    return (BG2_BASE_CAPTURES.includes(path) ? stripped : stripped.replace(JSON_BG2, '')).replace(JSON_FRAGMENTATION, '');
  }
  if (path.endsWith('.css')) {
    const genB = new RegExp(`^[ ]*content: normal;\\n[ ]*list-style-type: ${type};\\n[ ]*list-style-position: outside;\\n[ ]*list-style-image: none;\\n`, 'gm');
    return text.replace(CSS_KEYS, '').replace(CSS_EFFECTS, '').replace(CSS_VISIBILITY, '').replace(CSS_USER_SELECT, '').replace(CSS_RESIZE, '').replace(CSS_TEXT, '').replace(CSS_TEXT_COLORS, '').replace(CSS_TOUCH_ACTION, '').replace(CSS_APPEARANCE, '').replace(CSS_UI_COLORS, '').replace(CSS_FX, '').replace(genB, '').replace(CSS_BG2, '').replace(SVG_CSS, '').replace(/compilation [0-9a-f]{64}/g, 'compilation <digest>');
  }
  throw new Error(`${path}: the identity check reads only .json captures and .css outputs`);
}

export type IdentityManifest = { readonly base: string; readonly files: { readonly [path: string]: string } };

// ---------------------------------------------------------------- the device-hit host sources (SELD-R1b)

/** The radii column of a hit facts line. */
function radiiField(radii: readonly { readonly percent: boolean; readonly value: number }[]): string {
  if (radii.length === 0) return '-';
  if (radii.length !== 8) throw new Error(`${radii.length} radius components, not 8`);
  return radii
    .map((l) => {
      if (!Number.isFinite(l.value) || l.value < 0) throw new Error(`radius component ${l.value} is not a finite non-negative number`);
      return `${l.percent ? 1 : 0}:${l.value}`;
    })
    .join(',');
}

/**
 * Every layout case's hit facts as text lines "<case>\t<id>\t<pointer-events>\t<inherited 0|1>\t<activation 0|1>\t<radii>\t<context 0|1>\t<transform>\t<origin>\t<other context>\t<z-index>",
 * in case order; radii is "-" for square corners, else the eight components as "<percent 0|1>:<value>" joined by commas; the transform
 * its functions "fn,x kind,x px,x percent,y kind,y px,y percent,angle,sx,sy" joined by ";", the origin "x kind,x px,x percent,y kind,y px,y percent",
 * and the z-index "-" for auto, else the integer.
 */
export function hitFactLines(): string[] {
  const out: string[] = [];
  for (const n of hitCases()) {
    const facts = n.hitFacts();
    if (facts === null) throw new Error(`${n.case.id}: no hit facts`);
    for (const [id, f] of [...facts].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))) {
      for (const s of [n.case.id, id]) if (/[\t\n\\"$]/.test(s)) throw new Error(`${n.case.id}: id ${JSON.stringify(s)} holds a character the device facts table cannot carry`);
      const len = (l: TransformLength): string => `${l.kind},${String(l.px)},${String(l.percent)}`;
      const ops = f.transform.map((o) => `${o.fn},${len(o.x)},${len(o.y)},${String(o.angle)},${String(o.sx)},${String(o.sy)}`).join(';');
      out.push(`${n.case.id}\t${id}\t${f.pointerEvents}\t${f.inherited ? 1 : 0}\t${f.activation ? 1 : 0}\t${radiiField(f.radii)}\t${f.context ? 1 : 0}\t${ops}\t${len(f.origin.x)},${len(f.origin.y)}\t${f.otherContext}\t${f.z === null ? '-' : String(f.z)}`);
    }
  }
  return out;
}

const FACT_CHUNK = 20_000;

/**
 * The device side of device-hit, generated for a host app: the hit facts of every layout case (chunked string constants, since a
 * JVM string constant holds at most 64 KB) and dragonHitRuns, which runs the translated hit table, grid and answers on the case's
 * own input and the device's measurer. The host writes the answers beside each dump as <case>@<scale>.hit.
 */
export function deviceHitSource(target: 'ios' | 'android'): { readonly path: string; readonly text: string } {
  const chunks: string[] = [];
  let cur = '';
  for (const l of hitFactLines()) {
    if (cur.length + l.length + 1 > FACT_CHUNK) {
      chunks.push(cur);
      cur = '';
    }
    cur += `${l}\n`;
  }
  if (cur !== '') chunks.push(cur);
  const lit = (s: string): string => JSON.stringify(s);
  if (target === 'ios') {
    return {
      path: 'Host/DragonHitFacts.swift',
      text: `// GENERATED by @dragon/parity hit-capture.ts (${HIT_CAPTURE_VERSION}). Do not edit.
import Foundation

private let dragonHitFactChunks: [String] = [
${chunks.map((c) => `  ${lit(c)},`).join('\n')}
]

/// One element's hit facts (rt-hit.ts HitFact).
struct DragonHitFact {
  let id: String
  let pointerEvents: String
  let inherited: Bool
  let activation: Bool
  let radii: [RadiusLength]
  let context: Bool
  let otherContext: String
  let transform: [TransformOp]
  let origin: TransformOrigin
  let z: Double?
}

private func dragonHitLength(_ f: [String], _ at: Int, _ line: Substring) -> LengthValue {
  guard f.count >= at + 3, f[at] == "px" || f[at] == "percent" || f[at] == "calc", let px = Double(f[at + 1]), let percent = Double(f[at + 2]) else { fatalError("dragon host: bad hit transform length: \\(line)") }
  return LengthValue(JsString(f[at]), px, percent)
}

/// The radii column of a hit facts line: "-", or eight "<percent 0|1>:<value>" components.
func dragonHitRadii(_ field: String, _ line: String) -> [RadiusLength] {
  if field == "-" { return [] }
  let parts = field.split(separator: ",", omittingEmptySubsequences: false).map(String.init)
  guard parts.count == 8 else { fatalError("dragon host: bad hit facts radii: \\(line)") }
  return parts.map { p in
    let pv = p.split(separator: ":", omittingEmptySubsequences: false).map(String.init)
    guard pv.count == 2, pv[0] == "0" || pv[0] == "1", let v = Double(pv[1]), v.isFinite, v >= 0 else { fatalError("dragon host: bad hit facts radii: \\(line)") }
    return RadiusLength(pv[0] == "1", v)
  }
}

/// Every layout case's hit facts, by case id (script cases have none).
let dragonHitFactsTable: [String: [DragonHitFact]] = {
  var out: [String: [DragonHitFact]] = [:]
  for chunk in dragonHitFactChunks {
    for line in chunk.split(separator: "\\n", omittingEmptySubsequences: true) {
      let f = line.split(separator: "\\t", omittingEmptySubsequences: false).map(String.init)
      guard f.count == 11, f[2] == "auto" || f[2] == "none", f[3] == "0" || f[3] == "1", f[4] == "0" || f[4] == "1", f[6] == "0" || f[6] == "1" else { fatalError("dragon host: bad hit facts line: \\(line)") }
      let ops: [TransformOp] = f[7].isEmpty ? [] : f[7].split(separator: ";").map { o in
        let p = o.split(separator: ",", omittingEmptySubsequences: false).map(String.init)
        guard p.count == 10, ["translate", "translateX", "translateY", "rotate", "scale", "scaleX", "scaleY"].contains(p[0]), let angle = Double(p[7]), let sx = Double(p[8]), let sy = Double(p[9]) else { fatalError("dragon host: bad hit transform: \\(line)") }
        return TransformOp(JsString(p[0]), dragonHitLength(p, 1, line), dragonHitLength(p, 4, line), angle, sx, sy)
      }
      let o = f[8].split(separator: ",", omittingEmptySubsequences: false).map(String.init)
      if o.count != 6 { fatalError("dragon host: bad hit transform origin: \\(line)") }
      var z: Double? = nil
      if f[10] != "-" {
        guard let v = Int(f[10]) else { fatalError("dragon host: bad hit z-index: \\(line)") }
        z = Double(v)
      }
      out[f[0], default: []].append(DragonHitFact(id: f[1], pointerEvents: f[2], inherited: f[3] == "1", activation: f[4] == "1", radii: dragonHitRadii(f[5], String(line)), context: f[6] == "1", otherContext: f[9], transform: ops, origin: TransformOrigin(dragonHitLength(o, 0, line), dragonHitLength(o, 3, line)), z: z))
    }
  }
  return out
}()

/// The translated hit test of a case at a device scale: its answers at every point of its derived grid, run-length encoded.
func dragonHitRuns(_ c: DragonCase, _ facts: [DragonHitFact], scale: Double, measurer: TextMeasurer) -> String {
  let map = JsStringMap<HitFact>()
  for f in facts { map.set(JsString(f.id), HitFact(JsString(f.pointerEvents), f.inherited, f.activation, JsArray(f.radii), f.context, JsString(f.otherContext), JsArray(f.transform), f.origin, f.z)) }
  do {
    let t = try rtHit_hitTableOf(c.input(scale), measurer, map, HitTableFaults(false, false, false, false))
    let zoom = scale * 64
    let grid = try rtHit_hitGrid(t, c.viewport.width * zoom, c.viewport.height * zoom)
    return try rtHit_hitRuns(t, grid, HitFaults(false, false)).description
  } catch {
    fatalError("dragon host: \\(c.id): hit test: \\(error)")
  }
}
`,
    };
  }
  return {
    path: 'kotlin/dev/dragon/host/DragonHitFacts.kt',
    text: `// GENERATED by @dragon/parity hit-capture.ts (${HIT_CAPTURE_VERSION}). Do not edit.
package dev.dragon.host

import dev.dragon.views.DragonCase
import dev.dragon.layout.HitFact
import dev.dragon.layout.HitFaults
import dev.dragon.layout.HitTableFaults
import dev.dragon.layout.JsArray
import dev.dragon.layout.JsStringMap
import dev.dragon.layout.LengthValue
import dev.dragon.layout.RadiusLength
import dev.dragon.layout.TextMeasurer
import dev.dragon.layout.TransformOp
import dev.dragon.layout.TransformOrigin
import dev.dragon.layout.rtHit_hitGrid
import dev.dragon.layout.rtHit_hitRuns
import dev.dragon.layout.rtHit_hitTableOf

private val dragonHitFactChunks: List<String> = listOf(
${chunks.map((c) => `  ${lit(c).replace(/\$/g, '\\$')},`).join('\n')}
)

class DragonHitFact(val id: String, val pointerEvents: String, val inherited: Boolean, val activation: Boolean, val radii: List<RadiusLength>, val context: Boolean, val otherContext: String, val transform: List<TransformOp>, val origin: TransformOrigin, val z: Double?)

private fun dragonHitLength(f: List<String>, at: Int, line: String): LengthValue {
  if (f.size < at + 3 || (f[at] != "px" && f[at] != "percent" && f[at] != "calc")) throw IllegalStateException("dragon host: bad hit transform length: " + line)
  val px = f[at + 1].toDoubleOrNull() ?: throw IllegalStateException("dragon host: bad hit transform length: " + line)
  val percent = f[at + 2].toDoubleOrNull() ?: throw IllegalStateException("dragon host: bad hit transform length: " + line)
  return LengthValue(f[at], px, percent)
}

/** The radii column of a hit facts line: "-", or eight "<percent 0|1>:<value>" components. */
fun dragonHitRadii(field: String, line: String): List<RadiusLength> {
  if (field == "-") return emptyList()
  val parts = field.split(",")
  if (parts.size != 8) throw IllegalStateException("dragon host: bad hit facts radii: " + line)
  return parts.map { p ->
    val pv = p.split(":")
    val v = if (pv.size == 2 && (pv[0] == "0" || pv[0] == "1")) pv[1].toDoubleOrNull() else null
    if (v == null || !v.isFinite() || v < 0) throw IllegalStateException("dragon host: bad hit facts radii: " + line)
    RadiusLength(pv[0] == "1", v)
  }
}

/** Every layout case's hit facts, by case id (script cases have none). */
val dragonHitFactsTable: Map<String, List<DragonHitFact>> by lazy {
  val out = LinkedHashMap<String, MutableList<DragonHitFact>>()
  for (chunk in dragonHitFactChunks) {
    for (line in chunk.split("\\n")) {
      if (line.isEmpty()) continue
      val f = line.split("\\t")
      if (f.size != 11 || (f[2] != "auto" && f[2] != "none") || (f[3] != "0" && f[3] != "1") || (f[4] != "0" && f[4] != "1") || (f[6] != "0" && f[6] != "1")) throw IllegalStateException("dragon host: bad hit facts line: " + line)
      val ops = if (f[7].isEmpty()) emptyList() else f[7].split(";").map { o ->
        val p = o.split(",")
        if (p.size != 10 || p[0] !in listOf("translate", "translateX", "translateY", "rotate", "scale", "scaleX", "scaleY")) throw IllegalStateException("dragon host: bad hit transform: " + line)
        val angle = p[7].toDoubleOrNull() ?: throw IllegalStateException("dragon host: bad hit transform: " + line)
        val sx = p[8].toDoubleOrNull() ?: throw IllegalStateException("dragon host: bad hit transform: " + line)
        val sy = p[9].toDoubleOrNull() ?: throw IllegalStateException("dragon host: bad hit transform: " + line)
        TransformOp(p[0], dragonHitLength(p, 1, line), dragonHitLength(p, 4, line), angle, sx, sy)
      }
      val o = f[8].split(",")
      if (o.size != 6) throw IllegalStateException("dragon host: bad hit transform origin: " + line)
      val z = if (f[10] == "-") null else (f[10].toIntOrNull() ?: throw IllegalStateException("dragon host: bad hit z-index: " + line)).toDouble()
      out.getOrPut(f[0]) { ArrayList() }.add(DragonHitFact(f[1], f[2], f[3] == "1", f[4] == "1", dragonHitRadii(f[5], line), f[6] == "1", f[9], ops, TransformOrigin(dragonHitLength(o, 0, line), dragonHitLength(o, 3, line)), z))
    }
  }
  out
}

/** The translated hit test of a case at a device scale: its answers at every point of its derived grid, run-length encoded. */
fun dragonHitRuns(c: DragonCase, facts: List<DragonHitFact>, scale: Double, measurer: TextMeasurer): String {
  val map = JsStringMap<HitFact>()
  for (f in facts) map.set(f.id, HitFact(f.pointerEvents, f.inherited, f.activation, JsArray(f.radii.toMutableList()), f.context, f.otherContext, JsArray(f.transform.toMutableList()), f.origin, f.z))
  val t = rtHit_hitTableOf(c.input(scale), measurer, map, HitTableFaults(false, false, false, false))
  val zoom = scale * 64.0
  val grid = rtHit_hitGrid(t, c.viewportWidth * zoom, c.viewportHeight * zoom)
  return rtHit_hitRuns(t, grid, HitFaults(false, false))
}
`,
  };
}

/** The host's expected answers of a case at a device DPR: the TS hit test, grid and run encoding the device runs translated. */
export function expectedHitRuns(n: NativeCase, dpr: number): string {
  const t = caseHitTable(n, NO_HIT_TABLE_FAULTS, dpr);
  const zoom = dpr * LU;
  return hitRuns(t, rtHitGrid(t, n.case.environment.viewport.width * zoom, n.case.environment.viewport.height * zoom), NO_HIT_FAULTS);
}
