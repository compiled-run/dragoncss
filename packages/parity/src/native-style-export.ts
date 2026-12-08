// The native style export (docs/markless-native-styles.md "The export"), generalised from the Markless counter's
// dragon.native-style-export/0: from compileNativeStyles' state programs, per target and per reachable state assignment, every
// node's lowered writes and the frame the reference engine lays it out at for the proof device, in device px.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { BorderOp, LayoutBox, LU, ScrollRange, TextMeasurer } from '@dragon/layout';
import { absoluteRects, borderNeedsSidePainter, borderPaintOps, LU_PER_PX, NO_DASH_FAULTS, NO_ENGINE_FAULTS, pieceGlyphs, resolveBorder, scrollRanges, snapRect } from '@dragon/layout';
import type { Assignment, InteractionProgram, NativeProgram, NativeStyleOutput, NativeStyles, NativeStyleTarget, Scalar, StateProgram } from 'dragon';
import { animTablesOf, borderDevicePx, interactionProgramAt, isScalar, programAt, programInput, replacedContents } from 'dragon';
import type { AnimTables, InteractionTables } from '@dragon/layout';
import { scrollMetricsWithFaults } from '../../layout/src/overflow.ts';
import { snapEdge } from '../../layout/src/units.ts';
import { cssFontSizes } from './ahem-lines.ts';
import type { EngineText } from './line-breaks.ts';
import { engineTextLines } from './line-breaks.ts';
import { engineBoxes, expectedEngine, referenceMeasurer } from './native-host.ts';
import { viewportDirectionOf } from './scroll-metrics.ts';
import { registerFace } from './text-shaper-host.ts';
import { repoPath } from './paths.ts';
import { systemMeasurer } from './system-fonts/measurer.ts';
import type { MarklessPlan, PlanAssignment, PlanDensity, PlanReach, PlanReachName } from './markless-plan.ts';
import type { GroupProduct, ProductLevel } from './state-groups.ts';
import { densityError, heightDependence, marklessPlan, mergedPlan, PLAN_REACHES, planInteractionAssignments, planStateProgram, planWidths, recordDensity } from './markless-plan.ts';
import { byteBudget, exportByteBound, traceStage } from './export-trace.ts';
import type { DensityJob, DensityResult } from './markless-plan-workers.ts';
import { planWorkers, recordDensitiesInWorkers } from './markless-plan-workers.ts';
import type { SystemFaceDescriptor, SystemFonts } from './system-fonts/provider.ts';
import { isFallbackFace, isSystemFace, systemFontsFor, systemRequestOf } from './system-fonts/provider.ts';
import { animatesAnything } from './state-groups.ts';

export const NATIVE_STYLE_EXPORT_SCHEMA = 'dragon.native-style-export/1';
/** An export with factored states (ExportTarget groups): a host that reads only /1 would show every group at its initial values. */
export const NATIVE_STYLE_EXPORT_SCHEMA_GROUPS = 'dragon.native-style-export/2';

export type ExportDevice = { readonly viewport: { readonly width: number; readonly height: number }; readonly dpr: number };

/** The proof devices of the counter export: the iPhone 17 simulator's safe-area size in points at 3x, the Pixel 7 emulator in whole dp at 420 dpi. */
export const EXPORT_DEVICES: { readonly [T in NativeStyleTarget]: ExportDevice } = {
  ios: { viewport: { width: 402, height: 778 }, dpr: 3 },
  android: { viewport: { width: 411, height: 818 }, dpr: 2.625 },
};

type Frame = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
/** A scroll offset range in whole device px, in CSS scroll-offset terms: 0 is the start position, and the user scrolls between min and max. */
export type ScrollOffsets = { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number };
/** Consecutive glyphs of a line in one face at one instance size (device px), each x its pen origin. */
export type GlyphRun = { readonly face: string; readonly size: number; readonly glyphs: readonly number[]; readonly xs: readonly number[] };
/** One engine line of a text node: its line box top and baseline, in device px from the node's frame. */
export type TextLine = { readonly top: number; readonly baseline: number; readonly runs: readonly GlyphRun[] };
export type ExportNode = {
  readonly id: string;
  readonly parent: string | null;
  readonly kind: string;
  readonly native: string;
  readonly text: string | null;
  readonly frame: Frame | null;
  readonly borderWidths: Readonly<Record<string, number>> | null;
  readonly writes: readonly Readonly<Record<string, unknown>>[];
  /**
   * Only for a box with a visible dashed or dotted side: the drawing operations Dragon's own native paint runs for its border
   * (paint-dash.ts, Blink 145's side painter, judged against Chrome's pixels by p6a-dash-oracle), in device px with the snapped
   * border box's top-left at `origin`, which is relative to this node's frame; `size` is that box and `widths` its sides (top,
   * right, bottom, left) in whole device px.
   */
  readonly borderOps?: { readonly origin: { readonly x: number; readonly y: number }; readonly size: { readonly width: number; readonly height: number }; readonly widths: readonly number[]; readonly ops: readonly BorderOp[] };
  /** Only on a node with a scroll-container write: the offset range its scroll view scrolls over. */
  readonly scrollRange?: ScrollOffsets;
  /** Only on a text node with a frame: its lines as Dragon's native text views draw them (DragonLineSpec), glyph for glyph. */
  readonly lines?: readonly TextLine[];
};
/**
 * pageScroll: the offset range of the viewport, the page's own scroll view, at the target's viewport; null when the engine does not
 * decide it (a form control on the page), with the reason in the export's warnings.
 */
export type ExportAssignment = {
  readonly values: Readonly<Record<string, Scalar>>;
  readonly pageScroll: ScrollOffsets | null;
  /** Only when pageScroll is null: the node the engine stopped at and why, for a build error that names the element. */
  readonly pageScrollUndecided?: { readonly nodeId: string; readonly detail: string };
  readonly nodes: readonly ExportNode[];
  /**
   * Factored states (schema /2), slim: in a group's assignment, the laid-out children of each parent of a node the group owns, in
   * order (its nodes are only those it owns); in an interaction state, of each parent of a node the state adds.
   */
  readonly order?: Readonly<Record<string, readonly string[]>>;
  /** Factored states, slim: an interaction state's nodes are those it changes; these are the ids it has no node for. */
  readonly removed?: readonly string[];
};
export type ExportTarget = {
  readonly backend: string;
  readonly viewport: ExportDevice['viewport'];
  readonly dpr: number;
  /** 'ready' only when every committed device lane of the target passes; otherwise not a shipping output, and why. */
  readonly readiness: { readonly kind: 'ready' } | { readonly kind: 'analysis-only'; readonly reason: string };
  /** "<instance>#<state>" with its domain, in the order the setters index them. */
  readonly states: readonly { readonly key: string; readonly domain: readonly Scalar[] }[];
  readonly initial: number;
  readonly assignments: readonly ExportAssignment[];
  /** next[a][s][v]: the assignment reached from a by setting state s to its v-th domain value, or -1. */
  readonly next: readonly (readonly (readonly number[])[])[];
  /**
   * Only for a sheet with @media: each atom is one media feature the host evaluates on the device, each band the truth vector of
   * every atom (in band order), each condition the band's media text. The state `@env#band` (domain 0..n-1) selects the band.
   */
  readonly bands?: { readonly atoms: readonly unknown[]; readonly bands: readonly (readonly boolean[])[]; readonly conditions: readonly string[] };
  /** Only when asked for: what a phone needs to lay every assignment out again at its own size (markless-plan.ts). */
  readonly plan?: MarklessPlan;
  /** Only with a plan of another reach than the phones' (PLAN_REACHES): the ratios and sizes it holds, so a host keeps its window inside them. */
  readonly planReach?: PlanReach;
  /** With a plan, from a Markless input, per assignment: each Dragon id the plan's geometry names, with the input's id for it. */
  readonly planNames?: readonly (readonly (readonly [string, string])[])[];
  /**
   * With a plan, from a Markless input, per plan entry: the earliest entry of the same table (the page's, or one group's block)
   * that lays out the same, or the entry itself. Two entries lay out the same when their layout inputs are equal: the same layout
   * tree (boxes, layout styles, texts and fonts), the same plan facts and the same planNames, apart from the colours of borders
   * with no dashed or dotted side, which the layout answer does not carry. Derived from the inputs, never from laid-out geometry:
   * a host that has laid the representative out can repaint the entry without laying it out or resolving its styles again.
   */
  readonly planSameLayout?: readonly number[];
  /**
   * With a plan, when the sheet has transitions or animations: Dragon's animator tables (layout/src/rt-animator.ts) over the
   * program's assignments, by Dragon id, which a phone runs with the plan's layout as the page moves between assignments.
   */
  readonly anim?: AnimTables;
  /**
   * Only when an assignment has interaction states (:hover, :active, :focus, :focus-visible), one level per assignment: Dragon's
   * interaction runtime tables (layout/src/rt-interaction.ts), the node each table index addresses, and each interaction state's
   * assignment, laid out as `assignments` are. The host runs the tables on touch, pointer and focus and shows the state's nodes.
   */
  readonly interaction?: { readonly levels: readonly ExportInteractionLevel[] };
  /** Factored states (schema /2): the groups' tables; the target's own table then holds only the initial assignment of every group. */
  readonly groups?: readonly ExportGroup[];
  /** Factored states, from a Markless input: every combination of the tables' entries as one state machine (state-groups.ts GroupProduct). */
  readonly product?: GroupProduct;
  /**
   * With a plan: each list's parent box and the ids of a row's top boxes, which a phone copies once per row. `in`: for a list inside
   * another list's row, that list; its parent is a box of that row's template, and a phone copies the list into each copy of the row.
   */
  readonly planRepeats?: readonly { readonly id: string; readonly parent: string; readonly template: readonly string[]; readonly in?: string }[];
};
/** One assignment's interaction states: the runtime's tables, the node per table index, and per state its laid-out assignment. */
export type ExportInteractionMatch = {
  readonly hover: readonly string[];
  readonly active: readonly string[];
  readonly focus: string | null;
  readonly focusVisible: string | null;
  readonly force: readonly { readonly address: string; readonly pseudo: string }[];
};
export type ExportInteractionLevel = {
  readonly tables: InteractionTables;
  readonly addresses: readonly string[];
  readonly states: readonly ExportAssignment[];
  /** Per state: the nodes each pseudo-class matches in it, and what CSS.forcePseudoState forces to reach it in Chrome. */
  readonly matches: readonly ExportInteractionMatch[];
  /** From a Markless input: each address inside a list row, with the list. A phone applies the state to the row copy it is in. */
  readonly rows?: { readonly [address: string]: string };
  /** With a plan: the plan assignment each state lays out as. */
  readonly planAssignments?: readonly number[];
};

/**
 * Factored states (schema /2): one group's table, as a target's own (states, initial, assignments, next, interaction) over
 * its states with every other state initial; owned names the nodes ("node:<id>") and layout boxes ("box:<id>") only this group
 * changes, which a host takes from this table's current assignment and every other node from the target's.
 */
export type ExportGroup = Pick<ExportTarget, 'states' | 'initial' | 'assignments' | 'next' | 'interaction' | 'planNames'> & {
  /** The group's state keys, without @env#band, which every table shares. */
  readonly groupStates: readonly string[];
  readonly owned: readonly string[];
  /**
   * When some @media bands share the group's rows: per band, the band whose rows it reads, the only values of its @env#band. The
   * product maps the page's band through it (state-groups.ts); slimTarget writes the product instead, so a host never reads it.
   */
  readonly bandClasses?: readonly number[];
  /** The animator tables over the group's assignments; slimTarget composes every table's over the product, so a host never reads it. */
  readonly anim?: AnimTables;
};

export type NativeStyleExport = {
  readonly schema: typeof NATIVE_STYLE_EXPORT_SCHEMA | typeof NATIVE_STYLE_EXPORT_SCHEMA_GROUPS;
  readonly units: string;
  readonly compiler: string;
  readonly component: string;
  readonly source: string;
  readonly warnings: readonly { readonly code: string; readonly message: string }[];
  /** Each face by id; `file` is relative to the Dragon checkout, or with `from: 'input'` to the style input's directory. */
  readonly fonts: readonly { readonly id: string; readonly file: string; readonly from?: 'input' }[];
  /**
   * Only when a text is drawn in a system face (dragon fonts/system-faces.ts): each such face id with how each target's host
   * rebuilds the platform's own font (system-fonts/provider.ts SystemFaceDescriptor). Nothing of it is bundled.
   */
  readonly systemFonts?: readonly SystemFontEntry[];
  readonly targets: { readonly [T in NativeStyleTarget]?: ExportTarget };
};

/** A system face of the export: its id, and per target the platform font a host draws it with; a fallback face is one platform's only. */
export type SystemFontEntry = { readonly id: string; readonly fallback?: true } & { readonly [T in NativeStyleTarget]?: Omit<Extract<SystemFaceDescriptor, { platform: T }>, 'platform'> };

let vendored: ReadonlyMap<string, string> | null = null;

/** Every vendored face by the id native programs name it with: the SHA-256 of the file, or the family for Ahem. */
function vendoredFaces(): ReadonlyMap<string, string> {
  if (vendored !== null) return vendored;
  const out = new Map<string, string>([['Ahem', 'vendor/fonts/Ahem.ttf']]);
  const walk = (dir: string, rel: string): void => {
    for (const e of readdirSync(repoPath(dir), { withFileTypes: true })) {
      if (e.isDirectory()) walk(`${dir}/${e.name}`, `${rel}${e.name}/`);
      else if (/\.(ttf|otf)$/.test(e.name)) out.set(`sha256:${createHash('sha256').update(readFileSync(repoPath(`${dir}/${e.name}`))).digest('hex')}`, `vendor/fonts/${rel}${e.name}`);
    }
  };
  walk('vendor/fonts', '');
  vendored = out;
  return out;
}

function boxStyles(root: LayoutBox): Map<string, LayoutBox['style']> {
  const out = new Map<string, LayoutBox['style']>();
  const visit = (b: LayoutBox): void => {
    out.set(b.id, b.style);
    for (const c of (b as { children?: readonly unknown[] }).children ?? []) if (c !== null && typeof c === 'object' && 'style' in c && 'id' in c) visit(c as LayoutBox);
  };
  visit(root);
  return out;
}

type Write = { readonly kind: string };

/**
 * The border operations of a box with a visible dashed or dotted side, as Dragon's native paint computes them from the box's
 * absolute snapped edges and its whole device px widths. Dragon's compile refuses such a side on a rounded box (PNT1b).
 */
function dashedBorder(id: string, writes: readonly Write[], rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | undefined, widths: readonly number[] | undefined): Pick<ExportNode, 'borderOps'> {
  const field = (kind: string, key: string): unknown => (writes.find((w) => w.kind === kind) as Readonly<Record<string, unknown>> | undefined)?.[key];
  const styles = field('border-styles', 'styles') as readonly string[] | undefined;
  const colors = field('border-colors', 'colors') as readonly { r: number; g: number; b: number; alpha: number }[] | undefined;
  if (styles === undefined || colors === undefined || rect === undefined || widths === undefined) return {};
  const rgba = colors.flatMap((c) => [c.r, c.g, c.b, c.alpha]);
  const dashed = styles.some((st, k) => (st === 'dashed' || st === 'dotted') && (widths[k] ?? 0) > 0 && (colors[k]?.alpha ?? 0) > 0);
  if (!dashed || !borderNeedsSidePainter([...widths], styles, rgba)) return {};
  const b = snapRect({ ...rect, id } as Parameters<typeof snapRect>[0]);
  const ops = borderPaintOps(b.left, b.top, b.right, b.bottom, [...widths], styles, rgba, NO_DASH_FAULTS).map((o) => ({
    ...o,
    points: o.op === 'dot' ? [(o.points[0] as number) - b.left, (o.points[1] as number) - b.top, o.points[2] as number] : o.points.map((v, i) => v - (i % 2 === 0 ? b.left : b.top)),
  }));
  return { borderOps: { origin: { x: b.left - rect.x / LU_PER_PX, y: b.top - rect.y / LU_PER_PX }, size: { width: b.width, height: b.height }, widths: [...widths], ops } };
}

/** The refused ranges of nodes with a scroll-container write: a clipping box that is none (a select's inner element) never scrolls on a phone. */
export function scrollerRefusals<R extends { readonly id: string }>(program: Pick<NativeProgram, 'nodes'>, refused: readonly R[]): R[] {
  const scrollers = new Set(program.nodes.filter((n) => n.writes.some((w) => w.kind === 'scroll-container')).map((n) => n.id));
  return refused.filter((r) => scrollers.has(r.id));
}

/** The viewport's and every scroll container's offset range for one assignment's layout; a range the engine does not decide throws, naming it. */
function scrollOffsets(component: string, program: NativeProgram, viewport: ExportDevice['viewport'], dpr: number, measurer: () => TextMeasurer): { readonly page: ScrollOffsets | { readonly undecided: string; readonly nodeId: string; readonly detail: string }; readonly containers: ReadonlyMap<string, ScrollOffsets> } {
  const input = programInput(program, viewport, dpr);
  const ranges = scrollRanges(input, measurer());
  if (ranges.kind === 'refused') throw new Error(`${component}: the engine refused the scroll ranges at ${ranges.nodeId}: ${ranges.detail}`);
  const refused = scrollerRefusals(program, ranges.refused);
  if (refused.length > 0) throw new Error(`${component}: no scroll range for ${refused.map((r) => `${r.id} (at ${r.nodeId}: ${r.detail})`).join('; ')}`);
  const metrics = scrollMetricsWithFaults(input, measurer(), viewportDirectionOf(input), NO_ENGINE_FAULTS);
  const containers = new Map(ranges.ranges.map((r) => [r.id, offsetsOf(r)]));
  if (metrics.kind === 'refused') return { page: { undecided: `the page's scroll range is not decided at ${metrics.nodeId}: ${metrics.detail}`, nodeId: metrics.nodeId, detail: metrics.detail }, containers };
  const v = metrics.viewport;
  // As overflow.ts rangeOf does for an element scroll container.
  const ox = Math.floor((v.paddingX - v.scrollRect.x) / LU_PER_PX);
  const oy = Math.floor((v.paddingY - v.scrollRect.y) / LU_PER_PX);
  const page = { minX: 0 - ox, maxX: snapEdge(v.scrollRect.width) - snapEdge(v.clientWidth) - ox, minY: 0 - oy, maxY: snapEdge(v.scrollRect.height) - snapEdge(v.clientHeight) - oy };
  return { page, containers };
}

/** Splits a line's glyphs into runs where the face (font fallback) or the instance size (small caps) changes. */
function runsOf(faces: readonly string[], glyphs: readonly number[], xs: readonly number[], sizes: readonly number[]): GlyphRun[] {
  const out: { face: string; size: number; glyphs: number[]; xs: number[] }[] = [];
  for (const [j, g] of glyphs.entries()) {
    const size = sizes[j] as number;
    const face = faces[j] as string;
    const last = out[out.length - 1];
    if (last === undefined || last.size !== size || last.face !== face) out.push({ face, size, glyphs: [g], xs: [xs[j] as number] });
    else {
      last.glyphs.push(g);
      last.xs.push(xs[j] as number);
    }
  }
  return out;
}

/** Each text node's lines as native-support.ts builds its DragonLineSpecs: engine breaks, pieceGlyphs, snapped top and baseline. */
function textLines(texts: readonly EngineText[], leafText: ReadonlyMap<string, string>, origin: ReadonlyMap<string, { readonly x: number; readonly y: number }>, m: TextMeasurer): Map<string, TextLine[]> {
  const out = new Map<string, TextLine[]>();
  for (const t of texts) {
    const text = leafText.get(t.id);
    const at = origin.get(t.id);
    if (text === undefined || at === undefined) continue;
    const ascent = m.metrics(t.textFont).ascent / LU_PER_PX;
    out.set(t.id, t.lines.map((line, k): TextLine => {
      const start = [...text.slice(0, line.start)].length;
      const g = pieceGlyphs(m, text, t.textFont, start, start + line.cps.length);
      if (!g.ok) throw new Error(`${t.id} line ${k}: the shaped measurer refused its text: ${g.reason}`);
      const x0 = line.rect.x / LU_PER_PX - at.x;
      const xs = g.xs.map((x, j) => x0 + x + (line.shifts.length === 0 ? 0 : (line.shifts[g.chars[j] as number] as number)));
      const runs = runsOf(g.faces, g.glyphs, xs, g.sizes);
      const e = line.ellipsis;
      if (e !== null) {
        const d = pieceGlyphs(m, String.fromCodePoint(...e.cps), e.font, 0, e.cps.length);
        if (!d.ok) throw new Error(`${t.id} line ${k} ellipsis: the shaped measurer refused its text: ${d.reason}`);
        runs.push(...runsOf(d.faces, d.glyphs, d.xs.map((x) => e.x / LU_PER_PX - at.x + x), d.sizes));
      }
      return { top: snapEdge((line.rect.y - line.halfLeading) as LU) - at.y, baseline: line.snapped.top + ascent - at.y, runs };
    }));
  }
  return out;
}

const offsetsOf = ({ minX, maxX, minY, maxY }: ScrollRange): ScrollOffsets => ({ minX, maxX, minY, maxY });

/** An assignment's values keyed "<instance>#<state>", as the export writes them. */
/** A layer item's paint layer and z-index (null: auto), which with tree order sort it among its stacking context's items. */
const paintKeyOf = (n: NativeProgram['nodes'][number]): { readonly layer: string; readonly z: number | null } => {
  const facts = (n.facts as Readonly<Record<string, unknown>> | undefined)?.['stacking'] as { readonly layer: string; readonly z: number | null } | undefined;
  if (facts === undefined) throw new Error(`${n.id} has a paint-order write and no stacking facts`);
  return { layer: facts.layer, z: facts.z };
};

/** The records of the nodes ("node:<id>") and layout boxes ("box:<id>") of owned in a program, paint order by layer and z-index. */
function ownedRecords(program: NativeProgram, owned: readonly string[]): string {
  const want = new Set(owned);
  const out: [string, unknown][] = [];
  for (const node of program.nodes) {
    const { facts: _facts, ...n } = node;
    if (!want.has(`node:${n.id}`)) continue;
    out.push([`node:${n.id}`, { ...n, writes: n.writes.map((w) => (w.kind === 'paint-order' ? { kind: w.kind, host: (w as { host: string }).host, bucket: (w as { bucket: number }).bucket, ...paintKeyOf(node) } : w)) }]);
  }
  const walk = (box: LayoutBox, parent: string): void => {
    const { children, ...own } = box;
    if (want.has(`box:${box.id}`)) out.push([`box:${box.id}`, { own, parent, children: children.map((c) => ('id' in c && typeof c.id === 'string' ? c.id : c)) }]);
    for (const c of children) {
      if (c.kind === 'box') walk(c, box.id);
      else if ('id' in c && typeof c.id === 'string' && want.has(`box:${c.id}`)) out.push([`box:${c.id}`, { leaf: c, parent: box.id }]);
    }
  };
  walk(program.root, '');
  return JSON.stringify(out);
}

export const valuesOf = (a: Assignment): Record<string, Scalar> => Object.fromEntries(a.map((x) => [`${x.state.instance}#${x.state.state}`, x.value]));

/** A target's bands as the export writes them; absent for a sheet without @media. */
export const exportBands = (o: { readonly bands: { readonly table: { readonly atoms: readonly unknown[]; readonly bands: readonly (readonly boolean[])[] }; readonly conditions: readonly string[] } | null }): Pick<ExportTarget, 'bands'> =>
  o.bands === null ? {} : { bands: { atoms: o.bands.table.atoms, bands: o.bands.table.bands, conditions: o.bands.conditions } };

/** The export of every emitted target; a blocked target throws, naming its reason, since an export without it would drop styles. */
export function nativeStyleExport(styles: NativeStyles, component: string, source: string, devices: { readonly [T in NativeStyleTarget]: ExportDevice } = EXPORT_DEVICES, inputFonts: readonly { readonly id: string; readonly file: string; readonly bytes: Uint8Array }[] = [], systemFonts: ((t: NativeStyleTarget, dpr: number) => SystemFonts) | null = null, plan = false, reachName: PlanReachName = 'phone'): NativeStyleExport {
  const reachOf = (t: NativeStyleTarget): PlanReach => PLAN_REACHES[reachName][t];
  const inputFaces = new Map(inputFonts.map((f) => [registerFace(f.bytes), f.file]));
  const systemUsed = new Map<string, Record<string, unknown>>();
  if (!styles.ok) throw new Error(`${component}: no export: ${Object.entries(styles.targets).map(([t, o]) => `${t} ${o.kind === 'blocked' ? o.reason : 'emitted'}`).join('; ')}`);
  const faces = new Set<string>();
  const undecided = new Set<string>();
  const targets: { [T in NativeStyleTarget]?: ExportTarget } = {};
  // The plan checks its text at other heights unless Dragon's analysis proves the page's text cannot depend on the height.
  // DRAGON_PLAN_HEIGHT_CHECK=always runs the check on every page, to compare a proven page's export with the check's.
  const checksHeights = (o: Extract<NativeStyles['targets'][NativeStyleTarget], { readonly kind: 'emitted' }>): boolean => process.env['DRAGON_PLAN_HEIGHT_CHECK'] === 'always' || heightDependence(planStateProgram(o.program, o.interaction), (o.bands?.table.atoms ?? []).map((a) => a.feature)) !== null;
  // The plan's recordings with systemFontsFor's fonts run in worker threads first, every target's ratios at once; each is used,
  // or its error thrown, where the target's plan is made.
  const recorded = new Map<NativeStyleTarget, readonly DensityResult[]>();
  const workers = planWorkers();
  // Factored states: one recording per ratio lays out every table's distinct variants once (most are shared).
  type Emitted = Extract<NativeStyles['targets'][NativeStyleTarget], { readonly kind: 'emitted' }>;
  const recordedProgram = (o: Emitted): StateProgram => {
    const own = planStateProgram(o.program, o.interaction);
    if (o.groups === undefined) return own;
    const variants = new Map(own.variants.map((v) => [JSON.stringify(v), v]));
    for (const g of o.groups) for (const v of planStateProgram(g.program, g.interaction).variants) variants.set(JSON.stringify(v), v);
    return { ...own, variants: [...variants.values()] };
  };
  const recordedHeights = (o: Emitted): boolean => (o.groups === undefined ? checksHeights(o) : process.env['DRAGON_PLAN_HEIGHT_CHECK'] === 'always' || heightDependence(recordedProgram(o), (o.bands?.table.atoms ?? []).map((a) => a.feature)) !== null);
  // A job per variant: a page's recordings take every worker, not one per ratio.
  const chunksOf = (sp: StateProgram): StateProgram[] => sp.variants.map((v) => ({ ...sp, variants: [v] }));
  const joined = (parts: readonly DensityResult[], dpr: number): DensityResult => {
    if (parts.length === 1) return parts[0] as DensityResult;
    const failed = parts.find((r) => 'error' in r);
    if (failed !== undefined) return failed;
    const union = (pick: (d: PlanDensity) => readonly (readonly unknown[])[]): (readonly unknown[])[] => [...new Map(parts.flatMap((r) => pick((r as { density: PlanDensity }).density)).map((x) => [JSON.stringify(x), x])).values()];
    const fallbacks = union((d) => d.fallbacks ?? []);
    return { density: { dpr, calls: union((d) => d.calls), ...(fallbacks.length === 0 ? {} : { fallbacks }), metrics: union((d) => d.metrics), lengths: union((d) => d.lengths) } };
  };
  if (plan && systemFonts === systemFontsFor && workers > 1) {
    const authorFiles = inputFonts.map((f) => [registerFace(f.bytes), f.bytes] as const);
    const jobs = (['ios', 'android'] as const).flatMap((t) => {
      const o = styles.targets[t];
      if (o?.kind !== 'emitted') return [];
      const sp = recordedProgram(o);
      return reachOf(t).densities.flatMap((dpr) => chunksOf(sp).map((chunk): DensityJob => ({ t, sp: chunk, bundled: [...inputFaces.keys()], authorFiles, dpr, height: devices[t].viewport.height, checkHeights: recordedHeights(o), fallbacks: o.fontFallbacks ?? {}, reach: reachOf(t) })));
    });
    for (const t of ['ios', 'android'] as const) {
      const o = styles.targets[t];
      if (o?.kind !== 'emitted') continue;
      const sp = recordedProgram(o);
      const states = o.interaction?.levels.reduce((n, l) => n + l.deltas.length, 0) ?? 0;
      const why = process.env['DRAGON_PLAN_HEIGHT_CHECK'] === 'always' ? 'always' : heightDependence(sp, (o.bands?.table.atoms ?? []).map((a) => a.feature));
      const widths = reachOf(t).densities.reduce((n, dpr) => n + planWidths(dpr, reachOf(t).widths).length, 0);
      traceStage('record', { target: t, assignments: o.program.assignments.length, interactionStates: states, variants: sp.variants.length, densities: reachOf(t).densities.length, widths, layouts: sp.variants.length * widths * (recordedHeights(o) ? 3 : 1), heightCheck: why === null ? 'none' : JSON.stringify(why), jobs: jobs.filter((j) => j.t === t).length });
    }
    const results = recordDensitiesInWorkers(jobs, workers);
    traceStage('recorded', { jobs: jobs.length, workers });
    for (const t of ['ios', 'android'] as const) recorded.set(t, reachOf(t).densities.map((dpr) => joined(results.filter((_, i) => jobs[i]?.t === t && jobs[i]?.dpr === dpr), dpr)));
  }
  for (const t of ['ios', 'android'] as const) {
    const o = styles.targets[t];
    if (o === undefined) continue;
    if (o.kind !== 'emitted') throw new Error(`${component}: ${t} is blocked: ${o.reason}`);
    const d = devices[t];
    const sp = o.program;
    // A target measures its system faces with its own platform's fonts; the lowered program is shared.
    const system = systemFonts === null ? null : systemFonts(t, d.dpr);
    const shared = system === null ? null : systemMeasurer(system, sp, [...inputFaces.keys()], d.dpr, new Map(inputFonts.map((f) => [registerFace(f.bytes), f.bytes])), null, o.fontFallbacks ?? {});
    const measurer = (): TextMeasurer => shared ?? referenceMeasurer([...inputFaces.keys()]);
    const useSystem = (id: string): void => {
      if (system === null) throw new Error(`${component}: ${t} draws text in the system face ${id}, and the export was given no system fonts`);
      const { platform: _platform, ...descriptor } = system.descriptor(id);
      systemUsed.set(id, { ...(systemUsed.get(id) ?? { id, ...(isFallbackFace(id) ? { fallback: true } : {}) }), [t]: descriptor });
    };
    // Factored states: a layer item's rank counts only the items of its own table, so its write also says what sorts it in any.
    const factored = o.groups !== undefined;
    const exportAt = (program: NativeProgram, a: StateProgram['assignments'][number]): ExportAssignment => {
      const laid = engineBoxes(program, d.viewport, d.dpr, measurer());
      const boxes = new Map(laid.map((b) => [b.id, b]));
      const absolute = absoluteRects(laid);
      const deviceBorders = borderDevicePx(expectedEngine(), programInput(program, d.viewport, d.dpr), measurer());
      const style = boxStyles(program.root);
      const scroll = scrollOffsets(component, program, d.viewport, d.dpr, measurer);
      const px = (v: number): number => v / LU_PER_PX;
      const input = programInput(program, d.viewport, d.dpr);
      const texts = new Map([...cssFontSizes(input.root)].map(([id, f]) => [id, f.text] as const));
      const origins = new Map([...absolute].map(([id, r]) => [id, { x: px(r.x), y: px(r.y) }] as const));
      const lines = textLines(engineTextLines(input, measurer()), texts, origins, measurer());
      // REPL-r1: a runtime-image write carries the img's content box in absolute LU, from this assignment's layout, for the host's paint.
      const contents = replacedContents(expectedEngine(), input, laid, measurer());
      const nodes = program.nodes.map((n): ExportNode => {
        const box = boxes.get(n.id);
        const s = style.get(n.id);
        for (const w of n.writes) {
          if (w.kind !== 'font') continue;
          if (systemRequestOf(w.font.family) === null) faces.add(w.font.family);
          else useSystem(w.font.family);
        }
        const scrolls = n.writes.some((w) => w.kind === 'scroll-container');
        const range = scroll.containers.get(n.id);
        if (scrolls && range === undefined) throw new Error(`${component}: ${t} node ${n.id} is a scroll container with no scroll range`);
        const own = n.kind === 'text' && box !== undefined ? lines.get(n.id) : undefined;
        if (n.kind === 'text' && box !== undefined && own === undefined) throw new Error(`${component}: ${t} text node ${n.id} has a frame but no engine lines`);
        return {
          id: n.id, parent: n.parent, kind: n.kind, native: n.native, text: n.text,
          frame: box === undefined ? null : { x: px(box.x), y: px(box.y), width: px(box.width), height: px(box.height) },
          borderWidths: s === undefined ? null : Object.fromEntries(Object.entries(resolveBorder(s, d.dpr)).map(([k, v]) => [k, px(v) * d.dpr])),
          writes: n.writes.map(({ css: _css, detail: _detail, technique: _technique, ...w }) => (w.kind === 'runtime-image' ? { ...w, content: contents.get(n.id)?.content ?? null } : factored && w.kind === 'paint-order' ? { ...w, ...paintKeyOf(n) } : w)),
          ...dashedBorder(n.id, n.writes, absolute.get(n.id), deviceBorders.get(n.id)),
          ...(scrolls && range !== undefined ? { scrollRange: range } : {}),
          ...(own === undefined ? {} : { lines: own }),
        };
      });
      for (const line of [...lines.values()].flat()) for (const run of line.runs) if (isSystemFace(run.face)) useSystem(run.face);
      if ('undecided' in scroll.page) undecided.add(`${t}: ${scroll.page.undecided}`);
      if ('undecided' in scroll.page) return { values: valuesOf(a.assignment), pageScroll: null, pageScrollUndecided: { nodeId: scroll.page.nodeId, detail: scroll.page.detail }, nodes };
      return { values: valuesOf(a.assignment), pageScroll: scroll.page, nodes };
    };
    // One table's assignments and interaction levels, laid out at the device; the host selects one with Dragon's interaction runtime.
    const tableOf = (sp: StateProgram, ip: InteractionProgram | undefined, values: NativeStyleOutput['interactionValues'], owned?: readonly string[]) => {
      const assignments = sp.assignments.map((a, i) => exportAt(programAt(sp, i), a));
      // A group's interaction state that leaves every node and box it owns as its assignment has them is not laid out: it shows
      // the assignment (and the slim export leaves it out).
      const ownedOf = (program: NativeProgram): string => ownedRecords(program, owned as readonly string[]);
      const bases = owned === undefined ? [] : sp.assignments.map((_, i) => ownedOf(programAt(sp, i)));
      const stateAt = (i: number, k: number): ExportAssignment => {
        const program = interactionProgramAt(ip as InteractionProgram, i, k);
        if (owned !== undefined && ownedOf(program) === bases[i]) return assignments[i] as ExportAssignment;
        return exportAt(program, sp.assignments[i] as StateProgram['assignments'][number]);
      };
      const planStates = ip === undefined ? null : planInteractionAssignments(sp, ip);
      const interaction = ip === undefined ? {} : {
        interaction: {
          levels: ip.levels.map((l, i): ExportInteractionLevel => ({
            tables: l.tables,
            addresses: l.addresses,
            states: l.deltas.map((_, k) => stateAt(i, k)),
            matches: (values?.[i] ?? []).map((v): ExportInteractionMatch => ({ hover: v.hover, active: v.active, focus: v.focus, focusVisible: v.focusVisible, force: v.force })),
            ...(plan ? { planAssignments: (planStates as number[][])[i] as number[] } : {}),
          })),
        },
      };
      return { states: sp.states.map((s) => ({ key: s.key, domain: s.domain })), initial: sp.initial, assignments, next: sp.next, ...interaction };
    };
    const page = tableOf(sp, o.interaction, o.interactionValues);
    traceStage('laid out', { target: t, assignments: page.assignments.length, interactionStates: page.interaction?.levels.reduce((n, l) => n + l.states.length, 0) ?? 0 });
    const r = o.readiness;
    if (r.kind === 'blocked') throw new Error(`${component}: ${t} is emitted but its output state is blocked`);
    const readiness = r.kind === 'ready' ? { kind: 'ready' as const } : { kind: 'analysis-only' as const, reason: r.reason };
    if (plan && systemFonts === null) throw new Error(`${component}: a layout plan records the text a target's system fonts shape, and the export was given no system fonts`);
    if (o.anim !== undefined && !plan) throw new Error(`${component}: ${t} has transitions or animations, which a phone runs only with a layout plan`);
    const animTables = plan && o.anim !== undefined ? animTablesOf(o.anim) : undefined;
    // A factored page's tables are composed over its combinations (state-groups.ts composedAnim), which leaves out empty ones.
    const animated = animTables !== undefined && (o.groups !== undefined || animatesAnything(animTables)) ? { anim: animTables } : {};
    const planOf = (program: StateProgram, ip: InteractionProgram | undefined, densities: readonly DensityResult[] | undefined): MarklessPlan | null =>
      plan && systemFonts !== null ? marklessPlan(t, program, (dpr) => systemFonts(t, dpr), [...inputFaces.keys()], new Map(inputFonts.map((f) => [registerFace(f.bytes), f.bytes])), d.viewport.height, ip, densities, checksHeights(o), o.fontFallbacks ?? {}, reachOf(t)) : null;
    // Factored states without workers: the one recording of every table's variants, here.
    if (plan && systemFonts !== null && o.groups !== undefined && !recorded.has(t)) {
      const all = recordedProgram(o);
      recorded.set(t, reachOf(t).densities.map((dpr): DensityResult => {
        try {
          return { density: recordDensity(t, all, systemFonts(t, dpr), [...inputFaces.keys()], new Map(inputFonts.map((f) => [registerFace(f.bytes), f.bytes])), dpr, d.viewport.height, recordedHeights(o), o.fontFallbacks ?? {}, reachOf(t)) };
        } catch (e) {
          return densityError(e);
        }
      }));
    }
    const pagePlan = planOf(sp, o.interaction, recorded.get(t));
    // Factored states: each group's table beside the page's, which holds the initial assignment; a node shows its owner's record.
    // One plan lays every table out; a group's entries follow the page's, so a phone combines its tables' variants.
    const groupPlans = o.groups?.map((g) => ({ plan: planOf(g.program, g.interaction, recorded.get(t)), owned: g.owned })) ?? [];
    const merged = pagePlan === null || groupPlans.length === 0 ? pagePlan : mergedPlan(pagePlan, groupPlans.map((g) => ({ plan: g.plan as MarklessPlan, owned: g.owned })));
    const laidOut = merged === null ? {} : reachOf(t) === PLAN_REACHES.phone[t] ? { plan: merged } : { plan: merged, planReach: reachOf(t) };
    // A fallback face the plan's other widths find: the export's own provider finds it again, to describe it.
    for (const density of merged === null ? [] : merged.densities) {
      for (const c of density.fallbacks ?? []) {
        const [face, text, start, end, script, language, got] = c as [string, string, number, number, string, string, string];
        if (!isSystemFace(got) || systemUsed.get(got)?.[t] !== undefined) continue;
        if (system === null || system.shaper.fallback(o.fontFallbacks?.[face] ?? face, text, start, end, script, language) !== got) throw new Error(`${component}: ${t}'s plan falls back from ${face} to ${got}, which the export's fonts do not`);
        useSystem(got);
      }
    }
    const groups = o.groups === undefined ? {} : {
      groups: o.groups.map((g, k): ExportGroup => {
        const table = tableOf(g.program, g.interaction, g.interactionValues, g.owned);
        // A group's interaction states lay out as plan assignments after its own entries, which follow the tables before it.
        const first = merged?.groups?.[k]?.first ?? 0;
        const interaction = table.interaction === undefined ? {} : { interaction: { levels: table.interaction.levels.map((l) => (l.planAssignments === undefined ? l : { ...l, planAssignments: l.planAssignments.map((x) => x + first) })) } };
        return { groupStates: g.states, owned: g.owned, ...table, ...interaction, ...(g.bandClasses === undefined ? {} : { bandClasses: g.bandClasses }), ...(plan && g.anim !== undefined ? { anim: animTablesOf(g.anim) } : {}) };
      }),
    };
    const { interaction: pageInteraction, ...own } = page;
    targets[t] = { backend: o.backend, viewport: d.viewport, dpr: d.dpr, readiness, ...own, ...exportBands(o), ...laidOut, ...animated, ...(pageInteraction === undefined ? {} : { interaction: pageInteraction }), ...groups };
  }
  // A system face that is no fallback carries every target's face, though one target's runs alone may name it: an author font
  // falls back to system-ui, whose iOS face has the glyph and whose Android face falls back again.
  for (const [id, entry] of systemUsed) {
    if (isFallbackFace(id) || systemFonts === null) continue;
    for (const t of Object.keys(targets) as NativeStyleTarget[]) {
      if (entry[t] !== undefined) continue;
      const { platform: _platform, ...descriptor } = systemFonts(t, devices[t].dpr).descriptor(id);
      entry[t] = descriptor;
    }
  }
  const files = vendoredFaces();
  return {
    schema: Object.values(targets).some((x) => x?.groups !== undefined) ? NATIVE_STYLE_EXPORT_SCHEMA_GROUPS : NATIVE_STYLE_EXPORT_SCHEMA,
    units: 'device px; frames relative to the parent box',
    compiler: styles.digest,
    component,
    source,
    warnings: [
      ...styles.diagnostics.filter((x) => x.severity !== 'error').map((x) => ({ code: x.code, message: x.message })),
      ...[...undecided].map((message) => ({ code: 'DRAGON_PAGE_SCROLL_UNDECIDED', message })),
    ],
    fonts: [...faces].sort().map((id) => {
      const file = inputFaces.get(id);
      if (file !== undefined) return { id, file, from: 'input' as const };
      const vendored = files.get(id);
      if (vendored === undefined) throw new Error(`${component}: face ${id} is not a vendored font`);
      return { id, file: vendored };
    }),
    ...(systemUsed.size === 0 ? {} : { systemFonts: [...systemUsed.values()].sort((a, b) => (String(a['id']) < String(b['id']) ? -1 : 1)) as unknown as SystemFontEntry[] }),
    targets,
  };
}

/** A plan's blocks of entries: the page table's, then each group's (factored states); without groups, one block of every entry. */
export function planTables(plan: MarklessPlan): { readonly first: number; readonly count: number; readonly group: number | null }[] {
  const groups = plan.groups ?? [];
  if (groups.length === 0) return [{ first: 0, count: plan.assignments.length, group: null }];
  return [{ first: 0, count: (groups[0] as { first: number }).first, group: null }, ...groups.map((g, k) => ({ first: g.first, count: g.count, group: k }))];
}

const DASH_STYLES: ReadonlySet<string> = new Set(['dashed', 'dotted']);

/** ExportTarget planSameLayout over a target's plan as it stands, or undefined without a plan. */
export function samePlanLayout(x: Pick<ExportTarget, 'plan' | 'planNames' | 'groups'>): number[] | undefined {
  const plan = x.plan;
  if (plan === undefined) return undefined;
  const variantIds = new Map<string, number>();
  const variantOf = plan.variants.map((v, i) => {
    const key = JSON.stringify(v);
    const seen = variantIds.get(key);
    if (seen !== undefined) return seen;
    variantIds.set(key, i);
    return i;
  });
  const out: number[] = plan.assignments.map((_, e) => e);
  for (const table of planTables(plan)) {
    const names = table.group === null ? x.planNames : x.groups?.[table.group]?.planNames;
    const firstOf = new Map<string, number>();
    for (let e = table.first; e < table.first + table.count; e++) {
      const entry = plan.assignments[e] as PlanAssignment;
      // A border with no dashed or dotted side gives the layout answer nothing (harness.ts planDashed); any other field counts.
      const dashed = entry.dashed.filter((d) => (d[1] as readonly string[]).some((s) => DASH_STYLES.has(s)));
      const key = JSON.stringify([{ ...entry, variant: variantOf[entry.variant], dashed }, names?.[e - table.first] ?? []]);
      const seen = firstOf.get(key);
      if (seen === undefined) firstOf.set(key, e);
      else out[e] = seen;
    }
  }
  return out;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * A target without groups, with a plan: the interaction states that give the same plan entry and names share one, which their
 * levels' `planAssignments` name, as a factored target's do (state-groups.ts pooled). The assignments keep their own entries.
 */
function sharedPlanEntries(x: ExportTarget): ExportTarget {
  const plan = x.plan;
  if (plan === undefined || x.interaction === undefined) return x;
  const own = x.assignments.length;
  const entries = plan.assignments.slice(0, own);
  const names = (x.planNames ?? []).slice(0, own);
  const seen = new Map<string, number>();
  const shared = (e: number): number => {
    const entry = plan.assignments[e] as PlanAssignment;
    const renamed = x.planNames?.[e] ?? [];
    const key = JSON.stringify([entry, renamed]);
    let k = seen.get(key);
    if (k === undefined) {
      k = entries.push(entry) - 1;
      names.push(renamed);
      seen.set(key, k);
    }
    return k;
  };
  const levels = x.interaction.levels.map((l) => (l.planAssignments === undefined ? l : { ...l, planAssignments: l.planAssignments.map(shared) }));
  const out = { ...x, plan: { ...plan, assignments: entries }, ...(x.planNames === undefined ? {} : { planNames: names }), interaction: { ...x.interaction, levels } };
  return x.planSameLayout === undefined ? out : { ...out, planSameLayout: samePlanLayout(out) as number[] };
}

/** A target as sharedPlanEntries wrote it, with a plan entry and names again for each interaction state, after the assignments'. */
function unsharedPlanEntries(x: Record<string, unknown>, fail: (what: string) => never): Record<string, unknown> {
  const plan = x['plan'] as { assignments?: unknown } | undefined;
  const interaction = x['interaction'] as { levels?: unknown } | undefined;
  if (x['groups'] !== undefined || !isRecord(plan) || !isRecord(interaction) || !Array.isArray(plan.assignments) || !Array.isArray(interaction.levels) || !Array.isArray(x['assignments'])) return x;
  const entries = plan.assignments as unknown[];
  const names = x['planNames'] as unknown[] | undefined;
  const own = (x['assignments'] as unknown[]).length;
  const full = entries.slice(0, own);
  const fullNames = names?.slice(0, own);
  const levels = (interaction.levels as unknown[]).map((l, i) => {
    if (!isRecord(l) || l['planAssignments'] === undefined) return l;
    if (!Array.isArray(l['planAssignments'])) fail(`level ${i}'s planAssignments is not a list`);
    return {
      ...l,
      planAssignments: (l['planAssignments'] as unknown[]).map((k) => {
        if (typeof k !== 'number' || !Number.isInteger(k) || k < own || k >= entries.length) fail(`level ${i} names plan entry ${String(k)}, which is no interaction state's entry`);
        fullNames?.push(names?.[k as number]);
        return full.push(entries[k as number]) - 1;
      }),
    };
  });
  const out = { ...x, plan: { ...plan, assignments: full }, ...(fullNames === undefined ? {} : { planNames: fullNames }), interaction: { ...interaction, levels } };
  return x['planSameLayout'] === undefined ? out : { ...out, planSameLayout: samePlanLayout(out as unknown as ExportTarget) };
}

/**
 * An export as its file holds it. A target without groups writes each distinct node of its interaction states once, in
 * `interactionNodes`, and each state's `nodes` as indices into it: a state repeats most of its assignment's nodes, and a page with
 * many states and elements written whole passes any string a reader can hold. Its states share plan entries (sharedPlanEntries).
 * A target with groups is already slim, but for its product's interaction levels: one per combination, and most combinations
 * share one, so it writes each distinct level once, in `product.interaction.pool`, and `levels` as indices into it. Throws, with
 * the stack, when the JSON passes exportByteBound.
 */
export function serializeNativeStyleExport(e: NativeStyleExport, space?: number): string {
  const budget = byteBudget(e.component);
  const pooledProduct = (t: string, x: ExportTarget): ExportTarget => {
    const levels = x.product?.interaction?.levels;
    if (levels === undefined) return x;
    const pool: ProductLevel[] = [];
    const at = new Map<string, number>();
    const index = levels.map((l, i) => {
      const key = JSON.stringify(l);
      let k = at.get(key);
      if (k === undefined) {
        k = pool.push(l) - 1;
        at.set(key, k);
        budget.add(l, `${t}'s product combination ${i} interaction level`);
      }
      return k;
    });
    traceStage('pooled', { target: t, combinations: levels.length, distinctLevels: pool.length });
    return { ...x, product: { ...x.product, interaction: { levels: index, pool } } } as unknown as ExportTarget;
  };
  const targets = Object.fromEntries(Object.entries(e.targets).map(([t, whole]) => {
    if (whole !== undefined && whole.groups !== undefined) return [t, pooledProduct(t, whole)];
    if (whole === undefined || whole.interaction === undefined) return [t, whole];
    const x = sharedPlanEntries(whole);
    if (x.interaction === undefined) return [t, x];
    const pool: ExportNode[] = [];
    const at = new Map<string, number>();
    const indexOf = (n: ExportNode, label: string): number => {
      const key = JSON.stringify(n);
      let k = at.get(key);
      if (k === undefined) {
        k = pool.push(n) - 1;
        at.set(key, k);
        budget.add(n, `${t}'s ${label}`);
      }
      return k;
    };
    const levels = x.interaction.levels.map((l, i) => ({ ...l, states: l.states.map((st, k) => ({ ...st, nodes: st.nodes.map((n) => indexOf(n, `assignment ${i} interaction state ${k}`)) })) }));
    traceStage('interned', { target: t, states: levels.reduce((n, l) => n + l.states.length, 0), distinctNodes: pool.length });
    return [t, { ...x, interactionNodes: pool, interaction: { ...x.interaction, levels } }];
  }));
  const text = JSON.stringify({ ...e, targets }, null, space);
  if (text.length > exportByteBound()) throw new Error(`${e.component}: the export is ${(text.length / 1e6).toFixed(1)} MB of JSON, past the ${(exportByteBound() / 1e6).toFixed(0)} MB bound (DRAGON_EXPORT_MAX_MB)`);
  traceStage('serialized', { bytes: text.length });
  return text;
}

/** A grouped target as serializeNativeStyleExport wrote it, with each product combination's interaction level again its own. */
function expandedProduct(x: Record<string, unknown>, fail: (what: string) => never): Record<string, unknown> {
  const product = x['product'];
  if (!isRecord(product) || !isRecord(product['interaction']) || product['interaction']['pool'] === undefined) return x;
  const { levels, pool } = product['interaction'] as { levels?: unknown; pool?: unknown };
  if (!Array.isArray(pool) || !Array.isArray(levels)) fail('product.interaction is not levels and a pool');
  const level = (k: unknown): unknown => (typeof k === 'number' && k in (pool as unknown[]) ? (pool as unknown[])[k] : fail(`a product combination names interaction level ${String(k)}, which the pool has not`));
  return { ...x, product: { ...product, interaction: { levels: (levels as unknown[]).map(level) } } };
}

/** A target as serializeNativeStyleExport wrote it, with each interaction state's nodes again its own. */
function expandedTarget(written: Record<string, unknown>, fail: (what: string) => never): Record<string, unknown> {
  const x = expandedProduct(written, fail);
  const pool = x['interactionNodes'];
  if (pool === undefined) return x;
  if (!Array.isArray(pool)) fail('interactionNodes is not a list');
  const { interactionNodes: _pool, ...rest } = x;
  const interaction = rest['interaction'] as { levels: { states: { nodes: unknown[] }[] }[] } | undefined;
  if (interaction === undefined) fail('interactionNodes without interaction states');
  const node = (k: unknown): unknown => (typeof k === 'number' && k in (pool as unknown[]) ? (pool as unknown[])[k] : fail(`an interaction state names node ${String(k)}, which interactionNodes has not`));
  return { ...rest, interaction: { ...interaction, levels: (interaction as { levels: { states: { nodes: unknown[] }[] }[] }).levels.map((l) => ({ ...l, states: l.states.map((st) => ({ ...st, nodes: st.nodes.map(node) })) })) } };
}

/** An export read from a file, with every field a comparison reads checked; anything malformed is refused, naming where. */
export function parseNativeStyleExport(text: string): NativeStyleExport {
  const fail = (what: string): never => {
    throw new Error(`native style export: ${what}`);
  };
  const read: unknown = JSON.parse(text);
  const v: unknown = isRecord(read) && isRecord(read['targets']) ? { ...read, targets: Object.fromEntries(Object.entries(read['targets']).map(([t, x]) => [t, isRecord(x) ? unsharedPlanEntries(expandedTarget(x, fail), fail) : x])) } : read;
  if (!isRecord(v) || (v['schema'] !== NATIVE_STYLE_EXPORT_SCHEMA && v['schema'] !== NATIVE_STYLE_EXPORT_SCHEMA_GROUPS)) fail(`not ${NATIVE_STYLE_EXPORT_SCHEMA} or ${NATIVE_STYLE_EXPORT_SCHEMA_GROUPS}`);
  const grouped = (v as Record<string, unknown>)['schema'] === NATIVE_STYLE_EXPORT_SCHEMA_GROUPS;
  const o = v as Record<string, unknown>;
  if (typeof o['component'] !== 'string') fail('component is not a string');
  if (!Array.isArray(o['fonts']) || !o['fonts'].every((f) => isRecord(f) && typeof f['id'] === 'string' && typeof f['file'] === 'string' && (f['from'] === undefined || f['from'] === 'input'))) fail('fonts is not a list of { id, file, from? "input" }');
  if (o['systemFonts'] !== undefined) {
    if (!Array.isArray(o['systemFonts'])) fail('systemFonts is not a list');
    for (const e of o['systemFonts'] as unknown[]) {
      if (!isRecord(e) || typeof e['id'] !== 'string') fail(`a systemFonts entry has no id: ${JSON.stringify(e)}`);
      const entry = e as Record<string, unknown>;
      const ios = entry['ios'];
      const face = isRecord(ios) ? ios['face'] : undefined;
      const isFace = (f: unknown): boolean =>
        isRecord(f) &&
        ((f['kind'] === 'system' && isNumber(f['weight']) && ['default', 'serif', 'monospaced'].includes(f['design'] as string)) ||
          (f['kind'] === 'name' && typeof f['postScriptName'] === 'string') ||
          (f['kind'] === 'data' && typeof f['sha256'] === 'string') ||
          (f['kind'] === 'cascade' && isFace(f['base']) && typeof f['text'] === 'string' && typeof f['postScriptName'] === 'string'));
      const faceOk = isFace(face);
      if (ios !== undefined && !faceOk) fail(`systemFonts ${String(entry['id'])}: ios is not a Core Text face`);
      const android = entry['android'];
      if (android !== undefined && !(isRecord(android) && typeof android['file'] === 'string' && Number.isInteger(android['index']) && typeof android['sha256'] === 'string')) fail(`systemFonts ${String(entry['id'])}: android is not a file, index and sha256`);
    }
  }
  if (!isRecord(o['targets'])) fail('targets is not an object');
  for (const [t, x] of Object.entries(o['targets'] as Record<string, unknown>)) {
    if (!(t in EXPORT_DEVICES)) fail(`target ${t} is neither ios nor android`);
    if (!isRecord(x)) fail(`${t} is not an object`);
    const target = x as Record<string, unknown>;
    if (!isNumber(target['dpr']) || target['dpr'] <= 0) fail(`${t}: dpr is not a positive number`);
    const viewport = target['viewport'];
    if (!isRecord(viewport) || !isNumber(viewport['width']) || !isNumber(viewport['height']) || viewport['width'] <= 0 || viewport['height'] <= 0) fail(`${t}: viewport is not a positive size`);
    const tableStates = (x: Record<string, unknown>, at: string): void => {
      if (!Array.isArray(x['states']) || !x['states'].every((s) => isRecord(s) && typeof s['key'] === 'string' && Array.isArray(s['domain']))) fail(`${at}: states is not a list of keys and domains`);
    };
    tableStates(target, t);
    const bands = target['bands'];
    if (bands !== undefined) {
      if (!isRecord(bands) || !Array.isArray(bands['atoms']) || !bands['atoms'].every(isRecord) || !Array.isArray(bands['bands']) || !Array.isArray(bands['conditions'])) fail(`${t}: bands is not atoms, bands and conditions`);
      const b = bands as { atoms: unknown[]; bands: unknown[]; conditions: unknown[] };
      if (b.bands.length === 0 || !b.bands.every((r) => Array.isArray(r) && r.length === b.atoms.length && r.every((x) => typeof x === 'boolean'))) fail(`${t}: a band is not one truth value per atom`);
      if (b.conditions.length !== b.bands.length || !b.conditions.every((c) => typeof c === 'string')) fail(`${t}: conditions are not one string per band`);
    }
    const tableAssignments = (table: Record<string, unknown>, t: string, slim = false): void => {
    if (!Array.isArray(table['assignments'])) fail(`${t}: assignments is not a list`);
    (table['assignments'] as unknown[]).forEach((a, i) => {
      if (!isRecord(a) || !isRecord(a['values']) || !Array.isArray(a['nodes'])) fail(`${t}: assignment ${i} is not values and nodes`);
      const { values, nodes } = a as { values: Record<string, unknown>; nodes: unknown[] };
      for (const [k, x] of Object.entries(values)) if (!isScalar(x)) fail(`${t}: assignment ${i} gives ${k} a value that is not a scalar`);
      const ids = new Set<string>();
      for (const n of nodes) {
        if (!isRecord(n) || typeof n['id'] !== 'string' || !(n['parent'] === null || typeof n['parent'] === 'string') || typeof n['kind'] !== 'string') fail(`${t}: assignment ${i} has a node without an id, parent and kind: ${JSON.stringify(n)}`);
        const node = n as Record<string, unknown>;
        const frame = node['frame'];
        if (frame !== null && !(isRecord(frame) && (['x', 'y', 'width', 'height'] as const).every((k) => isNumber(frame[k])))) fail(`${t}: assignment ${i} node ${String(node['id'])} has a frame that is not null or x, y, width and height`);
        if (ids.has(node['id'] as string)) fail(`${t}: assignment ${i} lists node ${String(node['id'])} twice`);
        ids.add(node['id'] as string);
      }
      if (!slim) {
        for (const n of nodes as { id: string; parent: string | null }[]) if (n.parent !== null && !ids.has(n.parent)) fail(`${t}: assignment ${i} node ${n.id} has parent ${n.parent}, which is not one of its nodes`);
        return;
      }
      // A slim group's node hangs from a parent the page may give: its parent's children are listed in order.
      const order = (a as Record<string, unknown>)['order'];
      if (!isRecord(order) || !Object.values(order).every((l) => Array.isArray(l) && l.every((x) => typeof x === 'string'))) fail(`${t}: assignment ${i} has no order of its nodes' siblings`);
      for (const n of nodes as { id: string; parent: string | null; frame: unknown }[]) if (n.parent !== null && n.frame !== null && !((order as Record<string, string[]>)[n.parent] ?? []).includes(n.id)) fail(`${t}: assignment ${i} node ${n.id} is not in the order of its parent ${n.parent}`);
    });
    };
    tableAssignments(target, t);
    const groups = target['groups'];
    if (groups !== undefined) {
      if (!grouped) fail(`${t}: groups are only in a ${NATIVE_STYLE_EXPORT_SCHEMA_GROUPS} export`);
      if (!Array.isArray(groups) || groups.length === 0) fail(`${t}: groups is not a list of tables`);
      const owners = new Map<string, number>();
      (groups as unknown[]).forEach((g, k) => {
        const at = `${t} group ${k}`;
        if (!isRecord(g)) return fail(`${at} is not an object`);
        tableStates(g, at);
        tableAssignments(g, at, true);
        const keys = new Set((g['states'] as { key: string }[]).map((s) => s.key));
        if (!Array.isArray(g['groupStates']) || g['groupStates'].length === 0 || !g['groupStates'].every((s) => typeof s === 'string' && keys.has(s))) fail(`${at}: groupStates is not a list of its states' keys`);
        if (!Array.isArray(g['owned']) || !g['owned'].every((x) => typeof x === 'string' && (x.startsWith('node:') || x.startsWith('box:')))) fail(`${at}: owned is not a list of node: and box: ids`);
        for (const x of g['owned'] as string[]) {
          const other = owners.get(x);
          if (other !== undefined) fail(`${at}: ${x} is owned by group ${other} too`);
          owners.set(x, k);
        }
      });
    }
  }
  if (grouped && !Object.values(o['targets'] as Record<string, unknown>).some((x) => isRecord(x) && x['groups'] !== undefined)) fail(`a ${NATIVE_STYLE_EXPORT_SCHEMA_GROUPS} export has no target with groups`);
  return v as NativeStyleExport;
}
