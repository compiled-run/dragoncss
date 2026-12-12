// The layout plan of a Markless export: what a phone needs to lay a page out again at its own size with Dragon's translated engine
// (harness.ts runMarklessLayout). Per assignment its engine input variant, dashed borders and scroll containers; per ratio the text
// shaping the build measured, recorded at every root width a device in its reach (PLAN_REACHES) can have, so the device never shapes text.
// The text is recorded at one viewport height: a page whose text changes with the height is refused.
import { pathToFileURL } from 'node:url';
import type { CalcExpr, ControlBox, FontData, FontLengths, FontMetrics, FontSpec, GlyphShaper, InlineChild, LayoutBox, LayoutInput, LayoutStyle, LineHeightValue, ReplacedLeaf, TextMeasurer } from '@dragon/layout';
import type { LineEdges } from '@dragon/layout';
import { layoutForPlan } from '@dragon/layout';
import type { InteractionProgram, NativeProgram, NativeStyleTarget, StateProgram } from 'dragon';
import { interactionProgramAt, programAt } from 'dragon';
import type { DensityResult } from './markless-plan-workers.ts';
import type { SlotField, SlotRefusal, SlotWrite } from './markless-slots.ts';
import { repoPath } from './paths.ts';
import type { MeasurerRecorder } from './system-fonts/measurer.ts';
import { systemFaceData, systemMeasurer } from './system-fonts/measurer.ts';
import type { SystemFonts } from './system-fonts/provider.ts';

// The harness is loaded by path at run time, as cli/paint-vectors.ts does: it is written in the translator subset, outside this package.
const harness = (await import(pathToFileURL(repoPath('packages/translate/harness/harness.ts')).href)) as { checkMarklessPlan(line: string): string; runMarklessLayout(line: string): string; runMarklessRowsLayout(line: string, shaper: GlyphShaper): string };
const host = (await import(pathToFileURL(repoPath('packages/translate/harness/host.ts')).href)) as { bitsHex(x: number): string; hexBits(s: string): number };
export const hexBits = (s: string): number => host.hexBits(s);

export const MARKLESS_PLAN_VERSION = 'dragon.markless-plan/1';

/** The ratios a target's phones draw at, each with its own recorded shaping (glyph positions are rounded to device px). */
export const PLAN_DENSITIES: { readonly [T in NativeStyleTarget]: readonly number[] } = { ios: [2, 3], android: [2, 2.625, 2.75, 3, 3.5] };

/** The root widths in CSS px whose text the plan records: phones and tablets, portrait and landscape. */
export const PLAN_WIDTHS = { min: 320, max: 1400 } as const;
/** The viewport heights in CSS px at which the plan's text must be the text recorded at the export's height. */
export const PLAN_HEIGHTS = { min: 320, max: 1400 } as const;

/** How far one target's plan reaches: the ratios it records text at, the root widths it records, and the heights its text is checked at. */
export type PlanReach = { readonly densities: readonly number[]; readonly widths: { readonly min: number; readonly max: number }; readonly heights: { readonly min: number; readonly max: number } };
/** The phones' and tablets' reach of each target: every plan has it unless its build asks for another. */
const PHONE_REACH: { readonly [T in NativeStyleTarget]: PlanReach } = {
  ios: { densities: PLAN_DENSITIES.ios, widths: PLAN_WIDTHS, heights: PLAN_HEIGHTS },
  android: { densities: PLAN_DENSITIES.android, widths: PLAN_WIDTHS, heights: PLAN_HEIGHTS },
};
/**
 * The reaches a build can ask for. mac: the iOS target in a Mac window (Mac Catalyst), on 1x and 2x displays, at window sizes up to
 * 2560 x 1600 css px; its Android plan is the phones'.
 */
export const PLAN_REACHES = {
  phone: PHONE_REACH,
  mac: { ios: { densities: [1, 2], widths: { min: 320, max: 2560 }, heights: { min: 320, max: 1600 } }, android: PHONE_REACH.android },
} as const satisfies Readonly<Record<string, { readonly [T in NativeStyleTarget]: PlanReach }>>;
export type PlanReachName = keyof typeof PLAN_REACHES;

export type PlanDensity = {
  readonly dpr: number;
  readonly calls: readonly (readonly unknown[])[];
  /** Only when the text falls back: each fallback call [face, text, start, end, script, language] with the face it gave ('' for none). */
  readonly fallbacks?: readonly (readonly unknown[])[];
  /** [family, size] when the engine's own metrics apply, [family, size, ascent, descent, lineGap, normalGapAbove] otherwise. */
  readonly metrics: readonly (readonly unknown[])[];
  readonly lengths: readonly (readonly unknown[])[];
};
export type PlanAssignment = {
  readonly variant: number;
  /** Each box with border-styles and border-colors writes: [id, styles, rgba per side]. */
  readonly dashed: readonly (readonly unknown[])[];
  readonly scroll: readonly string[];
  /** Only when the assignment has one: each themed checkbox (a checkbox write), whose marks the device layout returns. */
  readonly checkboxes?: readonly string[];
  /** Only for an input with slots: the style fields and write numbers that follow them (markless-slots.ts). */
  readonly slotFields?: readonly SlotField[];
  readonly slotWrites?: readonly SlotWrite[];
  readonly slotRefusals?: readonly SlotRefusal[];
};

/** The device's reader of a plan (harness.ts checkMarklessPlan): ["ok"] or the first part it cannot read. */
export const checkPlan = (line: string): string => harness.checkMarklessPlan(line);

/** The phone's layout of a plan's assignment at these slot values (harness.ts runMarklessLayout), parsed. */
export function slottedLayout(plan: MarklessPlan, assignment: number, viewport: { readonly width: number; readonly height: number }, dpr: number, slots: readonly number[]): readonly unknown[] {
  const line = { assignment, dpr, viewport, safeArea: { top: 0, right: 0, bottom: 0, left: 0 }, plan, slots: slots.map((v) => host.bitsHex(v)) };
  return JSON.parse(harness.runMarklessLayout(JSON.stringify(line))) as readonly unknown[];
}
/** The phone's answer for each entry of a plan (harness.ts runMarklessLayout), as the text it returns; the plan is written once. */
export function planAnswers(plan: MarklessPlan, dpr: number, slots: readonly number[]): (assignment: number, viewport: { readonly width: number; readonly height: number }) => string {
  const planJson = JSON.stringify(plan);
  const slotsJson = plan.slots === undefined ? '' : `,"slots":${JSON.stringify(slots.map((v) => host.bitsHex(v)))}`;
  return (assignment, viewport) => harness.runMarklessLayout(`{"assignment":${assignment},"dpr":${dpr},"viewport":${JSON.stringify(viewport)},"safeArea":{"top":0,"right":0,"bottom":0,"left":0},"plan":${planJson}${slotsJson}}`);
}

/**
 * The phone's answer for each entry of a plan with lists (harness.ts runMarklessRowsLayout), each list whose box the entry's tree
 * has holding one row laid out from the entry itself, as a host lays the rows of the assignment an entry shows; a list whose box
 * an arm hides gets no rows, as on the host.
 */
export function planRowsAnswers(plan: MarklessPlan, dpr: number, slots: readonly number[], repeats: readonly { readonly id?: string; readonly parent: string; readonly template: readonly string[]; readonly in?: string }[], shaper: GlyphShaper): (assignment: number, viewport: { readonly width: number; readonly height: number }) => string {
  // A list inside another list's row hangs from the copy of its parent in that row's one row ("a"), and so on outwards.
  const inOf = new Map(repeats.flatMap((r) => (r.id === undefined || r.in === undefined ? [] : [[r.id, r.in] as const])));
  const copyOf = (r: (typeof repeats)[number]): string => {
    let suffix = '';
    for (let at = r.in; at !== undefined; at = inOf.get(at)) suffix += '@a';
    return `${r.parent}${suffix}`;
  };
  const planJson = JSON.stringify(plan);
  const hex = slots.map((v) => host.bitsHex(v));
  const slotsJson = plan.slots === undefined ? '' : `,"slots":${JSON.stringify(hex)}`;
  const boxIds = new Map<number, Set<string>>();
  const idsOf = (variant: number): Set<string> => {
    const known = boxIds.get(variant);
    if (known !== undefined) return known;
    const ids = new Set<string>();
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) for (const item of v) walk(item);
      else if (v !== null && typeof v === 'object') {
        const box = v as Record<string, unknown>;
        if (typeof box['id'] === 'string') ids.add(box['id']);
        for (const child of Object.values(box)) walk(child);
      }
    };
    walk((plan.variants[variant] as { readonly root: unknown }).root);
    boxIds.set(variant, ids);
    return ids;
  };
  return (assignment, viewport) => {
    const shown = idsOf((plan.assignments[assignment] as { readonly variant: number }).variant);
    const row = { key: 'a', assignment, texts: [], ...(plan.slots === undefined ? {} : { slots: hex }) };
    const held = (r: (typeof repeats)[number] | undefined): boolean => r === undefined || (shown.has(r.parent) && held(r.in === undefined ? undefined : repeats.find((o) => o.id === r.in)));
    const rows = repeats.map((r) => ({ parent: copyOf(r), template: r.template, rows: held(r) ? [row] : [] }));
    return harness.runMarklessRowsLayout(`{"assignment":${assignment},"dpr":${dpr},"viewport":${JSON.stringify(viewport)},"safeArea":{"top":0,"right":0,"bottom":0,"left":0},"plan":${planJson}${slotsJson},"rows":${JSON.stringify(rows)}}`, shaper);
  };
}

export type MarklessPlan = {
  readonly version: typeof MARKLESS_PLAN_VERSION;
  readonly faces: readonly { readonly id: string; readonly data: FontData }[];
  readonly densities: readonly PlanDensity[];
  readonly variants: StateProgram['variants'];
  readonly assignments: readonly PlanAssignment[];
  /** Only for an input with slots: each slot's id and type, in the order the line gives their values; the phone refuses a fraction for an integer slot. */
  readonly slots?: readonly (readonly [id: string, type: 'number' | 'integer'])[];
  /** The text leaves the build lays out with a text-transform; the phone refuses a page text for one (harness.ts withPageTexts). */
  readonly transformed?: readonly string[];
  /** Of `transformed`, the leaves the build lays out uppercase in every state and band; the phone uppercases a row's text for them (harness.ts rowUppercase). */
  readonly uppercase?: readonly string[];
  /**
   * Factored states: per group, where its table's entries start in assignments and the layout boxes it owns. The phone lays out
   * the page entry's variant with each owned box (and the boxes only its group shows) taken from its group's current entry.
   */
  readonly groups?: readonly PlanGroup[];
};

/** owned: the layout boxes the group gives the page; nodes: the nodes whose plan facts (dashed borders, scrollers, checkboxes) it gives. */
export type PlanGroup = { readonly first: number; readonly count: number; readonly owned: readonly string[]; readonly nodes: readonly string[] };

/**
 * One plan of a target's own table and its groups' (factored states): every table's variants and entries in table order, the text
 * every one of them shapes, and each group's entries and owned boxes. A group's assignment k is plan assignment first + k.
 */
export function mergedPlan(page: MarklessPlan, groups: readonly { readonly plan: MarklessPlan; readonly owned: readonly string[] }[]): MarklessPlan {
  const all = [page, ...groups.map((g) => g.plan)];
  const union = (lists: readonly (readonly (readonly unknown[])[])[]): (readonly unknown[])[] => [...new Map(lists.flat().map((x) => [JSON.stringify(x), x])).values()];
  const densities = page.densities.map((d, i) => {
    const fallbacks = union(all.map((p) => (p.densities[i] as PlanDensity).fallbacks ?? []));
    return { dpr: d.dpr, calls: union(all.map((p) => (p.densities[i] as PlanDensity).calls)), ...(fallbacks.length === 0 ? {} : { fallbacks }), metrics: union(all.map((p) => (p.densities[i] as PlanDensity).metrics)), lengths: union(all.map((p) => (p.densities[i] as PlanDensity).lengths)) };
  });
  const faces = [...new Map(all.flatMap((p) => p.faces).map((f) => [f.id, f])).values()];
  const variants: MarklessPlan['variants'][number][] = [];
  const assignments: PlanAssignment[] = [];
  const out: PlanGroup[] = [];
  all.forEach((p, k) => {
    const at = variants.length;
    variants.push(...p.variants);
    const first = assignments.length;
    const owned = k === 0 ? [] : (groups[k - 1] as { owned: readonly string[] }).owned;
    const idsOf = (prefix: string): string[] => owned.flatMap((o) => (o.startsWith(prefix) ? [o.slice(prefix.length)] : []));
    // A group's entry gives the phone only the dashed borders, scrollers and checkboxes of the nodes it owns (harness.ts groupedParts).
    const facts = new Set(idsOf('node:'));
    const own = (a: PlanAssignment): PlanAssignment => {
      if (k === 0) return a;
      const checkboxes = (a.checkboxes ?? []).filter((id) => facts.has(id));
      const { checkboxes: _c, ...rest } = a;
      return { ...rest, dashed: a.dashed.filter((d) => facts.has(d[0] as string)), scroll: a.scroll.filter((id) => facts.has(id)), ...(checkboxes.length === 0 ? {} : { checkboxes }) };
    };
    assignments.push(...p.assignments.map((a) => ({ ...own(a), variant: a.variant + at })));
    if (k > 0) out.push({ first, count: p.assignments.length, owned: idsOf('box:'), nodes: idsOf('node:') });
  });
  return { ...page, faces, densities, variants, assignments, groups: out };
}

type Write = { readonly kind: string } & Readonly<Record<string, unknown>>;

/** The root widths a device of ratio dpr in `widths` (PLAN_WIDTHS) can have: every whole device px, and every whole CSS px (Chrome on Android). */
export function planWidths(dpr: number, widths: PlanReach['widths'] = PLAN_WIDTHS): number[] {
  const out = new Set<number>();
  for (let px = Math.ceil(widths.min * dpr); px <= Math.floor(widths.max * dpr); px++) out.add(px / dpr);
  for (let w = widths.min; w <= widths.max; w++) out.add(w);
  return [...out].sort((a, b) => a - b);
}

/** The media features whose value changes with the viewport's height. */
export const HEIGHT_FEATURES: ReadonlySet<string> = new Set(['height', 'orientation', 'aspect-ratio']);

/** Whether a calculation reads the viewport's height: vh, vmin or vmax of any size, directly or through a font size it reads. */
function readsHeight(e: CalcExpr): boolean {
  switch (e.kind) {
    case 'viewport':
      return e.axis !== 'width';
    case 'em':
      return readsHeight(e.fontSize);
    case 'font-metric':
      return readsHeight(e.font.specifiedSize);
    case 'lh':
      return readsHeight(e.font.specifiedSize) || (e.lineHeight.kind === 'calc' && readsHeight(e.lineHeight.expr));
    case 'font-percent':
      return readsHeight(e.parent);
    case 'font-calc':
      return readsHeight(e.expr) || readsHeight(e.parent);
    case 'invert':
      return readsHeight(e.term);
    case 'clamp':
      return readsHeight(e.min) || readsHeight(e.value) || readsHeight(e.max);
    case 'sum':
    case 'product':
    case 'min':
    case 'max':
      return e.terms.some(readsHeight);
    case 'px':
    case 'percent':
    case 'number':
    case 'rem':
    case 'env':
    case 'titlebar-area':
    case 'pixels-and-percent':
      return false;
  }
}

const heightIn = (v: { readonly kind: string; readonly expr?: CalcExpr }): boolean => v.kind === 'calc' && v.expr !== undefined && readsHeight(v.expr);

/** Whether a calculation holds a percentage, which resolves against the containing block. */
function readsPercent(e: CalcExpr): boolean {
  switch (e.kind) {
    case 'percent':
    case 'pixels-and-percent':
      return true;
    case 'invert':
      return readsPercent(e.term);
    case 'clamp':
      return readsPercent(e.min) || readsPercent(e.value) || readsPercent(e.max);
    case 'sum':
    case 'product':
    case 'min':
    case 'max':
      return e.terms.some(readsPercent);
    default:
      return false;
  }
}

/** Where a box's block size comes from, for its children: whether it can carry the viewport height, and whether it hands it to them. */
type BlockSizeSource = { readonly carries: boolean; readonly flexOrGrid: boolean };

/**
 * Whether a box's block size can carry the viewport height. Its own vh, vmin or vmax can; an out-of-flow box sized by both insets,
 * a percentage or stretch may size against the initial containing block, the viewport. Otherwise the height reaches it only from
 * its container: through a percentage or stretch, or as a flex or grid item (stretched, grown, or in a row), and only when the
 * container carries it. A block in flow with an auto height takes its height from its content.
 */
function carriesHeight(st: LayoutStyle, container: BlockSizeSource | null): boolean {
  const sizes = [st.height, st.minHeight, st.maxHeight];
  if (sizes.some(heightIn)) return true;
  const fromContainer = sizes.some((v) => v.kind === 'percent' || v.kind === 'stretch' || (v.kind === 'calc' && readsPercent(v.expr)));
  if (st.position === 'absolute' || st.position === 'fixed') return fromContainer || (st.top.kind !== 'auto' && st.bottom.kind !== 'auto') || heightIn(st.top) || heightIn(st.bottom);
  if (container === null) return fromContainer;
  return (fromContainer || container.flexOrGrid) && container.carries;
}

/** A box's block size as its children see it: a grid's rows or row gap in vh, vmin or vmax size its items even when its own height does not. */
function sourceFor(st: LayoutStyle, carries: boolean): BlockSizeSource {
  const rows = st.grid === null ? [] : [...st.grid.templateRows.flatMap((r) => r.sizes), ...st.grid.autoRows, ...(st.grid.autoRepeatRows?.sizes ?? [])];
  const rowsRead = rows.some((t) => (t.kind === 'breadth' && heightIn(t.breadth)) || (t.kind === 'minmax' && (heightIn(t.min) || heightIn(t.max))) || (t.kind === 'fit-content' && heightIn(t.limit))) || heightIn(st.rowGap);
  return { carries: carries || rowsRead, flexOrGrid: st.display === 'flex' || st.display === 'inline-flex' || st.display === 'grid' || st.display === 'inline-grid' };
}

/**
 * Why a page's text may change with the viewport height, or null when Dragon's analysis of its program proves it cannot. The
 * height reaches layout as the initial containing block's height, as vh, vmin and vmax, and through height media features. A
 * block size reaches an inline size, which is all that decides the text shaped, only through an aspect-ratio or a replaced
 * element's ratio whose block size can carry the height (carriesHeight), a multi-line column flex container, column-flow or auto-repeated grid rows, multi-column layout or anchor
 * positioning; a page with none of them and no vh, vmin or vmax in an inline-axis length or a font cannot shape other text at
 * another height.
 */
export function heightDependence(sp: StateProgram, bandFeatures: Iterable<string>): string | null {
  for (const f of bandFeatures) if (HEIGHT_FEATURES.has(f)) return `a media query on ${f}`;
  const font = (f: FontSpec, lineHeight: LineHeightValue): boolean => readsHeight(f.specifiedSize) || heightIn(lineHeight);
  // An aspect-ratio or a replaced element's ratio hands a block size to the inline size only where that block size can carry the height.
  const style = (id: string, st: LayoutStyle, carries: boolean): string | null => {
    if (st.aspectRatio.kind !== 'auto' && carries) return `${id} has an aspect-ratio, and its block size can follow the viewport height`;
    if (st.multicol !== null) return `${id} is a multi-column container`;
    if (st.anchor !== null) return `${id} is anchor-positioned`;
    if ((st.display === 'flex' || st.display === 'inline-flex') && (st.flexDirection === 'column' || st.flexDirection === 'column-reverse') && st.flexWrap !== 'nowrap') return `${id} is a multi-line column flex container`;
    if (st.grid !== null && (st.grid.autoFlow === 'column' || st.grid.autoRepeatRows !== null)) return `${id} places grid items by its rows`;
    const inlineAxis = [st.width, st.minWidth, st.maxWidth, st.left, st.right, st.marginLeft, st.marginRight, st.paddingLeft, st.paddingRight, st.borderLeftWidth, st.borderRightWidth, st.flexBasis, st.columnGap, st.textIndent];
    if (inlineAxis.some(heightIn)) return `${id} has an inline-axis length in vh, vmin or vmax`;
    if (st.grid !== null) {
      const tracks = [...st.grid.templateColumns.flatMap((r) => r.sizes), ...st.grid.autoColumns, ...(st.grid.autoRepeatColumns?.sizes ?? [])];
      for (const t of tracks) if ((t.kind === 'breadth' && heightIn(t.breadth)) || (t.kind === 'minmax' && (heightIn(t.min) || heightIn(t.max))) || (t.kind === 'fit-content' && heightIn(t.limit))) return `${id} has a grid column in vh, vmin or vmax`;
    }
    return null;
  };
  // block: the block container whose line boxes the inline content is in, the containing block of an atomic inline in it.
  const inline = (c: InlineChild, block: BlockSizeSource): string | null => {
    if (font(c.font, c.lineHeight)) return `${c.id} has a font size or line height in vh, vmin or vmax`;
    if (c.kind === 'text') return readsHeight(c.letterSpacing) || readsHeight(c.wordSpacing) ? `${c.id} has spacing in vh, vmin or vmax` : null;
    if (c.kind === 'br') return null;
    const inFlow = { ...block, flexOrGrid: false };
    return style(c.id, c.style, carriesHeight(c.style, inFlow)) ?? c.children.map((k) => inline(k, block)).find((r) => r !== null) ?? null;
  };
  const box = (b: LayoutBox | ControlBox | ReplacedLeaf, container: BlockSizeSource | null): string | null => {
    const carries = carriesHeight(b.style, container);
    if (b.kind === 'replaced') return carries ? `${b.id} is a replaced element, whose size follows its ratio, and its block size can follow the viewport height` : style(b.id, b.style, carries);
    const own = style(b.id, b.style, carries);
    if (own !== null) return own;
    const source = sourceFor(b.style, carries);
    if (b.strut !== null && font(b.strut.font, b.strut.lineHeight)) return `${b.id} has a font size or line height in vh, vmin or vmax`;
    if (b.kind === 'box' && b.marker !== null && font(b.marker.font, b.marker.lineHeight)) return `${b.id}'s marker has a font size in vh, vmin or vmax`;
    if (b.kind === 'control' && 'font' in b.control && font(b.control.font, b.control.lineHeight)) return `${b.id} has a font size or line height in vh, vmin or vmax`;
    // A select is as wide as its widest option, whose text is not among its children.
    if (b.kind === 'control' && b.control.kind === 'select-menulist') for (const o of b.control.options) {
      const r = inline(o, source);
      if (r !== null) return r;
    }
    for (const c of b.children) {
      const r = c.kind === 'box' || c.kind === 'control' || c.kind === 'replaced' ? box(c, source) : inline(c, source);
      if (r !== null) return r;
    }
    return null;
  };
  for (const v of sp.variants) {
    const r = box(v.root as LayoutBox, null);
    if (r !== null) return r;
  }
  return null;
}

/** Told of every layout a recording makes; a plan worker counts them, so its pool tells a stopped worker from a slow one. */
export const recordingProgress: { onLayout: () => void } = { onLayout: () => {} };

/** What a recording threw, as a result that crosses to the thread that reads it. */
export const densityError = (e: unknown): DensityResult => (e instanceof Error ? { error: e.message, name: e.name, ...(e.stack === undefined ? {} : { stack: e.stack }) } : { error: String(e) });

/** The error a failed recording threw, rebuilt with its own name and stack, which name where it threw (a worker's too). */
export function densityThrown(r: Extract<DensityResult, { readonly error: string }>): Error {
  const e = new Error(r.error);
  if (r.name !== undefined) e.name = r.name;
  if (r.stack !== undefined) e.stack = r.stack;
  return e;
}

/**
 * One ratio's recording: every variant at every root width of the reach, then checked at the reach's heights. A layout whose
 * measuring calls cannot change with the root width (layout's widthDependence) stands for every width; a line edge shaped again where
 * the text is not safe to break does not count, since the layout shapes each such edge any width could (layoutForPlan 'shape').
 * DRAGON_PLAN_WIDTHS=every lays out each width with no edge shaped ahead, the export the default's must contain; =check records as
 * the default does, then lays out each width and throws at a call the recording lacks; =first trusts every first layout, the planted
 * fault =every's bytes catch; =trust shapes no edge ahead and then checks as =check does, the planted fault that check must catch.
 */
export function recordDensity(t: NativeStyleTarget, sp: StateProgram, system: SystemFonts, bundled: readonly string[], authorFiles: ReadonlyMap<string, Uint8Array>, dpr: number, height: number, checkHeights = true, familyFallbacks: Readonly<Record<string, string>> = {}, reach: PlanReach = PHONE_REACH[t]): PlanDensity {
  const widthsMode = process.env['DRAGON_PLAN_WIDTHS'];
  const calls = new Map<string, readonly unknown[]>();
  const fallbacks = new Map<string, readonly unknown[]>();
  const metrics = new Map<string, readonly unknown[]>();
  const lengths = new Map<string, readonly unknown[]>();
  const recorder: MeasurerRecorder = {
    shape(call, glyphs) {
      calls.set(JSON.stringify(call), [...call, [...glyphs]]);
    },
    fallback(call, face) {
      fallbacks.set(JSON.stringify(call), [...call, face]);
    },
    metrics(family, size, m: FontMetrics | null) {
      metrics.set(`${family}@${size}`, m === null ? [family, size] : [family, size, m.ascent, m.descent, m.lineGap, m.normalGapAbove]);
    },
    lengths(family, size, l: FontLengths) {
      lengths.set(`${family}@${size}`, [family, size, l.xHeight, l.capHeight, l.zeroWidth]);
    },
  };
  const lay = (m: TextMeasurer, vi: number, width: number, h: number, lineEdges: LineEdges): string | null => {
    const v = sp.variants[vi] as StateProgram['variants'][number];
    const viewport = { width, height: h };
    const input: LayoutInput = { viewport, devicePixelRatio: dpr, viewportUnits: { small: viewport, large: viewport, dynamic: viewport }, safeArea: { top: 0, right: 0, bottom: 0, left: 0 }, titlebarArea: null, rootFontSize: v.rootFontSize, root: v.root };
    const r = layoutForPlan(input, m, lineEdges);
    recordingProgress.onLayout();
    if (r.kind !== 'ok') throw new Error(`${t}: the engine refused variant ${vi} at ${width} x ${h} css px and ${dpr}x: ${r.unsupported.code} at ${r.unsupported.nodeId}`);
    return r.widthDependence;
  };
  // A layout stands for every width when nothing reads the width, or when only unsafe line edges do and it then shapes each of them.
  const stands = (m: TextMeasurer, vi: number, width: number, h: number, first: boolean): boolean => {
    if (lay(m, vi, width, h, 'width') === null || widthsMode === 'first') return true;
    if (widthsMode === 'every' || !first || lay(m, vi, width, h, 'trust') !== null) return false;
    if (widthsMode !== 'trust') lay(m, vi, width, h, 'shape');
    return true;
  };
  const m = systemMeasurer(system, sp, bundled, dpr, authorFiles, recorder, familyFallbacks);
  const widths = planWidths(dpr, reach.widths);
  sp.variants.forEach((_, vi) => {
    for (const [i, width] of widths.entries()) if (stands(m, vi, width, height, i === 0)) break;
  });
  const unrecorded: string[] = [];
  const check: MeasurerRecorder = {
    shape(call) {
      if (!calls.has(JSON.stringify(call))) unrecorded.push(`shapes ${JSON.stringify(call[2])} in ${String(call[0])} at ${String(call[1])} css px`);
    },
    fallback(call) {
      if (!fallbacks.has(JSON.stringify(call))) unrecorded.push(`falls back from ${String(call[0])} for ${JSON.stringify(call[1])}`);
    },
    metrics(family, size) {
      if (!metrics.has(`${family}@${size}`)) unrecorded.push(`reads the metrics of ${family} at ${size} css px`);
    },
    lengths(family, size) {
      if (!lengths.has(`${family}@${size}`)) unrecorded.push(`reads the lengths of ${family} at ${size} css px`);
    },
  };
  const strict = systemMeasurer(system, sp, bundled, dpr, authorFiles, check, familyFallbacks);
  if (widthsMode === 'check' || widthsMode === 'trust')
    sp.variants.forEach((_, vi) => {
      for (const width of widths) {
        lay(strict, vi, width, height, 'width');
        if (unrecorded.length > 0) throw new Error(`${t}: variant ${vi} at ${width} x ${height} css px and ${dpr}x ${unrecorded[0]}, which the plan's recording does not hold`);
      }
    });
  if (!checkHeights) return { dpr, calls: [...calls.values()], ...(fallbacks.size === 0 ? {} : { fallbacks: [...fallbacks.values()] }), metrics: [...metrics.values()], lengths: [...lengths.values()] };
  sp.variants.forEach((_, vi) => {
    for (const h of [reach.heights.min, reach.heights.max]) for (const [i, width] of widths.entries()) {
      const whole = stands(strict, vi, width, h, i === 0);
      if (unrecorded.length > 0) throw new Error(`${t}: variant ${vi} at ${width} x ${h} css px and ${dpr}x ${unrecorded[0]}, which it does not at height ${height}; the plan records text at one viewport height, so a page whose text depends on the height (a font size in vh, vmin or vmax, a text box sized by the height) has none`);
      if (whole) break;
    }
  });
  return { dpr, calls: [...calls.values()], ...(fallbacks.size === 0 ? {} : { fallbacks: [...fallbacks.values()] }), metrics: [...metrics.values()], lengths: [...lengths.values()] };
}

/**
 * The plan of one target. `system(dpr)` is the target's system fonts at a ratio; `bundled` the face ids the measurer reads from
 * bundled files; `height` the height every recorded layout uses. A page whose text at PLAN_HEIGHTS' heights is not the text
 * recorded at `height` is refused, and so is a plan the device's reader (harness.ts checkMarklessPlan) cannot read all of, by field.
 */
/** The program a target's plan records: its own, or with interaction states every variant one of them lays out too. */
export const planStateProgram = (sp: StateProgram, interaction?: InteractionProgram): StateProgram => (interaction === undefined ? sp : { ...sp, variants: interaction.variants });

export function marklessPlan(t: NativeStyleTarget, sp: StateProgram, system: (dpr: number) => SystemFonts, bundled: readonly string[], authorFiles: ReadonlyMap<string, Uint8Array>, height: number, interaction?: InteractionProgram, recorded?: readonly DensityResult[], checkHeights = true, fallbacks: Readonly<Record<string, string>> = {}, reach: PlanReach = PHONE_REACH[t]): MarklessPlan {
  // With interaction states each state is one more plan assignment, after the program's, in level then state order.
  const all = planStateProgram(sp, interaction);
  const densities = reach.densities.map((dpr, i) => {
    const r = recorded?.[i];
    if (r === undefined) return recordDensity(t, all, system(dpr), bundled, authorFiles, dpr, height, checkHeights, fallbacks, reach);
    if ('error' in r) throw densityThrown(r);
    return r.density;
  });
  const faces = systemFaceData(system(reach.densities[0] as number), all, bundled);
  const entry = (program: NativeProgram, variant: number): PlanAssignment => {
    const dashed: (readonly unknown[])[] = [];
    const scroll: string[] = [];
    const checkboxes: string[] = [];
    for (const n of program.nodes) {
      const writes = n.writes as readonly Write[];
      const styles = writes.find((w) => w.kind === 'border-styles')?.['styles'] as readonly string[] | undefined;
      const colors = writes.find((w) => w.kind === 'border-colors')?.['colors'] as readonly { r: number; g: number; b: number; alpha: number }[] | undefined;
      if (styles !== undefined && colors !== undefined) dashed.push([n.id, styles, colors.flatMap((c) => [c.r, c.g, c.b, c.alpha])]);
      if (writes.some((w) => w.kind === 'scroll-container')) scroll.push(n.id);
      if (writes.some((w) => w.kind === 'checkbox')) checkboxes.push(n.id);
    }
    return checkboxes.length === 0 ? { variant, dashed, scroll } : { variant, dashed, scroll, checkboxes };
  };
  const assignments = [
    ...sp.assignments.map((_, i) => entry(programAt(sp, i), (sp.deltas[i] as { readonly variant: number }).variant)),
    ...(interaction?.levels.flatMap((l, i) => l.deltas.map((d, k) => entry(interactionProgramAt(interaction, i, k), d.variant))) ?? []),
  ];
  const plan: MarklessPlan = { version: MARKLESS_PLAN_VERSION, faces: [...faces].map(([id, data]) => ({ id, data })), densities, variants: all.variants, assignments };
  const read = JSON.parse(harness.checkMarklessPlan(JSON.stringify(plan))) as readonly unknown[];
  if (read[0] !== 'ok') throw new Error(`${t}: the device cannot read this page's layout plan: ${read[0] === 'harness-error' ? String(read[1]) : 'its reader threw'}`);
  return plan;
}

/** The plan assignment of each interaction state, per level: after the program's own, in level then state order. */
export function planInteractionAssignments(sp: StateProgram, interaction: InteractionProgram): number[][] {
  let next = sp.assignments.length;
  return interaction.levels.map((l) => l.deltas.map(() => next++));
}
