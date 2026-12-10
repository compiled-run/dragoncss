// The native generation compile, apart from native-host.ts so that shapedCaseIds (text-latin-run.ts) can share it
// without pulling the native host's toolchain, shim and lane modules into the import closure of every step that lists cases.
import type { Assignment, CompilerFaults, Compiled, Environment } from 'dragon';
import { createProjectWith, interactionPartitionOf, NO_FAULTS } from 'dragon';
import { INTERACTION_FORCED } from './fixture-groups/interaction.ts';
import { fixtureInput } from './cases.ts';
import { fontMapOf, withFontMapAssets } from './fixture-groups/fonts.ts';
import { PROJECT_ID } from './fixture-reader.ts';
import { recentCompiles } from './recent-compiles.ts';
import type { FixtureSpec } from './fixtures.ts';
import { ENVIRONMENT } from './fixtures.ts';
import { REFERENCE_PLATFORM } from './platform.ts';
import { fixtureRuntimeLayout } from './runtime-samples.ts';

export const NATIVE_CONFIG = { ios: { minimum: '15.0' }, android: { minSdk: 31 } } as const;

/** The lane compile (item 9): ios and android together, derive mode, one per fixture and direction. */
/** nativeRealFaces: lower real bundled faces natively (TXT1a-2), on by default since phase R, as every compile does. */
/** faults: the compiler faults, so a lane can show a planted compiler fault fails it (CQ). */
export function nativeCompile(spec: FixtureSpec, direction: Environment['direction'], nativeRealFaces = true, faults: CompilerFaults = NO_FAULTS): Compiled<'ios' | 'android'> {
  if (spec.kind !== 'layout') throw new Error(`${spec.id} is not a layout fixture`);
  // MQ-a: every native case runs in the parity environment's viewport, so its @media band is the one holding it.
  // TXT1a-2: a real-font fixture compiles with its font map and the map's vendored faces as assets, as pipeline.ts compileFixture does.
  const fonts = fontMapOf(spec.id);
  const project = createProjectWith({ projectId: PROJECT_ID, targets: { ...NATIVE_CONFIG }, ...(fonts === undefined ? {} : { fonts }) }, { faults, profiles: 'derive', direction, platform: REFERENCE_PLATFORM, rootFont: spec.rootFont, foldViewport: ENVIRONMENT.viewport, nativeRealFaces, interactionLanes: true, runtimeImageLayout: fixtureRuntimeLayout(ENVIRONMENT.viewport) });
  return project.compile(fonts === undefined ? fixtureInput(spec) : withFontMapAssets(fixtureInput(spec), fonts));
}

/** The compiles nativeCompileShared keeps for the rest of a process that reads compiles once (readCompilesOnce). */
const compiles = new Map<string, Compiled<'ios' | 'android'>>();

const recent = recentCompiles<Compiled<'ios' | 'android'>>();

/**
 * nativeCompile of a fixture and direction, shared by the callers that ask for it in turn (nativeCases, engineCases,
 * forcedDeviceCases, and a device case's compile()): the last RECENT_COMPILES are kept, so a walk over the cases compiles each once.
 */
export function nativeCompileOnce(spec: FixtureSpec, direction: Environment['direction']): Compiled<'ios' | 'android'> {
  const key = `${spec.id}\0${direction}`;
  const kept = compiles.get(key);
  if (kept !== undefined) return kept;
  return recent(key, () => nativeCompile(spec, direction));
}

const interactive = new Map<string, boolean>();
let readOnce = false;

/**
 * For a process that reads most compiles once (profile:rows): nativeCompileShared then keeps for the whole process the compiles the
 * interaction and forced lanes read again, which nativeCompileOnce would otherwise recompile once each fell out of its recent ones.
 */
export function readCompilesOnce(): void {
  readOnce = true;
}

/** Whether readCompilesOnce was called in this process. */
export const compilesReadOnce = (): boolean => readOnce;

/**
 * nativeCompileOnce's compile; after readCompilesOnce, kept only for a fixture some case of which has an interaction state, or one
 * of INTERACTION_FORCED. assignments: the fixture's cases' in this direction.
 */
export function nativeCompileShared(spec: FixtureSpec, direction: Environment['direction'], assignments: readonly Assignment[]): Compiled<'ios' | 'android'> {
  if (!readOnce) return nativeCompileOnce(spec, direction);
  const key = `${spec.id}\0${direction}`;
  const known = compiles.get(key);
  if (known !== undefined) return known;
  const c = nativeCompile(spec, direction);
  const has = assignments.some((a) => (interactionPartitionOf(c, a)?.states.length ?? 0) > 0);
  interactive.set(key, has);
  if (has || INTERACTION_FORCED.has(spec.id)) compiles.set(key, c);
  return c;
}

/** Whether some case of the fixture in this direction has an interaction state, compiling it (nativeCompileShared) only if no call has. */
export function hasInteractionStates(spec: FixtureSpec, direction: Environment['direction'], assignments: readonly Assignment[]): boolean {
  const key = `${spec.id}\0${direction}`;
  const known = interactive.get(key);
  if (known !== undefined) return known;
  const c = compiles.get(key) ?? nativeCompileShared(spec, direction, assignments);
  return interactive.get(key) ?? assignments.some((a) => (interactionPartitionOf(c, a)?.states.length ?? 0) > 0);
}
