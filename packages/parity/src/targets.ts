// The native targets and their lanes (docs/research/native-strategy.md 3.6). Every case list is derived from the constants: the
// layout cases, SHARED_DPRS and EXTRA_DPRS, and the committed corpus manifests. Tolerances, sample rules, dump faults and the
// layout projection are imported, so no target can hold a weaker copy.
import { readdirSync, readFileSync } from 'node:fs';
import type { Compiled } from 'dragon';
import { engineLayoutProjection, NATIVE_DEVICE_DPRS, nativeLayoutProjection, NO_FAULTS } from 'dragon';
import { GATE_CHANNEL_DELTA, GATE_DEVICE_PX } from './compare.ts';
import { DPRS, EXTRA_DPRS, layoutCases, SHARED_DPRS } from './dpr.ts';
import { animSampleIds } from './anim-samples.ts';
import { forcedDeviceCaseIds } from './forced-device.ts';
import { DUMP_FAULTS } from './dump-faults.ts';
import { repoPath } from './paths.ts';
import type { Direction } from './pipeline.ts';
import { compileFixture } from './pipeline.ts';
import { SAMPLE_RULES } from './samples.ts';
import { directionSuffix, environmentsOf, FIXTURES } from './fixtures.ts';
import { RESIZE_SCRIPTS } from './fixture-groups/media-runtime.ts';
import { shapedCaseIds } from './text-latin-run.ts';
import { traceScriptIds } from './trace-lane.ts';
import { ENV_SCRIPTS, MEDIA_ENVIRONMENT_FIXTURES } from './fixture-groups/media-environment.ts';

export const LANES = ['layout-vectors-host', 'layout-vectors-device', 'device-frames', 'device-applied', 'device-lines', 'device-pixels',
  // SELD-R1b (notes/T047 §3.3 item 5): the case scripts' dumps, and the device hit test's answers.
  'device-states', 'device-hit',
  // ANIM-b1 3b (T065 R18): every frame sample's dump.
  'device-anim',
  // SELD-R2 (T064 R14): the interaction scripts' traces, through the entry points (and on Android through MotionEvents too).
  'device-traces',
  // MQ-R1 (notes/T067 R7 (c)): one real rotation per device.
  'device-env'] as const;
export type LaneId = (typeof LANES)[number];
export type NativeTarget = 'ios' | 'android';
export const NATIVE_TARGETS: readonly NativeTarget[] = ['ios', 'android'];

/** One DPR's case ids: the top-level vectors (DPR 1), a shared DPR, or an extra named in EXTRA_DPRS. */
export type CaseSet = { readonly dpr: number; readonly role: 'top-level' | 'shared' | 'extra'; readonly extra: string | null; readonly ids: readonly string[] };
/** A differential corpus suite beside the vectors, with its case count from the committed manifest. */
export type CorpusSuite = { readonly corpus: 'p1' | 'extended'; readonly suite: string; readonly cases: number };

export type LaneConfig = {
  readonly lane: LaneId;
  /** vectors: the platform-free engine vectors and corpora; device: the layout cases at the target's device DPRs. */
  readonly kind: 'vectors' | 'device';
  readonly where: 'host' | 'device';
  readonly sets: readonly CaseSet[];
  readonly corpora: readonly CorpusSuite[];
};

export type Tolerances = { readonly gateDevicePx: number; readonly channelDelta: number };

export type TargetConfig = {
  readonly target: NativeTarget;
  /** The device pixel ratios the target's devices run: the shared set, then its named extras. */
  readonly dprs: readonly number[];
  readonly lanes: readonly LaneConfig[];
  readonly tolerances: Tolerances;
  readonly sampleRules: readonly string[];
  readonly plantedFaults: readonly string[];
  readonly projection: typeof nativeLayoutProjection;
  /** The package script that runs the generated engine on the host. */
  readonly hostCli: 'native:swift' | 'native:kotlin';
};

type P1Manifest = { readonly unitsPerFunction: number; readonly unitsFunctions: readonly string[]; readonly mutatedVectors: number; readonly generatedTrees: number; readonly cases: Readonly<Record<string, number>>; readonly digest: string };
type ExtendedManifest = { readonly dprSets: readonly number[]; readonly unitsPerFunction: number; readonly unitsFunctions: readonly string[]; readonly calcUnitsPerFunction: number; readonly calcUnitsFunctions: readonly string[]; readonly engineCalc: number; readonly engineInline: number; readonly engineOverflow: number; readonly engineWrapStyle: number; readonly snapGenerated: number; readonly snapVectors: number; readonly cases: Readonly<Record<string, number>>; readonly digest: string };

const readJson = <T>(path: string): T => JSON.parse(readFileSync(repoPath(path), 'utf8')) as T;
export const p1Manifest = (): P1Manifest => readJson<P1Manifest>('packages/translate/corpus.json');
export const extendedManifest = (): ExtendedManifest => readJson<ExtendedManifest>('packages/translate/corpus-dpr.json');
/** The milestone-1 case ids the P1 vectors suite reads, in order (corpus-m1-cases.json). */
export const m1CaseIds = (): readonly string[] => readJson<{ readonly cases: readonly string[] }>('packages/translate/corpus-m1-cases.json').cases;

let topLevel: readonly string[] | null = null;
/** Every layout case id, in fixture order: the top-level vectors, and the ids of every DPR set. */
export function layoutCaseIds(): readonly string[] {
  if (topLevel === null) topLevel = layoutCases().flatMap((f) => f.cases.map((c) => c.id));
  return topLevel;
}

let vectorIds: readonly string[] | null = null;
/** The layout case ids whose vectors are plain (no shape transcript): every layout case but the shaped ones (text-latin-run.ts). */
export function vectorCaseIds(): readonly string[] {
  if (vectorIds === null) {
    const shaped = shapedCaseIds();
    vectorIds = layoutCaseIds().filter((id) => !shaped.has(id));
  }
  return vectorIds;
}

/**
 * The plain layout cases native refuses by design, so they have no engine lowering and no vector: unproven RTL contexts (inline/rtl
 * display, unicode-bidi in block/rtl). The vectors lanes count only lowered cases, and fail when this list and the analysis disagree.
 */
export const EXPECTED_UNLOWERED_VECTOR_CASES: readonly string[] = ['unicode-bidi-blocks-rtl', 'casc-all-rtl'];

/** Every unlowered plain case is on the list and every listed case is still unlowered, so the declared counts never shrink silently. */
export function unloweredProblems(unlowered: readonly string[], expected: readonly string[] = EXPECTED_UNLOWERED_VECTOR_CASES): string[] {
  const out: string[] = [];
  for (const id of unlowered) if (!expected.includes(id)) out.push(`${id} has no engine lowering and is not in EXPECTED_UNLOWERED_VECTOR_CASES`);
  for (const id of expected) if (!unlowered.includes(id)) out.push(`${id} is in EXPECTED_UNLOWERED_VECTOR_CASES but has an engine lowering`);
  return out;
}

/** The plain vector cases whose enforced compile has no engine lowering. */
export function unloweredVectorCaseIds(): readonly string[] {
  const lowered = new Set(loweredVectorCaseIds());
  return vectorCaseIds().filter((id) => !lowered.has(id));
}

let loweredIds: readonly string[] | null = null;
/**
 * The plain vector cases that have a vector: those whose enforced compile has an engine lowering. layout:vectors writes a vector
 * only from one, so a case native refuses by design (an unproven context) has none, and no vectors lane can run it.
 */
export function loweredVectorCaseIds(): readonly string[] {
  if (loweredIds === null) {
    const plain = new Set(vectorCaseIds());
    // Each fixture compiles here outside enforcedCompile's cache and only the ids stay: kept, a whole corpus of enforced compiles
    // pushed profile:rows (which compiles in derive mode) over the hosted runners' 2 GB heap.
    loweredIds = layoutCases().flatMap((f) => {
      const compiles = new Map<Direction, Compiled<'ios' | 'web'>>();
      const compiled = (d: Direction): Compiled<'ios' | 'web'> => {
        const hit = compiles.get(d);
        if (hit !== undefined) return hit;
        const made = compileFixture(f.spec, NO_FAULTS, 'enforce', d).compiled;
        compiles.set(d, made);
        return made;
      };
      return f.cases.filter((c) => plain.has(c.id) && engineLayoutProjection(compiled(c.environment.direction), c.environment, c.assignment).kind === 'ready').map((c) => c.id);
    });
  }
  return loweredIds;
}

/**
 * The layout case ids the device lanes run (device-frames, -applied, -lines and -pixels), in fixture order: every layout case. A
 * shaped case is drawn on the device in its bundled real faces through the shim since TXT1a-2 phase R (native-host.ts nativeCases
 * throws for a case native refuses); its vectors stay the text-latin suite's.
 */
export const deviceCaseIds = (): readonly string[] => layoutCaseIds();

let checkIds: readonly string[] | null = null;
/** The cases the device check lanes run: every device case, then the forced device cases (forced-device.ts, SELD-R2 PR 5). */
export function deviceCheckCaseIds(): readonly string[] {
  checkIds ??= [...deviceCaseIds(), ...forcedDeviceCaseIds()];
  return checkIds;
}

const extraName = (dpr: number): string | null => EXTRA_DPRS.find((e) => e.dpr === dpr)?.name ?? null;

function dprSet(dpr: number, ids: readonly string[]): CaseSet {
  const shared = SHARED_DPRS.includes(dpr);
  return { dpr, role: shared ? 'shared' : 'extra', extra: shared ? null : extraName(dpr), ids };
}

/** The target's device DPRs: SHARED_DPRS, then the EXTRA_DPRS named for its platform. */
export function deviceDprs(target: NativeTarget): readonly number[] {
  return [...SHARED_DPRS, ...EXTRA_DPRS.filter((e) => e.platform === target).map((e) => e.dpr)];
}

// The compiler's BG2-t phase check names a refused layer's device scale from its own copy of these (gradient-phase.ts).
for (const t of ['ios', 'android'] as const) if (deviceDprs(t).join() !== NATIVE_DEVICE_DPRS[t].join()) throw new Error(`dragon NATIVE_DEVICE_DPRS.${t} (${NATIVE_DEVICE_DPRS[t].join(', ')}) is not deviceDprs('${t}') (${deviceDprs(t).join(', ')})`);

/** The corpus suites beside the vectors, counted from the manifests' own parameters. */
export function corpusSuites(): readonly CorpusSuite[] {
  const p1 = p1Manifest();
  const x = extendedManifest();
  const hitRefused = readJson<{ readonly refused?: Readonly<Record<string, string>> }>('packages/layout/rt-vectors/hit/facts.json').refused ?? {};
  return [
    { corpus: 'p1', suite: 'units', cases: p1.unitsPerFunction * p1.unitsFunctions.length },
    { corpus: 'p1', suite: 'engine', cases: p1.mutatedVectors + p1.generatedTrees },
    { corpus: 'p1', suite: 'library', cases: p1.cases['library'] ?? 0 },
    // ANIM-a2 (notes/T047 section 3.2): one rt case per rt vector record (timing, easing, hold and interpolation); ANIM-b1 (T065)
    // adds the advance, keyframe, transition and animation records.
    { corpus: 'p1', suite: 'rt', cases: ['timing', 'easing', 'hold', 'interp', 'advance', 'keyframes', 'transitions', 'animations'].reduce((n, f) => n + readJson<{ readonly records: readonly unknown[] }>(`packages/layout/rt-vectors/${f}.json`).records.length, 0) },
    // SELD-R1b (notes/T047 RT-9): one hit suite per vector directory (top-level is DPR 1), one case per layout vector in it, but for
    // the cases the hit lane refuses by name (rt-vectors/hit/facts.json refused; PNT2 transforms until SELD-R2b T146).
    ...[1, ...DPRS].map((d): CorpusSuite => ({ corpus: 'p1', suite: `hit-dpr-${d}`, cases: readdirSync(repoPath(`packages/layout/vectors${d === 1 ? '' : `/dpr-${d}`}`)).filter((f) => f.endsWith('.json') && hitRefused[f.slice(0, -'.json'.length)] === undefined).length })),
    // ANIM-b1 3b (T065 R16): one animator case per frame case (packages/layout/rt-vectors/animator/cases.json).
    { corpus: 'p1', suite: 'animator', cases: readJson<{ readonly cases: readonly unknown[] }>('packages/layout/rt-vectors/animator/cases.json').cases.length },
    // SELD-R2 (T064 R12): the interaction runtime's scripts, built in code (packages/translate/src/corpus-interaction.ts).
    { corpus: 'p1', suite: 'interaction', cases: p1.cases['interaction'] ?? 0 },
    // MQ-R1 (T067 R4): one band case per media fixture band table (packages/layout/rt-vectors/band/cases.json).
    { corpus: 'p1', suite: 'band', cases: readJson<{ readonly cases: readonly unknown[] }>('packages/layout/rt-vectors/band/cases.json').cases.length },
    // MQ-R2 (T067 R9): one pointer case per input-device source set (packages/layout/rt-vectors/pointer/cases.json).
    { corpus: 'p1', suite: 'pointer', cases: readJson<{ readonly cases: readonly unknown[] }>('packages/layout/rt-vectors/pointer/cases.json').cases.length },
    // T154 slice 2b-1: one select case per selection document (packages/layout/rt-vectors/select/cases.json).
    { corpus: 'p1', suite: 'select', cases: readJson<{ readonly cases: readonly unknown[] }>('packages/layout/rt-vectors/select/cases.json').cases.length },
    // The harness's JSON reader (host scanJson, native on the phones): edge cases and broken library lines, built in code
    // (packages/translate/src/corpus.ts jsonCases).
    { corpus: 'p1', suite: 'json', cases: p1.cases['json'] ?? 0 },
    // A shaped case's vectors are the text-latin suite's (TXT1a-2), so engine-dpr counts the plain ones.
    { corpus: 'extended', suite: 'engine-dpr', cases: loweredVectorCaseIds().length * x.dprSets.length },
    { corpus: 'extended', suite: 'units-m2', cases: x.unitsPerFunction * x.unitsFunctions.length },
    { corpus: 'extended', suite: 'snap', cases: x.snapVectors + x.snapGenerated },
    // V1 value model (notes/T006): the values cases' snap vectors, the calc engine goldens, generated calc trees and calc units.
    { corpus: 'extended', suite: 'snap-values', cases: loweredVectorCaseIds().filter((id) => id.startsWith('values-')).length * x.dprSets.length },
    { corpus: 'extended', suite: 'calc-goldens', cases: readdirSync(repoPath('packages/layout/vectors/calc')).filter((f) => f.endsWith('.json')).length },
    { corpus: 'extended', suite: 'engine-calc', cases: x.engineCalc },
    { corpus: 'extended', suite: 'units-calc', cases: x.calcUnitsPerFunction * x.calcUnitsFunctions.length },
    // INL1a: generated inline formatting contexts (corpus-dpr.ts engineInlineCases).
    { corpus: 'extended', suite: 'engine-inline', cases: x.engineInline },
    // OVFL: generated scroll containers with scroll metrics (corpus-dpr.ts engineOverflowCases).
    { corpus: 'extended', suite: 'engine-overflow', cases: x.engineOverflow },
    // TXT1a-2: every shaped case's vector with its shape transcript, at DPR 1 and every DPR set (corpus-dpr.ts textLatinVectorCases).
    { corpus: 'extended', suite: 'text-latin', cases: shapedCaseIds().size * (1 + x.dprSets.length) },
    // TXT-TW: generated text-wrap-style trees (corpus-dpr.ts engineWrapStyleCases).
    { corpus: 'extended', suite: 'engine-wrap-style', cases: x.engineWrapStyle },
  ];
}

/**
 * MQ-R1 device-env (device-env.ts): the rotation's three phases of the fill-the-stage fixture, in the order one launch runs them.
 * MQ-R2 (T067 R9): then two more on both platforms, the OS's reduced-motion setting turned on and back off while the app holds
 * (Android's animator duration scale over adb; iOS's Reduce Motion, the simulator's com.apple.Accessibility default and its
 * change notification), and two with the OS's dark appearance (Android's night mode, cmd uimode night; iOS's simctl ui appearance).
 */
export function envCaseIds(_target: NativeTarget): readonly string[] {
  return ['portrait', 'landscape', 'back', 'motion', 'motion-back', 'scheme', 'scheme-back'].map((p) => `mqr-rotate~env~${p}`);
}

export function resizeScriptIds(): readonly string[] {
  // MQ-R2: then the media-environment scripts, whose fixtures run only as scripts.
  return [...RESIZE_SCRIPTS, ...ENV_SCRIPTS].flatMap((s) => {
    const spec = [...FIXTURES, ...MEDIA_ENVIRONMENT_FIXTURES].find((f) => f.id === s.fixture);
    if (spec === undefined) throw new Error(`resize script ${s.fixture}: no such fixture`);
    return environmentsOf(spec).flatMap((env) => Array.from({ length: s.steps.length + 1 }, (_, k) => `${s.fixture}${directionSuffix(env.direction)}~resize${k}`));
  });
}

let scripts: readonly string[] | null = null;
/**
 * Every case script id (state-cases.ts deriveScripts), from the layout cases alone: one per case of a tree fixture with free states,
 * "<fixture>~script<k>" with k the case's assignment index and "-rtl" for right-to-left.
 */
export function stateScriptIds(): readonly string[] {
  // MQ-R1: then every resize prefix script (resize-scripts.ts), after the state groups' scripts as the hosts list them.
  if (scripts === null) scripts = [...layoutCases().flatMap((f) => f.cases.filter((c) => f.spec.format === 'tree' && c.assignment.length > 0).map((c) => `${f.spec.id}~script${c.index}${c.environment.direction === 'rtl' ? '-rtl' : ''}`)), ...resizeScriptIds()];
  return scripts;
}

/**
 * The case ids device-hit runs, in layout order: every layout case but those the hit lane refuses by name (hit-capture.ts hitCases;
 * the committed rt-vectors/hit/facts.json lists the refused ones, which hit-report.test checks against hitRefusedCases).
 */
export function hitCaseIds(): readonly string[] {
  const refused = readJson<{ readonly refused?: Readonly<Record<string, string>> }>('packages/layout/rt-vectors/hit/facts.json').refused ?? {};
  // TXT1a-2: hit-capture.ts hitRefusal refuses a shaped case, so the facts list it as refused.
  return deviceCaseIds().filter((id) => refused[id] === undefined);
}

/** The declared lane: vectors lanes hold every top-level and DPR vector plus the corpora; device lanes the cases at the device DPRs. */
export function declaredLane(target: NativeTarget, lane: LaneId): LaneConfig {
  const where = lane === 'layout-vectors-host' ? 'host' : 'device';
  if (lane === 'layout-vectors-host' || lane === 'layout-vectors-device') {
    // A shaped case's vectors are the text-latin suite's (they carry a shape transcript), not a vectors set's.
    const vectors = loweredVectorCaseIds();
    return { lane, kind: 'vectors', where, sets: [{ dpr: 1, role: 'top-level', extra: null, ids: vectors }, ...DPRS.map((d) => dprSet(d, vectors))], corpora: corpusSuites() };
  }
  if (lane === 'device-env') return { lane, kind: 'device', where, sets: deviceDprs(target).map((d) => dprSet(d, envCaseIds(target))), corpora: [] };
  if (lane === 'device-states') return { lane, kind: 'device', where, sets: deviceDprs(target).map((d) => dprSet(d, stateScriptIds())), corpora: [] };
  if (lane === 'device-anim') return { lane, kind: 'device', where, sets: deviceDprs(target).map((d) => dprSet(d, animSampleIds(target))), corpora: [] };
  // TXT1a-2: device-hit runs no shaped case yet (hitCaseIds); the other device lanes run every case (deviceCaseIds).
  if (lane === 'device-hit') return { lane, kind: 'device', where, sets: deviceDprs(target).map((d) => dprSet(d, hitCaseIds())), corpora: [] };
  if (lane === 'device-traces') return { lane, kind: 'device', where, sets: deviceDprs(target).map((d) => dprSet(d, traceScriptIds())), corpora: [] };
  return { lane, kind: 'device', where, sets: deviceDprs(target).map((d) => dprSet(d, deviceCheckCaseIds())), corpora: [] };
}

function targetConfig(target: NativeTarget): TargetConfig {
  return {
    target,
    dprs: deviceDprs(target),
    lanes: LANES.map((l) => declaredLane(target, l)),
    tolerances: { gateDevicePx: GATE_DEVICE_PX, channelDelta: GATE_CHANNEL_DELTA },
    sampleRules: SAMPLE_RULES,
    plantedFaults: DUMP_FAULTS,
    projection: nativeLayoutProjection,
    hostCli: target === 'ios' ? 'native:swift' : 'native:kotlin',
  };
}

let targets: readonly TargetConfig[] | null = null;
/** The configured native targets (reads every layout fixture once, on first use). */
export function nativeTargets(): readonly TargetConfig[] {
  if (targets === null) targets = NATIVE_TARGETS.map(targetConfig);
  return targets;
}

/** The P1 and extended suite counts a vectors lane declares, keyed as the native CLIs print them. */
export function declaredSuites(lane: LaneConfig): { readonly corpus: 'p1' | 'extended'; readonly suite: string; readonly cases: number }[] {
  const m1 = new Set(m1CaseIds());
  const top = lane.sets.filter((s) => s.role === 'top-level').flatMap((s) => s.ids);
  const dpr = lane.sets.filter((s) => s.role !== 'top-level').reduce((n, s) => n + s.ids.length, 0);
  return [
    { corpus: 'p1', suite: 'vectors', cases: top.filter((id) => m1.has(id)).length },
    ...lane.corpora.filter((c) => c.corpus === 'p1'),
    { corpus: 'extended', suite: 'vectors-m2', cases: top.filter((id) => !m1.has(id)).length },
    { corpus: 'extended', suite: 'vectors-dpr', cases: dpr },
    ...lane.corpora.filter((c) => c.corpus === 'extended'),
  ];
}
