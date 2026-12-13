// ANIM-b1 native runtime (notes/T065-anim-b-spec.md R2, R3, R4, R7, R16): the animation tables as typed literals of the translated
// engine, held to the generated Swift and Kotlin constructors; the state machine's animator hunks (mount, setter event, clock
// step); and the display driver, which only a mount that asks for it runs, so the lanes' clock stays the script's.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AnimTables } from '@dragon/layout';
import { AnimEmitError, animSupport, animTablesLit, FAULT_ARITY, TABLE_FIELDS } from '../src/emit/runtime/anim.ts';
import { emitNativeSupport } from '../src/emit/native-support.ts';

const generated = fileURLToPath(new URL('../../layout/generated/', import.meta.url));
const kotlinSources = ['RtAnimator.kt', 'RtEasing.kt'].map((f) => readFileSync(join(generated, 'kotlin/src/main/kotlin/dev/dragon/layout', f), 'utf8')).join('\n');

// The Swift emitter prints a record's init parameters in the order of its lowered class's fields, struct or class alike.
type Decl = { readonly kind: string; readonly name: string; readonly fields?: readonly { readonly name: string }[] };
let decls: readonly Decl[] = [];
beforeAll(async () => {
  const { lowerAll } = (await import(pathToFileURL(fileURLToPath(new URL('../../translate/src/generate.ts', import.meta.url))).href)) as { lowerAll: () => { engine: { decls: readonly Decl[] } } };
  decls = lowerAll().engine.decls;
}, 120_000);

/** The parameter names of a translated Swift record's init, in order. */
function swiftParams(cls: string): string[] {
  const d = decls.find((x) => x.kind === 'class' && x.name === cls);
  expect(d, cls).toBeDefined();
  return (d?.fields ?? []).map((f) => f.name);
}

/** The constructor property names of a generated Kotlin class, in order. */
function kotlinParams(cls: string): string[] {
  const at = kotlinSources.indexOf(`class ${cls}(\n`);
  expect(at, cls).toBeGreaterThan(-1);
  const body = kotlinSources.slice(at, kotlinSources.indexOf('\n)', at));
  return [...body.matchAll(/^ {2}val ([A-Za-z0-9]+):/gm)].map((m) => m[1] as string);
}

const EASE = { kind: 'cubic-bezier', x1: 0.25, y1: 0.1, x2: 0.25, y2: 1, steps: 1, position: 'end' } as const;
const NONE = { kind: 'none', r: 0, g: 0, b: 0, alpha: 0, oklab: false, okL: 0, okA: 0, okB: 0, css: '', px: 0, percent: 0, calc: false, ops: [] } as const;
const RED = { kind: 'color', r: 255, g: 0, b: 0, alpha: 1, oklab: false, okL: 0, okA: 0, okB: 0, css: '', px: 0, percent: 0, calc: false, ops: [] } as const;
const TABLES: AnimTables = {
  assignments: 2,
  slots: [{ node: 'a', property: 'background-color', kind: 'color', range: 'all', values: [NONE, RED], listings: [{ present: true, mode: 'listed', delay: 0, duration: 0.3, easing: EASE }, { present: true, mode: 'listed', delay: -0.1, duration: 0.3, easing: EASE }] }],
  animations: [{ node: 'a', lists: [[], [{ name: 'spin "x"', hasKeyframes: true, paused: false, delay: 0, duration: 20, iterations: Infinity, direction: 'alternate', fill: 'both', easing: EASE }]] }],
  keyframes: [{ name: 'spin "x"', blocks: [{ offsets: [0, 0.5], hasEasing: false, easing: EASE, values: [{ property: 'width', value: { ...NONE, kind: 'length', px: 10, percent: 50, calc: true } }] }] }],
  rendered: [{ node: 'a', values: [true, false] }],
  bases: [{ node: 'a', property: 'width', kind: 'length', range: 'non-negative', values: [NONE, NONE] }],
  closure: [{ source: { node: 'a', property: 'color' }, writes: [{ node: 'b', property: 'color' }] }],
  origins: [],
};

describe('ANIM-b1: the animation tables as typed literals', () => {
  it('names every table class field in the order of the generated Swift and Kotlin constructors', () => {
    for (const [cls, fields] of Object.entries(TABLE_FIELDS)) {
      expect(swiftParams(cls), `${cls} (Swift)`).toEqual([...fields]);
      expect(kotlinParams(cls), `${cls} (Kotlin)`).toEqual([...fields]);
    }
    // The glue builds the fault records with every fault off, one false per field.
    for (const [cls, n] of Object.entries(FAULT_ARITY)) {
      expect(swiftParams(cls).length, cls).toBe(n);
      expect(kotlinParams(cls).length, cls).toBe(n);
    }
  });

  it('writes every value: strings escaped, an infinite iteration count as the platform infinity, one constant per table record', () => {
    const swift = animTablesLit('swift', TABLES, 'p');
    expect(swift.decls.map((d) => d.slice(0, d.indexOf(':')))).toEqual(['private let pSlot0', 'private let pAnimation0', 'private let pKeyframes0', 'private let pRendered0', 'private let pBase0', 'private let pClosure0']);
    const all = [...swift.decls, swift.expr].join('\n');
    expect(all).toContain('EntryCode(JsString("spin \\"x\\""), true, false, 0.0, 20.0, Double.infinity, JsString("alternate"), JsString("both"), EasingCode(JsString("cubic-bezier"), 0.25, 0.1, 0.25, 1.0, 1.0, JsString("end")))');
    expect(all).toContain('ListingCode(true, JsString("listed"), -0.1, 0.3, ');
    expect(all).toContain('ValueCode(JsString("length"), 0.0, 0.0, 0.0, 0.0, false, 0.0, 0.0, 0.0, JsString(""), 10.0, 50.0, true, JsArray<TransformOp>([]))');
    expect(all).toContain('ClosureTable(TrackRef(JsString("a"), JsString("color")), JsArray<TrackRef>([TrackRef(JsString("b"), JsString("color"))]))');
    expect(swift.expr).toBe('AnimTables(2.0, JsArray<SlotTable>([pSlot0]), JsArray<AnimationTable>([pAnimation0]), JsArray<KeyframesTable>([pKeyframes0]), JsArray<RenderedTable>([pRendered0]), JsArray<BaseTable>([pBase0]), JsArray<ClosureTable>([pClosure0]), JsArray<OriginTable>([]))');
    const kotlin = animTablesLit('kotlin', TABLES, 'p');
    const kall = [...kotlin.decls, kotlin.expr].join('\n');
    expect(kall).toContain('EntryCode("spin \\"x\\"", true, false, 0.0, 20.0, Double.POSITIVE_INFINITY, "alternate", "both", ');
    expect(kall).toContain('RenderedTable("a", jsArrayOf<Boolean>(true, false))');
    expect(kall).toContain('AnimationTable("a", jsArrayOf<JsArray<EntryCode>>(jsArrayOf<EntryCode>(), jsArrayOf<EntryCode>(EntryCode(');
  });

  it('refuses a record with a missing or unknown field, and a number that is not finite (other than an infinite count)', () => {
    expect(() => animTablesLit('swift', { ...TABLES, slots: [Object.fromEntries(Object.entries(TABLES.slots[0] as object).filter(([k]) => k !== 'range'))] } as unknown as AnimTables, 'p')).toThrow(/slots\[0\]: SlotTable lacks range/);
    expect(() => animTablesLit('kotlin', { ...TABLES, rendered: [{ node: 'a', values: [true, false], extra: 1 }] } as unknown as AnimTables, 'p')).toThrow(/rendered\[0\]: RenderedTable has unknown extra/);
    expect(() => animTablesLit('swift', { ...TABLES, slots: [{ ...TABLES.slots[0], values: [NONE, { ...RED, r: Number.NaN }] }] } as unknown as AnimTables, 'p')).toThrow(AnimEmitError);
    expect(() => animTablesLit('swift', { ...TABLES, keyframes: [{ name: 'k', blocks: [{ ...TABLES.keyframes[0]?.blocks[0], offsets: [-Infinity] }] }] } as unknown as AnimTables, 'p')).toThrow(/offsets\[0\]: -Infinity is not a table number/);
  });
});

describe('ANIM-b1: the state machine runs the animator', () => {
  const swift = emitNativeSupport('uikit').map((f) => f.text).join('\n');
  const kotlin = emitNativeSupport('android-views').map((f) => f.text).join('\n');

  it('ships the animation support on both backends, after the state runtime', () => {
    // The runtime modules registered after anim (SELD-R2's interaction runtime) follow it.
    const paths = (b: 'uikit' | 'android-views', first: string) => {
      const all = emitNativeSupport(b).map((f) => f.path);
      return all.slice(all.indexOf(first), all.indexOf(first) + 3);
    };
    expect(paths('uikit', 'Support/DragonClock.swift')).toEqual(['Support/DragonClock.swift', 'Support/DragonState.swift', 'Support/DragonAnim.swift']);
    expect(paths('android-views', 'kotlin/dev/dragon/views/DragonClock.kt')).toEqual(['kotlin/dev/dragon/views/DragonClock.kt', 'kotlin/dev/dragon/views/DragonState.kt', 'kotlin/dev/dragon/views/DragonAnim.kt']);
    expect(animSupport('uikit', () => '').text).toContain('public final class DragonAnimator');
    expect(animSupport('android-views', () => '').text).toContain('class DragonAnimator(');
  });

  it('raises one event per setter call, moves the animator by the script clock, starts it at mount and draws the frame', () => {
    for (const [lang, t] of [['swift', swift], ['kotlin', kotlin]] as const) {
      expect(t, lang).toContain('animator?.event(to)');
      expect(t, lang).toContain('machine.startAnimator(measurer)');
      // A case script's advance moves the animator, not the bare clock (MQ-R1: a script runs on the mount, so on its machine).
      expect(t, lang).toMatch(lang === 'swift' ? /case \.advance\(let ms\): m\.machine\.advance\(ms\)/ : /is DragonScriptStep\.Advance -> m\.machine\.advance\(s\.ms\)/);
      expect(t, lang).not.toMatch(/m\.clock\.advance/);
      expect(t, lang).toContain('animator?.patch(i)');
      // MQ-R1: every event reads the before-change style at the old inputs and the after-change style at the staged ones, so a size
      // change of the media root re-resolves the animator's length endpoints (rt-animator animatorRestyle).
      expect(t, lang).toContain('rtAnimator_animatorRestyle(state, tables, inputs, after, initial, ');
      expect(t, lang).not.toContain('rtAnimator_animatorEvent(');
      expect(t, lang).toMatch(lang === 'swift' ? /let after = staged \?\? inputs\n/ : /val after = staged \?: inputs\n/);
      expect(t, lang).toContain('dragonAnimatedSides(animator, n.id, ');
      expect(t, lang).toContain('animator?.color(n.id, "background-color")');
      // The frame colour goes through the paint writer (PNT1-radius rounded fill), never straight to the platform property.
      expect(t, lang).toMatch(lang === 'swift'
        ? /case \.background\(let c\): dragonBackground\(v, animator\?\.color\(n\.id, "background-color"\) \?\? c\)/
        : /is DragonStateWrite\.Background -> dragonBackground\(v, animator\?\.color\(n\.id, "background-color"\) \?: w\.c\)/);
      expect(t, lang).not.toMatch(/backgroundColor = dragonUIColor\(animator|setBackgroundColor\(.*animator/);
    }
  });

  it('runs the display driver only on a mount that asks for it, so the lanes never read the wall clock (plant laneUsesWallClock)', () => {
    expect(swift).toContain('display: Bool = false');
    expect(kotlin).toContain('display: Boolean = false');
    expect(swift.match(/DragonDisplayDriver\(tick:/g)?.length).toBe(1);
    expect(swift).toMatch(/if display \{\n {6}driver = DragonDisplayDriver\(tick:/);
    expect(kotlin).toMatch(/if \(display\) \{\n {6}driver = DragonDisplayDriver \{/);
    // R16: no platform animation API, and no timer but the display link and the choreographer.
    for (const t of [swift, kotlin]) expect(t).not.toMatch(/CABasicAnimation|CAKeyframeAnimation|UIView\.animate|UIViewPropertyAnimator|ValueAnimator|ObjectAnimator|ViewPropertyAnimator|Timer\.scheduled|postDelayed/);
  });
});
