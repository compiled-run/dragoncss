// Internal entry for the parity harness, selected by the "dragon-internal" export condition. Not a public API.
import { parseComputedColor, TRANSPARENT } from './css/color.ts';
import type { LayoutInput } from '@dragon/layout';
import type { TextContext } from './analysis/context.ts';
import type { RootFont } from './analysis/resolve.ts';
import { textContext } from './analysis/context.ts';
import type { ResolvedElement } from './analysis/resolve.ts';
import { environmentOf, markerStyleOf, selectOptionsOf, textFieldPartOf } from './analysis/resolve.ts';
import { inputTypeState } from './analysis/elements/controls.ts';
import type { SvgScene } from './analysis/elements/svg.ts';
export type { SvgPaint, SvgScene, SvgShapeScene } from './analysis/elements/svg.ts';
import { svgSceneOf } from './analysis/elements/svg.ts';
import type { Rgba8 } from './css/color.ts';
import type { TextLonghand } from './css/properties.ts';
import { TEXT_LONGHANDS } from './css/properties.ts';
import type { ElementColors, NativeBackend, NativeProgram } from './lower/native-program.ts';
import { colorChannels, lowerNativeProgram, lowerNativePrograms, movingTransforms, ProgramError, usedColors } from './lower/native-program.ts';
import { sharedProgram } from './lower/shared-boxes.ts';
import { isSymbolMarker, rootFontSizeOf } from './lower/ios-layout.ts';
import type { InteractionPartition, InteractionValue } from './analysis/interaction.ts';
import type { HitUnmodelledFact } from './analysis/interaction.ts';
import { pointerFocusVisible, svgHitFact } from './analysis/interaction.ts';
import type { InternalCase } from './project.ts';
import { caseByAssignment, internalRecord, originOfValue } from './project.ts';
import { webrefVersion } from './css/grammar.generated.ts';
import type { Assignment, Origin, Target } from './types.ts';

// The public API without createProject, whose committed lanes verdict (create-project.ts) the harness passes itself.
export * from './api.ts';
export { createProjectWith, COMPILER_VERSION } from './project.ts';
export type { NativeStateGroup, NativeStyleBlocked, NativeStyleOutput, NativeStyles, NativeStylesConfig, NativeStyleTarget } from './native-styles.ts';
export { compileNativeStyles, compileNativeStylesWith, NATIVE_STYLES_VERSION } from './native-styles.ts';
export type { InternalOptions } from './project.ts';
export type { CompilerFaults } from './faults.ts';
export { NO_FAULTS } from './faults.ts';
export { NATIVE_DEVICE_DPRS } from './analysis/paint-values/gradient-phase.ts';
export { iosProfile } from './profiles/ios.ts';
export { webProfile } from './profiles/web.ts';
export { androidProfile } from './profiles/android.ts';
export type { Proof, ProofAspect, ProofLane, ProfileRow, SupportProfile } from './profiles/types.ts';
export { nativeOutlinePending, PROFILE_NOTES, profileNoteFor, statusOf } from './profiles/types.ts';
export type { ProfileNote } from './profiles/types.ts';
export { sha256Hex } from './digest.ts';
export { SYNTHETIC_BOLD_KEYS, SYNTHETIC_BOLD_VALUES, syntheticBoldStroke } from './fonts/synthetic-bold.ts';
export { sniffImage } from './images/index.ts';
export { SYSTEM_FACE_ROLES, SYSTEM_FACE_WEIGHTS, SYSTEM_FACES, isSystemFaceRole, systemFaceId } from './fonts/system-faces.ts';
export type { SystemFaceRequest, SystemFaceRole, SystemFaceWeight } from './fonts/system-faces.ts';
export { chromeVersion } from './ua/chrome-145.darwin-arm64.generated.ts';
export type { UaDataset, UaDatasetChoice } from './ua/datasets.ts';
export { REFERENCE_PLATFORM, ReferencePlatformUnavailable, referenceDataset, uaDatasetFor } from './ua/datasets.ts';
export type { RootFont } from './analysis/resolve.ts';
export { COMMITTED_PROFILES } from './project.ts';
export type { SupportProfiles } from './project.ts';
export type { ColorLonghand, Longhand } from './css/properties.ts';
export { COLOR_LONGHANDS, LONGHANDS, PROPERTY_ASPECTS, PROPERTY_ROLE } from './css/properties.ts';
export { BACKGROUND_RESET_LONGHANDS } from './css/properties/background.ts';
export type { BackgroundResetLonghand } from './css/properties/background.ts';
export { WRITING_MODE_RESET_LONGHANDS } from './css/properties/writing-mode.ts';
export type { WritingModeResetLonghand } from './css/properties/writing-mode.ts';
export type { Rgba8 } from './css/color.ts';
export { computedColorMatches, parseComputedColor, serializeColor } from './css/color.ts';
export { WEB_CSS_PATH } from './emit/web-css.ts';
export type { AtRuleContext } from './css/at-rules.ts';
export { preprocessInput } from './css/escapes.ts';
export { parseStylesheet } from './css/stylesheet.ts';
export { collectFontFaces } from './fonts/wire.ts';
export { decodeFontFile } from './fonts/woff.ts';
export type { BrotliDecompress, DecodedFontFile, FontContainer } from './fonts/woff.ts';
export { CATALOGUE } from './diagnostics/catalogue.ts';
export type { CatalogueEntry } from './diagnostics/catalogue.ts';
export { DIAGNOSTIC_CODES } from './diagnostics/codes.ts';
export { applyFix } from './diagnostics/fix.ts';
export type { FixResult } from './diagnostics/fix.ts';
export { MAX_STATE_ASSIGNMENTS, assignmentKey, isWhitespaceText, textAddresser } from './analysis/link.ts';
export { isScalar, isTreeNodeId } from './analysis/input.ts';
export type { LayoutDevice, RuntimeImageLayout } from './images/runtime.ts';
export { collapseInlineContext, collapseInlineRun, phaseOne, phaseOneContext } from './analysis/resolve.ts';
export { applyTextTransform } from './analysis/text-transform.ts';
export type { TextTransform } from './analysis/text-transform.ts';
import type { TextTransform } from './analysis/text-transform.ts';
import { textTransformOf } from './analysis/text-transform.ts';
export type { FormattingContext, TextContext } from './analysis/context.ts';
export { TEXT_LONGHANDS } from './css/properties.ts';
export type { TextLonghand } from './css/properties.ts';
export type { BorderStyleName, NativeBackend, NativeProgram, ProgramNode, ProgramWrite, Technique, WriteKind } from './lower/native-program.ts';
export { BACKEND_TARGET, NATIVE_BACKENDS, NATIVE_CLASSES, PROGRAM_VERSIONS, renameWriteNodes, VOCABULARY, WRITE_CSS } from './lower/native-program.ts';
export type { ExpectedDump, ExpectedEngine, ExpectedNode, NodeGeometry } from './emit/expected-dump.ts';
export { appliedKeyMap, appliedValue, borderDevicePx, cssCoverage, EXPECTED_SCHEMA, expectedDigest, expectedDump, programInput, replacedContents, replacedGeometries, textInstanceSize } from './emit/expected-dump.ts';
export { clipPathInsets, clipPathRect, clipShapeGeometry, clipShapeKind, clipShapeValues } from './emit/paint/clip.ts';
export { insetClipsEverything, shapeClipsEverything } from './css/properties/clip-hidden.ts';
export type { EmitCase } from './emit/native-support.ts';
export { emitNativeSupport, NATIVE_SUPPORT_VERSION, SUPPORT_FILES, SUPPORT_PLANTS } from './emit/native-support.ts';
export type { SupportPlant } from './emit/native-support.ts';
export { emitUikitCases, UIKIT_EMITTER_VERSION } from './emit/uikit.ts';
export { emitAndroidViewsCases, ANDROID_VIEWS_EMITTER_VERSION } from './emit/android-views.ts';
export { ANDROID_MIN_SDK } from './project.ts';

/**
 * The reference environment of one parity case (docs/api.md §7): viewport, device pixel ratio and direction are inputs, not
 * constants. direction is resolved into the compiled result (InternalOptions.direction); the projection must name the same one.
 */
export type Environment = {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly devicePixelRatio: number;
  readonly direction: 'ltr' | 'rtl';
  /** The root font of the environment: 'ahem' in the parity fixture environment, 'ua-default' for fixtures that compare UA fonts. */
  readonly rootFont: RootFont;
};

export type LayoutProjection =
  | { readonly kind: 'ready'; readonly input: LayoutInput }
  | { readonly kind: 'blocked'; readonly reason: string };

/**
 * One case, or one of its interaction states (SELD-R2a) when state names a partition state key: the state's resolution and
 * lowering replace the case's. null is the case itself (the none state).
 */
function caseOf(compiled: object, assignment: Assignment, state: string | null = null): InternalCase | string {
  const record = internalRecord(compiled);
  if (record === undefined) return 'not a compiled result from this package';
  const c = caseByAssignment(record, assignment);
  if (c === undefined) return `no reachable case for the assignment ${JSON.stringify(assignment)}`;
  if (state === null) return c;
  const i = c.interaction.find((x) => x.value.key === state);
  return i === undefined ? `no interaction state ${state} in the case ${JSON.stringify(assignment)}` : { ...c, resolved: i.resolved, nativeLowered: i.nativeLowered };
}

/** The interaction partition of one case (SELD-R2a): its candidates, its states but none and its per-element state tables. */
export function interactionPartitionOf(compiled: object, assignment: Assignment): InteractionPartition | null {
  const c = caseOf(compiled, assignment);
  return typeof c === 'string' ? null : c.partition;
}

/** Per interaction state of a case in a band, whether only forcing reaches it and a host that never forces skips it (forcedOnlyFocus). */
export function forcedOnlyStatesIn(compiled: object, assignment: Assignment, band: number): readonly boolean[] {
  const record = internalRecord(compiled);
  if (record === undefined) return [];
  const c = record.bands === null ? (band === 0 ? caseByAssignment(record, assignment) : undefined) : record.bands.cases[band]?.find((x) => x.key === keyOfAssignment(assignment));
  return c?.interaction.map((i) => i.forcedOnly) ?? [];
}

/** SELD-R2 PR 5: whether an input can focus some element of the document; false means :focus and :focus-visible are forced-only. */
export function focusReachableIn(compiled: object): boolean {
  return internalRecord(compiled)?.focusReachable !== false;
}

/** SELD-R2: whether a compile outside the parity lanes refuses this document on the native target (interactionLanes). */
export function laneOnlyNative(compiled: object, target: 'ios' | 'android'): boolean {
  return internalRecord(compiled)?.laneOnlyNative.includes(target) === true;
}

/**
 * The factored groups (analysis/link.ts StateGroup) with their cases' assignments, the initial first, and with @media bands per band
 * the band whose rows the group's table holds for it (null without bands); null when cases are every assignment.
 */
export function stateGroupsIn(compiled: object): readonly { readonly states: readonly number[]; readonly bandClasses: readonly number[] | null; readonly cases: readonly { readonly assignment: Assignment; readonly isInitial: boolean }[] }[] | null {
  const record = internalRecord(compiled);
  const groups = record?.linked?.groups ?? null;
  if (record === undefined || groups === null) return null;
  return groups.map((g, k) => ({ states: g.states, bandClasses: record.groupBandClasses?.[k] ?? null, cases: g.cases.map((i) => ({ assignment: (record.cases[i] as InternalCase).assignment, isInitial: (record.cases[i] as InternalCase).isInitial })) }));
}

/** Dragon's reachable assignments, in its enumeration order, with the initial case marked. */
export function compiledCases(compiled: object): readonly { readonly assignment: Assignment; readonly isInitial: boolean }[] {
  const record = internalRecord(compiled);
  return record === undefined ? [] : record.cases.map((c) => ({ assignment: c.assignment, isInitial: c.isInitial }));
}

/**
 * The native layout projection of one case for one environment, shared by every native target (native-strategy.md 3.9 item 13):
 * one lowered tree from the checked native output, so ios and android lay out the same engine input.
 */
export function nativeLayoutProjection(compiled: object, environment: Environment, assignment: Assignment, state: string | null = null): LayoutProjection {
  const c = caseOf(compiled, assignment, state);
  if (typeof c === 'string') return { kind: 'blocked', reason: c };
  const record = internalRecord(compiled) as NonNullable<ReturnType<typeof internalRecord>>;
  if (record.direction !== environment.direction) return { kind: 'blocked', reason: `the result was resolved for direction ${record.direction}, not ${environment.direction}` };
  if (record.rootFont !== environment.rootFont) return { kind: 'blocked', reason: `the result was resolved for root font ${record.rootFont}, not ${environment.rootFont}` };
  if (c.nativeLowered === null) return { kind: 'blocked', reason: 'the ios output is blocked or not configured' };
  if (c.resolved === null) return { kind: 'blocked', reason: 'the case did not resolve' };
  const viewport = { width: environment.viewport.width, height: environment.viewport.height };
  // The environment inputs are explicit literals of the reference environment: every viewport unit reads the viewport, no safe
  // area, and the compiler's root font size at text scale 1 (hosts read the real environment; notes/T012-v2-spec.md V2b).
  return {
    kind: 'ready',
    input: {
      viewport,
      devicePixelRatio: environment.devicePixelRatio,
      viewportUnits: { small: viewport, large: viewport, dynamic: viewport },
      safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
      rootFontSize: rootFontSizeOf(c.resolved),
      root: c.nativeLowered,
    },
  };
}

/** The ios backend's layout projection: the shared native projection. */
export function iosLayoutProjection(compiled: object, environment: Environment, assignment: Assignment): LayoutProjection {
  return nativeLayoutProjection(compiled, environment, assignment);
}

/** Profile row keys ("<feature>@<context>") the case uses on a target, sorted. */
export function compiledFeatures(compiled: object, target: Target, assignment: Assignment): readonly string[] {
  const c = caseOf(compiled, assignment);
  if (typeof c === 'string') return [];
  const f = c.features.get(target);
  return f === undefined ? [] : f;
}

/** Element address to the web class of its resolved variant in this case; null unless the web output is ready. */
export function webClassMap(compiled: object, assignment: Assignment): ReadonlyMap<string, string> | null {
  const c = caseOf(compiled, assignment);
  return typeof c === 'string' ? null : c.webClassOf;
}

export type { ElementColors } from './lower/native-program.ts';

/** Dragon's resolved colour channels per element address in one case; null when the case did not resolve. */
export function resolvedColors(compiled: object, assignment: Assignment, state: string | null = null): ReadonlyMap<string, ElementColors> | null {
  const c = caseOf(compiled, assignment, state);
  if (typeof c === 'string' || c.resolved === null) return null;
  const out = new Map<string, ElementColors>();
  const items = new Map<string, ResolvedElement>();
  const walk = (el: ResolvedElement): void => {
    out.set(el.element.address, usedColors(el));
    items.set(el.element.address, el);
    for (const ch of [...el.children, ...selectOptionsOf(el)]) if (ch.kind === 'element') walk(ch);
  };
  walk(c.resolved);
  // GEN-c: a ::marker box takes its color from its ::marker rules or its item, and has its initial background (transparent) and
  // border colours (currentcolor).
  for (const m of listItemMarkers(c.resolved)) {
    const item = items.get(m.address);
    if (m.type.kind === 'none' || item === undefined) continue;
    const color = usedColors(markerStyleOf(item)).color;
    out.set(`${m.address}::marker`, { color, 'background-color': TRANSPARENT, 'border-top-color': color, 'border-right-color': color, 'border-bottom-color': color, 'border-left-color': color });
  }
  // FORM-b: a search field's cancel button box inherits the field's color, with its initial background and currentcolor borders.
  for (const [address, el] of items) {
    if (textFieldPartOf(el)?.part !== null || inputTypeState(el.element.attributes.get('type')) !== 'search') continue;
    const color = usedColors(el).color;
    out.set(`${address}::cancel`, { color, 'background-color': TRANSPARENT, 'border-top-color': color, 'border-right-color': color, 'border-bottom-color': color, 'border-left-color': color });
  }
  return out;
}

/** Each element's computed text-transform in one case in one @media band (0 without bands), by element address; null when the case did not resolve there. */
export function resolvedTextTransforms(compiled: object, assignment: Assignment, band: number): ReadonlyMap<string, TextTransform> | null {
  const record = internalRecord(compiled);
  if (record === undefined) return null;
  const c = record.bands === null ? (band === 0 ? caseByAssignment(record, assignment) : undefined) : record.bands.cases[band]?.find((x) => x.key === keyOfAssignment(assignment));
  if (c === undefined || c.resolved === null) return null;
  const out = new Map<string, TextTransform>();
  const walk = (el: ResolvedElement): void => {
    out.set(el.element.address, textTransformOf(el.props));
    for (const ch of el.children) if (ch.kind === 'element') walk(ch);
  };
  walk(c.resolved);
  return out;
}

/** resolvedTextTransforms of each interaction state of the case in the band, in its partition's state order. */
export function resolvedInteractionTextTransforms(compiled: object, assignment: Assignment, band: number): readonly ReadonlyMap<string, TextTransform>[] | null {
  const record = internalRecord(compiled);
  if (record === undefined) return null;
  const c = record.bands === null ? (band === 0 ? caseByAssignment(record, assignment) : undefined) : record.bands.cases[band]?.find((x) => x.key === keyOfAssignment(assignment));
  if (c === undefined) return null;
  return c.interaction.map((i) => {
    const out = new Map<string, TextTransform>();
    const walk = (el: ResolvedElement): void => {
      out.set(el.element.address, textTransformOf(el.props));
      for (const ch of el.children) if (ch.kind === 'element') walk(ch);
    };
    walk(i.resolved);
    return out;
  });
}

/** SVG-a1: the scene of every rendered <svg> of a case, in document order (analysis/elements/svg.ts). */
export function svgScenes(compiled: object, assignment: Assignment): readonly SvgScene[] | null {
  const c = caseOf(compiled, assignment);
  if (typeof c === 'string' || c.resolved === null) return null;
  const out: SvgScene[] = [];
  const walk = (el: ResolvedElement): void => {
    // An element with display: none lays out no box, so an <svg> in it (or that is it) draws nothing.
    const display = el.props.get('display')?.value;
    if (display !== undefined && display.kind === 'keyword' && display.value === 'none') return;
    const scene = svgSceneOf(el);
    if (scene !== null) out.push(scene);
    else for (const ch of el.children) if (ch.kind === 'element') walk(ch);
  };
  walk(c.resolved);
  return out;
}

/** Each laid-out <svg> of a case whose hit needs its shapes (interaction.ts svgHitFact, no state inside it), in tree order; null when the case has no resolved tree. */
export function svgShapeHitFacts(compiled: object, assignment: Assignment): readonly HitUnmodelledFact[] | null {
  const c = caseOf(compiled, assignment);
  if (typeof c === 'string' || c.resolved === null) return null;
  const out: HitUnmodelledFact[] = [];
  const walk = (el: ResolvedElement): void => {
    const display = el.props.get('display')?.value;
    if (display !== undefined && display.kind === 'keyword' && display.value === 'none') return;
    if (el.element.tag === 'svg') {
      const fact = svgHitFact(el, new Set());
      if (fact !== null) out.push(fact);
      return;
    }
    for (const ch of el.children) if (ch.kind === 'element') walk(ch);
  };
  walk(c.resolved);
  return out;
}

/** One laid-out text node of a case (docs/api.md §10, projected literal text): who authored it and where it is inserted. */
export type TextTopologyEntry = {
  readonly address: string;
  /** The component whose template authored the text, and the template node id. */
  readonly component: string;
  readonly template: string;
  readonly origin: Origin;
  /** The instance that authored the text: projected text keeps its caller's. */
  readonly ownerInstance: string;
  /** The element the text is inserted under in the logical tree; its inherited styles come from here. */
  readonly insertionParent: string;
  readonly context: TextContext;
  readonly inherited: { readonly [P in TextLonghand]: Origin };
};

/** The text topology of one case, in document order: every text node that survives white-space collapsing. */
export function textTopology(compiled: object, assignment: Assignment): readonly TextTopologyEntry[] | null {
  const c = caseOf(compiled, assignment);
  if (typeof c === 'string' || c.resolved === null) return null;
  const root = c.resolved;
  const record = internalRecord(compiled) as NonNullable<ReturnType<typeof internalRecord>>;
  const out: TextTopologyEntry[] = [];
  const walk = (el: ResolvedElement, parent: ResolvedElement | null): void => {
    for (const ch of el.children) {
      if (ch.kind === 'element') {
        walk(ch, el);
        continue;
      }
      const inherited = {} as { [P in TextLonghand]: Origin };
      for (const p of TEXT_LONGHANDS) {
        const v = ch.props.get(p);
        inherited[p] = v !== undefined && v.origin === 'inherited'
          ? { kind: 'inherited', element: el.element.address, from: originOfValue(record, root, el.element.address, p) }
          : { kind: 'builtin', dataset: `@webref/css ${webrefVersion} initial`, entry: p };
      }
      out.push({
        address: ch.node.address,
        component: ch.node.owner,
        template: ch.node.node.id,
        origin: ch.node.node.origin,
        ownerInstance: ch.node.instance,
        insertionParent: el.element.address,
        context: textContext(el, parent),
        inherited,
      });
    }
  };
  walk(root, null);
  return out;
}

/**
 * Dragon's resolved colour channels of every laid-out text node in one case, keyed by text address: its color, or with fill the
 * colour its glyphs are filled in (compat §5 -webkit-text-fill-color, color where that is currentcolor).
 */
export function resolvedTextColors(compiled: object, assignment: Assignment, state: string | null = null, fill = false): ReadonlyMap<string, Rgba8> | null {
  const c = caseOf(compiled, assignment, state);
  if (typeof c === 'string' || c.resolved === null) return null;
  const out = new Map<string, Rgba8>();
  const elements = new Map<string, ResolvedElement>();
  const walk = (el: ResolvedElement): void => {
    elements.set(el.element.address, el);
    for (const ch of [...el.children, ...selectOptionsOf(el)]) {
      if (ch.kind === 'element') walk(ch);
      else {
        // A text node takes its element's fill (the property is inherited and text nodes carry only the text longhands).
        const f = fill ? el.props.get('-webkit-text-fill-color') : undefined;
        if (fill && f === undefined) throw new Error(`${el.element.address}: -webkit-text-fill-color did not resolve`);
        const v = f !== undefined && !(f.value.kind === 'keyword' && f.value.value === 'currentcolor') ? f : ch.props.get('color');
        if (v === undefined) throw new Error(`${ch.node.address}: color did not resolve`);
        out.set(ch.node.address, colorChannels(v.value, ch.node.address));
      }
    }
  };
  walk(c.resolved);
  // GEN-c: a text marker's text ("<item>::marker:text0") is drawn in its ::marker's color, which it inherits.
  for (const m of listItemMarkers(c.resolved)) {
    const item = elements.get(m.address);
    if (m.type.kind !== 'type' || isSymbolMarker(m.type.type) || item === undefined) continue;
    out.set(markerTextId(`${m.address}::marker`), usedColors(markerStyleOf(item)).color);
  }
  return out;
}

export type NativePrograms =
  | { readonly kind: 'ready'; readonly programs: { readonly [B in NativeBackend]: NativeProgram } }
  | { readonly kind: 'blocked'; readonly reason: string };

/**
 * The elements whose transform changes at run time: between any two reachable assignments, and (MQ-R1) between any two @media
 * bands, since native switches bands at run time; so an img under one gets the direct draw in every band's program. Transitions and
 * animations come from the fold band's analysis: native refuses those that differ between bands.
 */
function movingOf(record: NonNullable<ReturnType<typeof internalRecord>>): ReadonlySet<string> {
  // Every case and state lowering asks; the answer reads only the record, so it is walked once per compile.
  const had = movingByRecord.get(record);
  if (had !== undefined) return had;
  const resolved = record.bands === null ? record.cases.map((x) => x.resolved) : record.bands.cases.flat().map((x) => x.resolved);
  const moving = movingTransforms(resolved, record.animation);
  movingByRecord.set(record, moving);
  return moving;
}
const movingByRecord = new WeakMap<object, ReadonlySet<string>>();

/**
 * Both native backends' lowered programs of one case (docs/research/native-strategy.md 1.1): from the one nativeLowered tree and
 * the case's resolved paint values. Ready only when the result configures and checks both ios and android.
 */
export function nativePrograms(compiled: object, assignment: Assignment, state: string | null = null): NativePrograms {
  const c = caseOf(compiled, assignment, state);
  if (typeof c === 'string') return { kind: 'blocked', reason: c };
  const targets = (compiled as { targets?: Record<string, string> }).targets ?? {};
  for (const t of ['ios', 'android']) if (targets[t] !== 'checked') return { kind: 'blocked', reason: `the ${t} target is ${targets[t] === undefined ? 'not configured' : targets[t]}` };
  if (c.nativeLowered === null || c.resolved === null) return { kind: 'blocked', reason: 'the case has no native lowering' };
  try {
    const record = internalRecord(compiled) as NonNullable<ReturnType<typeof internalRecord>>;
    return { kind: 'ready', programs: lowerNativePrograms(c.nativeLowered, c.resolved, record.images, movingOf(record), record.textPlants, record.hostImages) };
  } catch (e) {
    if (e instanceof ProgramError) return { kind: 'blocked', reason: e.message };
    throw e;
  }
}

/** One native backend's lowered program of one case: ready when the result checks that backend's target, whatever the other's. */
export function nativeProgramFor(compiled: object, assignment: Assignment, target: 'ios' | 'android'): { readonly kind: 'ready'; readonly program: NativeProgram } | { readonly kind: 'blocked'; readonly reason: string } {
  const c = caseOf(compiled, assignment, null);
  if (typeof c === 'string') return { kind: 'blocked', reason: c };
  const state = ((compiled as { targets?: Record<string, string> }).targets ?? {})[target];
  if (state !== 'checked') return { kind: 'blocked', reason: `the ${target} target is ${state === undefined ? 'not configured' : state}` };
  if (c.nativeLowered === null || c.resolved === null) return { kind: 'blocked', reason: 'the case has no native lowering' };
  try {
    const record = internalRecord(compiled) as NonNullable<ReturnType<typeof internalRecord>>;
    return { kind: 'ready', program: lowerNativeProgram(target === 'ios' ? 'uikit' : 'android-views', c.nativeLowered, c.resolved, record.images, movingOf(record), record.textPlants, record.hostImages) };
  } catch (e) {
    if (e instanceof ProgramError) return { kind: 'blocked', reason: e.message };
    throw e;
  }
}

// SELD-R1a (notes/T047-runtime-spec.md §3.3): the state program, its runtime reference and the generated state runtime.
export type { LayoutChange, LayoutVariant, StateCase, StateDelta, StateFaults, StateProgram, StateVariable } from './lower/state-program.ts';
export { applyDelta, deriveStateProgram, MAX_STATE_TABLE_ASSIGNMENTS, NO_STATE_FAULTS, programAt, STATE_PROGRAM_VERSION, stateKey, StateProgramError, StateRuntime, StateValueError } from './lower/state-program.ts';
export type { PointerReadings, ScriptCase, ScriptStep, StateEmit, WebClassTable, WebStateProgram } from './emit/runtime/state.ts';
export { emitStatePrograms, pointerBits, STATE_RUNTIME_VERSION, StateEmitError, typedSetters, valueKey, webStateModule, webStateProgram } from './emit/runtime/state.ts';
export { CLOCK_RUNTIME_VERSION, ClockError, VirtualClock } from './emit/runtime/clock.ts';
export { RUNTIME_MODULES } from './emit/runtime/index.ts';

/**
 * TXT1a-1 (notes/T083-txt1a-1.md): the engine lane's layout projection of one case. It is the native projection when a native
 * target is checked, and an engine-mode lowering (bundled static faces) when only deferred native font refusals block native.
 */
export function engineLayoutProjection(compiled: object, environment: Environment, assignment: Assignment): LayoutProjection {
  const c = caseOf(compiled, assignment);
  if (typeof c === 'string') return { kind: 'blocked', reason: c };
  const record = internalRecord(compiled) as NonNullable<ReturnType<typeof internalRecord>>;
  if (record.direction !== environment.direction) return { kind: 'blocked', reason: `the result was resolved for direction ${record.direction}, not ${environment.direction}` };
  if (record.rootFont !== environment.rootFont) return { kind: 'blocked', reason: `the result was resolved for root font ${record.rootFont}, not ${environment.rootFont}` };
  if (c.engineLowered === null) return { kind: 'blocked', reason: `no engine lowering: ${c.engineRefusal ?? 'no native or engine lowering'}` };
  if (c.resolved === null) return { kind: 'blocked', reason: 'the case did not resolve' };
  const viewport = { width: environment.viewport.width, height: environment.viewport.height };
  return {
    kind: 'ready',
    input: {
      viewport,
      devicePixelRatio: environment.devicePixelRatio,
      viewportUnits: { small: viewport, large: viewport, dynamic: viewport },
      safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
      rootFontSize: rootFontSizeOf(c.resolved),
      root: c.engineLowered,
    },
  };
}

// SELD-R1b (notes/T047-runtime-spec.md RT-9): the hit table and each element's hit facts.
import { elementTransformWrite } from './lower/paint/transform.ts';
import { hitFactContext, hitFactOtherContext } from './lower/paint/stacking.ts';
import { visibilityOf } from './css/properties/visibility.ts';
import { zIndexOf } from './css/properties/effects.ts';
import { clipHidesWhole } from './css/properties/clip-hidden.ts';
export type { HitFact } from './emit/runtime/hit.ts';
export { HIT_FACTS_VERSION } from './emit/runtime/hit.ts';

/** The tags whose elements carry an activation handler (RT-9 tap dispatch): button, and a with an href (HTML §4.6.1). */
export const ACTIVATION_TAGS: readonly string[] = ['a', 'button'];
const activates = (tag: string, attributes: ReadonlyMap<string, string>): boolean => tag === 'button' || (tag === 'a' && attributes.has('href'));

const NO_ORIGIN: import('@dragon/layout').TransformOrigin = { x: { kind: 'px', px: 0, percent: 0 }, y: { kind: 'px', px: 0, percent: 0 } };

/** Fact plant: a box that is not visible keeps the pointer-events it computes, so the hit table hits it. */
export type HitFactFaults = { readonly visibilityIgnored: boolean };
export const NO_HIT_FACT_FAULTS: HitFactFaults = { visibilityIgnored: false };

/**
 * Every element's hit facts in one case: pointer-events as hit testing reads it, whether it was inherited, and whether it has a
 * handler. Blink hit tests a box only when its visibility is visible and its pointer-events is not none (LayoutObject
 * VisibleToHitTestRequest), and both inherit, so a box that is not visible is none here and its visible descendants still hit.
 */
export function hitFacts(compiled: object, assignment: Assignment, state: string | null = null, faults: HitFactFaults = NO_HIT_FACT_FAULTS): ReadonlyMap<string, import('./emit/runtime/hit.ts').HitFact> | null {
  const c = caseOf(compiled, assignment, state);
  if (typeof c === 'string' || c.resolved === null) return null;
  const out = new Map<string, import('./emit/runtime/hit.ts').HitFact>();
  // An empty clip or clip-path hides its box and subtree from hit testing as from paint (MASK-CLIP-path-hidden F1 to F8).
  const walk = (el: ResolvedElement, hiddenAbove: boolean): void => {
    const clipped = hiddenAbove || clipHidesWhole(el);
    const v = el.props.get('pointer-events');
    if (v === undefined || v.value.kind !== 'keyword' || (v.value.value !== 'auto' && v.value.value !== 'none')) throw new Error(`${el.element.address}: pointer-events did not resolve to auto or none`);
    const vis = el.props.get('visibility');
    if (vis === undefined) throw new Error(`${el.element.address}: visibility did not resolve`);
    const hidden = !faults.visibilityIgnored && visibilityOf(vis.value) !== 'visible';
    const none = v.value.value === 'none';
    const lengths = radiusLengths(el.props, el.element.address);
    const transform = elementTransformWrite(el);
    const context = hitFactContext(el);
    const zv = el.props.get('z-index');
    out.set(el.element.address, { pointerEvents: clipped || none || hidden ? 'none' : 'auto', inherited: !clipped && v.origin === 'inherited' && (none || !hidden), activation: activates(el.element.tag, el.element.attributes), radii: roundsAnyCorner(lengths) ? lengths : [], context, otherContext: context ? hitFactOtherContext(el) : '', transform: transform === null ? [] : transform.ops, origin: transform === null ? NO_ORIGIN : transform.origin, z: zv === undefined ? null : zIndexOf(zv.value) });
    for (const ch of el.children) if (ch.kind === 'element') walk(ch, clipped);
  };
  walk(c.resolved, false);
  return out;
}

// GEN-c (T151 R14): the compile-time ordinal and marker text of every list item in one case (analysis/markers.ts).
export type { ListItemMarker, MarkerType } from './analysis/markers.ts';
import { listItemMarkers } from './analysis/markers.ts';
import { markerTextId } from './lower/paint/list-marker.ts';
import { radiusLengths, roundsAnyCorner } from './lower/paint/radius.ts';
import type { GenCFaults } from './faults/gen-c.ts';

/** The list items of one case in tree order, with their ordinals and marker text; null without a resolved case. */
export function listItemMarkersOf(compiled: object, assignment: Assignment, faults?: GenCFaults): readonly import('./analysis/markers.ts').ListItemMarker[] | null {
  const c = caseOf(compiled, assignment);
  return typeof c === 'string' || c.resolved === null ? null : listItemMarkers(c.resolved, faults);
}

// T065 ANIM-b1: the animation tables of a compile and the runtime animator's TypeScript reference.
export type { AnimationAnalysis, AnimValue } from './analysis/animations.ts';
export type { AnimProgram, SlotListing, TransitionSlot } from './lower/anim-program.ts';
export { ANIM_PROGRAM_VERSION, animTablesOf } from './lower/anim-program.ts';
import { listingRows, lowerAnimProgram } from './lower/anim-program.ts';
import type { AnimationAnalysis as AnimationAnalysisOf } from './analysis/animations.ts';
export { lowerAnimProgram };
// T065: the TypeScript reference animator (packages/parity/src/anim-cases.ts) reads these.
export type { EasingValue } from './css/properties/animation.ts';
export { animationKind } from './css/animation-kinds.ts';

/**
 * The animation tables of one state program: its cases' resolved trees in the program's assignment order. In a band program an
 * assignment holds the @media band, and its case is that band's, with the band's own analysis.
 */
export function animProgramOf(compiled: object, assignments: readonly Assignment[]): import('./lower/anim-program.ts').AnimProgram | null {
  const record = internalRecord(compiled);
  if (record === undefined || record.animation === null) return null;
  return lowerAnimProgram(record.animation, programCases(compiled, record, assignments));
}

/** Every (node, property) a transition lists in the assignments, with its listing per assignment (lower/anim-program.ts listingRows). */
export function animListingsOf(compiled: object, assignments: readonly Assignment[]): ReturnType<typeof listingRows> | null {
  const record = internalRecord(compiled);
  if (record === undefined || record.animation === null) return null;
  return listingRows(record.animation, programCases(compiled, record, assignments));
}

/** The resolved case of each assignment, with its band's animation analysis where it names a band. */
function programCases(compiled: object, record: NonNullable<ReturnType<typeof internalRecord>>, assignments: readonly Assignment[]): { key: string; resolved: ResolvedElement; analysis?: AnimationAnalysisOf }[] {
  const isBand = (x: Assignment[number]): boolean => x.state.instance === BAND_ATOM_INSTANCE && x.state.state === BAND_ATOM_STATE;
  return assignments.map((a) => {
    const band = a.find(isBand)?.value;
    if (band !== undefined) {
      const bands = record.bands;
      if (bands === null || typeof band !== 'number') throw new Error(`the assignment ${JSON.stringify(a)} names a band the compile has no cases for`);
      const rest = a.filter((x) => !isBand(x));
      const c = bands.cases[band]?.find((x) => x.key === keyOfAssignment(rest));
      const analysis = bands.animations[band];
      if (c === undefined || c.resolved === null || analysis === undefined) throw new Error(`no resolved case for the assignment ${JSON.stringify(a)} in band ${band}`);
      return { key: c.key, resolved: c.resolved, analysis };
    }
    const c = caseOf(compiled, a);
    if (typeof c === 'string' || c.resolved === null) throw new Error(`no resolved case for the assignment ${JSON.stringify(a)}`);
    return { key: c.key, resolved: c.resolved };
  });
}

/** The animation features a compile uses (the support gate's keys in the animation context), sorted. */
export function animationFeatures(compiled: object): readonly string[] {
  const record = internalRecord(compiled);
  if (record === undefined || record.animation === null) return [];
  return [...new Set(record.animation.features.map((f) => f.feature))].sort();
}

// MQ-R1 (notes/T067-mq-r-spec.md R4, R5): the @media bands of the native output, their per-case programs and the band program.
export type { BandAnalysis, BandCase, BandRuntimeFaults } from './lower/band-program.ts';
export { BAND_KEY, BAND_PROGRAM_VERSION, BAND_STATE, bandAtom, bandEnvironmentOf, bandOf, bandStateIndex, bandStateProgram, bandTableOf, BandProgramError, dependsOnViewport, ENV_INSTANCE, NO_BAND_RUNTIME_FAULTS, withBand } from './lower/band-program.ts';
export type { InternalBands } from './project.ts';
export { CONTAINER_AT_RULE_FEATURE, MEDIA_AT_RULE_FEATURE, MEDIA_CONTEXT, mediaFeatureKey } from './project.ts';
// MQ-R2 (T067 R9): the device readings the device features answer from.
export type { MediaDevice } from './media/index.ts';
export { DESKTOP_DEVICE, TOUCH_DEVICE } from './media/index.ts';
import { BAND_STATE as BAND_ATOM_STATE, bandStateProgram as deriveBandProgram, ENV_INSTANCE as BAND_ATOM_INSTANCE } from './lower/band-program.ts';
import { assignmentKey as keyOfAssignment } from './analysis/link.ts';
import { bandAt as partitionBandAt, DESKTOP_DEVICE as DESKTOP_DEVICE_OF } from './media/index.ts';
import type { MediaDevice } from './media/index.ts';
import { CONTAINER_AT_RULE_FEATURE as CONTAINER_AT_RULE_FEATURE_KEY, MEDIA_AT_RULE_FEATURE as MEDIA_AT_RULE_FEATURE_KEY, mediaFeatureKey as mediaFeatureKeyOf } from './project.ts';
import type { BandRuntimeFaults } from './lower/band-program.ts';
import type { StateFaults, StateProgram } from './lower/state-program.ts';

/** The @media bands of a compile's native output: the band table, each band's condition and the per-case programs' band; null without @media. */
export function nativeBands(compiled: object): { readonly table: import('@dragon/layout').rtBand.BandTable; readonly conditions: readonly string[]; readonly initial: number } | null {
  const record = internalRecord(compiled);
  if (record === undefined || record.bands === null) return null;
  return { table: record.bands.table, conditions: record.bands.conditions, initial: record.bands.initial };
}

/**
 * The media profile keys a compile's native output uses (T067 R13): the at-rule and each atom's feature, and at-rule:@container
 * when @container rules apply in its bands (CQ), sorted; none without bands.
 */
export function mediaFeatures(compiled: object): readonly string[] {
  const record = internalRecord(compiled);
  if (record === undefined || record.bands === null || record.bands.partition.atoms.length === 0) return [];
  const container = record.bands.container ? [CONTAINER_AT_RULE_FEATURE_KEY] : [];
  // The authored feature names, as the profile gate reads them (-webkit-device-pixel-ratio has its own row, though its atom is resolution's).
  return [MEDIA_AT_RULE_FEATURE_KEY, ...container, ...[...new Set(record.bands.partition.atoms.map((a) => a.feature.base))].map(mediaFeatureKeyOf)].sort();
}

/**
 * The band that holds a viewport on a device (headless Chrome's desktop page at DPR 1 by default) by the compile-time partition
 * (media/band.ts bandAt over CSS px): the independent reference the
 * runtime's band lookup is checked against; 0 without @media, null when no band holds it (only a planted partition leaves a gap).
 */
export function nativeBandOfViewport(compiled: object, viewport: { readonly width: number; readonly height: number }, device: MediaDevice = DESKTOP_DEVICE_OF): number | null {
  const record = internalRecord(compiled);
  if (record === undefined) throw new Error('not a compiled result from this package');
  if (record.bands === null) return 0;
  return partitionBandAt(record.bands.partition, viewport, undefined, device)?.index ?? null;
}

/** One case in one band, or why there is none; the targets' check is the caller's. */
function bandCaseOf(record: NonNullable<ReturnType<typeof internalRecord>>, assignment: Assignment, band: number): { readonly nativeLowered: import('@dragon/layout').LayoutBox; readonly resolved: ResolvedElement } | string {
  const cases = record.bands?.cases[band];
  if (cases === undefined) return `no band ${band} (the compile has ${record.bands?.cases.length ?? 1})`;
  const key = keyOfAssignment(assignment);
  const c = cases.find((x) => x.key === key);
  if (c === undefined) return `no reachable case for the assignment ${JSON.stringify(assignment)} in band ${band}`;
  if (c.nativeLowered === null || c.resolved === null) return `the case has no native lowering in band ${band}`;
  return { nativeLowered: c.nativeLowered, resolved: c.resolved };
}

/** Both native backends' programs of one case in one band (nativePrograms for the per-case programs' own band). */
export function nativeBandPrograms(compiled: object, assignment: Assignment, band: number): NativePrograms {
  const record = internalRecord(compiled);
  if (record === undefined) return { kind: 'blocked', reason: 'not a compiled result from this package' };
  if (record.bands === null) return band === 0 ? nativePrograms(compiled, assignment) : { kind: 'blocked', reason: `the compile has no @media bands, so no band ${band}` };
  if (record.bands.cases[band] === undefined) return { kind: 'blocked', reason: `no band ${band} (the compile has ${record.bands.cases.length})` };
  const targets = (compiled as { targets?: Record<string, string> }).targets ?? {};
  for (const t of ['ios', 'android']) if (targets[t] !== 'checked') return { kind: 'blocked', reason: `the ${t} target is ${targets[t] === undefined ? 'not configured' : targets[t]}` };
  const c = bandCaseOf(record, assignment, band);
  if (typeof c === 'string') return { kind: 'blocked', reason: c };
  try {
    return { kind: 'ready', programs: lowerNativePrograms(c.nativeLowered, c.resolved, record.images, movingOf(record), record.textPlants, record.hostImages) };
  } catch (e) {
    if (e instanceof ProgramError) return { kind: 'blocked', reason: e.message };
    throw e;
  }
}

/** The used colour scheme of a case's root in a band (the scheme of the UA dataset it was resolved with) and that scheme's Canvas colour. */
export function usedSchemeOf(compiled: object, assignment: Assignment, band: number): { readonly colorScheme: 'light' | 'dark'; readonly canvas: Rgba8 } | string {
  const record = internalRecord(compiled);
  if (record === undefined) return 'not a compiled result from this package';
  const key = keyOfAssignment(assignment);
  const c = record.bands === null ? (band === 0 ? caseByAssignment(record, assignment) : undefined) : record.bands.cases[band]?.find((x) => x.key === key);
  if (c === undefined || c.resolved === null) return `no resolved case for the assignment ${JSON.stringify(assignment)} in band ${band}`;
  const ua = environmentOf(c.resolved).ua;
  const canvas = ua.systemColors['Canvas'];
  const parsed = canvas === undefined || canvas === null ? null : parseComputedColor(canvas);
  if (parsed === null || (ua.colorScheme !== 'light' && ua.colorScheme !== 'dark')) throw new Error(`the ${ua.platform} UA dataset has no Canvas colour or scheme`);
  return { colorScheme: ua.colorScheme, canvas: parsed };
}

/** One native backend's program of one case in one band: ready when the result checks that backend's target, whatever the other's. */
export function nativeBandProgramFor(compiled: object, assignment: Assignment, band: number, target: 'ios' | 'android'): { readonly kind: 'ready'; readonly program: NativeProgram } | { readonly kind: 'blocked'; readonly reason: string } {
  const record = internalRecord(compiled);
  if (record === undefined) return { kind: 'blocked', reason: 'not a compiled result from this package' };
  if (record.bands === null) return band === 0 ? nativeProgramFor(compiled, assignment, target) : { kind: 'blocked', reason: `the compile has no @media bands, so no band ${band}` };
  const state = ((compiled as { targets?: Record<string, string> }).targets ?? {})[target];
  if (state !== 'checked') return { kind: 'blocked', reason: `the ${target} target is ${state === undefined ? 'not configured' : state}` };
  const c = bandCaseOf(record, assignment, band);
  if (typeof c === 'string') return { kind: 'blocked', reason: c };
  try {
    return { kind: 'ready', program: lowerNativeProgram(target === 'ios' ? 'uikit' : 'android-views', c.nativeLowered, c.resolved, record.images, movingOf(record), record.textPlants, record.hostImages) };
  } catch (e) {
    if (e instanceof ProgramError) return { kind: 'blocked', reason: e.message };
    throw e;
  }
}

/** The interaction partition of one case in one band (interactionPartitionOf for the per-case programs' own band); null when it did not resolve. */
export function interactionPartitionIn(compiled: object, assignment: Assignment, band: number): InteractionPartition | null {
  const record = internalRecord(compiled);
  if (record === undefined) return null;
  if (record.bands === null) return band === 0 ? interactionPartitionOf(compiled, assignment) : null;
  const key = keyOfAssignment(assignment);
  return record.bands.cases[band]?.find((x) => x.key === key)?.partition ?? null;
}

/**
 * The band program of a compile for one backend: every reachable (assignment, band) pair's programs, env#band last, the initial
 * assignment in the per-case programs' band first. A compile without @media is one band.
 */
export function nativeBandProgram(compiled: object, backend: NativeBackend, faults?: StateFaults, bandFaults?: BandRuntimeFaults): StateProgram {
  const bands = nativeBands(compiled);
  const count = bands === null ? 1 : bands.table.bands.length;
  const cases = compiledCases(compiled).flatMap((c) => Array.from({ length: count }, (_, band) => {
    const p = nativeBandPrograms(compiled, c.assignment, band);
    if (p.kind !== 'ready') throw new Error(`no native programs for ${JSON.stringify(c.assignment)} in band ${band}: ${p.reason}`);
    return { assignment: c.assignment, isInitial: c.isInitial, band, program: p.programs[backend] };
  }));
  return deriveBandProgram(backend, cases, count, bands === null ? 0 : bands.initial, faults, bandFaults);
}

// SELD-R2 (notes/T064-seld-r2-spec.md): interaction states, their partition and the generated web conditions.
export type { ChainValue, FocusValue, ForcedPseudo, InteractionElement, InteractionKind, InteractionPartition, InteractionValue, StateMatch } from './analysis/interaction.ts';
export { chainStateOf, comboIndex, focusTargetOf, HIT_MODELLED, hitUnmodelledBox, hitUnmodelledFact, isFocusable, MAX_INTERACTION_COMBINATIONS, MAX_INTERACTION_STATES, ruleIsInteractive, selectorIsInteractive, stateMembers } from './analysis/interaction.ts';
// SELD-R2 PR 5: the native interaction gate's profile row keys (profile-rows.ts deriveInteractionRows).
export { interactionContext, interactionRowFeature } from './analysis/interaction.ts';
export type { InteractionState } from './analysis/match.ts';
export { NO_INTERACTION } from './analysis/match.ts';
export type { InteractionCondition, WebInteraction } from './emit/web-css.ts';
export { conditionsExclusive, gatedConditions, HOVER_MEDIA, interactionCondition, NO_HOVER_MEDIA } from './emit/web-css.ts';

// SELD-R2 PR 3 (notes/T064-seld-r2-spec.md R7, R12, R16): the interaction program and the interaction runtime's reference.
export type { InteractionLevel, InteractionLevelInput, InteractionProgram } from './lower/interaction-program.ts';
export { deriveInteractionProgram, INTERACTION_PROGRAM_VERSION, interactionDelta, interactionProgramAt, interactionTables } from './lower/interaction-program.ts';
export type { InteractionEmit, InteractionScript, InteractionScriptStep } from './emit/runtime/interaction.ts';
export { emitInteractionPrograms, INTERACTION_FAULT_FIELDS, INTERACTION_RUNTIME_VERSION, INTERACTION_TABLE_FIELDS, InteractionEmitError, interactionFaultsLit, interactionTablesLit, TRACE_LINE, traceLineOf } from './emit/runtime/interaction.ts';
import type { InteractionLevelInput as LevelInput } from './lower/interaction-program.ts';

/**
 * The interaction level input of one app assignment for one backend: its partition, each partition state's per-case program, and
 * per element whether its control consumes a touch (input type=range, P7) and whether pointer focus on it is focus-visible (R8).
 */
export function interactionLevelInput(compiled: object, assignment: Assignment, backend: NativeBackend): LevelInput | string {
  const c = caseOf(compiled, assignment);
  if (typeof c === 'string') return c;
  return levelInputOf(c.partition, c.resolved, c.interaction, (key) => nativePrograms(compiled, assignment, key), () => nativePrograms(compiled, assignment), backend);
}

/** interactionLevelInput in one @media band: the band's own partition and each state's lowering in that band. */
export function interactionLevelInputIn(compiled: object, assignment: Assignment, band: number, backend: NativeBackend): LevelInput | string {
  const record = internalRecord(compiled);
  if (record === undefined) return 'not a compiled result from this package';
  if (record.bands === null) return band === 0 ? interactionLevelInput(compiled, assignment, backend) : `the compile has no @media bands, so no band ${band}`;
  const key = keyOfAssignment(assignment);
  const c = record.bands.cases[band]?.find((x) => x.key === key);
  if (c === undefined) return `no reachable case for the assignment ${JSON.stringify(assignment)} in band ${band}`;
  const lowered = (tree: import('@dragon/layout').LayoutBox | null, resolved: ResolvedElement | null, what: string): NativePrograms => {
    if (tree === null || resolved === null) return { kind: 'blocked', reason: `${what} has no native lowering in band ${band}` };
    try {
      return { kind: 'ready', programs: lowerNativePrograms(tree, resolved, record.images, movingOf(record), record.textPlants, record.hostImages) };
    } catch (e) {
      if (e instanceof ProgramError) return { kind: 'blocked', reason: e.message };
      throw e;
    }
  };
  const lower = (state: string): NativePrograms => {
    const i = c.interaction.find((x) => x.value.key === state);
    return i === undefined ? { kind: 'blocked', reason: `interaction state ${state} has no native lowering in band ${band}` } : lowered(i.nativeLowered, i.resolved, `interaction state ${state}`);
  };
  return levelInputOf(c.partition, c.resolved, c.interaction, lower, () => lowered(c.nativeLowered, c.resolved, 'the case'), backend);
}

function levelInputOf(partition: InteractionPartition | null, resolved: ResolvedElement | null, interaction: readonly { readonly value: InteractionValue }[], lower: (state: string) => NativePrograms, caseLowered: () => NativePrograms, backend: NativeBackend): LevelInput | string {
  if (partition === null || resolved === null) return 'the case did not resolve';
  const elements = new Map<string, ResolvedElement>();
  const walk = (el: ResolvedElement): void => {
    elements.set(el.element.address, el);
    for (const ch of el.children) if (ch.kind === 'element') walk(ch);
  };
  walk(resolved);
  const programs: NativeProgram[] = [];
  // Each state's program shares what it does not change with the case's own (shared-boxes.ts).
  const own = interaction.length === 0 ? null : caseLowered();
  for (const i of interaction) {
    const p = lower(i.value.key);
    if (p.kind === 'blocked') return `interaction state ${i.value.key}: ${p.reason}`;
    programs.push(own?.kind === 'ready' ? sharedProgram(own.programs[backend], p.programs[backend]) : p.programs[backend]);
  }
  const typeOf = (address: string): string | null => {
    const el = elements.get(address)?.element;
    if (el === undefined) return null;
    if (el.tag === 'textarea') return 'textarea';
    return el.tag === 'input' ? (el.attributes.get('type')?.trim().toLowerCase() || 'text') : null;
  };
  return {
    partition,
    programs,
    touchConsumesTap: (address) => typeOf(address) === 'range',
    keyboardInput: (address) => {
      const el = elements.get(address)?.element;
      return el !== undefined && pointerFocusVisible(el);
    },
  };
}
export { LISTED_OPTIONS_ATTRIBUTE } from './forms/select.ts';
