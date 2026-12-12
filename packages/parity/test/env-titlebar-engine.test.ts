// env(titlebar-area-*) host proof of the native mapping: the compiler's native lowering of each titlebar fixture, laid out by the
// shared engine with the fixture's titlebar area in the layout input (none for the fallback fixture), matches Chrome's committed
// capture of the same page, which for a defined area is Chrome rendering each env(titlebar-area-*) replaced by its px value
// (env-run.ts substituteTitlebarArea). Planted faults show the check sees a fallback taken in place of a defined value, a missing
// area and a wrong one.
import { describe, expect, it } from 'vitest';
import type { EngineFaults, LayoutInput, TitlebarArea } from '@dragon/layout';
import { absoluteRects, environmentDependencies, layoutWithFaults, measurerFor, NO_ENGINE_FAULTS, REFERENCE_PLATFORM, validateLayoutInput } from '@dragon/layout';
import { iosLayoutProjection, NO_FAULTS } from 'dragon';
import type { ParityCase } from '../src/cases.ts';
import { compareLayout } from '../src/compare.ts';
import { committedEnvAuthored, envCases, substituteTitlebarArea } from '../src/env-run.ts';
import type { EnvFixture } from '../src/fixture-groups/env.ts';
import { ENV_FIXTURES } from '../src/fixture-groups/env.ts';
import { compileFixture } from '../src/pipeline.ts';

function measurer() {
  const m = measurerFor(REFERENCE_PLATFORM);
  if (m.kind !== 'ok') throw new Error(`${m.code}: ${m.detail}`);
  return m.measurer;
}

const fixture = (id: string): EnvFixture => {
  const f = ENV_FIXTURES.find((x) => x.spec.id === id);
  if (f === undefined) throw new Error(`no env fixture ${id}`);
  return f;
};
const fallback = fixture('env-titlebar-area-fallback');
const defined = fixture('env-titlebar-area-defined');
const area = defined.titlebarArea as TitlebarArea;

/** The case's engine input with the titlebar area a host would set (null: none). */
function input(f: EnvFixture, c: ParityCase, titlebarArea: TitlebarArea | null): LayoutInput {
  const { compiled } = compileFixture(f.spec, NO_FAULTS, 'derive', c.environment.direction);
  const p = iosLayoutProjection(compiled, c.environment, c.assignment);
  if (p.kind !== 'ready') throw new Error(`${c.id}: ${p.reason}`);
  const v = validateLayoutInput(JSON.parse(JSON.stringify({ ...p.input, safeArea: f.safeArea, titlebarArea })));
  if (!v.ok) throw new Error(`${c.id}: ${v.errors.map((e) => `${e.path} ${e.code}`).join('; ')}`);
  return v.input;
}

/** The engine's layout of the input against the committed Chrome capture: the comparison's problems, none when it passes. */
async function problems(f: EnvFixture, c: ParityCase, laid: LayoutInput, engineFaults: EngineFaults = NO_ENGINE_FAULTS): Promise<string[]> {
  const r = layoutWithFaults(laid, measurer(), engineFaults);
  if (r.kind !== 'ok') return [`LayoutUnsupported ${r.unsupported.code}: ${r.unsupported.detail}`];
  const cmp = compareLayout(await committedEnvAuthored(f)(c), absoluteRects(r.boxes), laid, c.environment);
  return cmp.pass ? [] : [...cmp.problems];
}

describe('env(titlebar-area-*): the engine against Chrome', () => {
  it('the fixtures: one without an area, one with four different values none of which is a fallback', () => {
    expect(fallback.titlebarArea).toBeNull();
    expect(new Set(Object.values(area)).size).toBe(4);
    for (const v of Object.values(area)) expect(Number.isInteger(v) && v > 0, String(v)).toBe(true);
  });

  for (const f of [fallback, defined]) {
    it(`${f.spec.id}: the input carries the area Chrome rendered (${JSON.stringify(f.titlebarArea)}) and reads it`, async () => {
      const cases = envCases(f);
      expect(cases.length).toBe(2);
      for (const c of cases) {
        const laid = input(f, c, f.titlebarArea);
        // The host re-lays out when the area changes (full screen): the input says it reads it.
        expect(environmentDependencies(laid).titlebarArea, c.id).toBe(true);
        expect(environmentDependencies(laid).safeArea, c.id).toBe(false);
        expect(await problems(f, c, laid), c.id).toEqual([]);
      }
    });
  }

  it('planted engine fault titlebarAreaIgnored (the fallback always) fails the defined fixture', async () => {
    for (const c of envCases(defined)) expect((await problems(defined, c, input(defined, c, area), { ...NO_ENGINE_FAULTS, titlebarAreaIgnored: true })).length, c.id).toBeGreaterThan(0);
  });

  it('planted: a host that sets no area fails the defined fixture, and one that sets an area fails the fallback fixture', async () => {
    for (const c of envCases(defined)) expect((await problems(defined, c, input(defined, c, null))).length, c.id).toBeGreaterThan(0);
    for (const c of envCases(fallback)) expect((await problems(fallback, c, input(fallback, c, area))).length, c.id).toBeGreaterThan(0);
  });

  it('planted: an area with two values swapped fails the defined fixture, so each name reads its own value', async () => {
    const swaps: TitlebarArea[] = [
      { ...area, x: area.y, y: area.x },
      { ...area, width: area.height, height: area.width },
      { ...area, x: area.height, height: area.x },
    ];
    for (const s of swaps) for (const c of envCases(defined)) expect((await problems(defined, c, input(defined, c, s))).length, `${c.id} ${JSON.stringify(s)}`).toBeGreaterThan(0);
  });
});

describe('substituteTitlebarArea: the px values Chrome substitutes, from the parsed stylesheet', () => {
  it('replaces every titlebar-area call, in a custom property and inside math functions, and nothing else', () => {
    const out = substituteTitlebarArea(':root { --x: env(titlebar-area-x, 1px); } .a { width: calc(env(titlebar-area-width, 2px) / 4); height: env(titlebar-area-height,3px); top: env(safe-area-inset-top); margin: max(env(titlebar-area-y, 4px), 1px); }', { x: 78, y: 4, width: 1022, height: 38 });
    expect(out).toBe(':root{--x:78px}.a{width:calc(1022px/4);height:38px;top:env(safe-area-inset-top);margin:max(4px,1px)}');
  });
  it('leaves a case-different name, which Chrome does not define either', () => {
    expect(substituteTitlebarArea('.a { width: env(TITLEBAR-AREA-X, 1px); }', { x: 78, y: 4, width: 1022, height: 38 })).toBe('.a{width:env(TITLEBAR-AREA-X,1px)}');
  });
});
