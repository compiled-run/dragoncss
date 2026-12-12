// createProject: one configuration, complete snapshots, no publishable partial output (docs/api.md §2.1-2.2).
// Every reachable assignment is resolved, checked and lowered as its own case; nothing is deduplicated (docs/api.md §7).
import type { LayoutBox } from '@dragon/layout';
import { attributeRefusal } from './attributes.ts';
import { styleAttributeRules } from './analysis/style-attribute.ts';
import { dimensionRefusal, iframeSrcRefusal } from './analysis/elements/replaced.ts';
import { isSvgShapeTag, svgAttributeRefusal } from './analysis/elements/svg.ts';
import { compileImages, imageMapProblem } from './images/compile.ts';
import type { RuntimeImageLayout } from './images/runtime.ts';
import { runtimeImageNotes, runtimeLayoutRefusals, runtimeSrcSelectorRefusals, withFollowedImages } from './images/runtime.ts';
import type { CompiledImages } from './images/compile.ts';
import { compileVideos } from './videos/compile.ts';
import type { ImageAssetMap } from './images/manifest.ts';
import { CanonicalText, canonicalJson, sha256Hex, sha256HexBytes } from './digest.ts';
import { authored, diagnostic, unlocated } from './diagnostics/catalogue.ts';
import { webrefVersion } from './css/grammar.generated.ts';
import type { Longhand } from './css/properties.ts';
import type { SeldR2Faults } from './faults/seld-r2.ts';
import { PROPERTY_ROLE } from './css/properties.ts';
import type { ContainerCondition, Declaration, EnclosedRules, LonghandValue, Rule, RuleCondition } from './css/stylesheet.ts';
import { featureOf, parseStylesheet } from './css/stylesheet.ts';
import { browserOnlyDiagnostic, splitNotApplicable, withoutRepeatedBrowserOnly } from './css/not-applicable.ts';
import { browserOnlyEntry } from './profiles/browser-only-native.ts';
import type { UsedKey } from './analysis/context.ts';
import { usedKeys } from './analysis/context.ts';
import { checkComputed, propagatedFrom } from './analysis/computed-checks.ts';
import { checkTranslucent, refuseAnimatedGroups } from './analysis/paint-values/effects.ts';
import { checkGradientPhase } from './analysis/paint-values/gradient-phase.ts';
import { checkSelectable } from './analysis/selection.ts';
import { checkBidi } from './analysis/bidi.ts';
import { checkStackingClips } from './analysis/paint-values/stacking.ts';
import { checkTranslucentOutlines } from './analysis/paint-values/outline.ts';
import { inDomain, validateInput, type ValidInput } from './analysis/input.ts';
import type { InteractionPartition, InteractionValue } from './analysis/interaction.ts';
import { checkGeneratedIdentity, generatedRuleRefusals, markerRuleRefusals } from './analysis/generated.ts';
import { checkStaticEmptyHosts } from './analysis/pseudo-hosts.ts';
import { emptyPartition, firstInteractionPseudo, stateMembers, hitUnmodelledBox, hitUnmodelledControl, hitUnmodelledFact, svgInStateProgram, interactionCapRefusal, interactionPartition, interactionRefusals, interactionRuleOrigin, focusReachable, forcedOnlyFocus, gateInteractionFeatures, provesPointerRow, ruleIsInteractive } from './analysis/interaction.ts';
import { isCheckboxType, isTextFieldType } from './analysis/elements/controls.ts';
import type { Linked, LinkedElement } from './analysis/link.ts';
import type { InteractionState } from './analysis/match.ts';
import { assignmentKey, groupReachOf, linkDocument } from './analysis/link.ts';
import type { ResolvedElement, ResolvedText, ResolvedValue, RootFont } from './analysis/resolve.ts';
import type { AnimationAnalysis } from './analysis/animations.ts';
import { analyzeAnimations, gateAnimationFeatures, refuseAnimatedSafeAreaInsets, refuseBandedAnimations, refuseCrossAssignmentAnimations, refuseRegisteredTransitions } from './analysis/animations.ts';
import { refuseInteractionAnimations } from './analysis/interaction-animations.ts';
import { refuseZoomedAnimations } from './analysis/zoom.ts';
import { refuseAnimatedCurrentColorPaint } from './analysis/paint-values/current-color-paint.ts';
import { refuseAnimatedFx } from './analysis/fx.ts';
import { refuseStatefulStrokes } from './analysis/text-stroke.ts';
import { refuseAnimatedGradients } from './analysis/paint-values/gradient.ts';
import { refuseAnimatedPixelated } from './analysis/image-rendering.ts';
import { checkTranslucentRoundedDoubles, refuseAnimatedRoundedDoubles } from './analysis/paint-values/radius.ts';
import { refuseAnimatedTranslucentPaint } from './analysis/paint-values/translucent-paint.ts';
import { refuseAnimatedTextFill } from './analysis/paint-values/text-fill.ts';
import { refuseAnimatedShadowUnders } from './analysis/text-shadow.ts';
import { webAnimationsOf } from './lower/anim-program.ts';
import { valueText } from './emit/web-css.ts';
import * as cssTree from 'css-tree';
import type { KeyframesSource } from './css/at-rules/keyframes.ts';
import { parseKeyframesRules } from './css/at-rules/keyframes.ts';
import type { PropertySource, Registrations } from './css/at-rules/property.ts';
import { NO_REGISTRATIONS } from './css/at-rules/property.ts';
import { registrationsOf } from './analysis/registered.ts';
import { rankLayers, revertLayerInAtRules } from './analysis/layers.ts';
import { environmentOf, hiddenPlaceholderOf, markerOf, newResolveMemo, refusedGenerationOf, resolveTree, selectOptionLabelsOf, selectOptionsOf, SUPPORTED_TAGS, valueToString } from './analysis/resolve.ts';
import { usedColorScheme } from './css/properties/color-scheme.ts';
import type { ContainerBand, ContainerRefusals, ContainerUnitRefusals } from './analysis/container-rules.ts';
import { containerAtoms, containerBand, containerConditionsOf, resolveWithContainers } from './analysis/container-rules.ts';
import { ANDROID_VIEWS_EMITTER_VERSION } from './emit/android-views.ts';
import { emitNativeSupport, supportDigest } from './emit/native-support.ts';
import { UIKIT_EMITTER_VERSION } from './emit/uikit.ts';
import { emitWebCss } from './emit/web-css.ts';
import type { WebFontContext, WebInteraction } from './emit/web-css.ts';
import type { AtRuleContext } from './css/at-rules.ts';
import type { FamilyKeyContext } from './css/values.ts';
import { CSS_WIDE, familyListText } from './css/values.ts';
import type { DeclaredFace, FontFaceIssue } from './fonts/font-face.ts';
import { GENERIC_KEYS, validateFontMap } from './fonts/font-map.ts';
import type { EntryResolution, FontMapError } from './fonts/font-map.ts';
import type { FontSelectionRequest } from './fonts/selection.ts';
import type { SfntRefusal } from './fonts/sfnt.ts';
import type { BrotliDecompress } from './fonts/woff.ts';
import { candidates, foldFamily } from './fonts/selection.ts';
import { isSystemFaceRole, systemFaceId } from './fonts/system-faces.ts';
import type { SystemFaceRole } from './fonts/system-faces.ts';
import { faceMetrics, synthesisTraits } from './fonts/metrics.ts';
import { computedLineHeightInt } from './css/chrome-number.ts';
import type { SynthesisAllowed, TextFontValue } from './fonts/weight.ts';
import { requestOf, serializeFontStyle, serializeFontWeight, synthesisOf } from './fonts/weight.ts';
import { synthesisAllowedOf, textFontOfProps } from './analysis/computed.ts';
import { fenceVariableInstance } from './fonts/variable-fence.ts';
import type { VariableFontRefusal } from './fonts/variable-fence.ts';
import { collectFontFaces, familySupport, isSkippedFamily, leavesToPlatform, pinnedFacesOf, projectFonts, renderedFaces, webFontOutput } from './fonts/wire.ts';
import type { FontWireProblem, ProjectedFonts } from './fonts/wire.ts';
import type { CompilerFaults } from './faults.ts';
import { NO_FAULTS } from './faults.ts';
import type { EngineFace } from './lower/ios-layout.ts';
import { LoweringError, lowerTree, rootFontSizeOf, textFontProblem } from './lower/ios-layout.ts';
import { sharedWith } from './lower/shared-boxes.ts';
import { undecidedScrollContainers } from './lower/scroll-decidable.ts';
import { PROGRAM_VERSIONS } from './lower/native-program.ts';
import type { TextPlants } from './lower/native-program.ts';
import type { BandAnalysis } from './lower/band-program.ts';
import { bandTableOf, refuseBandedNativeAnimations, refuseBandedStateSpace, refuseSizeTransitions, tableAssignmentsIn } from './lower/band-program.ts';
import type { rtBand } from '@dragon/layout';
import type { Band, BandPartition } from './media/index.ts';
import { band, bandAt, bandColorScheme, evaluateInBand, featuresOfList, holdsWholePx, parseMediaQueryList } from './media/index.ts';
import { androidProfile } from './profiles/android.ts';
import { iosProfile } from './profiles/ios.ts';
import type { SupportProfile } from './profiles/types.ts';
import { nativeOutlinePending, provenContexts, statusOf, supportedValuesFor, supportedValuesIn } from './profiles/types.ts';
import { webProfile } from './profiles/web.ts';
import type { UaDataset } from './ua/datasets.ts';
import { REFERENCE_PLATFORM, ReferencePlatformUnavailable, uaDatasetFor } from './ua/datasets.ts';
import type {
  ArtifactState,
  Assignment,
  CheckReport,
  Compiled,
  Configured,
  Dependency,
  Diagnostic,
  GeneratedAsset,
  ExplainedCase,
  ExplainQuery,
  ExplainResult,
  FrontEndResult,
  Origin,
  Project,
  ProjectConfig,
  Span,
  Target,
  Targets,
  TreeNode,
} from './types.ts';

/** @internal */
export const COMPILER_VERSION = '1.0.0-alpha.0';
const KNOWN_TARGETS = ['web', 'ios', 'android'] as const;
type KnownTarget = (typeof KNOWN_TARGETS)[number];
/** The native targets, in the order their diagnostics are reported. */
const NATIVE_TARGETS = ['ios', 'android'] as const;

/** The API level range of the android target (docs/api.md §2.1). */
export const ANDROID_MIN_SDK = { min: 31, max: 36 } as const;

/** @internal Test-only replacement profiles may omit android, which then reads the committed android profile. */
export type SupportProfiles = { readonly web: SupportProfile; readonly ios: SupportProfile; readonly android?: SupportProfile };

/** Profiles copied and deep-frozen by snapshotProfile: the only profiles a project reads, for its checks and its digest alike. */
const profileSnapshots = new WeakSet<SupportProfile>();

/** A copy of plain data (objects, arrays, strings, numbers, booleans, null); anything else throws. */
function copyPlain(v: unknown): unknown {
  if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.map(copyPlain);
  if (typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copyPlain(x)]));
  throw new Error(`a support profile holds ${typeof v}, not plain data`);
}

/** A deep-frozen copy of a profile (the profile itself when it is already one), so no caller can change it after a project reads it. */
function snapshotProfile(profile: SupportProfile): SupportProfile {
  if (profileSnapshots.has(profile)) return profile;
  const copy = deepFreeze(copyPlain(profile) as SupportProfile);
  profileSnapshots.add(copy);
  return copy;
}

/** The generated profiles are this module's own data: frozen in place, so they are their own snapshots. */
function ownSnapshot(profile: SupportProfile): SupportProfile {
  if (Object.isFrozen(profile)) throw new Error(`the ${profile.target} profile is already frozen, so it cannot be frozen whole here`);
  profileSnapshots.add(deepFreeze(profile));
  return profile;
}

/** @internal The committed support profiles, deep-frozen. */
export const COMMITTED_PROFILES: Required<SupportProfiles> = Object.freeze({ web: ownSnapshot(webProfile), ios: ownSnapshot(iosProfile), android: ownSnapshot(androidProfile) });

/** @internal The profile of one target. */
export function profileFor(profiles: SupportProfiles, t: KnownTarget): SupportProfile {
  return t === 'android' ? (profiles.android === undefined ? COMMITTED_PROFILES.android : profiles.android) : profiles[t];
}

function snapshotProfiles(profiles: SupportProfiles): Required<SupportProfiles> {
  return Object.freeze({ web: snapshotProfile(profiles.web), ios: snapshotProfile(profiles.ios), android: snapshotProfile(profileFor(profiles, 'android')) });
}

/**
 * @internal
 * One reachable assignment's results: stage-1 resolution, the ios lowering and the web class binding.
 */
export type InternalCase = {
  readonly key: string;
  readonly assignment: Assignment;
  readonly isInitial: boolean;
  readonly resolved: ResolvedElement | null;
  /** The native lowered layout tree (the ios lowering); border widths are computed CSS px, which the engine snaps for the environment's DPR. */
  readonly nativeLowered: LayoutBox | null;
  /** The engine lane's tree: nativeLowered when a native target is checked, else an engine-mode lowering when only deferred font refusals block native. */
  readonly engineLowered: LayoutBox | null;
  /** Why the case has no engine lowering (the engine-mode lowering failure, or a native blocker that is not deferred), or null. */
  readonly engineRefusal: string | null;
  readonly webClassOf: ReadonlyMap<string, string> | null;
  /** Profile row keys ("<feature>@<context>") this case uses, per target, sorted. */
  readonly features: ReadonlyMap<Target, readonly string[]>;
  /** SELD-R2: the case's interaction partition (null when it did not resolve) and each distinct state but none, resolved and lowered. */
  readonly partition: InteractionPartition | null;
  readonly interaction: readonly InternalInteraction[];
};

/** @internal One interaction state of a case: its value, resolution and native lowering; the web classes are the case's. */
/** forcedOnly: a state only forcing reaches, which a host that never forces skips (resolved is then the case's own tree). */
export type InternalInteraction = { readonly value: InteractionValue; readonly resolved: ResolvedElement; readonly nativeLowered: LayoutBox | null; readonly forcedOnly: boolean };

/**
 * @internal
 * Internal-only data kept beside a compiled result; never reachable from the public entry.
 */
export type InternalRecord = {
  readonly documentId: string | null;
  /** The environment direction every case was resolved for. */
  readonly direction: 'ltr' | 'rtl';
  /** The reference platform whose UA dataset the result was resolved with, and the root font of its environment. */
  readonly platform: string;
  readonly rootFont: RootFont;
  readonly profiles: Required<SupportProfiles>;
  readonly cases: readonly InternalCase[];
  readonly linked: Linked | null;
  /** The font context font-family feature keys were resolved against. */
  readonly fonts: FamilyKeyContext;
  /** With system fonts, each bundled face's system fallback by face id: the system face its family list goes on to ('' for two). */
  readonly fontFallbacks: ReadonlyMap<string, string>;
  /** T065: the transitions and animations of the native band's cases, null when the analysis did not run. */
  readonly animation: AnimationAnalysis | null;
  /** MQ-R1: the @media bands of the native output, null for a sheet without @media or one whose analysis did not run. */
  readonly bands: InternalBands | null;
  /**
   * SELD-R2: the native targets on which a compile outside the parity lanes refuses this document's interaction rules
   * (gateInteractionFeatures). In a lanes compile those targets lower, but their cases prove no profile row users could use.
   */
  readonly laneOnlyNative: readonly ('ios' | 'android')[];
  /** SELD-R2 PR 5: whether an input can focus some element of the document (focusReachable); with none, focus is forced-only. */
  readonly focusReachable: boolean;
  /** REPL-a: the bytes of every drawable image src, for the native image paint. */
  readonly images: ReadonlyMap<string, Uint8Array>;
  /** The host draws each <img>'s picture (InternalOptions.hostImages): the native paint writes no image content for an <img>. */
  readonly hostImages: boolean;
  /** TXT-W: the synthetic bold and oblique plants, which the native lowering reads (native-program.ts textPaint). */
  readonly textPlants: TextPlants;
  /**
   * Factored states with @media bands: per group, per band, the band whose rows it reads (bandClasses): bands in which every element
   * the group changes styles alike share one, the initial band's class reading the initial band.
   */
  readonly groupBandClasses: readonly (readonly number[])[] | null;
};

/**
 * @internal
 * MQ-R1 (notes/T067-mq-r-spec.md R4): the band table, the band the per-case programs (InternalRecord.cases) are in, and every
 * band's cases in case order, each with its resolution and native lowering.
 */
export type InternalBands = {
  /** The compile-time partition (media/band.ts), whose intervals are an evaluator independent of the runtime's atoms. */
  readonly partition: Extract<BandPartition, { kind: 'bands' }>;
  readonly table: rtBand.BandTable;
  readonly conditions: readonly string[];
  readonly initial: number;
  readonly cases: readonly (readonly InternalBandCase[])[];
  /** CQ: whether @container rules apply in the bands (their profile row is at-rule:@container). */
  readonly container: boolean;
  /** T065: each band's transitions and animations, by band; empty when the analysis did not run. */
  readonly animations: readonly AnimationAnalysis[];
};

/** @internal One case in one band. */
export type InternalBandCase = { readonly key: string; readonly resolved: ResolvedElement | null; readonly nativeLowered: LayoutBox | null; readonly partition: InteractionPartition | null; readonly interaction: readonly InternalInteraction[] };

const records = new WeakMap<object, InternalRecord>();

/** @internal */
export function internalRecord(compiled: object): InternalRecord | undefined {
  return records.get(compiled);
}

/**
 * @internal
 * faults: seeded resolver and lowering errors. profiles 'derive' is used only by scripts/gen-profile-rows.ts: it records
 * row keys without enforcing the profiles, so the generator can find which cases pass before any row exists. direction: the
 * reference environment's direction (docs/api.md §7), which resolution gives the root; the public entry compiles for ltr.
 * platform: the reference platform whose Chrome UA dataset is read (REFERENCE_PLATFORM when absent); a platform with no dataset
 * is refused. rootFont: 'ahem' is the parity fixture environment, which sets the root font-family to Ahem (docs/api.md §10.1);
 * the public entry uses 'ua-default'. supportProfiles: test-only replacement profiles. foldViewport: the fixed viewport (CSS px)
 * whose band the per-case native programs are in when the stylesheet's @media rules split it into bands (MQ-a); absent in the
 * public entry, where they are in band 0. Every band is resolved and lowered for native either way (MQ-R1, InternalRecord.bands).
 */
/** One native target's committed lanes verdict (the shape profiles/native-lanes.ts is generated in). */
export type NativeLanesVerdict = { readonly recorded: boolean; readonly stale: readonly string[]; readonly notPassing: readonly string[] };
export type NativeLanes = { readonly ios: NativeLanesVerdict; readonly android: NativeLanesVerdict };

export type InternalOptions = {
  readonly faults: CompilerFaults;
  /**
   * The committed lanes verdict a native output is judged by (createProject passes profiles/native-lanes.ts). Without it a
   * checked native output is analysis-only and says the verdict was not given, never ready; the compiler itself does not
   * import the verdict, so a regen of lanes.json does not invalidate every compiling step.
   */
  readonly nativeLanes?: NativeLanes;
  readonly profiles: 'enforce' | 'derive';
  readonly direction: 'ltr' | 'rtl';
  readonly platform?: string;
  readonly rootFont?: RootFont;
  readonly supportProfiles?: SupportProfiles;
  readonly foldViewport?: Viewport;
  /**
   * Native targets lower real bundled faces (TXT1a-2 phase C). On by default since phase R: the device bridge measures and draws every
   * bundled real face through the shim (emit/native-support.ts DragonBridge.faces); false keeps every non-Ahem face refused natively.
   */
  readonly nativeRealFaces?: boolean;
  /**
   * SELD-R2: the parity lanes compile :hover, :active, :focus and :focus-visible on native, to prove each state's resolution ahead
   * of the native runtime; every other compile refuses them there unless the profile proves them (gateInteractionFeatures).
   */
  readonly interactionLanes?: boolean;
  /**
   * The host presents the top layer itself (a Markless host): every <dialog> is laid out as shown with showModal(), in the top
   * layer with its ::backdrop, and the host shows or hides it. Without it <dialog> is refused, as nothing would present it.
   */
  readonly hostTopLayer?: boolean;
  /** The host paints the canvas in the root's used colour scheme (a Markless host), so native draws a dark root; else it is refused. */
  readonly hostCanvas?: boolean;
  /** The host app runs a form's submission and reset (a Markless host), so a submit or reset button inside a <form> compiles. */
  readonly hostForms?: boolean;
  /** The host draws and edits every single-line text field natively (a Markless host), so an editable one is laid out; else native refuses it. */
  readonly hostTextEditing?: boolean;
  /** The host never forces an interaction state (a Markless host), so native skips a state only forcing reaches (forcedOnlyFocus). */
  readonly hostUnforced?: boolean;
  /**
   * The host draws each <img>'s picture itself from the file's bytes (a Markless host): Dragon sizes the element from the file's
   * natural size and paints no image content, so a format REPL-a does not decode is laid out rather than refused.
   */
  readonly hostImages?: boolean;
  /** Factor the free states into groups (analysis/link.ts StateGroup) when native cannot hold every assignment, or, for tests, always. */
  readonly factorStates?: 'over-limits' | 'always';
  /** The host's Brotli decoder, which a WOFF2 @font-face src needs; without one a WOFF2 is DRAGON_FONT_UNREADABLE (no-brotli). */
  readonly brotliDecompress?: BrotliDecompress;
  /**
   * Native targets resolve the font map's platform generics, and a font-family left at its initial value, to system faces
   * (fonts/system-faces.ts), which the export measures per target at build time. Off: native refuses them as before.
   */
  readonly systemFonts?: boolean;
  /**
   * REPL-r1: the build-time layout an img whose src is set at run time is proven with (images/runtime.ts). Without it every such img
   * is DRAGON_RUNTIME_IMAGE_SIZE, as nothing would prove its box does not follow its image.
   */
  readonly runtimeImageLayout?: RuntimeImageLayout;
};

type Viewport = { readonly width: number; readonly height: number };

type Resolved = {
  readonly faults: CompilerFaults;
  readonly profiles: 'enforce' | 'derive';
  readonly direction: 'ltr' | 'rtl';
  readonly rootFont: RootFont;
  readonly ua: UaDataset;
  /** Snapshots (snapshotProfile): the support checks and the digest read these same objects. */
  readonly supportProfiles: Required<SupportProfiles>;
  readonly foldViewport: Viewport | null;
  readonly nativeRealFaces: boolean;
  readonly interactionLanes: boolean;
  readonly hostTopLayer: boolean;
  readonly hostCanvas: boolean;
  readonly hostForms: boolean;
  readonly hostTextEditing: boolean;
  readonly hostUnforced: boolean;
  readonly hostImages: boolean;
  readonly factorStates: 'never' | 'over-limits' | 'always';
  readonly systemFonts: boolean;
  readonly nativeLanes: NativeLanes | null;
  readonly brotliDecompress: BrotliDecompress | null;
  readonly runtimeImageLayout: RuntimeImageLayout | null;
};

function deepFreeze<T>(v: T): T {
  if (v !== null && typeof v === 'object' && !Object.isFrozen(v) && !(v instanceof Uint8Array) && !(v instanceof Map)) {
    Object.freeze(v);
    for (const k of Object.keys(v)) deepFreeze((v as Record<string, unknown>)[k]);
  }
  return v;
}

/** The message of one font map problem. */
function fontMapMessage(e: FontMapError): string {
  switch (e.kind) {
    case 'unknown-generic':
      return `fonts.generics.${e.key} is not a generic family (the generics are ${GENERIC_KEYS.join(', ')})`;
    case 'invalid-entry':
      return e.key === '(map)' ? `fonts: ${e.reason}` : `fonts entry ${e.key}: ${e.reason}`;
    case 'invalid-face-descriptor':
      return `fonts entry ${e.key}: ${e.descriptor} "${e.text}" is not a valid @font-face descriptor value`;
    case 'pinned-family-conflict':
      return `fonts entries ${e.keys.join(', ')} pin the family "${e.family}" to different faces`;
  }
}

function validateConfig(config: { projectId: unknown; targets: unknown; fonts?: unknown; images?: unknown }): Diagnostic[] {
  const out: Diagnostic[] = [];
  const bad = (message: string, manual: string): void => {
    out.push(diagnostic('DRAGON_CONFIG_INVALID', { origin: unlocated('configuration'), message, manual }));
  };
  if (typeof config.projectId !== 'string' || config.projectId.length === 0) bad('projectId must be a non-empty string', 'Set projectId.');
  for (const k of Object.keys(config)) if (k !== 'projectId' && k !== 'targets' && k !== 'fonts' && k !== 'images') bad(`unknown configuration key "${k}"`, `Remove ${k}.`);
  if (config.images !== undefined) {
    const problem = imageMapProblem(config.images);
    if (problem !== null) bad(problem, 'Set images to { "<src>": "<snapshot asset id>" }.');
  }
  if (config.fonts !== undefined) {
    const v = validateFontMap(config.fonts);
    if (!v.ok) for (const e of v.errors) out.push(diagnostic('DRAGON_FONT_MAP_INVALID', { origin: unlocated('configuration fonts'), message: fontMapMessage(e) }));
  }
  const t = config.targets;
  if (typeof t !== 'object' || t === null || Object.keys(t).length === 0) {
    bad('targets must name at least one target', 'Configure { ios: { minimum: "15.0" } } or { web: {} }.');
    return out;
  }
  for (const [k, v] of Object.entries(t)) {
    if (!(KNOWN_TARGETS as readonly string[]).includes(k)) bad(`unknown target "${k}" (Dragon knows web, ios and android)`, 'Remove the target.');
    else if (k === 'android' && !validAndroid(v)) {
      bad(`android needs exactly { minSdk: <integer from ${ANDROID_MIN_SDK.min} to ${ANDROID_MIN_SDK.max}> }`, `Set android.minSdk to an integer API level from ${ANDROID_MIN_SDK.min} to ${ANDROID_MIN_SDK.max}, for example { android: { minSdk: ${ANDROID_MIN_SDK.min} } }.`);
    } else if (k === 'ios' && (typeof v !== 'object' || v === null || typeof (v as { minimum?: unknown }).minimum !== 'string' || Object.keys(v).length !== 1)) {
      bad('ios needs exactly { minimum: string }', 'Set ios.minimum, for example "15.0" (decision 6).');
    } else if (k === 'web' && (typeof v !== 'object' || v === null || Object.keys(v).length !== 0)) bad('web takes no options in milestone 1', 'Use web: {}.');
  }
  return out;
}

/** android is exactly { minSdk } with an integer API level in ANDROID_MIN_SDK. */
export function validAndroid(v: unknown): boolean {
  if (typeof v !== 'object' || v === null || Object.keys(v).length !== 1) return false;
  const m = (v as { minSdk?: unknown }).minSdk;
  return typeof m === 'number' && Number.isInteger(m) && m >= ANDROID_MIN_SDK.min && m <= ANDROID_MIN_SDK.max;
}

function blocksTarget(d: Diagnostic, t: Target): boolean {
  return d.severity === 'error' && (d.target === null || d.target === t);
}

/** The profile features of the svg property family (fill, stroke, stroke-width). */
const SVG_PROFILE_FEATURE = /^(fill|stroke|stroke-width):/;

/** Tags and attributes are checked on every template node, including both arms of every branch and every slot's children. */
/** PNT1: the native refusals of translucent paint whose platform blend is not Skia's (a side-painter outline, a rounded double border). */
function checkTranslucentPaint(root: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  checkTranslucentOutlines(root, targets, diagnostics, reported);
  checkTranslucentRoundedDoubles(root, targets, diagnostics, reported);
}

function checkTemplates(nodes: readonly TreeNode[], diagnostics: Diagnostic[], hostTopLayer: boolean): void {
  for (const n of nodes) {
    if (n.kind === 'element') {
      if (n.tag === 'dialog' && !hostTopLayer) {
        diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ELEMENT', { origin: n.origin, message: `<dialog> ${n.id} is not supported: it renders in the top layer with a ::backdrop, which Dragon lays out only when the host presents the top layer itself (compileNativeStyles topLayer: 'host')` }));
      } else if (n.tag !== 'dialog' && !SUPPORTED_TAGS.has(n.tag)) {
        // FORM-b: Chrome indents a grouped option's label in the closed select (select_type.cc:1025 TextIndentedToRespectGroupLabel).
        const why = n.tag === 'optgroup' ? ': an option group waits for FORM-b select, as Chrome indents a grouped option\'s label' : '';
        diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ELEMENT', { origin: n.origin, message: `<${n.tag}> ${n.id} is not supported${why} (supported: ${[...SUPPORTED_TAGS].join(', ')})` }));
      }
      for (const a of n.attributes) {
        const refusal = attributeRefusal(n.tag, a.name);
        if (refusal !== null) {
          diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ATTRIBUTE', { origin: a.origin, message: `attribute ${a.name} on ${n.id} is not supported: ${refusal}`, manual: 'Remove the attribute, or keep only rendering-neutral attributes (id, data-*, aria-*, role, title, ui-*); select state with a class or an attribute.' }));
        }
        for (const c of a.value) {
          if (c.value === null) continue;
          if (a.name === 'hidden' && c.value.toLowerCase() === 'until-found')
            diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ATTRIBUTE', { origin: a.origin, message: `attribute hidden="until-found" on ${n.id} is not supported: Chrome renders it with content-visibility: hidden (HTML §15.3.1), which keeps the box with its padding and border at size containment and skips its contents (laid out, not painted, out of the accessibility tree); no native view write skips a box's contents yet`, manual: 'Use hidden with no value (display: none), or hide the element with a class.' }));
          const dimension = dimensionRefusal(n.tag, a.name, c.value);
          if (dimension !== null) diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ATTRIBUTE', { origin: a.origin, message: `attribute ${a.name} on ${n.id} is not supported: ${dimension}`, manual: 'Give the attribute a width or height in CSS px, or set the size in CSS.' }));
          const src = iframeSrcRefusal(n.tag, a.name, c.value);
          if (src !== null) diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ATTRIBUTE', { origin: a.origin, message: `attribute ${a.name} on ${n.id} is not supported: ${src}`, manual: 'Give the iframe an absolute https URL.' }));
          const svg = svgAttributeRefusal(n.tag, a.name, c.value);
          if (svg !== null) diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ATTRIBUTE', { origin: a.origin, message: `attribute ${a.name}="${c.value}" on ${n.id} is not supported: ${svg}`, manual: 'Write the attribute with plain numbers (or px) and the commands M, L, H, V, C, S, Q, T and Z.' }));
        }
      }
      checkTemplates(n.children, diagnostics, hostTopLayer);
    } else if (n.kind === 'branch') {
      checkTemplates(n.then, diagnostics, hostTopLayer);
      checkTemplates(n.else, diagnostics, hostTopLayer);
    } else if (n.kind === 'call') {
      for (const s of n.slots) checkTemplates(s.children, diagnostics, hostTopLayer);
    }
  }
}

type SvgContext = 'html' | 'svg' | 'shape';
type SlotScope = ReadonlyMap<string, { readonly children: readonly TreeNode[]; readonly slots: SlotScope; readonly stack: readonly string[] }>;

/**
 * The SVG content model (SVG-a1), checked on the tree as link.ts expands it: a call's root sits where the call sits and a
 * projection's slot children sit where the projection sits, so a component is checked in each context it is called in. An <svg>
 * holds only <path>, <rect> and <circle>, a shape holds nothing, and a shape outside an <svg> is not drawn by Chrome, so each is
 * refused. Both arms of every branch are walked; a component no call reaches renders nothing and is not walked. A call cycle is
 * left to linkDocument (DRAGON_CALL_CYCLE).
 */
function checkSvgContent(valid: ValidInput, diagnostics: Diagnostic[]): void {
  const reported = new Map<TreeNode, Set<SvgContext>>();
  const refuse = (n: TreeNode, inside: SvgContext, message: string): void => {
    const seen = reported.get(n) ?? new Set<SvgContext>();
    if (seen.has(inside)) return;
    seen.add(inside);
    reported.set(n, seen);
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ELEMENT', { origin: n.origin, message }));
  };
  const walk = (nodes: readonly TreeNode[], inside: SvgContext, slots: SlotScope, stack: readonly string[]): void => {
    for (const n of nodes) {
      if (n.kind === 'text') {
        if (inside !== 'html' && n.text.trim() !== '') refuse(n, inside, `text inside an <svg> is not supported: SVG text waits for the SVG structure package SVG-b`);
      } else if (n.kind === 'element') {
        if (SUPPORTED_TAGS.has(n.tag) && inside !== 'html' && !(inside === 'svg' && isSvgShapeTag(n.tag))) {
          refuse(n, inside, `<${n.tag}> ${n.id} inside ${inside === 'svg' ? 'an <svg>' : 'an SVG shape'} is not supported: an <svg> draws only <path>, <rect> and <circle> children until the SVG structure package SVG-b`);
        } else if (inside === 'html' && isSvgShapeTag(n.tag)) {
          refuse(n, inside, `<${n.tag}> ${n.id} outside an <svg> is not supported: Chrome draws an SVG shape only inside an <svg>`);
        }
        walk(n.children, n.tag === 'svg' ? (inside === 'html' ? 'svg' : 'shape') : isSvgShapeTag(n.tag) ? 'shape' : inside, slots, stack);
      } else if (n.kind === 'branch') {
        walk(n.then, inside, slots, stack);
        walk(n.else, inside, slots, stack);
      } else if (n.kind === 'call') {
        const callee = valid.components.get(n.component);
        if (callee === undefined || stack.includes(callee.id)) continue;
        walk(callee.root, inside, new Map(n.slots.map((s) => [s.name, { children: s.children, slots, stack }])), [...stack, callee.id]);
      } else {
        const slot = slots.get(n.slot);
        if (slot !== undefined) walk(slot.children, inside, slot.slots, slot.stack);
      }
    }
  };
  walk(valid.rootComponent.root, 'html', new Map(), [valid.rootComponent.id]);
}

/**
 * FORM-attrs: a button whose form owner is an ancestor <form> submits it when activated (HTML §4.10.6: type submit, the missing
 * and invalid value default) or resets it (type reset): Chrome navigates, or moves a range back to its value, and a form with a
 * submit button also submits implicitly on Enter in a range (§4.10.22.2). The native outputs do none of that, so such a button is
 * refused; type=button, whose activation does nothing, compiles. Walked on the expanded tree, as checkSvgContent is, so a
 * component's button is checked in each form it is called in.
 */
function checkFormButtons(valid: ValidInput, diagnostics: Diagnostic[]): void {
  const reported = new Set<TreeNode>();
  const walk = (nodes: readonly TreeNode[], form: Extract<TreeNode, { kind: 'element' }> | null, slots: SlotScope, stack: readonly string[]): void => {
    for (const n of nodes) {
      if (n.kind === 'element') {
        if (n.tag === 'button' && form !== null && !reported.has(n)) {
          const type = n.attributes.find((a) => a.name === 'type');
          const values = type === undefined ? [null] : type.value.map((c) => c.value);
          const live = values.find((v) => v === null || v.toLowerCase() !== 'button');
          if (live !== undefined) {
            reported.add(n);
            const what = live?.toLowerCase() === 'reset' ? 'resets the form' : 'submits the form (and Chrome navigates)';
            diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ELEMENT', { origin: n.origin, message: `<button> ${n.id} inside <form> ${form.id} ${what} when activated (type ${live ?? 'missing, so submit'}), which the native outputs do not do`, manual: `Set type="button" on <button> ${n.id} and handle the action in the app, or move it out of <form> ${form.id}.` }));
          }
        }
        walk(n.children, n.tag === 'form' ? (form ?? n) : form, slots, stack);
      } else if (n.kind === 'branch') {
        walk(n.then, form, slots, stack);
        walk(n.else, form, slots, stack);
      } else if (n.kind === 'call') {
        const callee = valid.components.get(n.component);
        if (callee === undefined || stack.includes(callee.id)) continue;
        walk(callee.root, form, new Map(n.slots.map((s) => [s.name, { children: s.children, slots, stack }])), [...stack, callee.id]);
      } else if (n.kind === 'projection') {
        const slot = slots.get(n.slot);
        if (slot !== undefined) walk(slot.children, form, slot.slots, slot.stack);
      }
    }
  };
  walk(valid.rootComponent.root, null, new Map(), [valid.rootComponent.id]);
}

const list = (values: readonly string[]): string => (values.length <= 1 ? values.join('') : `${values.slice(0, -1).join(', ')} or ${values[values.length - 1] as string}`);

/** The declaration text a shorthand-filled longhand came from, for messages (T005 rec 2). */
const setBy = (d: Declaration, property: Longhand): string => ((d.alias ?? d.property) === property ? '' : ` (set by ${d.alias ?? d.property}: ${d.text})`);

/**
 * Context-free check: every longhand any declaration sets, including shorthand-filled ones, needs a row in some context. The
 * message lists the property's supported values in each context the declaration applies in (T005 rec 6), from the used keys of
 * the resolved cases; with none known it lists the supported values in any context.
 */
function checkValues(rules: readonly Rule[], targets: readonly KnownTarget[], profiles: SupportProfiles, used: readonly UsedKey[] | ((t: KnownTarget) => readonly UsedKey[]), diagnostics: Diagnostic[], fonts: FamilyKeyContext, scope: RuleScope | null = null): void {
  const seen = new Set<Declaration>();
  for (const rule of rules) {
    // A rule Chrome drops never applies (css/selectors.ts), so its values need no support.
    if (rule.selectors.length > 0 && rule.selectors.every((s) => s.dropped)) continue;
    // MQ-a: a rule is checked only for the targets whose band it applies in.
    const ruleTargets = scope === null ? targets : targets.filter((t) => scope(rule).includes(t));
    for (const [i, d] of rule.declarations.entries()) {
      if (seen.has(d)) continue;
      seen.add(d);
      for (const lh of d.longhands) {
        // A later declaration of the same rule that sets the longhand with at least this importance wins wherever the rule
        // matches (css-cascade-5 §6.1), so the value never applies: `all: initial; font-family: Ahem` needs no font-family: initial.
        if (rule.declarations.slice(i + 1).some((o) => (o.important === true || d.important !== true) && o.longhands.some((x) => x.property === lh.property))) continue;
        const feature = featureOf(lh.property, lh.value, fonts);
        // checkFamilies reports an unmapped family.
        if (feature === 'font-family:<unmapped>') continue;
        const wide = lh.value.kind === 'keyword' && CSS_WIDE.has(lh.value.value);
        for (const t of ruleTargets) {
          const profile = profileFor(profiles, t);
          if (provenContexts(profile, feature).length > 0) continue;
          // CASC: a CSS-wide keyword's value depends on the element, so where the cases resolve it, checkContexts checks the value it
          // computes to there; a keyword no case resolves is still refused here.
          if (wide && (typeof used === 'function' ? used(t) : used).some((u) => u.declaration === d && u.property === lh.property && u.resolved !== undefined)) continue;
          // BROWSER-ONLY: a listed property is an error of its own on native, never "unsupported yet".
          const browserOnly = t === 'web' ? null : browserOnlyEntry(lh.property);
          if (browserOnly !== null) {
            diagnostics.push(browserOnlyDiagnostic(browserOnly, authored(d.valueSpan), t, `${lh.property}: ${valueToString(lh.value)}${setBy(d, lh.property)}`));
            continue;
          }
          // checkOutline refuses these outline styles on native wherever they paint; a zero-width one paints nothing.
          if (t !== 'web' && nativeOutlinePending(feature)) continue;
          const values = supportedValuesFor(profile, lh.property);
          const contexts = [...new Set((typeof used === 'function' ? used(t) : used).filter((u) => u.declaration === d && u.property === lh.property).map((u) => u.context))].sort();
          const alternatives = contexts.length > 0
            ? contexts.map((ctx) => {
              const inCtx = supportedValuesIn(profile, lh.property, ctx);
              return inCtx.length > 0 ? `in ${ctx} use ${list(inCtx)}` : `no ${lh.property} value is proven in ${ctx}`;
            }).join('; ')
            : values.length > 0 ? `supported ${lh.property} values: ${list([...values].sort())}` : `no ${lh.property} value is supported`;
          diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
            origin: authored(d.valueSpan),
            target: t,
            message: `${lh.property}: ${valueToString(lh.value)}${setBy(d, lh.property)} is unsupported (support profile ${profile.revision}); ${alternatives}`,
            manual: values.length > 0 ? `Use one of: ${values.join(', ')}.` : `Remove ${d.alias ?? d.property}; ${t} supports no value of ${lh.property} yet.`,
            profile: { target: t, profileRevision: profile.revision, feature, context: null, status: 'unsupported' },
          }));
        }
      }
    }
  }
}

/** The lowering's font refusal, reported for every laid-out text node of every case, whether or not another error blocks ios. */
function checkFonts(root: ResolvedElement, diagnostics: Diagnostic[], reported: Set<string>, target: 'ios' | 'android', ahemDeclared: boolean, deferrals: Set<string>, realFaceAt: (address: string) => boolean): void {
  const walk = (el: ResolvedElement): void => {
    const display = (el.props.get('display') as ResolvedValue).value;
    if (display.kind === 'keyword' && display.value === 'none') return;
    for (const c of el.children) {
      if (c.kind === 'element') {
        walk(c);
        continue;
      }
      // Native draws its bundled Ahem, so an @font-face that declares Ahem for web would make the targets disagree: it blocks native.
      const problem = textFontProblem(c);
      // TXT1a-2 (notes/T084-txt1a-2.md): native lays out a node whose font resolves to one real bundled face, as the engine does.
      if (problem !== null && realFaceAt(c.node.address)) continue;
      const message = problem ?? (ahemDeclared ? `font-family Ahem on ${c.node.address} names the family an @font-face rule declares, while ${target} draws the bundled Ahem` : null);
      if (message === null) continue;
      const id = `${target}|${c.node.address}|font-family|${message}`;
      if (reported.has(id)) continue;
      reported.add(id);
      const d = diagnostic('DRAGON_UNSUPPORTED_FONT', { origin: c.node.node.origin, message, target });
      diagnostics.push(d);
      if (problem !== null) deferrals.add(deferralKey(d));
    }
  };
  walk(root);
}

/** The text font of an element: its computed font-weight and font-style (analysis/computed.ts, fonts/weight.ts). */
type TextFont = TextFontValue & { readonly synthesis: SynthesisAllowed };

const textFontOf = (el: ResolvedElement): TextFont => ({ ...textFontOfProps(el.props), synthesis: synthesisAllowedOf(el.props) });

const describeFont = (font: TextFont): string => `font-weight ${serializeFontWeight(font.weight)} and font-style ${serializeFontStyle(font.style)}`;

/**
 * Why Chrome would draw a face synthesized (fonts/weight.ts synthesisOf), or null. Where the face file has the bold or italic trait,
 * Chrome suppresses that synthesis (font_custom_platform_data.cc:286-287); no Chrome case proves what it then draws, so it is refused.
 */
function syntheticStyle(face: DeclaredFace, request: FontSelectionRequest, allowed: SynthesisAllowed): string | null {
  const synthetic = synthesisOf(face.capabilities, request, undefined, allowed);
  if (synthetic === null || face.source === null) return synthetic;
  const traits = synthesisTraits(face.source.font);
  if (synthetic === 'synthetic bold' ? traits.bold : traits.italic) return `${synthetic} that Chrome suppresses because the face file has the ${synthetic === 'synthetic bold' ? 'bold' : 'italic'} trait, which Dragon does not model`;
  return synthetic;
}

/** The bundled faces of a compilation: every declared face and every pinned face. */
const bundledFaces = (fonts: ProjectFonts): DeclaredFace[] => [...fonts.declaredFaces, ...fonts.projected.pinned.flatMap((p) => (p.result.face === null ? [] : [p.result.face]))];

/** The one face Chrome draws a text with at a UA font, or why the engine cannot lay it out (engine mode, notes/T083-txt1a-1.md). */
function engineFaceFor(fonts: ProjectFonts, family: ResolvedValue, text: string, font: TextFont, systemFonts: boolean, initial: boolean): EngineFace {
  if (systemFonts && initial) return systemFaceFor('default', font);
  const listText = familyListText(family.value);
  // Every case and interaction state asks again for the same elements' faces; the answer reads only these inputs.
  let known = ENGINE_FACES.get(fonts);
  if (known === undefined) ENGINE_FACES.set(fonts, (known = new Map()));
  const key = JSON.stringify([listText, text, font.weight, font.style, font.synthesis, systemFonts]);
  const had = known.get(key);
  if (had !== undefined) return had;
  const face = engineFaceOf(fonts, listText, text, font, systemFonts);
  known.set(key, face);
  return face;
}

const ENGINE_FACES = new WeakMap<ProjectFonts, Map<string, EngineFace>>();

function engineFaceOf(fonts: ProjectFonts, listText: string | null, text: string, font: TextFont, systemFonts: boolean): EngineFace {
  const support = listText === null ? null : familySupport(listText, fonts.keys.map, fonts.keys.declared);
  if (support === null || support.kind !== 'resolved') return { kind: 'refused', reason: 'the family list does not resolve to bundled faces' };
  const request = requestOf(font.weight, font.style);
  if (systemFonts) {
    // The first entry that draws U+0020 decides the primary font: a family with a bundled face for it, or a platform generic.
    const first = support.resolutions.find((r) => r.kind === 'platform' || ((r.kind === 'declared' || r.kind === 'pinned') && candidates(bundledFaces(fonts), r.family, request, 0x20).length > 0));
    if (first?.kind === 'platform') return isSystemFaceRole(first.key) ? systemFaceFor(first.key, font) : { kind: 'refused', reason: `${first.key} is left to the platform, and no system face plays it` };
  }
  const rendered = renderedFaces(bundledFaces(fonts), support.resolutions, text, request);
  if (rendered.length !== 1) return { kind: 'refused', reason: rendered.length === 0 ? 'no bundled face draws it' : `Chrome draws it with ${rendered.length} faces (font fallback), and the engine lays out one face per text` };
  const face = (rendered[0] as { face: DeclaredFace }).face;
  if (face.source === null) return { kind: 'refused', reason: 'its face has no bytes' };
  if (face.source.font.variable) return { kind: 'refused', reason: 'it resolves to a variable face, which TXT1b proves' };
  const synthetic = syntheticStyle(face, request, font.synthesis);
  if (synthetic !== null) return { kind: 'refused', reason: `Chrome would draw it in ${synthetic} (DRAGON_SYNTHETIC_FONT_STYLE)` };
  const id = faceIdOf(face.source.bytes);
  // A code point no listed bundled face draws goes on down the list to its first platform entry; only text that has one needs it, so
  // a face drawn at two weights (a 700 heading, a 600 icon) has one fallback while only one of them leaves code points to the platform.
  if (!systemFonts || !leavesToPlatform(bundledFaces(fonts), support.resolutions, text, request)) return { kind: 'face', id };
  const chosen = support.resolutions.findIndex((r) => (r.kind === 'declared' || r.kind === 'pinned') && r.family === (rendered[0] as { family: string }).family);
  const next = systemFonts ? support.resolutions.slice(chosen + 1).find((r) => r.kind === 'platform') : undefined;
  const fallback = next?.kind === 'platform' && isSystemFaceRole(next.key) ? systemFaceFor(next.key, font) : null;
  return fallback?.kind === 'face' ? { kind: 'face', id, fallback: fallback.id } : { kind: 'face', id };
}

const FACE_IDS = new WeakMap<Uint8Array, string>();

/** A bundled face's id, the sha256 of its bytes, hashed once per face. */
function faceIdOf(bytes: Uint8Array): string {
  const known = FACE_IDS.get(bytes);
  if (known !== undefined) return known;
  const id = `sha256:${sha256HexBytes(bytes)}`;
  FACE_IDS.set(bytes, id);
  return id;
}

/** The system face of a role at a text font (fonts/system-faces.ts); a weight or style no system face is requested at is refused. */
function systemFaceFor(role: SystemFaceRole, font: TextFont): EngineFace {
  if (font.style.kind === 'oblique') return { kind: 'refused', reason: `font-style ${serializeFontStyle(font.style)} has no system face (normal and italic do)` };
  const id = systemFaceId(role, font.weight, font.style.kind);
  return id === null ? { kind: 'refused', reason: `font-weight ${serializeFontWeight(font.weight)} has no system face (the nine weights 100 to 900 do)` } : { kind: 'face', id };
}

/**
 * Engine mode's faces of a case, by address: each element's primary font (the strut, U+0020) and each laid-out text node's text.
 * With system fonts, a font-family that is still the initial value (inherited from a root that declares none) is the browser's default.
 */
function engineFacesOf(root: ResolvedElement, fonts: ProjectFonts, systemFonts = false): Map<string, EngineFace> {
  const out = new Map<string, EngineFace>();
  const walk = (el: ResolvedElement, parentInitial: boolean): void => {
    const own = textFontOf(el);
    const family = el.props.get('font-family') as ResolvedValue;
    const initial = family.origin === 'initial' || (family.origin === 'inherited' && parentInitial);
    out.set(el.element.address, engineFaceFor(fonts, family, ' ', own, systemFonts, initial));
    for (const c of el.children) {
      if (c.kind === 'element') walk(c, initial);
      else {
        const text = c.props.get('font-family') as ResolvedValue;
        out.set(c.node.address, engineFaceFor(fonts, text, c.text, own, systemFonts, text.origin === 'initial' || (text.origin === 'inherited' && initial)));
      }
    }
  };
  walk(root, false);
  return out;
}

/**
 * R7 (notes/T056-txt1a-spec.md): text a native target would draw in a synthetic bold or oblique style from a bundled face is refused
 * with its own code; native has no proof of Skia's synthetic paint (TXT-W3). Ahem keeps its own refusal (computed-checks.ts).
 */
function checkSyntheticStyles(root: ResolvedElement, fonts: ProjectFonts, target: 'ios' | 'android', diagnostics: Diagnostic[], reported: Set<string>): void {
  const walk = (el: ResolvedElement, hidden: boolean): void => {
    const own = textFontOf(el);
    const display = (el.props.get('display') as ResolvedValue).value;
    const here = hidden || (display.kind === 'keyword' && display.value === 'none');
    for (const c of el.children) {
      if (c.kind === 'element') {
        walk(c, here);
        continue;
      }
      if (here || textFontProblem(c) === null) continue;
      const family = c.props.get('font-family') as ResolvedValue;
      const listText = familyListText(family.value);
      const support = listText === null ? null : familySupport(listText, fonts.keys.map, fonts.keys.declared);
      if (support === null || support.kind !== 'resolved') continue;
      const request = requestOf(own.weight, own.style);
      for (const { family: name, face } of renderedFaces(bundledFaces(fonts), support.resolutions, c.text, request)) {
        const synthetic = syntheticStyle(face, request, own.synthesis);
        if (synthetic === null) continue;
        const text = synthetic === 'synthetic bold' || synthetic === 'synthetic oblique'
          ? `text ${c.node.address} in ${name} at ${describeFont(own)} would be drawn in ${synthetic}: no bundled ${name} face has that ${synthetic === 'synthetic bold' ? 'weight' : 'style'}, and ${target} cannot reproduce Skia's synthetic style`
          : `text ${c.node.address} in ${name} at ${describeFont(own)} would be drawn in ${synthetic}`;
        const id = `${target}|synthetic|${c.node.address}|${text}`;
        if (reported.has(id)) continue;
        reported.add(id);
        diagnostics.push(diagnostic('DRAGON_SYNTHETIC_FONT_STYLE', { origin: c.node.node.origin, message: text, target }));
      }
    }
  };
  walk(root, false);
}

/** The fonts of one compilation: the projected map and manifest, the declared faces and the context feature keys resolve against. */
type ProjectFonts = {
  readonly projected: ProjectedFonts;
  readonly declaredFaces: readonly DeclaredFace[];
  readonly keys: FamilyKeyContext;
  /** False when the project declares no @font-face and has no font map: the web output is then exactly as before fonts. */
  readonly used: boolean;
};

const NO_FONTS: FamilyKeyContext = { map: null, declared: new Set() };

function variableMessage(r: VariableFontRefusal): string {
  switch (r.kind) {
    case 'variable-font-without-hvar':
      return `the variable font ${r.sha256.slice(0, 16)} has no HVAR table, so its advances at other instances are unknown`;
    case 'variable-font-not-validated':
      return `the variable font ${r.sha256.slice(0, 16)} is not in the validated set`;
    case 'variable-instance-not-validated':
      return `${r.font} ${r.axis} ${r.values.join(', ')} is outside the validated range ${r.validated === null ? '(the axis is not validated)' : `${r.validated[0]} to ${r.validated[1]}`}`;
    case 'variable-descriptor-settings':
      return `${r.font} has font-variation-settings in its @font-face rule, which Dragon does not apply`;
  }
}

function refusalText(r: SfntRefusal): string {
  if (r.kind === 'unsupported-container') return `unsupported-container ${r.container}`;
  if (r.kind === 'malformed-container') return `malformed ${r.container}: ${r.reason}`;
  if (r.kind === 'no-brotli') return 'no Brotli decoder was given to the compile';
  return r.kind;
}

/** The diagnostic of one @font-face issue, or null for a value Chrome keeps that needs no report. */
function fontIssueDiagnostic(issue: FontFaceIssue, origin: Origin, where: string): Diagnostic {
  switch (issue.kind) {
    case 'remote-url':
      return diagnostic('DRAGON_FONT_REMOTE_URL', { origin, message: `${where}: src url(${issue.url}) is a remote URL` });
    case 'local-font':
      return diagnostic('DRAGON_FONT_LOCAL', { origin, message: `${where}: src local(${issue.name}) names an installed font` });
    case 'unresolved-asset':
      return diagnostic('DRAGON_FONT_UNRESOLVED_ASSET', { origin, message: `${where}: src url(${issue.url}) does not resolve to an asset of the source snapshot` });
    case 'unreadable-font':
      return diagnostic('DRAGON_FONT_UNREADABLE', { origin, message: `${where}: src url(${issue.url.startsWith('data:') ? 'data:…' : issue.url}) is not a readable font (${refusalText(issue.refusal)})` });
    case 'unsupported-descriptor':
      return diagnostic('DRAGON_FONT_UNSUPPORTED_DESCRIPTOR', { origin, message: `${where}: ${issue.descriptor}: ${issue.reason}` });
    case 'variable-font-refused':
      return diagnostic('DRAGON_FONT_VARIABLE_REFUSED', { origin, message: `${where}: ${variableMessage(issue.refusal)}` });
    case 'descriptor-not-applied':
      return diagnostic('DRAGON_FONT_DESCRIPTOR_NOT_APPLIED', { origin, message: `${where}: ${issue.descriptor} is kept in the web output but not applied to native text` });
    case 'no-effect':
      return diagnostic('DRAGON_FONT_DESCRIPTOR_NOT_APPLIED', { origin, message: `${where}: ${issue.descriptor} has no effect: ${issue.reason}` });
    case 'invalid-descriptor':
      return diagnostic('DRAGON_CSS_INVALID_VALUE', { origin, message: `${where}: "${issue.text}" is not a valid value for the ${issue.descriptor} descriptor, so Chrome drops it`, manual: `Use a value that matches the ${issue.descriptor} descriptor grammar (css-fonts-4 §4).` });
    case 'unknown-descriptor':
      return diagnostic('DRAGON_CSS_INVALID_VALUE', { origin, message: `${where}: ${issue.descriptor} is not an @font-face descriptor, so Chrome drops it`, manual: 'Remove the declaration.' });
    case 'rule-dropped':
      return diagnostic('DRAGON_CSS_INVALID_VALUE', { origin, message: `${where}: the rule has no valid ${issue.reason === 'missing-family' ? 'font-family' : 'src'}, so Chrome creates no font face from it`, manual: 'Give the rule a font-family and a src.' });
    case 'unexpected-content':
      return diagnostic('DRAGON_CSS_PARSE', { origin, message: `${where}: CSS ${issue.nodeType} inside @font-face is not a descriptor` });
  }
}

/** Every font problem of the compilation as a diagnostic; font map problems are reported by validateConfig. */
function fontDiagnostics(problems: readonly FontWireProblem[], diagnostics: Diagnostic[]): void {
  for (const p of problems) {
    if (p.kind === 'font-map-invalid') continue;
    if (p.kind === 'pinned-family-declared') {
      diagnostics.push(diagnostic('DRAGON_FONT_MAP_INVALID', { origin: unlocated('configuration fonts'), message: `fonts entries ${p.keys.join(', ')} pin the family "${p.family}", which an @font-face rule also declares; rename the pinned family` }));
      continue;
    }
    if (p.kind === 'face-not-in-manifest') throw new Error(`the web font face ${p.family} ${p.hash} is not in the font manifest`);
    const origin = p.source.kind === 'rule' ? authored(p.source.context.span) : unlocated(`configuration fonts entry ${p.source.key}, face ${p.source.face}`);
    const where = p.source.kind === 'rule' ? `@font-face ${p.source.order + 1}` : `fonts entry ${p.source.key} face ${p.source.face}`;
    diagnostics.push(fontIssueDiagnostic(p.issue, origin, where));
  }
}

/**
 * Collects the accepted @font-face rules (their src URLs resolved through the snapshot's asset resolutions from the stylesheet
 * that holds them), projects the font map and manifest, and reports every font problem.
 */
function compileFonts(input: FrontEndResult, rawMap: unknown, contexts: readonly AtRuleContext[], diagnostics: Diagnostic[], brotli: BrotliDecompress | null): ProjectFonts {
  const assets = new Map(input.snapshot.assets.map((a) => [a.id, a]));
  const collected = collectFontFaces(contexts, (specifier, context) => {
    const r = input.snapshot.resolutions.find((x) => x.kind === 'asset' && x.from.uri === context.span.source.uri && x.specifier === specifier);
    const a = r === undefined || r.to === null ? undefined : assets.get(r.to);
    return a === undefined ? null : { id: a.id, bytes: a.bytes };
  }, brotli);
  const projected = projectFonts(rawMap, collected.results, input.snapshot.assets, brotli);
  fontDiagnostics([...collected.problems, ...projected.problems], diagnostics);
  const declaredFaces = collected.results.flatMap((r) => (r.face === null || r.face.source === null ? [] : [r.face]));
  const keys: FamilyKeyContext = { map: projected.map, declared: new Set(collected.results.flatMap((r) => (r.face === null ? [] : [r.face.family]))) };
  return { projected, declaredFaces, keys, used: rawMap !== undefined || contexts.length > 0 };
}

/**
 * Context-free check of every font-family declaration of a rule that applies: each entry of its list must be declared with
 * @font-face or be in the font map (pinned or platform); an unmapped entry is DRAGON_FONT_UNMAPPED_FAMILY for every target, except
 * a named family skipped for a later one that resolves (DRAGON_FONT_FAMILY_NOT_PROVIDED, a warning).
 * A value holding var() is keyed after substitution (computed-checks.ts).
 */
function checkFamilies(rules: readonly Rule[], fonts: FamilyKeyContext, faults: CompilerFaults, out: Diagnostic[], scope: { readonly of: RuleScope; readonly targets: readonly KnownTarget[] } | null = null): void {
  const seen = new Set<Declaration>();
  for (const rule of rules) {
    if (rule.selectors.length > 0 && rule.selectors.every((sel) => sel.dropped)) continue;
    // MQ-a: a rule outside the native band blocks web only (scopedTo), one that applies in no configured output blocks nothing.
    const diagnostics: Diagnostic[] = [];
    for (const d of rule.declarations) {
      if (seen.has(d)) continue;
      seen.add(d);
      for (const lh of d.longhands) {
        const text = lh.property === 'font-family' ? familyListText(lh.value) : null;
        if (text === null) continue;
        const support = familySupport(text, fonts.map, fonts.declared);
        if (support === null) continue;
        if (support.kind === 'invalid') {
          diagnostics.push(diagnostic('DRAGON_CSS_INVALID_VALUE', { origin: authored(d.valueSpan), message: `font-family: ${d.text} is not a font-family list Chrome parses`, manual: 'Write a comma-separated list of family names and generic keywords.' }));
          continue;
        }
        if (!faults.unmappedFamilyAccepted) unmappedDiagnostics(support.resolutions, d.text, d.valueSpan, diagnostics);
      }
    }
    out.push(...(scope === null ? diagnostics : scopedTo(diagnostics, scope.of(rule), scope.targets)));
  }
}

/** The targets a rule applies in (MQ-a): web where any band applies it, native where the native band does. */
type RuleScope = (rule: Rule) => readonly KnownTarget[];

/**
 * Diagnostics raised for a subset of the configured targets: one for every target blocks every target (target null) as before;
 * for a proper subset, each diagnostic without a target is reported once per target in it, and one for another target is dropped.
 */
function scopedTo(ds: readonly Diagnostic[], scope: readonly KnownTarget[], targets: readonly KnownTarget[]): Diagnostic[] {
  if (targets.every((t) => scope.includes(t))) return [...ds];
  return ds.flatMap((d) => (d.target === null ? scope.map((t) => ({ ...d, target: t })) : scope.includes(d.target as KnownTarget) ? [d] : []));
}

/** Diagnostics of several passes in order, each once; a per-target one is dropped when the same diagnostic blocks every target. */
function mergePasses(passes: readonly (readonly Diagnostic[])[]): Diagnostic[] {
  const all = passes.flat();
  const keys = new Set(all.map((d) => JSON.stringify(d)));
  const out: Diagnostic[] = [];
  const emitted = new Set<string>();
  for (const d of all) {
    const key = JSON.stringify(d);
    if (emitted.has(key)) continue;
    if (d.target !== null && keys.has(JSON.stringify({ ...d, target: null }))) continue;
    emitted.add(key);
    out.push(d);
  }
  return out;
}

/** The unmapped-family diagnostics of one resolved font-family list, located at its value: a skipped named family warns. */
function unmappedDiagnostics(resolutions: readonly EntryResolution[], text: string, valueSpan: Span, diagnostics: Diagnostic[]): void {
  for (const r of resolutions) {
    if (r.kind !== 'unmapped-family') continue;
    if (r.entry.kind === 'family' && isSkippedFamily(r, resolutions)) {
      diagnostics.push(diagnostic('DRAGON_FONT_FAMILY_NOT_PROVIDED', { origin: authored(valueSpan), message: `font-family: ${text}: the family "${r.entry.name}" is neither declared with @font-face nor in the font map, so every target skips it and draws with the next family in the list`, manual: `Declare "${r.entry.name}" with an @font-face rule whose src is a bundled font file, map it under fonts.families, or remove it from the list.` }));
      continue;
    }
    const name = r.entry.kind === 'generic' ? `the generic ${r.entry.keyword}` : `the family "${r.entry.name}"`;
    const fix = r.entry.kind === 'generic'
      ? `Pin ${r.entry.keyword} in the font map (fonts.generics["${r.entry.keyword}"]: { mode: "pinned", family, faces }, for example the recommended "Dragon Sans" faces), or map it with { mode: "platform" }.`
      : `Declare "${r.entry.name}" with an @font-face rule whose src is a bundled font file, or map it under fonts.families.`;
    diagnostics.push(diagnostic('DRAGON_FONT_UNMAPPED_FAMILY', { origin: authored(valueSpan), message: `font-family: ${text}: ${name} is neither declared with @font-face nor in the font map, so it would be a font installed on the machine`, manual: fix }));
  }
}

/**
 * Per case, on every text node: a font-family value that holds var() is checked after substitution like checkFamilies checks the
 * others, and the variable-font fence (T028) runs at style resolution on the faces Chrome draws the text with (renderedFaces).
 * The request is each element's computed font-weight and font-style.
 * Text in a display: none subtree is never drawn, so Chrome selects no face for it and the fence skips it, as checkFonts does; the
 * substitution check is per declaration, like checkFamilies, and runs everywhere.
 */
function checkCaseFonts(root: ResolvedElement, fonts: ProjectFonts, faults: CompilerFaults, diagnostics: Diagnostic[], reported: Set<string>): void {
  const faces = [...fonts.declaredFaces, ...fonts.projected.pinned.flatMap((p) => (p.result.face === null ? [] : [p.result.face]))];
  const fence = faces.some((f) => f.source?.font.variable === true);
  const once = (id: string): boolean => {
    if (reported.has(id)) return false;
    reported.add(id);
    return true;
  };
  const walk = (el: ResolvedElement, hiddenAbove: boolean): void => {
    const display = (el.props.get('display') as ResolvedValue).value;
    const hidden = hiddenAbove || (display.kind === 'keyword' && display.value === 'none');
    const own = textFontOf(el);
    const declared = el.props.get('font-family') as ResolvedValue;
    const sub = declared.substitution;
    const subText = sub === undefined ? null : familyListText(declared.value);
    const subSupport = subText === null ? null : familySupport(subText, fonts.keys.map, fonts.keys.declared);
    if (sub !== undefined && subSupport !== null && once(`substituted|${sub.source.valueSpan.source.uri}|${sub.source.valueSpan.start}|${subText}`)) {
      if (subSupport.kind === 'invalid') diagnostics.push(diagnostic('DRAGON_CSS_INVALID_VALUE', { origin: authored(sub.source.valueSpan), message: `font-family: ${sub.source.text} substitutes to ${subText}, which is not a font-family list Chrome parses`, manual: 'Write a comma-separated list of family names and generic keywords.' }));
      else if (!faults.unmappedFamilyAccepted) unmappedDiagnostics(subSupport.resolutions, `${sub.source.text} (substituted: ${subText})`, sub.source.valueSpan, diagnostics);
    }
    for (const c of el.children) {
      if (c.kind === 'element') {
        walk(c, hidden);
        continue;
      }
      if (hidden) continue;
      const family = c.props.get('font-family') as ResolvedValue;
      const text = familyListText(family.value);
      const support = text === null ? null : familySupport(text, fonts.keys.map, fonts.keys.declared);
      if (support === null) continue;
      const size = (c.props.get('font-size') as ResolvedValue).value;
      if (!fence || support.kind !== 'resolved' || size.kind !== 'length' || size.unit !== 'px') continue;
      const request = requestOf(own.weight, own.style);
      for (const { family: name, face } of renderedFaces(faces, support.resolutions, c.text, request)) {
        const refused = fenceVariableInstance(face, { weight: own.weight, stretch: 100, style: own.style, specifiedSize: size.value, opticalSizing: 'auto' });
        if (refused === null) continue;
        const origin = family.declaration === null ? c.node.node.origin : authored(family.declaration.valueSpan);
        const message = `font-family ${name} at ${size.value}px on ${c.node.address}: ${variableMessage(refused)}`;
        if (once(`${message}|${JSON.stringify(origin)}`)) diagnostics.push(diagnostic('DRAGON_FONT_VARIABLE_REFUSED', { origin, message }));
      }
    }
  };
  walk(root, false);
}

/**
 * One interaction state of a case, resolved and checked like the case (SELD-R2). native and nativeUsed: what the phones lower and
 * check, the case itself for a state only forcing reaches (forcedOnlyFocus); used and nativeUsed hold only keys earlier ones lack.
 */
type InteractionResult = { value: InteractionValue; resolved: ResolvedElement; used: UsedKey[]; native: ResolvedElement; nativeUsed: UsedKey[] };
type CaseResult = { key: string; assignment: Assignment; isInitial: boolean; resolved: ResolvedElement | null; used: UsedKey[]; partition: InteractionPartition | null; interaction: InteractionResult[] };

/**
 * FORM-text-font: a single-line field whose inner editor falls back to line-height normal (its font size is at least its computed
 * line height in whole px, or its height is a percentage or a length above it, as the engine's editorLineHeightIsNormal decides
 * from text_control_inner_elements.cc) in a face with a line gap, which no Chrome capture measures; the engine refuses it too.
 */
function checkTextFieldLineGap(root: ResolvedElement, fonts: ProjectFonts | null, realFaces: ReadonlyMap<string, EngineFace>, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  if (fonts === null) return;
  const byId = new Map<string, DeclaredFace>();
  for (const f of bundledFaces(fonts)) if (f.source !== null) byId.set(`sha256:${sha256HexBytes(f.source.bytes)}`, f);
  const walk = (el: ResolvedElement): void => {
    for (const c of el.children) if (c.kind === 'element') walk(c);
    if (el.element.tag !== 'input' || !isTextFieldType(el.element.attributes.get('type'))) return;
    const face = realFaces.get(el.element.address);
    const declared = face === undefined || face.kind !== 'face' ? undefined : byId.get(face.id);
    if (declared === undefined || declared.source === null) return;
    const size = (el.props.get('font-size') as ResolvedValue).value;
    const line = (el.props.get('line-height') as ResolvedValue).value;
    if (size.kind !== 'length') return;
    const lhPx = line.kind === 'number' ? line.value * size.value : line.kind === 'length' ? line.value : null;
    if (lhPx === null) return;
    const lh = computedLineHeightInt(lhPx);
    const height = (el.props.get('height') as ResolvedValue).value;
    const normal = size.value >= lh || height.kind === 'percentage' || (height.kind === 'length' && height.value > lh);
    if (!normal) return;
    const d = declared.descriptors;
    const over = (v: number | 'normal' | undefined): number | undefined => (v === undefined || v === 'normal' ? undefined : v);
    const measured = faceMetrics(declared.source.font, size.value, 1, { ...(d.sizeAdjust === undefined ? {} : { sizeAdjust: d.sizeAdjust }), ...(over(d.ascentOverride) === undefined ? {} : { ascentOverride: over(d.ascentOverride) as number }), ...(over(d.descentOverride) === undefined ? {} : { descentOverride: over(d.descentOverride) as number }), ...(over(d.lineGapOverride) === undefined ? {} : { lineGapOverride: over(d.lineGapOverride) as number }) });
    if (!measured.ok || measured.metrics.lineGap === 0) return;
    for (const target of targets) {
      if (target !== 'ios' && target !== 'android') continue;
      const id = `${target}|${el.element.address}|text-field-line-gap`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin: el.element.node.origin,
        target,
        message: `<input> ${el.element.address} takes line-height normal in its field (its ${size.value}px font size is at least its ${lh}px line height, or its height overrides it) in a face with a line gap, whose field height Chrome is not measured for`,
        manual: `Give <input> ${el.element.address} a line height of at least its font size + 1px, or use a face without a line gap.`,
      }));
    }
  };
  walk(root);
}

const sameText = (a: ResolvedText, b: ResolvedText): boolean =>
  a.node === b.node && a.text === b.text && a.props === b.props && a.transformRefusal === b.transformRefusal && a.smallCaps === b.smallCaps;

const sameProps = (a: readonly (ResolvedElement | undefined)[], b: readonly (ResolvedElement | undefined)[]): boolean => a.length === b.length && a.every((x, i) => x?.props === b[i]?.props);

// What resolveTree keeps beside an element rather than in the tree: a ::marker is never shared, so a host with one always differs.
const sameSideTables = (a: ResolvedElement, b: ResolvedElement): boolean => {
  const ra = refusedGenerationOf(a);
  const rb = refusedGenerationOf(b);
  return sameProps([markerOf(a), hiddenPlaceholderOf(a), ...selectOptionsOf(a), ...selectOptionLabelsOf(a)], [markerOf(b), hiddenPlaceholderOf(b), ...selectOptionsOf(b), ...selectOptionLabelsOf(b)])
    && ra.length === rb.length
    && ra.every((r, i) => {
      const o = rb[i] as (typeof rb)[number];
      return r.pseudo === o.pseudo && r.reason === o.reason && r.content.span === o.content.span && valueToString(r.content.value) === valueToString(o.content.value);
    });
};

/**
 * The elements of an interaction state's tree whose own checks can differ from its case's: the root, and each element whose props,
 * text children or side tables (sameSideTables) are not the case's, with its descendants and ancestors. Props are the same object
 * only when every input of the element's longhands is, its parent's props among them (resolve.ts ResolveMemo). null: the trees
 * differ in shape.
 */
function stateRegion(base: ResolvedElement, state: ResolvedElement, faults: Pick<SeldR2Faults, 'stateRegionAncestorsDropped' | 'stateRegionSideTablesIgnored'>): Set<ResolvedElement> | null {
  const ancestors = !faults.stateRegionAncestorsDropped;
  const region = new Set<ResolvedElement>();
  const all = (el: ResolvedElement): void => {
    region.add(el);
    for (const c of el.children) if (c.kind === 'element') all(c);
  };
  // Whether el or anything under it is in the region.
  const visit = (b: ResolvedElement, s: ResolvedElement): boolean | null => {
    if (b.children.length !== s.children.length) return null;
    let own = b.props !== s.props || (!faults.stateRegionSideTablesIgnored && !sameSideTables(b, s));
    for (let i = 0; i < b.children.length; i++) {
      const bc = b.children[i] as ResolvedElement | ResolvedText;
      const sc = s.children[i] as ResolvedElement | ResolvedText;
      if (bc.kind !== sc.kind) return null;
      if (bc.kind === 'text') own ||= !sameText(bc, sc as ResolvedText);
      else if (bc.element.address !== (sc as ResolvedElement).element.address) return null;
    }
    if (own) {
      for (let i = 0; i < b.children.length; i++) if ((b.children[i] as ResolvedElement | ResolvedText).kind === 'element' && visit(b.children[i] as ResolvedElement, s.children[i] as ResolvedElement) === null) return null;
      all(s);
      return true;
    }
    let below = false;
    for (let i = 0; i < b.children.length; i++) {
      const bc = b.children[i] as ResolvedElement | ResolvedText;
      if (bc.kind !== 'element') continue;
      const under = visit(bc, s.children[i] as ResolvedElement);
      if (under === null) return null;
      below ||= under;
    }
    if (below && ancestors) region.add(s);
    return below;
  };
  if (visit(base, state) === null) return null;
  region.add(state);
  return region;
}

/** A case's used keys with those of every interaction state, for the value checks' context lists. */
const allUsed = (c: CaseResult, native = false): UsedKey[] => [...c.used, ...c.interaction.flatMap((i) => (native ? i.nativeUsed : i.used))];

/**
 * TXT1a-2: the faces of a case's nodes that resolve to one real bundled static face, as engine mode resolves them, by address;
 * empty without fonts. A node in the family Ahem never reads it (it keeps AHEM_FACE).
 */
function realFacesOf(root: ResolvedElement, fonts: ProjectFonts | null, ua: UaDataset, systemFonts = false): Map<string, EngineFace> {
  const out = new Map<string, EngineFace>();
  if (fonts === null) return out;
  for (const [address, face] of engineFacesOf(root, fonts, systemFonts)) if (face.kind === 'face') out.set(address, face);
  return out;
}

/** What checkCases has reported, shared by every band's pass so a diagnostic is reported once. */
type Reported = { readonly contextual: Set<string>; readonly refused: Set<string>; readonly fonts: Set<string>; readonly fenced: Set<string>; readonly fontDeferrals: Set<string> };
const freshReported = (fontDeferrals: Set<string> = new Set()): Reported => ({ contextual: new Set(), refused: new Set(), fonts: new Set(), fenced: new Set(), fontDeferrals });

/**
 * TXT1a-1 (notes/T083-txt1a-1.md): the native font refusals the engine lane defers, keyed by diagnostic. A native target blocked by
 * nothing else is lowered for the engine in engine mode, which lays out the bundled static faces the native targets do not draw yet.
 */
const deferralKey = (d: Diagnostic): string => JSON.stringify(d);

/**
 * A native profile refusal of a font-family, font-weight or font-style feature: they choose the face, and only a shaped case
 * (real faces) proves one beyond Ahem, which proves no native row until TXT1a-2 phase R, so the engine lane defers them too.
 * TXT-W2: font-synthesis-weight, -style and -small-caps choose whether that face is synthesized, so they defer with it.
 */
const FACE_FEATURES = ['font-family:', 'font-weight:', 'font-style:', 'font-synthesis-weight:', 'font-synthesis-style:', 'font-synthesis-small-caps:'] as const;
const isFontProfileRefusal = (d: Diagnostic): boolean =>
  d.target !== null && (NATIVE_TARGETS as readonly string[]).includes(d.target) && (d.code === 'DRAGON_UNSUPPORTED_VALUE' || d.code === 'DRAGON_UNPROVEN_CONTEXT')
  && d.profile !== null && FACE_FEATURES.some((f) => d.profile?.feature.startsWith(f) === true);

/**
 * Resolves and checks every case: computed-value refusals, fonts, then (when enforcing) the contextual check, where a feature
 * proven only in other contexts blocks with the proven contexts, the alternatives in its own context (T005 rec 6) and, for a
 * shorthand-filled longhand, the shorthand and what to write instead (T005 rec 2).
 */
function checkCases(linked: Linked, rules: readonly Rule[], targets: readonly KnownTarget[], options: Resolved, diagnostics: Diagnostic[], projectFonts: ProjectFonts | null, seen: Reported = freshReported(), registered: Registrations = NO_REGISTRATIONS, containers: ContainerBand | null = null, colorScheme: 'light' | 'dark' | null = null): CaseResult[] {
  const { contextual: reported, refused, fonts, fenced, fontDeferrals } = seen;
  const keys = projectFonts === null ? NO_FONTS : projectFonts.keys;
  const out: CaseResult[] = [];
  const env = { direction: options.direction, rootFont: options.rootFont, ua: options.ua, registered, colorScheme, hostCanvas: options.hostCanvas, hostTextEditing: options.hostTextEditing };
  // Every check of a case runs on each of its interaction states too, so a refusal inside a hover rule is reported (SELD-R2a).
  // The targets a check reports for, and the set its refusals dedupe by: for a state the phones never reach (forcedOnlyFocus), web
  // only, against a copy, so an id it records cannot hide a later tree's native refusal.
  let scope: readonly KnownTarget[] = targets;
  let dedupe: Set<string> = refused;
  // region: an interaction state's stateRegion against its case, whose other elements report only what the case already did.
  const check = (resolved: ResolvedElement, region: ReadonlySet<ResolvedElement> | null = null): UsedKey[] => {
    const computedAt = diagnostics.length;
    const realFaces = realFacesOf(resolved, projectFonts, options.ua, options.systemFonts);
    // On by default (InternalOptions.nativeRealFaces); turned off, native targets refuse real faces, and the engine lane lowers them
    // in engine mode (TXT1a-1's deferred font refusal).
    const realFaceAt = (address: string): boolean => options.nativeRealFaces && realFaces.has(address);
    checkComputed(resolved, scope, diagnostics, dedupe, options.profiles === 'derive' ? null : (t) => profileFor(options.supportProfiles, t as KnownTarget), keys, realFaceAt, (address) => realFaces.has(address), options.faults, region, options.faults);
    // BG2-t: a no-repeat gradient layer away from the start edge, refused natively unless its tile provably starts inside the box.
    checkGradientPhase(resolved, scope, diagnostics, dedupe, options.faults);
    // (The second predicate is INL2a's: an atomic inline is proven only beside Ahem text, on every target.)
    // The UA font-weight and font-style refusal is native-only: the engine resolves those faces (engine mode refuses synthesis).
    for (const d of diagnostics.slice(computedAt)) if (d.code === 'DRAGON_UNSUPPORTED_FONT') fontDeferrals.add(deferralKey(d));
    // PNT1: outside the parity lanes, native refuses a fractional opacity (PNT1-opacity-b); the lanes run it to prove its web rows.
    if (!options.interactionLanes) checkTranslucent(resolved, NATIVE_TARGETS.filter((t) => scope.includes(t)), diagnostics, dedupe);
    // T154: outside the parity lanes, native refuses an author user-select that changes what Chrome selects beyond none (P6c); the
    // lanes run it to prove its web rows.
    if (!options.interactionLanes) checkSelectable(resolved, NATIVE_TARGETS.filter((t) => scope.includes(t)), diagnostics, dedupe);
    // css-writing-modes-4 §2.2: outside the parity lanes, native refuses an author unicode-bidi that can reorder text (analysis/bidi.ts).
    if (!options.interactionLanes) checkBidi(resolved, NATIVE_TARGETS.filter((t) => scope.includes(t)), diagnostics, dedupe);
    // PNT1: outside the parity lanes, native refuses a layer item whose re-hosting would leave or enter an overflow clip wrongly
    // (analysis/paint-values/stacking.ts); the lanes keep it under the clip, and the device pixels judge it.
    if (!options.interactionLanes) checkStackingClips(resolved, propagatedFrom(resolved), NATIVE_TARGETS.filter((t) => scope.includes(t)), diagnostics, dedupe);
    // PNT1: outside the parity lanes, native refuses a translucent side-painter outline and a translucent rounded double border; the
    // lanes run them to prove their web rows.
    if (!options.interactionLanes) checkTranslucentPaint(resolved, NATIVE_TARGETS.filter((t) => scope.includes(t)), diagnostics, dedupe);
    const ahemDeclared = projectFonts !== null && [...projectFonts.keys.declared].some((d) => foldFamily(d) === foldFamily('Ahem'));
    for (const t of NATIVE_TARGETS) if (scope.includes(t)) checkFonts(resolved, diagnostics, fonts, t, ahemDeclared, fontDeferrals, realFaceAt);
    if (options.nativeRealFaces) checkTextFieldLineGap(resolved, projectFonts, realFaces, scope, diagnostics, dedupe);
    if (projectFonts !== null) for (const t of NATIVE_TARGETS) if (scope.includes(t)) checkSyntheticStyles(resolved, projectFonts, t, diagnostics, fonts);
    if (projectFonts !== null) checkCaseFonts(resolved, projectFonts, options.faults, diagnostics, fenced);
    const used = usedKeys(resolved, keys, region);
    if (options.profiles !== 'derive') checkContexts(used);
    return used;
  };
  const checkContexts = (used: readonly UsedKey[]): void => {
    for (const u of used) {
      for (const t of scope) {
        const profile = profileFor(options.supportProfiles, t);
        if (statusOf(profile, u.feature, u.context) !== 'unsupported') continue;
        const id = `${t}|${u.key}|${u.declaration.span.start}|${u.declaration.span.source.uri}`;
        if (u.resolved !== undefined) {
          // CASC: a CSS-wide keyword with no row of its own in this context is supported where it leaves the element's value
          // unchanged, or where the value it computes to here has a row in this context.
          if (u.resolved.unchanged || statusOf(profile, u.resolved.feature, u.context) !== 'unsupported') continue;
          // BROWSER-ONLY: analysis/scroll-containment.ts reports the computed value on native as browser-only.
          if (t !== 'web' && browserOnlyEntry(u.property) !== null) continue;
          const key = `${id}|${u.resolved.feature}`;
          if (reported.has(key)) continue;
          reported.add(key);
          const inCtx = supportedValuesIn(profile, u.property, u.context);
          const where = provenContexts(profile, u.resolved.feature);
          diagnostics.push(diagnostic(where.length > 0 ? 'DRAGON_UNPROVEN_CONTEXT' : 'DRAGON_UNSUPPORTED_VALUE', {
            origin: authored(u.declaration.valueSpan),
            target: t,
            message: `${u.property}: ${u.feature.slice(u.property.length + 1)}${setBy(u.declaration, u.property)} on ${u.address} computes to ${valueToString(u.resolved.value)}, which is ${where.length > 0 ? `not proven in the ${u.context} context (proven: ${where.join(', ')})` : `unsupported (support profile ${profile.revision})`}; ${inCtx.length > 0 ? `in ${u.context} use ${list(inCtx)}` : `no ${u.property} value is proven in ${u.context}`}`,
            manual: inCtx.length > 0 ? `Use one of: ${inCtx.join(', ')}.` : `Remove ${u.declaration.alias ?? u.declaration.property}; ${t} supports no value of ${u.property} in ${u.context} yet.`,
            related: [{ origin: authored(u.declaration.span), message: `declaration ${u.declaration.alias ?? u.declaration.property}: ${u.declaration.text} applied to ${u.address}` }],
            profile: { target: t, profileRevision: profile.revision, feature: u.resolved.feature, context: u.context, status: 'unsupported' },
          }));
          continue;
        }
        const proven = provenContexts(profile, u.feature);
        // checkValues reports a CSS value no context proves; an SVG presentation attribute has no rule, so it is reported here.
        if (proven.length === 0 && u.declaration.presentationHint === true && !reported.has(id)) {
          reported.add(id);
          const inCtx = supportedValuesIn(profile, u.property, u.context);
          const lh = u.declaration.longhands[0] as LonghandValue;
          diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
            origin: authored(u.declaration.valueSpan),
            target: t,
            message: `${u.property}: ${valueToString(lh.value)} (set by the ${u.property}="${u.declaration.text}" attribute) is unsupported (support profile ${profile.revision}); ${inCtx.length > 0 ? `in ${u.context} use ${list(inCtx)}` : `no ${u.property} value is proven in ${u.context}`}`,
            manual: inCtx.length > 0 ? `Use one of: ${inCtx.join(', ')}.` : `Remove the ${u.property} attribute; ${t} supports no value of ${u.property} yet.`,
            profile: { target: t, profileRevision: profile.revision, feature: u.feature, context: null, status: 'unsupported' },
          }));
        }
        if (proven.length === 0) continue;
        if (reported.has(id)) continue;
        reported.add(id);
        const inCtx = supportedValuesIn(profile, u.property, u.context);
        const alternatives = inCtx.length > 0 ? `${u.property} values proven in ${u.context}: ${list(inCtx)}` : `no ${u.property} value is proven in ${u.context}`;
        let instead = '';
        if (u.declaration.property !== u.property) {
          const siblings = u.declaration.longhands.filter((lh) => lh.property !== u.property && PROPERTY_ROLE[lh.property] === PROPERTY_ROLE[u.property]
            && statusOf(profile, featureOf(lh.property, lh.value, keys), u.context) !== 'unsupported');
          instead = siblings.length > 0
            ? `; ${u.declaration.alias ?? u.declaration.property} sets ${u.property}, which is unproven here, so write ${siblings.map((lh) => `${lh.property}: ${valueToString(lh.value)}`).join('; ')} instead of ${u.declaration.alias ?? u.declaration.property}`
            : `; ${u.declaration.alias ?? u.declaration.property} sets ${u.property}, which is unproven here, and none of the other longhands it sets is proven in ${u.context}`;
        }
        diagnostics.push(diagnostic('DRAGON_UNPROVEN_CONTEXT', {
          origin: authored(u.declaration.valueSpan),
          target: t,
          message: `${u.feature}${setBy(u.declaration, u.property)} on ${u.address} is used in the ${u.context} context, which is not proven (proven: ${proven.join(', ')}); ${alternatives}${instead}`,
          manual: `Use ${u.feature} only in a proven context (${proven.join(', ')}), or add a passing parity fixture for ${u.context}.`,
          related: [{ origin: authored(u.declaration.span), message: `declaration ${u.declaration.alias ?? u.declaration.property}: ${u.declaration.text} applied to ${u.address}` }],
          profile: { target: t, profileRevision: profile.revision, feature: u.feature, context: u.context, status: 'unsupported' },
        }));
      }
    }
  };
  const interactive = rules.some(ruleIsInteractive);
  const declarationIds = new Map<Declaration, number>();
  // CQ: a band with @container rules resolves each case twice (analysis/container-rules.ts).
  const memo = newResolveMemo(env);
  const resolve = (root: LinkedElement, ix?: InteractionState): ResolvedElement =>
    containers === null ? resolveTree(root, rules, options.faults, env, ix, memo) : resolveWithContainers(root, rules, options.faults, env, containers, ix, memo);
  for (const c of linked.cases) {
    const resolved = resolve(c.root);
    const used = check(resolved);
    if (!interactive) {
      out.push({ key: c.key, assignment: c.assignment, isInitial: c.isInitial, resolved, used, partition: emptyPartition(c.root), interaction: [] });
      continue;
    }
    const built = interactionPartition(c.root, (ix) => resolve(c.root, ix), options.faults);
    if (built.over !== null) {
      // R7: refused (package SELD-R2s); the case keeps no interaction state.
      const refusal = interactionCapRefusal(assignmentLabel(c.assignment), built.over, rules, c.root.node.origin);
      if (!diagnostics.some((d) => d.code === refusal.code && d.message === refusal.message)) diagnostics.push(refusal);
      out.push({ key: c.key, assignment: c.assignment, isInitial: c.isInitial, resolved, used, partition: emptyPartition(c.root), interaction: [] });
      continue;
    }
    const partition = built.partition;
    // checkValues reads only a used key's declaration, property, context and whether it resolved a keyword.
    const usedKey = (u: UsedKey): string => {
      let id = declarationIds.get(u.declaration);
      if (id === undefined) {
        id = declarationIds.size;
        declarationIds.set(u.declaration, id);
      }
      return `${id}|${u.property}|${u.context}|${u.resolved !== undefined}`;
    };
    const given = new Set(used.map(usedKey));
    const givenNative = new Set(given);
    const fresh = (seen: Set<string>, keys: readonly UsedKey[]): UsedKey[] => keys.filter((u) => {
      const key = usedKey(u);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const interaction = partition.states.map((value, k): InteractionResult => {
      const r = built.resolved[k] as ResolvedElement;
      const region = stateRegion(resolved, r, options.faults);
      // The parity lanes force every candidate to prove the forced-only rows, so only a host that never forces skips them.
      if (!options.hostUnforced || !forcedOnlyFocus(value, partition, [resolved, r])) {
        const used = check(r, region);
        return { value, resolved: r, used: fresh(given, used), native: r, nativeUsed: fresh(givenNative, used) };
      }
      scope = targets.filter((t) => t === 'web');
      dedupe = new Set(refused);
      const used = check(r, region);
      scope = targets;
      dedupe = refused;
      return { value, resolved: r, used: fresh(given, used), native: resolved, nativeUsed: [] };
    });
    out.push({ key: c.key, assignment: c.assignment, isInitial: c.isInitial, resolved, used, partition, interaction });
  }
  return out;
}

/** An assignment as the messages name it: state=value, comma-separated, or "(the initial assignment)" when it sets nothing. */
const assignmentLabel = (a: Assignment): string => (a.length === 0 ? '(the initial assignment)' : a.map((x) => `${x.state.state}=${String(x.value)}`).join(', '));

/**
 * FORM-checkbox: Chrome draws a themed checkbox in its pressed or hovered colours while it is :active or :hover, which Dragon does
 * not draw yet, so an author rule that tests either on a themed checkbox is refused on native rather than shown beside the resting
 * colours.
 */
function checkboxPressRefusals(cases: readonly CaseResult[], targets: readonly KnownTarget[], diagnostics: Diagnostic[]): void {
  const seen = new Set<string>();
  for (const c of cases) {
    if (c.resolved === null || c.partition === null) continue;
    const p = c.partition;
    for (const el of themedCheckboxes(c.resolved)) {
      for (const pseudo of ['hover', 'active'] as const) {
        if (!p.candidates[pseudo].includes(el.element.address)) continue;
        for (const t of NATIVE_TARGETS.filter((x) => targets.includes(x))) {
          const id = `${t}|${pseudo}|${el.element.address}`;
          if (seen.has(id)) continue;
          seen.add(id);
          diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_SELECTOR', { origin: el.element.node.origin, target: t, message: `:${pseudo} on the themed checkbox ${el.element.address} is not supported: Dragon does not draw Chrome's ${pseudo === 'hover' ? 'hovered' : 'pressed'} checkbox colours yet (FORM-checkbox)`, manual: `Style the state on a wrapper element, or with a component state.` }));
        }
      }
    }
  }
}

/** The input[type=checkbox] elements of a resolved tree whose appearance is auto, in preorder. */
function themedCheckboxes(root: ResolvedElement): ResolvedElement[] {
  const out: ResolvedElement[] = [];
  const visit = (el: ResolvedElement): void => {
    const a = el.props.get('appearance');
    if (el.element.tag === 'input' && isCheckboxType(el.element.attributes.get('type')) && a !== undefined && a.value.kind === 'keyword' && a.value.value === 'auto') out.push(el);
    for (const k of el.children) if (k.kind === 'element') visit(k);
  };
  visit(root);
  return out;
}

/**
 * R13: on native, a pointer-reachable interaction state needs Dragon's hit test, which models only the HIT_MODELLED paint facts.
 * A case with a reachable state and an unmodelled fact that compiles for the target (no error already refuses its declaration
 * there) refuses every interaction rule on that target, naming SELD-R2b. Run after the value checks, so a refused value is not
 * counted as compiled.
 */
function hitModelRefusals(cases: readonly CaseResult[], rules: readonly Rule[], targets: readonly KnownTarget[], options: Resolved, diagnostics: Diagnostic[]): void {
  // Forced-only :focus and :focus-visible need no hit test, so outside the lanes this runs whenever gateInteractionFeatures could
  // accept a mouse or touch row: an enforced profile of a target here proves one.
  const pointerRows = options.profiles === 'enforce' && NATIVE_TARGETS.some((t) => targets.includes(t) && provesPointerRow(profileFor(options.supportProfiles, t)));
  if (options.faults.hitUnmodelledNotRefused || (!options.interactionLanes && !pointerRows)) return;
  const seen = new Set<string>();
  for (const t of NATIVE_TARGETS.filter((x) => targets.includes(x))) {
    const refusedAt = new Set(diagnostics.filter((d) => d.severity === 'error' && (d.target === null || d.target === t) && d.origin.kind === 'authored').map((d) => {
      const span = (d.origin as { span: { source: { uri: string }; start: number } }).span;
      return `${span.source.uri}|${span.start}`;
    }));
    const compiles = (v: ResolvedValue): boolean => v.declaration === null || ![v.declaration.span, v.declaration.valueSpan].some((sp) => refusedAt.has(`${sp.source.uri}|${sp.start}`));
    for (const c of cases) {
      const reachable = c.interaction.filter((i) => i.value.kind === 'reachable');
      if (c.resolved === null || reachable.length === 0) continue;
      const trees = [c.resolved, ...reachable.map((i) => i.resolved)];
      const reached = new Set(reachable.flatMap((i) => [...i.value.hover, ...i.value.active, ...[i.value.focus, i.value.focusVisible].filter((a) => a !== null)]));
      const hit = trees.map((r) => hitUnmodelledFact(r, options.ua, compiles, reached)).find((f) => f !== null) ?? null;
      const control = hit === null ? (trees.map(hitUnmodelledControl).find((g) => g !== null) ?? null) : null;
      const unmodelled = hit === null && control === null ? (trees.map((r) => hitUnmodelledBox(r, compiles)).find((g) => g !== null) ?? null) : null;
      const drawn = hit === null && control === null && unmodelled === null ? (trees.map(svgInStateProgram).find((a) => a !== null) ?? null) : null;
      const fact = drawn !== null ? { property: 'display' as const, address: drawn, svg: 'state program' as const } : hit;
      if (fact === null && control === null && unmodelled === null) continue;
      for (const r of rules) {
        const pseudo = firstInteractionPseudo(r);
        if (pseudo === null) continue;
        const origin = interactionRuleOrigin(r, c.resolved.element.node.origin);
        const message = fact?.svg === 'state program'
          ? `:${pseudo} puts the <svg> ${fact.address} in a native state program, whose runtime does not draw svg shapes yet (package SVG-a2)`
          : fact?.svg !== undefined
          ? `:${pseudo} needs Dragon hit testing through the shapes of an <svg> ${fact.svg === 'overflow' ? `that paints past its box (${fact.property}: visible on ${fact.address})` : fact.svg === 'shape state' ? `for a state on ${fact.address} inside it` : fact.svg === 'visibility' ? `that is hidden while ${fact.address} inside it is visible` : `whose pointer-events differs inside it, on ${fact.address}`}, which is not built yet (package SELD-R2b)`
          : fact !== null
          ? `:${pseudo} needs Dragon hit testing through ${fact.property === 'z-index' ? 'the negative z-index' : fact.property} on ${fact.address}, which is not built yet (package SELD-R2b)`
          : control !== null
            ? `:${pseudo} needs Dragon hit testing through the form control ${control}, which is not built yet (FORM-a)`
            : `:${pseudo} needs Dragon hit testing through the ${unmodelled?.kind} ${unmodelled?.address}${unmodelled?.reason === undefined ? '' : ` (${unmodelled.reason})`}, which is not built yet (package ${unmodelled?.pkg} hit model)`;
        const id = `${t}|${JSON.stringify(origin)}|${message}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const manual = fact?.svg === 'state program'
          ? `Draw ${fact.address} as an <img> in a document with :${pseudo} rules, or keep the :${pseudo} rules out of documents with an inline <svg> until SVG-a2.`
          : fact?.svg !== undefined
          ? fact.svg === 'overflow'
            ? `Let ${fact.address} clip its content (the UA's overflow: hidden) in a document with :${pseudo} rules, or style the state with a component state until SELD-R2b.`
            : fact.svg === 'shape state'
              ? `Put the :${pseudo} state on an element around the <svg>, not on ${fact.address} inside it, or style the state with a component state until SELD-R2b.`
              : fact.svg === 'visibility'
                ? `Give ${fact.address} the visibility of its <svg> in a document with :${pseudo} rules, or style the state with a component state until SELD-R2b.`
                : `Give ${fact.address} the pointer-events of its <svg> in a document with :${pseudo} rules, or style the state with a component state until SELD-R2b.`
          : fact !== null
          ? fact.property === 'z-index'
            ? `Give ${fact.address} z-index auto, 0 or a positive integer in a document with :${pseudo} rules, or style the state with a component state until SELD-R2b.`
            : `Keep ${fact.property} at its initial value in a document with :${pseudo} rules, or style the state with a component state until SELD-R2b.`
          : control !== null
            ? `Style the state with a component state in a document with a form control until control hit testing is built.`
            : unmodelled?.pkg === 'INL2a'
              ? `Use lengths for the padding of ${unmodelled.address} in a document with :${pseudo} rules, or style the state with a component state.`
              : unmodelled?.pkg === 'INL2c'
                ? `Make ${unmodelled.address} a stacking context with opacity or a scale or translate transform only, not ${unmodelled.reason}, in a document with :${pseudo} rules, or style the state with a component state.`
                : unmodelled?.pkg === 'INL2d'
                  ? `Make ${unmodelled.address} block-level, or put it outside a line of text, in a document with :${pseudo} rules, or style the state with a component state.`
                  : `Keep ${unmodelled?.address} in flow in a document with :${pseudo} rules, or style the state with a component state until its hit testing is built.`;
        diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_SELECTOR', { origin, target: t, message, manual }));
      }
    }
  }
}

/** The lowering key of an interaction state of a case. */
const interactionKey = (caseKey: string, v: InteractionValue): string => `${caseKey}\u0000${v.key}`;

/** The web output's view of a case's interaction states: each state's resolution and the candidates its condition names. */
function webInteraction(c: CaseResult): WebInteraction | undefined {
  if (c.partition === null || c.interaction.length === 0) return undefined;
  const members = stateMembers(c.partition);
  return { candidates: c.partition.candidates, states: c.interaction.map((i, k) => {
    const own = members[k];
    if (own === undefined || own.length === 0) throw new Error(`interaction state ${i.value.key} of ${c.key} stands for no combination`);
    return { members: own, root: i.resolved };
  }) };
}

/** The @media conditions of the sheet: each distinct at-rule once, in source order. */
function conditionsOf(rules: readonly Rule[]): RuleCondition[] {
  const out: RuleCondition[] = [];
  for (const r of rules) for (const c of r.condition ?? []) if (!out.includes(c)) out.push(c);
  return out;
}

type Bands = { readonly partition: Extract<BandPartition, { kind: 'bands' }>; readonly conditions: readonly RuleCondition[] };

/** MQ-R1 (T067 R13): the context of the media profile rows, and the row key of the at-rule and of each feature. */
export const MEDIA_CONTEXT = 'media';
export const MEDIA_AT_RULE_FEATURE = 'at-rule:@media';
export const mediaFeatureKey = (base: string): string => `media-feature:${base}`;

/**
 * MQ-R1 (T067 R13): a native target switches @media bands at run time only where its profile proves the at-rule and every
 * feature the condition uses in the media context; each condition missing a row is refused on that target, naming the rows.
 */
function gateMediaFeatures(conditions: readonly RuleCondition[], targets: readonly KnownTarget[], profiles: Required<SupportProfiles>, diagnostics: Diagnostic[]): void {
  for (const t of NATIVE_TARGETS) {
    if (!targets.includes(t)) continue;
    const profile = profileFor(profiles, t);
    for (const c of conditions) {
      const bases = [...new Set(featuresOfList(c.list).map((f) => f.base))].sort();
      // A media type alone (@media screen) splits nothing, so there is no band to switch.
      if (bases.length === 0) continue;
      const keys = [MEDIA_AT_RULE_FEATURE, ...bases.map(mediaFeatureKey)];
      const missing = keys.filter((k) => !provenContexts(profile, k).includes(MEDIA_CONTEXT));
      if (missing.length === 0) continue;
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_AT_RULE', {
        origin: authored(c.span),
        target: t,
        message: `@media ${c.text}: ${missing.join(', ')} has no passing resize-lane proof on ${t} in the ${MEDIA_CONTEXT} context (support profile ${profile.revision})`,
        manual: 'Remove the @media rule for this target until a resize lane proves its features.',
        profile: { target: t, profileRevision: profile.revision, feature: missing[0] as string, context: MEDIA_CONTEXT, status: 'unsupported' },
      }));
    }
  }
}

/** CQ: the profile row of the @container at-rule, in the media context: a resize lane proves it, as at-rule:@media's. */
export const CONTAINER_AT_RULE_FEATURE = 'at-rule:@container';

/**
 * CQ: a native target switches the bands @container rules add at run time only where its profile proves the at-rule, and the
 * @media at-rule and width feature the bands are switched with, in the media context; each condition is refused elsewhere.
 */
function gateContainerRules(conditions: readonly ContainerCondition[], targets: readonly KnownTarget[], profiles: Required<SupportProfiles>, diagnostics: Diagnostic[]): void {
  for (const t of NATIVE_TARGETS) {
    if (!targets.includes(t)) continue;
    const profile = profileFor(profiles, t);
    const missing = [CONTAINER_AT_RULE_FEATURE, MEDIA_AT_RULE_FEATURE, mediaFeatureKey('width')].filter((k) => !provenContexts(profile, k).includes(MEDIA_CONTEXT));
    if (missing.length === 0) continue;
    for (const c of conditions) {
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_AT_RULE', {
        origin: authored(c.span),
        target: t,
        message: `@container ${c.text}: ${missing.join(', ')} has no passing resize-lane proof on ${t} in the ${MEDIA_CONTEXT} context (support profile ${profile.revision})`,
        manual: 'Remove the @container rule for this target until a resize lane proves it.',
        profile: { target: t, profileRevision: profile.revision, feature: missing[0] as string, context: MEDIA_CONTEXT, status: 'unsupported' },
      }));
    }
  }
}

/** CQ: a transition or animation in a @container rule would differ per element and band, which no target builds yet. */
function refuseContainerAnimations(rules: readonly Rule[], diagnostics: Diagnostic[]): void {
  for (const r of rules) {
    if (r.container === undefined) continue;
    for (const d of r.declarations) {
      if (d.animation === undefined) continue;
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin: authored(d.valueSpan),
        message: `${d.property} inside @container is not supported: transition and animation lists that differ per query container are not built yet`,
      }));
    }
  }
}

/** The rules that apply in a band: every rule outside @media, and each rule whose conditions all hold in the band. */
function rulesIn(rules: readonly Rule[], bands: Bands | null, b: Band | null, faults: CompilerFaults): Rule[] {
  if (bands === null || b === null || faults.mediaConditionIgnored) return [...rules];
  return rules.filter((r) => (r.condition ?? []).every((c) => {
    const result = evaluateInBand(c.list, bands.partition, b);
    // The at-rule handler refuses every list with a refused feature, so a conditional rule's list always evaluates.
    if (result.kind === 'refused') throw new Error(`@media ${c.text} reached the band fold with a refused feature`);
    return result.matches;
  }));
}

/** (prefers-color-scheme: dark) where a case's root names light and dark in a band that does not fix the preference; else null. */
function preferenceCondition(linked: Linked | null, rules: readonly Rule[], bands: Bands | null, options: Resolved, registered: Registrations): RuleCondition | null {
  if (linked === null) return null;
  for (const b of bands === null ? [null] : bands.partition.bands) {
    const colorScheme = b === null || bands === null ? null : bandColorScheme(bands.partition, b);
    if (colorScheme !== null) continue;
    const inBand = rulesIn(rules, bands, b, options.faults);
    for (const c of linked.cases) {
      const v = resolveTree(c.root, inBand, options.faults, { direction: options.direction, rootFont: options.rootFont, ua: options.ua, registered }).props.get('color-scheme') as ResolvedValue;
      if (usedColorScheme(v.value, null) !== null) continue;
      const span = v.declaration?.valueSpan ?? v.span;
      if (span === null) throw new Error(`${c.root.address}: a color-scheme naming light and dark with no declaration`);
      const text = '(prefers-color-scheme: dark)';
      return { list: parseMediaQueryList(text), text, span };
    }
  }
  return null;
}

/** The band the native output is resolved in: the one holding the fold viewport, else the first. */
function nativeBandIndex(bands: Bands | null, fold: Viewport | null, faults: CompilerFaults): number {
  if (bands === null || fold === null) return 0;
  const at = bandAt(bands.partition, faults.mediaBandOffByOne ? { width: fold.width + 1, height: fold.height } : fold);
  if (at === null) throw new Error(`no band holds the fold viewport ${fold.width}x${fold.height}`);
  return at.index;
}

/** The web output's font rewrite and @font-face prelude, and the assets the prelude references once it is emitted. */
function webFontsOf(fonts: ProjectFonts, faults: CompilerFaults): { context: WebFontContext; assets: () => GeneratedAsset[] } {
  let assets: GeneratedAsset[] = [];
  const context: WebFontContext = {
    map: fonts.keys.map,
    declared: fonts.keys.declared,
    rewrite: !faults.pinnedGenericNotRewritten,
    prelude: (usedPinned) => {
      const manifest = fonts.projected.manifest;
      if (manifest === null) throw new Error('the web output is ready but the fonts have no manifest');
      if (faults.fontFaceNotEmitted) return '';
      const out = webFontOutput(pinnedFacesOf(fonts.projected, usedPinned), fonts.declaredFaces, manifest);
      fontDiagnostics(out.problems, []);
      assets = out.assets.map((a) => ({ path: a.path, hash: a.hash, bytes: a.bytes }));
      return out.css;
    },
  };
  return { context, assets: () => assets };
}

const inside = (o: Origin, e: EnclosedRules): boolean =>
  o.kind === 'authored' && o.span.source.uri === e.span.source.uri && o.span.start >= e.span.start && o.span.end <= e.span.end;

const NATIVE_OUTPUT: { readonly [T in 'ios' | 'android']: { readonly backend: 'uikit' | 'android-views'; readonly emitter: string; readonly name: string; readonly language: string } } = {
  ios: { backend: 'uikit', emitter: UIKIT_EMITTER_VERSION, name: 'iOS', language: 'UIKit Swift' },
  android: { backend: 'android-views', emitter: ANDROID_VIEWS_EMITTER_VERSION, name: 'Android', language: 'Android Views Kotlin' },
};

/**
 * The digest of a native output: the compilation digest with that backend's emitter and program versions and its support
 * digest (P6a), so a change to the generated native code changes it. The web output keeps the compilation digest.
 */
export function nativeDigest(digest: string, t: 'ios' | 'android'): string {
  const o = NATIVE_OUTPUT[t];
  return sha256Hex(canonicalJson({ compilation: digest, emitter: o.emitter, program: PROGRAM_VERSIONS[o.backend], support: supportDigest(o.backend) }));
}

/**
 * A checked native target's output (P6a): ready only when the committed lanes verdict (profiles/native-lanes.ts, written by
 * pnpm run profile:rows from packages/parity/out/lanes.json) has every lane of that target passing and none stale; otherwise
 * analysis-only, naming why. A ready native output carries the backend's native support files.
 */
export function nativeOutputState(t: 'ios' | 'android', digest: string, verdict: NativeLanesVerdict | null): ArtifactState {
  const o = NATIVE_OUTPUT[t];
  const d = nativeDigest(digest, t);
  if (verdict === null) return { kind: 'analysis-only', digest: d, reason: `The ${o.name} output is analysis-only: no committed lanes verdict was given to this compilation, so the generated ${o.language} stays internal to the native lanes.` };
  if (verdict.recorded && verdict.stale.length === 0 && verdict.notPassing.length === 0) return { kind: 'ready', digest: d, files: emitNativeSupport(o.backend), assets: [] };
  const why = !verdict.recorded ? 'no committed lanes record proves it' : verdict.stale.length > 0 ? `its committed lanes are stale (${verdict.stale.join('; ')})` : `these lanes do not pass: ${verdict.notPassing.join('; ')}`;
  return { kind: 'analysis-only', digest: d, reason: `The ${o.name} output is analysis-only: its layout projection feeds the internal lanes, and the generated ${o.language} stays internal to the native lanes until every ${t} lane passes in a current committed lanes record; ${why}.` };
}

type Analysis<K extends string> = {
  readonly report: CheckReport<K>;
  readonly outputs: { [P in K]: ArtifactState };
  readonly record: InternalRecord;
  readonly linked: Linked | null;
};

/** Order-free input lists sorted canonically, so the digest does not depend on their order (S5 (c)). */
function canonicalInput(input: FrontEndResult): unknown {
  // Each entry is serialised once, as its sort key, and enters the digest as that text: assets hold megabytes of font bytes.
  const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map((x) => new CanonicalText(canonicalJson(x))).sort((a, b) => (a.json < b.json ? -1 : a.json > b.json ? 1 : 0)) : v);
  const raw = input as unknown as Record<string, unknown>;
  const snap = raw['snapshot'];
  const tree = raw['tree'];
  const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  return {
    ...raw,
    snapshot: isObj(snap) ? { ...snap, sources: sorted(snap['sources']), assets: sorted(snap['assets']), resolutions: sorted(snap['resolutions']) } : snap,
    tree: isObj(tree) ? { ...tree, modules: sorted(tree['modules']), components: sorted(tree['components']), styles: sorted(tree['styles']) } : tree,
  };
}

/** Each profile snapshot's SHA-256 over its canonical JSON, computed once: profiles are megabytes, and a snapshot never changes. */
const profileDigests = new WeakMap<SupportProfile, string>();
function profileDigest(profile: SupportProfile): string {
  if (!profileSnapshots.has(profile)) throw new Error('profileDigest reads only profile snapshots');
  let d = profileDigests.get(profile);
  if (d === undefined) {
    d = `sha256:${sha256Hex(canonicalJson(profile))}`;
    profileDigests.set(profile, d);
  }
  return d;
}

/** A property name css-tree's default lexer knows (the MDN data it bundles): its css-tree.d.ts declares only what the parser uses. */
const isKnownProperty = (name: string): boolean => (cssTree as unknown as { readonly lexer: { getProperty(n: string): unknown } }).lexer.getProperty(name) !== null;

function analyze<K extends string>(config: { projectId: string; targets: object; fonts?: unknown; images?: ImageAssetMap }, configDiagnostics: readonly Diagnostic[], options: Resolved, input: FrontEndResult): Analysis<K> {
  const targets = Object.keys(config.targets).filter((k): k is KnownTarget => (KNOWN_TARGETS as readonly string[]).includes(k)).sort();
  const diagnostics: Diagnostic[] = [...configDiagnostics];
  const profiles = options.supportProfiles;
  const dependencies: Dependency[] = [];
  let linked: Linked | null = null;
  let cases: CaseResult[] = [];
  let fonts: ProjectFonts | null = null;
  let images: CompiledImages | null = null;
  // MQ-a: every band's cases, band 0 first (one entry for a sheet without @media), and the band the native output comes from.
  let bandCases: { readonly band: Band | null; readonly cases: CaseResult[] }[] = [];
  let groupBandClasses: readonly (readonly number[])[] | null = null;
  let animation: AnimationAnalysis | null = null;
  let bandAnimationAnalyses: readonly AnimationAnalysis[] = [];
  let laneOnlyNative: ('ios' | 'android')[] = [];
  let focusable = true;
  let bands: Bands | null = null;
  let nativeBand = 0;
  // CQ: a sheet with @container rules links the document before the band partition, which its containers decide.
  let preLinked: Linked | null | undefined;
  const preLinkDiagnostics: Diagnostic[] = [];
  let containerQueries = false;
  const fontDeferrals = new Set<string>();
  const valid = configDiagnostics.length === 0 ? validateInput(input, config.projectId, diagnostics) : null;
  if (valid !== null) {
    const rules: Rule[] = [];
    const enclosed: EnclosedRules[] = [];
    const fontFaces: AtRuleContext[] = [];
    const keyframeSources: KeyframesSource[] = [];
    const propertySources: PropertySource[] = [];
    const layers: string[] = [];
    let order = 0;
    for (const useId of valid.document.styles) {
      const use = valid.styles.get(useId);
      if (use === undefined) continue;
      const src = valid.sources.get(use.css.source.uri);
      if (src === undefined) continue;
      dependencies.push({ kind: 'stylesheet', uri: src.ref.uri, hash: src.ref.hash });
      const sheet = { id: use.id, owner: valid.styleOwner.get(use.id) as string, scope: use.scope.kind };
      const before = enclosed.length;
      const parsed = parseStylesheet(src.text.slice(use.css.start, use.css.end), use.css, sheet, order, diagnostics, enclosed, fontFaces, keyframeSources, propertySources, options.faults, layers);
      for (const r of [...parsed, ...enclosed.slice(before).flatMap((e) => e.rules)]) for (const d of r.declarations) order = Math.max(order, d.order + 1);
      rules.push(...parsed);
    }
    // CASC 3: every layered declaration takes its layer's rank, from the layer order of the whole document.
    rules.splice(0, rules.length, ...rankLayers(rules, layers, options.faults, diagnostics));
    enclosed.splice(0, enclosed.length, ...enclosed.map((e) => ({ ...e, rules: rankLayers(e.rules, layers, options.faults, null) })));
    revertLayerInAtRules([...propertySources, ...keyframeSources].map((s) => s.context), layers, diagnostics);
    for (const s of [...valid.sources.values()].sort((a, b) => (a.ref.uri < b.ref.uri ? -1 : a.ref.uri > b.ref.uri ? 1 : 0))) dependencies.push({ kind: 'source', uri: s.ref.uri, hash: s.ref.hash });
    // T065: the @keyframes blocks parse with the stylesheet, so their refusals come whether or not the analysis runs.
    const keyframesRules = parseKeyframesRules(keyframeSources, diagnostics);
    // CASC 2: the @property registrations, and the refusals of registered values Dragon does not compute.
    const registered = registrationsOf(propertySources, rules, options.faults, diagnostics);
    // NA-NATIVE: a refusal of a listed property or rule blocks only web; native gets an info (css/not-applicable.ts).
    diagnostics.splice(0, diagnostics.length, ...splitNotApplicable(diagnostics, targets));
    diagnostics.push(...interactionRefusals(rules));
    diagnostics.push(...generatedRuleRefusals(rules));
    diagnostics.push(...markerRuleRefusals(rules));
    // SELD-R2 PR 5: the native interaction gate needs the linked cases (focusability); its refusals keep this place in the list.
    const interactionAt = diagnostics.length;
    const interactionRules = [...rules];
    const conditions = conditionsOf(rules);
    let partition = conditions.length === 0 ? null : band(conditions.map((c) => c.list));
    const schemeFatal = diagnostics.some((d) => d.severity === 'error' && d.target === null && d.code !== 'DRAGON_UNSUPPORTED_AT_RULE');
    if (options.hostCanvas && partition?.kind !== 'refused' && !schemeFatal && rules.some((r) => r.declarations.some((d) => d.property === 'color-scheme' || d.longhands.some((l) => l.property === 'color-scheme')))) {
      preLinked = linkDocument(valid, { stateCollapse: options.faults.stateCollapse }, preLinkDiagnostics);
      const scheme = preferenceCondition(preLinked, rules, partition === null ? null : { partition, conditions }, options, registered);
      if (scheme !== null) {
        conditions.push(scheme);
        partition = band(conditions.map((c) => c.list));
      }
    }
    // CQ: each width a @container query compares with its container's adds a viewport atom; the containers come from resolving
    // every case in every @media band without the @container rules (analysis/container-rules.ts).
    const containerConditions = containerConditionsOf(rules);
    if (containerConditions.length > 0) refuseContainerAnimations(rules, diagnostics);
    const preFatal = diagnostics.some((d) => d.severity === 'error' && d.target === null && d.code !== 'DRAGON_UNSUPPORTED_AT_RULE');
    if (containerConditions.length > 0 && partition?.kind !== 'refused' && !preFatal) {
      if (preLinked === undefined) preLinked = linkDocument(valid, { stateCollapse: options.faults.stateCollapse }, preLinkDiagnostics);
      const mediaBands: Bands | null = partition === null ? null : { partition, conditions };
      const env = { direction: options.direction, rootFont: options.rootFont, ua: options.ua, registered };
      const found = preLinked;
      const groups = found === null ? [] : (mediaBands === null ? [null] : mediaBands.partition.bands).map((b) => {
        const inBand = rulesIn(rules, mediaBands, b, options.faults);
        return { band: b, trees: found.cases.map((c) => resolveTree(c.root, inBand, options.faults, env)) };
      });
      const atoms = containerAtoms(groups, containerConditions, options.faults);
      if (atoms.length > 0) {
        const refined = band([...conditions.map((c) => c.list), ...atoms]);
        if (refined.kind === 'refused') {
          diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_AT_RULE', {
            origin: authored((containerConditions[0] as ContainerCondition).span),
            message: `the @container rules of this document, with its @media rules, split the viewport into ${refined.detail}, which is not supported yet (package MQ-R4)`,
          }));
          rules.splice(0, rules.length, ...rules.filter((r) => r.container === undefined));
        } else partition = refined;
      }
    }
    if (partition !== null && partition.kind === 'refused') {
      // The at-rule handler refuses the other band refusals per at-rule; only the band count is a property of the whole sheet.
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_AT_RULE', {
        origin: authored((conditions[0] as RuleCondition).span),
        message: `the @media rules of this document split the viewport into ${partition.detail}, which is not supported yet (package MQ-R4)`,
      }));
      rules.splice(0, rules.length, ...rules.filter((r) => r.condition === undefined));
    } else if (partition !== null) {
      bands = { partition, conditions: [...conditions, ...containerConditions.map((c) => ({ list: c.list, text: c.text, span: c.span }))] };
      nativeBand = nativeBandIndex(bands, options.foldViewport, options.faults);
      // MQ-R1 (T067 R13): native switches bands at run time where its profile proves each feature; the profile rows decide.
      if (options.profiles === 'enforce') gateMediaFeatures(conditions, targets, profiles, diagnostics);
    }
    if (options.profiles === 'enforce' && rules.some((r) => r.container !== undefined)) gateContainerRules(containerConditions, targets, profiles, diagnostics);
    for (const c of valid.components.values()) checkTemplates(c.root, diagnostics, options.hostTopLayer);
    // css-style-attr: each style attribute value's declarations take every support check a stylesheet rule's take.
    const styleRules = styleAttributeRules(valid.components.values(), diagnostics);
    const withStyles = [...rules, ...styleRules];
    checkStaticEmptyHosts(rules, [...valid.components.values()].map((c) => c.root), options.faults, diagnostics, options.hostTopLayer);
    checkSvgContent(valid, diagnostics);
    if (!options.hostForms) checkFormButtons(valid, diagnostics);
    // MQ-a, MQ-R1: every band is checked for every target, since native switches bands at run time as web does; a rule-level check
    // reports a rule for the targets of the bands it applies in, so a rule in no band blocks nothing.
    const bandList = bands === null ? [null] : bands.partition.bands;
    const passTargets = (_k: number): readonly KnownTarget[] => targets;
    const bandRules = bandList.map((b) => new Set(rulesIn(rules, bands, b, options.faults)));
    const styleRuleSet = new Set<Rule>(styleRules);
    const scopeOf: RuleScope = (r) => (styleRuleSet.has(r) ? targets : targets.filter((t) => bandRules.some((set, k) => passTargets(k).includes(t) && set.has(r))));
    fonts = compileFonts(input, config.fonts, fontFaces, diagnostics, options.brotliDecompress);
    checkFamilies(withStyles, fonts.keys, options.faults, diagnostics, { of: scopeOf, targets });
    const keys = fonts.keys;
    let valuesAt = diagnostics.length;
    // A page Dragon had to link before its bands were known (color-scheme preference, @container) is not factored: its bands read
    // the layout of every assignment.
    const factored = options.factorStates === 'never' ? {} : { factorAbove: tableAssignmentsIn(bands === null ? 1 : bands.partition.bands.length), reach: groupReachOf(withStyles), alwaysFactor: options.factorStates === 'always' };
    if (preLinked === undefined) linked = linkDocument(valid, { stateCollapse: options.faults.stateCollapse, ...factored }, diagnostics);
    else {
      linked = preLinked;
      diagnostics.push(...preLinkDiagnostics);
    }
    focusable = focusReachable(interactionRules, linked?.cases ?? null);
    const nativeRefusals = gateInteractionFeatures(interactionRules, linked?.cases ?? null, NATIVE_TARGETS.filter((t) => targets.includes(t)), options.profiles === 'enforce' ? (t) => profileFor(profiles, t) : null, options.faults);
    if (options.interactionLanes) laneOnlyNative = NATIVE_TARGETS.filter((t) => nativeRefusals.some((d) => d.target === t));
    else {
      diagnostics.splice(interactionAt, 0, ...nativeRefusals);
      valuesAt += nativeRefusals.length;
    }
    // An unsupported at-rule blocks every output but does not stop the analysis (T005 rec 3): every diagnostic comes in one pass.
    const fatal = diagnostics.some((d) => d.severity === 'error' && d.target === null && d.code !== 'DRAGON_UNSUPPORTED_AT_RULE');
    if (linked !== null && !fatal) {
      const found = linked;
      const projectFonts = fonts;
      // Every band is checked for every target. Each pass reports on its own, its diagnostics without a target scoped to the pass's
      // targets, then all are merged.
      const containerRefusals: ContainerRefusals = new Map();
      const unitRefusals: ContainerUnitRefusals = new Map();
      containerQueries = rules.some((r) => r.container !== undefined);
      const passes = bandList.map((b, k) => {
        const own: Diagnostic[] = [];
        const bandTargets = passTargets(k);
        // CQ: cqw and cqi resolve against each element's query container, which the same pass finds. Every pass looks, since a unit
        // may appear only after var() substitution (a custom property, a registered initial value, an escaped unit).
        const scheme = b === null || bands === null ? null : bandColorScheme(bands.partition, b);
        const result = { band: b, cases: checkCases(found, [...(bandRules[k] as Set<Rule>)], bandTargets, options, own, projectFonts, freshReported(fontDeferrals), registered, containerBand(b, containerRefusals, unitRefusals), scheme) };
        return { result, diagnostics: scopedTo(own, bandTargets, targets) };
      });
      bandCases = passes.map((p) => p.result);
      diagnostics.push(...mergePasses(passes.map((p) => p.diagnostics)));
      for (const { condition, reason } of containerRefusals.values()) {
        diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_AT_RULE', { origin: authored(condition.span), message: `@container ${condition.text} is not supported here: ${reason}` }));
      }
      for (const { span, property, text, reason } of unitRefusals.values()) {
        diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(span), message: `${property}: ${text} is not supported here: ${reason}`, manual: 'Use %, px, em or rem, or give the element a query container Dragon reads.' }));
      }
      // GEN-a R12: a generated box and its text are the same in every reachable state, interaction state and band.
      checkGeneratedIdentity(bandCases.flatMap((b) => b.cases.flatMap((c) => (c.resolved === null ? [] : [c.resolved, ...c.interaction.map((i) => i.resolved)]))), diagnostics);
      cases = (bandCases[nativeBand] as { cases: CaseResult[] }).cases;
      // REPL-a: the images every band's resolved cases and their interaction states reference (img src, background url()), read once.
      const assetBytes = new Map(input.snapshot.assets.map((a) => [a.id, a.bytes] as const));
      const sourceText = new Map(input.snapshot.sources.map((s) => [s.ref.uri, s.text] as const));
      const roots = bandCases.flatMap((b) => b.cases.flatMap((c) => (c.resolved === null ? [] : [c.resolved])));
      const read = compileImages(bandCases.flatMap((b) => b.cases.flatMap((c) => (c.resolved === null ? [] : [c.resolved, ...c.interaction.map((i) => i.resolved)]))), config.images, assetBytes, diagnostics, (uri) => sourceText.get(uri), options.hostImages);
      // REPL-r1: an img whose src is set at run time: its alt text, its fallback note and the selectors that test its src.
      runtimeImageNotes(bandCases.flatMap((b) => b.cases.flatMap((c) => (c.resolved === null ? [] : [c.resolved, ...c.interaction.map((i) => i.resolved)]))), originOfAddress, diagnostics);
      runtimeSrcSelectorRefusals(bandCases.map((b, k) => ({ rules: [...(bandRules[k] as Set<Rule>)], roots: b.cases.flatMap((c) => (c.resolved === null ? [] : [c.resolved])) })), options.faults, originOfAddress, diagnostics);
      // MEDIA-EL: the video streams ride in the same maps by src. Every one is a data: URL, so the input digest already holds them.
      const videos = compileVideos(roots, NATIVE_TARGETS.filter((t) => targets.includes(t)), diagnostics);
      images = { ...read, naturals: new Map([...read.naturals, ...videos.naturals]), bytes: new Map([...read.bytes, ...videos.bytes]) };
      // T065 ANIM-b1: transitions and animations over the native band's cases, gated per target like every other value.
      animation = analyzeAnimations({ cases, rules: [...(bandRules[nativeBand] as Set<Rule>)], allRules: rules, keyframes: keyframesRules, faults: options.faults, knownProperty: isKnownProperty }, diagnostics);
      // MQ-R1: native runs every band, so every other band's analysis reports too (each diagnostic once).
      const bandAnimations: AnimationAnalysis[] = bandCases.map((r, k) => {
        if (k === nativeBand) return animation as AnimationAnalysis;
        const own: Diagnostic[] = [];
        const a = analyzeAnimations({ cases: r.cases, rules: [...(bandRules[k] as Set<Rule>)], allRules: rules, keyframes: keyframesRules, faults: options.faults, knownProperty: isKnownProperty }, own);
        const seen = new Set(diagnostics.map((d) => JSON.stringify(d)));
        for (const d of own) if (!seen.has(JSON.stringify(d))) diagnostics.push(d);
        return a;
      });
      bandAnimationAnalyses = bandAnimations;
      if (options.profiles === 'enforce') gateAnimationFeatures(animation, targets, (t) => profileFor(profiles, t as KnownTarget), diagnostics);
      const inEveryBand = (r: Rule): boolean => bandRules.every((set) => set.has(r));
      if ((targets as readonly string[]).includes('web')) refuseBandedAnimations(rules, inEveryBand, diagnostics);
      const nativeTargets = NATIVE_TARGETS.filter((t) => targets.includes(t));
      // MQ-R1: per-band transition and animation lists are refused on native until MQ-Rt, as on web until ANIM-mq.
      refuseBandedNativeAnimations(rules, inEveryBand, nativeTargets, diagnostics);
      refuseCrossAssignmentAnimations(bandCases.map((r, k) => ({ analysis: bandAnimations[k] as AnimationAnalysis, roots: r.cases.flatMap((c) => (c.resolved === null ? [] : [c.resolved])) })), nativeTargets, diagnostics);
      refuseInteractionAnimations(bandCases.map((r, k) => ({ analysis: bandAnimations[k] as AnimationAnalysis, cases: r.cases.flatMap((c) => (c.resolved === null ? [] : [{ resolved: c.resolved, interaction: c.interaction.map((i) => ({ value: i.value, resolved: i.native, forcedOnly: i.native !== i.resolved })) }])) })), nativeTargets, diagnostics);
      // CASC 2: over every reachable case, band and interaction state a pointer or key reaches (not the forced-only ones).
      refuseRegisteredTransitions(bandCases.map((r, k) => ({ analysis: bandAnimations[k] as AnimationAnalysis, trees: r.cases.flatMap((c) => (c.resolved === null ? [] : [c.resolved, ...c.interaction.filter((i) => i.native === i.resolved).map((i) => i.resolved)])) })), registered, diagnostics);
      // ZOOM: native carries animated lengths unzoomed, so a zoomed element's transitions and animations are refused there.
      const zoomAnimReported = new Set<string>();
      bandCases.forEach((r, k) => refuseZoomedAnimations(bandAnimations[k] as AnimationAnalysis, r.cases, nativeTargets, diagnostics, zoomAnimReported));
      // BG2c: a gradient box's raster keeps the colours of its first layout, so animating them on native is refused. PNT1b: a rounded
      // double border draws as two rings only in one colour, and the animator feeds each side's colour apart. PNT1: an animated color
      // must not turn a currentcolor dotted, dashed or 3D outline or rounded double border translucent, nor reach a currentcolor
      // paint native bakes in the resting color, nor text with its own fill (TXT-FX). MQ-R1: native switches bands at run time, so every band's cases and animations are
      // checked (each refusal once).
      const gradientsReported = new Set<string>();
      const doublesReported = new Set<string>();
      const translucentReported = new Set<string>();
      const currentColorReported = new Set<string>();
      const groupMotionReported = new Set<string>();
      // ENV-SAFE: the measured insets change without a style change event, so native refuses animating a value that reads them.
      const safeAreaReported = new Set<string>();
      const textFillReported = new Set<string>();
      const fxReported = new Set<string>();
      const pixelatedReported = new Set<string>();
      const shadowUnderReported = new Set<string>();
      const checkPaint = (a: AnimationAnalysis, roots: readonly ResolvedElement[]): void => {
        refuseAnimatedGradients(a, roots, nativeTargets, diagnostics, gradientsReported);
        refuseAnimatedRoundedDoubles(a, roots, nativeTargets, diagnostics, doublesReported);
        refuseAnimatedTranslucentPaint(a, roots, nativeTargets, diagnostics, translucentReported);
        refuseAnimatedCurrentColorPaint(a, roots, nativeTargets, diagnostics, currentColorReported);
        refuseAnimatedSafeAreaInsets(a, roots, nativeTargets, diagnostics, safeAreaReported);
        refuseAnimatedTextFill(a, roots, nativeTargets, diagnostics, textFillReported);
        // PNT1-opacity-b: motion under a pre-composited group; lane-gated like checkTranslucent (the lanes make such a case lane-only).
        if (!options.interactionLanes) refuseAnimatedGroups(a, roots, nativeTargets, diagnostics, groupMotionReported);
        // FX-0: a backdrop-filter or mix-blend-mode is drawn only on a page that does not animate (analysis/fx.ts).
        refuseAnimatedFx(a, roots, nativeTargets, diagnostics, fxReported);
        refuseAnimatedPixelated(a, roots, nativeTargets, diagnostics, pixelatedReported, options.faults);
        refuseAnimatedShadowUnders(a, roots, nativeTargets, diagnostics, shadowUnderReported);
      };
      // ANIM-i: a host shows an interaction state's tree under its case's animations, so each state's tree is checked in its case's place.
      bandCases.forEach((r, k) => {
        const resolvedCases = r.cases.filter((c) => c.resolved !== null);
        const states = Math.max(0, ...resolvedCases.map((c) => c.interaction.length));
        for (let s = -1; s < states; s++) checkPaint(bandAnimations[k] as AnimationAnalysis, resolvedCases.map((c) => (s < 0 ? null : c.interaction[s]?.native) ?? (c.resolved as ResolvedElement)));
      });
      // TXT-FX: a state program's text records carry no stroke, so native refuses a drawn stroke wherever the output is one.
      const animated = bandAnimations.some((a) => a.cases.some((c) => [...c.elements.values()].some((e) => e.declared || e.animations.some((x) => x.name !== 'none'))));
      const stateful = cases.some((c) => c.assignment.length > 0) ? 'app states'
        : bandCases.some((r) => r.cases.some((c) => c.interaction.length > 0)) ? 'interaction states'
        : animated ? 'transitions or animations'
        : bands !== null && bands.partition.bands.length > 1 ? 'media bands' : null;
      refuseStatefulStrokes(stateful, bandCases.flatMap((r) => r.cases.flatMap((c) => [...(c.resolved === null ? [] : [c.resolved]), ...c.interaction.map((i) => i.native)])), nativeTargets, diagnostics, options.faults);
      // MQ-R1: the (assignment, band) pairs of a native state table count against its 64-assignment limit.
      groupBandClasses = linked?.groups == null || bands === null ? null : linked.groups.map((g) => bandClasses(g.cases, bandCases, nativeBand));
      if (bands !== null) {
        const count = bands.partition.bands.length;
        // A group holds one row per (assignment, band class): one per assignment when its elements style alike in every band.
        const tables = linked?.groups == null ? [{ assignments: cases.length, rows: count }] : linked.groups.map((g, k) => ({ assignments: g.cases.length, rows: new Set(groupBandClasses?.[k] ?? []).size }));
        const widest = tables.reduce((a, b) => (b.assignments * b.rows > a.assignments * a.rows ? b : a));
        refuseBandedStateSpace(widest.assignments, count, widest.rows, bands.conditions, nativeTargets, diagnostics);
      }
      // MQ-R1 R8: on native, a transition a size change would start is refused until MQ-Rt; each band's listings are analysed apart.
      // Like the animation support gate, it is a support fact: derive mode (the lanes that find what passes) does not apply it.
      if (nativeTargets.length > 0 && options.profiles === 'enforce') {
        const analyses: BandAnalysis[] = bandCases.map((r, k) => ({ cases: r.cases, animation: bandAnimations[k] as AnimationAnalysis }));
        refuseSizeTransitions(analyses, nativeTargets, diagnostics);
      }
      if (options.profiles === 'enforce') {
        const values: Diagnostic[] = [];
        // A target's messages list the contexts of the bands it is resolved in.
        const usedOf = (t: KnownTarget): UsedKey[] => bandCases.filter((_, k) => passTargets(k).includes(t)).flatMap((r) => r.cases.flatMap((c) => allUsed(c, t !== 'web')));
        checkValues(withStyles, targets, profiles, usedOf, values, keys, scopeOf);
        diagnostics.splice(valuesAt, 0, ...withoutRepeatedBrowserOnly(values, diagnostics));
      }
      hitModelRefusals(cases, [...(bandRules[nativeBand] as Set<Rule>)], targets, options, diagnostics);
      checkboxPressRefusals(cases, targets, diagnostics);
      // PNT1: the lanes lower a fractional opacity and a layer item kept under a clip on native (T154: and a selectable user-select),
      // but a user's compile refuses them there until PNT1-opacity-b, a clip-chain view and P6c, so a document that uses one is
      // lane-only on native and proves no native row (pipeline.ts). So is one with a unicode-bidi that can reorder text (analysis/bidi.ts).
      if (options.interactionLanes) {
        const pending: Diagnostic[] = [];
        const native = NATIVE_TARGETS.filter((t) => targets.includes(t));
        for (const c of cases) {
          for (const r of [c.resolved, ...c.interaction.map((i) => i.native)]) {
            if (r === null) continue;
            checkTranslucent(r, native, pending, new Set());
            checkSelectable(r, native, pending, new Set());
            checkBidi(r, native, pending, new Set());
            checkStackingClips(r, propagatedFrom(r), native, pending, new Set());
          }
        }
        // Every band, since native switches bands at run time.
        for (const c of bandCases.flatMap((b) => b.cases)) {
          for (const r of [c.resolved, ...c.interaction.map((i) => i.native)]) if (r !== null) checkTranslucentPaint(r, native, pending, new Set());
        }
        bandCases.forEach((r, k) => refuseAnimatedGroups(bandAnimations[k] as AnimationAnalysis, r.cases.flatMap((c) => (c.resolved === null ? [] : [c.resolved])), native, pending));
        laneOnlyNative = native.filter((t) => laneOnlyNative.includes(t) || pending.some((d) => d.target === t));
      }
      // T005 rec 3: the rules inside each unsupported at-rule are analysed with the block unwrapped, in a scratch pass whose
      // diagnostics located inside the at-rule become its related entries. Nothing from this pass is resolved into an output.
      if (enclosed.length > 0) {
        const scratch: Diagnostic[] = [];
        const unwrapped = enclosed.flatMap((e) => e.rules);
        checkFamilies(unwrapped, keys, options.faults, scratch);
        // The unwrapped rules are analysed as if their own @media conditions held, against the rules of every band, with every
        // target, so a diagnostic that only another band's cascade raises is kept.
        const scratchSeen = freshReported();
        const scratchLinked = linked;
        const scratchCases = (bands === null ? [null] : bands.partition.bands).flatMap((b) =>
          checkCases(scratchLinked, [...rulesIn(rules, bands, b, options.faults), ...unwrapped], targets, options, scratch, fonts, scratchSeen, registered),
        );
        if (options.profiles === 'enforce') checkValues(unwrapped, targets, profiles, (t) => scratchCases.flatMap((c) => allUsed(c, t !== 'web')), scratch, keys);
        for (const e of enclosed) {
          const found = [...e.diagnostics, ...scratch.filter((d) => inside(d.origin, e))];
          const related = found.map((d) => ({ origin: d.origin, message: `${d.code}${d.target === null ? '' : ` [${d.target}]`}: ${d.message}` }));
          const at = diagnostics.indexOf(e.atRule);
          if (at >= 0 && related.length > 0) diagnostics[at] = { ...e.atRule, related: [...e.atRule.related, ...related] };
        }
      }
    } else if (linked !== null) {
      if (options.profiles === 'enforce') {
        const values: Diagnostic[] = [];
        checkValues(withStyles, targets, profiles, [], values, keys, scopeOf);
        diagnostics.splice(valuesAt, 0, ...values);
      }
      cases = linked.cases.map((c) => ({ key: c.key, assignment: c.assignment, isInitial: c.isInitial, resolved: null, used: [], partition: null, interaction: [] }));
      bandCases = [{ band: null, cases }];
    } else if (options.profiles === 'enforce') {
      const values: Diagnostic[] = [];
      checkValues(withStyles, targets, profiles, [], values, keys, scopeOf);
      diagnostics.splice(valuesAt, 0, ...values);
    }
  }
  // SVG-a2: a native row of the svg family is derived from the parity run (chrome-dual computed values, capped at caveat as every
  // native paint row is; device-pixels judges the drawing). In an enforced parity-lanes compile a value with no row yet is lane-only,
  // so the lanes still lower the shapes; a compile outside the lanes refuses it until its row exists.
  if (options.interactionLanes) {
    const svgNative = diagnostics.filter((d) => d.target !== null && (NATIVE_TARGETS as readonly string[]).includes(d.target) && d.profile !== undefined && d.profile !== null && SVG_PROFILE_FEATURE.test(d.profile.feature));
    if (svgNative.length > 0) {
      diagnostics.splice(0, diagnostics.length, ...diagnostics.filter((d) => !svgNative.includes(d)));
      laneOnlyNative = NATIVE_TARGETS.filter((t) => laneOnlyNative.includes(t) || svgNative.some((d) => d.target === t));
    }
  }
  // The font manifest enters the digest only when the project has fonts, so a project without them keeps its digest.
  const fontsDigest = fonts === null || options.faults.fontManifestOutOfDigest ? null : fonts.projected.digestInput;
  const digestInput = {
    compiler: COMPILER_VERSION,
    webref: webrefVersion,
    chrome: options.ua.chromeVersion,
    // The reference platform of the UA dataset and the environment's root font are compilation inputs (docs/api.md §10.1).
    platform: options.ua.platform,
    rootFont: options.rootFont,
    // A derive compile reads none of the given support profiles (its checks are off), so they enter only an enforced digest.
    // Otherwise a regen that rewrote the rows from the device records changed every derive digest the parity apps carry, and
    // the device records it was given were stale again (one more device run per landing) though no program had changed.
    profiles: options.profiles === 'derive' ? [] : targets.map((t) => profileDigest(profileFor(profiles, t))),
    // @supports reads the committed web profile in every mode and for every target (css/stylesheet.ts declarationSupport).
    supportsProfile: profileDigest(COMMITTED_PROFILES.web),
    // MF2: a result compiled without enforcing the profiles must never share a digest with an enforced one.
    profilesMode: options.profiles,
    ...(options.nativeRealFaces ? { nativeRealFaces: true } : {}),
    ...(options.systemFonts ? { systemFonts: true } : {}),
    direction: options.direction,
    config,
    input: canonicalInput(input),
    ...(fontsDigest === null ? {} : { fonts: fontsDigest }),
    // The image manifest enters the digest only when the project has images or an image map, as fonts do.
    ...(images === null || images.digestInput === null ? {} : { images: images.digestInput }),
  };
  // A sheet with one band keeps its digest; with more, the bands and the fold viewport are compilation inputs (MQ-a).
  const multiBand = bands !== null && bands.partition.bands.length > 1;
  const digest = sha256Hex(canonicalJson(bands === null || !multiBand ? digestInput : {
    ...digestInput,
    media: { bands: bands.partition.bands.map((b) => b.condition), fold: options.foldViewport },
  }));
  // One native lowering shared by every configured native target that is not already blocked; its refusals block each of them.
  // MQ-R1: every band's cases are lowered (the native output switches bands at run time), the per-case programs' band first.
  const loweredByBand: Map<string, LayoutBox>[] = bandCases.map(() => new Map<string, LayoutBox>());
  // Each bundled face's system fallback (EngineFace.fallback); '' where two family lists go on to different ones.
  const fontFallbacks = new Map<string, string>();
  const lowerFor = NATIVE_TARGETS.filter((t) => targets.includes(t) && !diagnostics.some((d) => blocksTarget(d, t)));
  if (lowerFor.length > 0 && cases.length > 0) {
    const reported = new Set<string>();
    const order = [nativeBand, ...bandCases.map((_, k) => k).filter((k) => k !== nativeBand)];
    const runtimeTrees: { tree: LayoutBox; rootFontSize: number; band: Band | null; resolved: ResolvedElement }[] = [];
    for (const k of order) {
      const lowered = loweredByBand[k] as Map<string, LayoutBox>;
      // SELD-R2: each case's interaction variants are lowered beside it, in every band.
      const lowerings = (bandCases[k] as { cases: CaseResult[] }).cases.flatMap((c) => (c.resolved === null ? [] : [{ key: c.key, resolved: c.resolved, base: null }, ...c.interaction.map((i) => ({ key: interactionKey(c.key, i.value), resolved: i.native, base: c.key }))]));
      for (const c of lowerings) {
        try {
          // On by default (InternalOptions.nativeRealFaces); turned off, every non-Ahem face is refused natively; an element's own
          // font (its strut) counts, not only its text. A compile given the lanes verdict (a user's, whose output can be ready) refuses
          // them too: a ready output's support files bundle no faces and no shim, so its app could not draw them.
          const userOutput = options.nativeLanes !== null;
          const real = options.nativeRealFaces && !userOutput ? realFacesOf(c.resolved, fonts, options.ua, options.systemFonts) : new Map<string, EngineFace>();
          const refused = options.nativeRealFaces && !userOutput ? 'resolves to no real bundled face' : 'is a real face, which native targets refuse until a ready output ships the bundled faces and the shim';
          for (const f of real.values()) if (f.kind === 'face' && f.fallback !== undefined) fontFallbacks.set(f.id, fontFallbacks.has(f.id) && fontFallbacks.get(f.id) !== f.fallback ? '' : f.fallback);
          const own = lowerTree(c.resolved, options.faults, environmentOf(c.resolved).ua, images === null ? new Map() : images.naturals, { kind: 'native', faceOf: (address) => real.get(address) ?? { kind: 'refused', reason: `${address} ${refused}` } });
          const base = c.base === null ? undefined : lowered.get(c.base);
          const tree = base === undefined ? own : sharedWith(base, own);
          lowered.set(c.key, tree);
          runtimeTrees.push({ tree, rootFontSize: rootFontSizeOf(c.resolved), band: (bandCases[k] as { band: Band | null }).band, resolved: c.resolved });
          // OVFL-B: a native scroll view clamps to the engine's scroll range on the device, so a container whose range the engine
          // may refuse is refused here, naming the engine's reason.
          for (const u of undecidedScrollContainers(tree)) {
            const id = `ovfl-b-range|${u.containerId}|${u.nodeId}`;
            if (reported.has(id)) continue;
            reported.add(id);
            const message = `overflow auto or scroll on ${u.containerId}: the native scroll view's range is not decided at ${u.nodeId}: ${u.detail} (OVFL-B)`;
            for (const t of lowerFor) diagnostics.push(diagnostic('DRAGON_UNPROVEN_CONTEXT', { origin: originOfAddress(c.resolved, u.containerId), message, target: t, manual: 'Use overflow: hidden or clip, or keep inline boxes, <br>s and inline-level boxes out of the scroll container (wrap the text in a block).' }));
          }
        } catch (e) {
          if (!(e instanceof LoweringError)) throw e;
          const id = `${e.nodeId}|${e.property}|${e.message}`;
          if (reported.has(id)) continue;
          reported.add(id);
          const origin = originOfAddress(c.resolved, e.nodeId);
          for (const t of lowerFor) diagnostics.push(diagnostic(e.property === 'font-family' ? 'DRAGON_UNSUPPORTED_FONT' : 'DRAGON_LOWERING_FAILED', { origin, message: e.message, target: t }));
        }
      }
    }
    // REPL-r2a: an img that follows its image is laid out, exported and started on the device at 0 by 0, as while it loads.
    const follows = runtimeLayoutRefusals(runtimeTrees, options.runtimeImageLayout, options.faults, originOfAddress, diagnostics, Object.fromEntries(fontFallbacks));
    if (follows.size > 0) for (const m of loweredByBand) for (const [key, tree] of m) m.set(key, withFollowedImages(tree, follows));
  }
  const lowered = loweredByBand[nativeBand] ?? new Map<string, LayoutBox>();
  // TXT1a-1: when every native blocker is a deferred font refusal, the engine lane gets an engine-mode lowering; when a native
  // target is checked, the engine lowering is the native one.
  const engineLowered = new Map<string, LayoutBox>();
  const engineRefusals = new Map<string, string>();
  const nativeTargets = NATIVE_TARGETS.filter((t) => targets.includes(t));
  const deferredOnly = nativeTargets.length > 0 && lowerFor.length === 0 && fonts !== null
    && nativeTargets.every((t) => diagnostics.filter((d) => blocksTarget(d, t)).every((d) => fontDeferrals.has(deferralKey(d)) || isFontProfileRefusal(d)));
  if (deferredOnly && fonts !== null) {
    const engineFonts = fonts;
    for (const c of cases) {
      if (c.resolved === null) continue;
      const faces = engineFacesOf(c.resolved, engineFonts);
      try {
        engineLowered.set(c.key, lowerTree(c.resolved, options.faults, environmentOf(c.resolved).ua, images === null ? new Map() : images.naturals, { kind: 'engine', faceOf: (address) => faces.get(address) ?? { kind: 'refused', reason: `${address} has no resolved font` } }));
      } catch (e) {
        if (!(e instanceof LoweringError)) throw e;
        engineRefusals.set(c.key, `${e.nodeId} ${e.property}: ${e.message}`);
      }
    }
  }
  const status = {} as { [P in K]: 'checked' | 'blocked' };
  const outputs = {} as { [P in K]: ArtifactState };
  let web: ReturnType<typeof emitWebCss> | null = null;
  for (const t of targets) {
    const blocking = diagnostics.filter((d) => blocksTarget(d, t));
    const key = t as unknown as K;
    status[key] = blocking.length > 0 || cases.length === 0 ? 'blocked' : 'checked';
    if (status[key] === 'blocked') outputs[key] = { kind: 'blocked', diagnostics: blocking };
    else if (t === 'ios' || t === 'android') outputs[key] = nativeOutputState(t, digest, options.nativeLanes === null ? null : options.nativeLanes[t]);
    else {
      const webFonts = fonts === null || !fonts.used ? null : webFontsOf(fonts, options.faults);
      const whole = (b: Band | null): boolean => b === null || (b.width.some(holdsWholePx) && b.height.some(holdsWholePx));
      const webBands = options.faults.mediaFractionalBandDropped ? bandCases.filter((r, k) => k === 0 || whole(r.band)) : bandCases;
      const [base, ...extra] = webBands.map((r) => ({ condition: r.band === null ? 'all' : r.band.condition, cases: r.cases.map((c) => ({ key: c.key, root: c.resolved as ResolvedElement, interaction: webInteraction(c) })) }));
      const first = base as { condition: string; cases: { key: string; root: ResolvedElement; interaction?: WebInteraction | undefined }[] };
      web = emitWebCss(first.cases, digest, webFonts === null ? null : webFonts.context, extra, animation === null ? null : webAnimationsOf(animation, valueText), first.condition, !options.faults.webHoverUngated, options.faults.webkitBoxEmittedAsFlowRoot, images === null ? new Map() : images.webUrls);
      outputs[key] = { kind: 'ready', digest, files: web.files, assets: webFonts === null ? [] : webFonts.assets() };
    }
  }
  const byUri = (a: { ref: { uri: string } }, b: { ref: { uri: string } }): number => (a.ref.uri < b.ref.uri ? -1 : a.ref.uri > b.ref.uri ? 1 : 0);
  const report: CheckReport<K> = {
    ok: !diagnostics.some((d) => d.severity === 'error'),
    revision: input.snapshot.revision,
    digest,
    sources: [...input.snapshot.sources].sort(byUri).map((s) => ({ ref: { ...s.ref }, text: s.text, displayPath: s.displayPath })),
    dependencies,
    diagnostics,
    targets: status,
  };
  const nativeChecked = NATIVE_TARGETS.some((t) => status[t as unknown as K] === 'checked');
  const webClasses = web === null ? null : web.classOf;
  return {
    report,
    outputs,
    linked,
    record: {
      documentId: linked === null ? null : linked.documentId,
      direction: options.direction,
      platform: options.ua.platform,
      rootFont: options.rootFont,
      profiles: { web: profiles.web, ios: profiles.ios, android: profileFor(profiles, 'android') },
      linked,
      fonts: fonts === null ? NO_FONTS : fonts.keys,
      fontFallbacks,
      animation,
      bands: bands === null || bandCases.length !== bands.partition.bands.length ? null : {
        partition: bands.partition,
        table: bandTableOf(bands.partition),
        conditions: bands.partition.bands.map((b) => b.condition),
        initial: nativeBand,
        container: containerQueries,
        animations: bandAnimationAnalyses,
        cases: bandCases.map((r, k) => r.cases.map((c) => {
          const band = loweredByBand[k] as Map<string, LayoutBox>;
          return { key: c.key, resolved: c.resolved, nativeLowered: nativeChecked ? (band.get(c.key) ?? null) : null, partition: c.partition, interaction: c.interaction.map((i) => ({ value: i.value, resolved: i.native, forcedOnly: i.native !== i.resolved, nativeLowered: nativeChecked ? (band.get(interactionKey(c.key, i.value)) ?? null) : null })) };
        })),
      },
      laneOnlyNative,
      focusReachable: focusable,
      images: images === null ? new Map() : images.bytes,
      hostImages: options.hostImages === true,
      textPlants: { ahemSyntheticBoldFrom700: options.faults.ahemSyntheticBoldFrom700, ahemBoldUnstroked: options.faults.ahemBoldUnstroked, ahemObliqueUnsheared: options.faults.ahemObliqueUnsheared, textFillIgnored: options.faults.textFillIgnored, textStrokeAccepted: options.faults.textStrokeAccepted },
      groupBandClasses,
      cases: cases.map((c) => ({
        key: c.key,
        assignment: c.assignment,
        isInitial: c.isInitial,
        resolved: c.resolved,
        nativeLowered: nativeChecked ? (lowered.get(c.key) ?? null) : null,
        engineLowered: nativeChecked ? (lowered.get(c.key) ?? null) : (engineLowered.get(c.key) ?? null),
        engineRefusal: nativeChecked ? null : (engineRefusals.get(c.key) ?? (deferredOnly ? null : 'native is blocked by more than deferred font refusals')),
        webClassOf: webClasses === null ? null : (webClasses.get(c.key) ?? null),
        features: new Map(targets.map((t) => [t, [...new Set(c.used.map((u) => u.key))].sort()])),
        partition: c.partition,
        interaction: c.interaction.map((i) => ({ value: i.value, resolved: i.native, forcedOnly: i.native !== i.resolved, nativeLowered: nativeChecked ? (lowered.get(interactionKey(c.key, i.value)) ?? null) : null })),
      })),
    },
  };
}

/** @internal */
export function findResolved(root: ResolvedElement, address: string): { el: ResolvedElement; parent: ResolvedElement | null } | null {
  const walk = (el: ResolvedElement, parent: ResolvedElement | null): { el: ResolvedElement; parent: ResolvedElement | null } | null => {
    if (el.element.address === address) return { el, parent };
    for (const c of el.children) {
      if (c.kind === 'element') {
        const hit = walk(c, el);
        if (hit !== null) return hit;
      }
    }
    return null;
  };
  return walk(root, null);
}

/** The authored origin of an element or text address; an anonymous box takes its enclosing element's. */
function originOfAddress(root: ResolvedElement, address: string): Origin {
  const text = /^(.*):(?:text|space)\d+$/.exec(address);
  const hit = findResolved(root, text === null ? address.replace(/:anon\d+$/, '') : (text[1] as string));
  if (hit === null) return unlocated(`node ${address}`);
  if (text === null) return hit.el.element.node.origin;
  const t = hit.el.children.find((c): c is ResolvedText => c.kind === 'text' && c.node.address === address);
  return t === undefined ? hit.el.element.node.origin : t.node.node.origin;
}

// docs/api.md §6.1: author values point at their declaration; inherited values name the element they came from; defaults
// are built-in datasets, never invented spans.
function valueOrigin(root: ResolvedElement, address: string, p: Longhand, chromeVersion: string): Origin {
  const hit = findResolved(root, address);
  if (hit === null) return unlocated(`node ${address}`);
  const v = hit.el.props.get(p) as ResolvedValue;
  if (v.declaration !== null) return authored(v.declaration.span);
  if (v.origin === 'inherited' && hit.parent !== null) return { kind: 'inherited', element: hit.parent.element.address, from: valueOrigin(root, hit.parent.element.address, p, chromeVersion) };
  if (v.origin === 'user-agent') return { kind: 'builtin', dataset: `chrome-${chromeVersion} computed`, entry: `${hit.el.element.tag} ${p}` };
  if (v.origin === 'presentational-hint') {
    const attribute = hit.el.element.node.attributes.find((a) => a.name === (p === 'aspect-ratio' ? 'width' : p));
    return attribute === undefined ? hit.el.element.node.origin : attribute.origin;
  }
  if (v.origin === 'environment') return { kind: 'builtin', dataset: 'reference environment', entry: `${p} ${valueToString(v.value)}` };
  return { kind: 'builtin', dataset: `@webref/css ${webrefVersion} initial`, entry: p };
}

/** explain's support entry: the row's status, with its environment note when the row has one. */
function supportOfRow(profile: SupportProfile, feature: string, context: string): ExplainedCase['support'] {
  const row = profile.rows.find((r) => r.feature === feature && r.context === context);
  const status = statusOf(profile, feature, context);
  return row?.note === undefined ? { feature, context, status } : { feature, context, status, note: row.note };
}

function explainIn<K extends string>(a: Analysis<K>, q: ExplainQuery<K>, chromeVersion: string): ExplainResult<K> {
  const target = q.target as string;
  if (!(target in a.report.targets)) {
    return { kind: 'invalid-query', diagnostics: [diagnostic('DRAGON_CONFIG_INVALID', { origin: unlocated('explain query'), message: `target ${target} is not configured`, manual: 'Query a configured target.' })] };
  }
  const linked = a.linked;
  const docId = a.record.documentId;
  if (linked === null || docId === null) return { kind: 'not-found', reason: 'the input did not link' };
  const problems: Diagnostic[] = [];
  const partial = q.assignment === undefined ? [] : q.assignment;
  for (const entry of partial) {
    const v = linked.free.find((f) => f.instance === entry.state.instance && f.state === entry.state.state);
    if (v === undefined) problems.push(diagnostic('DRAGON_STATE_UNKNOWN', { origin: unlocated('explain query'), message: `${entry.state.instance}.${entry.state.state} is not a free state of document ${docId}` }));
    else if (!inDomain(v.domain, entry.value)) problems.push(diagnostic('DRAGON_STATE_VALUE_DOMAIN', { origin: unlocated('explain query'), message: `${JSON.stringify(entry.value)} is not in the domain of ${v.instance}.${v.state}` }));
  }
  if (problems.length > 0) return { kind: 'invalid-query', diagnostics: problems };
  if (a.report.targets[q.target] === 'blocked') return { kind: 'not-found', reason: `${target} is blocked` };
  const rel = q.at.instance === docId ? '' : q.at.instance.startsWith(`${docId}/`) ? q.at.instance.slice(docId.length + 1) : null;
  if (rel === null) return { kind: 'not-found', reason: `no instance ${q.at.instance}` };
  const address = rel === '' ? q.at.node : `${rel}/${q.at.node}`;
  const p = q.property as Longhand;
  const out: ExplainedCase[] = [];
  for (const c of a.record.cases) {
    if (!partial.every((e) => c.assignment.some((x) => x.state.instance === e.state.instance && x.state.state === e.state.state && x.value === e.value))) continue;
    if (c.resolved === null) continue;
    const hit = findResolved(c.resolved, address);
    const v = hit === null ? undefined : hit.el.props.get(p);
    if (hit === null || v === undefined) continue;
    const used = v.declaration === null || v.declared === null ? null : usedKeys(c.resolved, a.record.fonts).find((u) => u.address === address && u.property === p);
    const profile = profileFor(a.record.profiles, target as KnownTarget);
    out.push({
      node: q.at.node,
      instance: q.at.instance,
      target,
      assignment: c.assignment,
      property: q.property,
      value: valueToString(v.value),
      // A presentational hint is author-level in the cascade (css-cascade-5 §6.1); its origin names the attribute.
      cascade: v.origin === 'presentational-hint' ? 'author' : v.origin,
      origin: valueOrigin(c.resolved, address, p, chromeVersion),
      losing: v.losing.map((d) => ({
        origin: authored(d.span),
        reason: d === v.forcedOver ? `the user agent forces ${q.property} on this element whatever the cascade says` : 'lower specificity or earlier in the style order',
      })),
      support: used === null || used === undefined ? null : supportOfRow(profile, used.feature, used.context),
    });
  }
  if (out.length === 0) return { kind: 'not-found', reason: `no ${q.property} on ${address} in any matching case` };
  return { kind: 'found', target: q.target, cases: out };
}

/** A fold viewport is a finite, non-negative size in CSS px. */
function checkedViewport(v: Viewport): Viewport {
  if (![v.width, v.height].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)) throw new Error(`foldViewport must be a finite, non-negative width and height, got ${JSON.stringify(v)}`);
  return { width: v.width, height: v.height };
}

/** @internal */
export function createProjectWith<const T extends Targets>(config: ProjectConfig<T>, options: InternalOptions): Project<Configured<T>> {
  type K = Configured<T>;
  const platform = options.platform === undefined ? REFERENCE_PLATFORM : options.platform;
  const choice = uaDatasetFor(platform);
  if (choice.kind === 'refused') throw new ReferencePlatformUnavailable(platform, choice.reason);
  const resolved: Resolved = {
    faults: options.faults,
    profiles: options.profiles,
    direction: options.direction,
    rootFont: options.rootFont === undefined ? 'ua-default' : options.rootFont,
    ua: choice.dataset,
    supportProfiles: snapshotProfiles(options.supportProfiles === undefined ? COMMITTED_PROFILES : options.supportProfiles),
    foldViewport: options.foldViewport === undefined ? null : checkedViewport(options.foldViewport),
    nativeRealFaces: options.nativeRealFaces !== false,
    interactionLanes: options.interactionLanes === true,
    hostTopLayer: options.hostTopLayer === true,
    hostCanvas: options.hostCanvas === true,
    hostForms: options.hostForms === true,
    hostTextEditing: options.hostTextEditing === true,
    hostUnforced: options.hostUnforced === true,
    hostImages: options.hostImages === true,
    factorStates: options.factorStates ?? 'never',
    systemFonts: options.systemFonts === true,
    nativeLanes: options.nativeLanes === undefined ? null : options.nativeLanes,
    brotliDecompress: options.brotliDecompress ?? null,
    runtimeImageLayout: options.runtimeImageLayout ?? null,
  };
  const configDiagnostics = validateConfig(config);
  const snapshotConfig = JSON.parse(JSON.stringify(config)) as { projectId: string; targets: object; fonts?: unknown; images?: ImageAssetMap };
  return deepFreeze({
    compile(input: FrontEndResult): Compiled<K> {
      const a = analyze<K>(snapshotConfig, configDiagnostics, resolved, input);
      const compiled: Compiled<K> = {
        ...a.report,
        outputs: a.outputs,
        explain: (q: ExplainQuery<K>) => deepFreeze(explainIn<K>(a, q, resolved.ua.chromeVersion)),
      };
      records.set(compiled, a.record);
      return deepFreeze(compiled);
    },
    check(input: FrontEndResult): CheckReport<K> {
      return deepFreeze(analyze<K>(snapshotConfig, configDiagnostics, resolved, input).report);
    },
  });
}


/** @internal The origin of one resolved value, with the dataset of the result it came from. */
export function originOfValue(record: InternalRecord, root: ResolvedElement, address: string, p: Longhand): Origin {
  const choice = uaDatasetFor(record.platform);
  return valueOrigin(root, address, p, choice.kind === 'ok' ? choice.dataset.chromeVersion : 'unknown');
}

/** @internal */
export function caseByAssignment(record: InternalRecord, assignment: Assignment): InternalCase | undefined {
  const key = assignmentKey(assignment);
  return record.cases.find((c) => c.key === key);
}

/**
 * A group's band classes: per @media band, the band whose rows the group's table holds for it. Two bands share a class when each
 * element one of its cases resolves differently from the initial case, in each case of the group and in every interaction state, has
 * the same print in both. A class reads the initial band when it holds it, else its first band. One class: the table needs no band.
 */
function bandClasses(group: readonly number[], bandCases: readonly { readonly cases: readonly CaseResult[] }[], initialBand: number): number[] {
  const prints = new WeakMap<ReadonlyMap<Longhand, ResolvedValue>, string>();
  const printOf = (props: ReadonlyMap<Longhand, ResolvedValue>): string => {
    const known = prints.get(props);
    if (known !== undefined) return known;
    const made = [...props].map(([p, v]) => `${p}=${JSON.stringify(v.value)}@${v.origin}`).join('\u0000');
    prints.set(props, made);
    return made;
  };
  // An element's print holds its text children's content too: a group that changes only a text changes the text's parent, whose
  // styles the text's font and colour come from.
  const byAddress = (root: ResolvedElement | null, only: ReadonlySet<string> | null): Map<string, string> => {
    const out = new Map<string, string>();
    const walk = (el: ResolvedElement): void => {
      if (only === null || only.has(el.element.address)) out.set(el.element.address, `${printOf(el.props)}\u0001${el.children.map((c) => (c.kind === 'text' ? c.text : '\u0002')).join('\u0003')}`);
      for (const c of el.children) if (c.kind === 'element') walk(c);
    };
    if (root !== null) walk(root);
    return out;
  };
  const touched = new Set<string>();
  for (const b of bandCases) {
    const initial = byAddress((b.cases[group[0] as number] as CaseResult).resolved, null);
    for (const i of group.slice(1)) {
      const here = byAddress((b.cases[i] as CaseResult).resolved, null);
      for (const [address, print] of here) if (initial.get(address) !== print) touched.add(address);
      for (const address of initial.keys()) if (!here.has(address)) touched.add(address);
    }
    // An element whose styles across its interaction states differ from the initial case's is the group's too (native-styles.ts
    // interactionChanges).
    const statePrints = (c: CaseResult): Map<string, Set<string>> => {
      const out = new Map<string, Set<string>>();
      for (const st of c.interaction) for (const [address, print] of byAddress(st.resolved, null)) out.set(address, (out.get(address) ?? new Set()).add(print));
      return out;
    };
    const atInitial = statePrints(b.cases[group[0] as number] as CaseResult);
    for (const i of group.slice(1)) {
      const here = statePrints(b.cases[i] as CaseResult);
      for (const [address, prints] of here) {
        const was = atInitial.get(address);
        if (was === undefined || was.size !== prints.size || [...prints].some((x) => !was.has(x))) touched.add(address);
      }
      for (const address of atInitial.keys()) if (!here.has(address)) touched.add(address);
    }
  }
  const treesOf = (c: CaseResult): Map<string, string>[] => [byAddress(c.resolved, touched), ...c.interaction.map((i) => byAddress(i.resolved, touched))];
  const same = (x: Map<string, string>, y: Map<string, string>): boolean => x.size === y.size && [...x].every(([a, p]) => y.get(a) === p);
  const alike = (x: number, y: number): boolean => group.every((i) => {
    const a = treesOf((bandCases[x] as { cases: readonly CaseResult[] }).cases[i] as CaseResult);
    const b = treesOf((bandCases[y] as { cases: readonly CaseResult[] }).cases[i] as CaseResult);
    return a.length === b.length && a.every((t, k) => same(t, b[k] as Map<string, string>));
  });
  const reps: number[] = [initialBand];
  return bandCases.map((_, band) => {
    const rep = reps.find((r) => alike(r, band));
    if (rep !== undefined) return rep;
    reps.push(band);
    return band;
  });
}
