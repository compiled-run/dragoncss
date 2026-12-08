// V1 of the engine value model (notes/T006-value-model-spec.md): the calc goldens (vectors/calc, one engine vector per (verify)
// point, each proven against Chrome by a values fixture in packages/parity/test/values.test.ts), the planted value-model faults,
// the float primitives, the length helpers and the environment pass.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { CalcExpr, EngineFaults, FontSpec, LayoutBox, LayoutInput, LayoutRect, LayoutStyle } from '../src/index.ts';
import { absoluteRects, ahemMeasurer, environmentDependencies, layout, layoutWithFaults, measurerFor, NO_ENGINE_FAULTS, validateLayoutInput, zoomInput } from '../src/index.ts';
import { hasPercent, resolveLength, resolveLengthOrNull, resolveMinLength } from '../src/box.ts';
import { evaluateCalc } from '../src/calc.ts';
import { ahemFont, box, control, text, neutralEnvironment } from './helpers.ts';
import { textReadsViewport } from '../src/environment.ts';
import type { LU } from '../src/units.ts';
import { calcToLu, doubleMaxStep, doubleMinStep, floatDiv, floatInvert, floatMul, fromCssPx, orderInteger, pixelsAndPercentAt, pixelsAndPercentPlainOrder, toFloat, viewportUnitBase } from '../src/units.ts';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'vectors', 'calc');
const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
type Golden = { platform: string; measurer: string; input: LayoutInput; output: LayoutRect[] };
const read = (name: string): Golden => JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8')) as Golden;

function measurer() {
  const m = measurerFor('darwin-arm64');
  if (m.kind !== 'ok') throw new Error(m.code);
  return m.measurer;
}

function run(input: LayoutInput, faults: EngineFaults = NO_ENGINE_FAULTS): LayoutRect[] {
  const r = layoutWithFaults(input, measurer(), faults);
  if (r.kind !== 'ok') throw new Error(r.unsupported.code);
  return [...r.boxes];
}

/** Each (verify) point of the plan (engine-value-model-plan.md §2.2-§2.4) and the golden that pins it. */
const VERIFY_POINTS: readonly { readonly point: string; readonly goldens: readonly string[] }[] = [
  { point: 'float summation order of PixelsAndPercent (§2.2)', goldens: ['sum-order-float-dpr-1', 'sum-order-float-dpr-2.625'] },
  { point: 'constant calc through ComputeLength in double, then a float Length::Fixed (§2.2)', goldens: ['constant-double-dpr-1', 'constant-double-dpr-2.625', 'constant-point-one-px-point-two-em-dpr-2.625'] },
  { point: 'division is a times the float of 1 / b (§2.3)', goldens: ['divide-inverse-dpr-1'] },
  { point: 'PixelsAndPercent order against the plain-percent order (§2.3)', goldens: ['percent-order-dpr-1'] },
  { point: 'R6, the viewport device ceil, and the vmin/vmax flip (§2.2)', goldens: ['viewport-r6-400x300-dpr-2.625', 'viewport-r6-393x851-dpr-2.625', 'viewport-320x568-dpr-2', 'viewport-vmin-vmax-flip-844x390-dpr-3'] },
  { point: 'em inside calc is value * float(specified * z) (finding 2)', goldens: ['em-leaf-fractional-dpr-3'] },
  { point: 'clamp with MIN > MAX: MIN wins (§2.3)', goldens: ['clamp-min-wins-dpr-1'] },
  { point: 'a non-negative range clamps the result to 0 after evaluating, at compute time and at layout (§1.2)', goldens: ['nonneg-clamp-dpr-1'] },
  { point: 'NaN and infinity: clamped pixels and percent, NaN is 0 (§2.3)', goldens: ['nan-infinity-dpr-1'] },
  { point: 'a min length with a percentage against an indefinite basis resolves against 0 (§2.4, measured)', goldens: ['min-height-indefinite-basis-zero-dpr-1'] },
  { point: 'intrinsic contributions evaluate calc padding and margins against 0 (§2.4)', goldens: ['intrinsic-basis-zero-dpr-1'] },
];

describe('calc goldens (vectors/calc)', () => {
  it('every (verify) point has goldens, and every golden pins a point', () => {
    const named = VERIFY_POINTS.flatMap((p) => p.goldens).sort();
    expect(files.map((f) => f.replace(/\.json$/, ''))).toEqual(named);
  });
  for (const f of files) {
    it(`${f}: names its platform and measurer, passes the validator, and the engine reproduces its output exactly`, () => {
      const g = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Golden;
      expect(Object.keys(g)).toEqual(['platform', 'measurer', 'input', 'output']);
      expect([g.platform, g.measurer]).toEqual(['darwin-arm64', 'ahem/darwin-arm64']);
      const v = validateLayoutInput(g.input);
      if (!v.ok) throw new Error(JSON.stringify(v.errors));
      expect(run(v.input)).toEqual(g.output);
    });
  }
});

describe('planted value-model faults change their goldens', () => {
  const cases: readonly [keyof EngineFaults, string][] = [
    ['calcPercentPlainOrder', 'percent-order-dpr-1'],
    ['calcDoubleEval', 'percent-order-dpr-1'],
    ['calcNoNonNegClamp', 'nonneg-clamp-dpr-1'],
    ['calcPercentIndefiniteAsLength', 'min-height-indefinite-basis-zero-dpr-1'],
    ['clampMaxWins', 'clamp-min-wins-dpr-1'],
    ['divideDirect', 'divide-inverse-dpr-1'],
    ['calcLeafUnzoomed', 'em-leaf-fractional-dpr-3'],
    ['viewportUnitsUnceiled', 'viewport-r6-400x300-dpr-2.625'],
  ];
  for (const [fault, golden] of cases) {
    it(`${fault} changes ${golden}`, () => {
      const g = read(golden);
      expect(run(g.input, { ...NO_ENGINE_FAULTS, [fault]: true })).not.toEqual(g.output);
    });
  }
});

describe('float primitives (units.ts)', () => {
  it('PixelsAndPercent evaluates percent / 100 * basis in float, not the plain-percent order', () => {
    const basis = toFloat(fromCssPx(125));
    expect(calcToLu(pixelsAndPercentAt(Math.fround(7.5), Math.fround(41.1), basis), true)).toBe(3767);
    expect(calcToLu(pixelsAndPercentPlainOrder(Math.fround(7.5), Math.fround(41.1), basis), true)).toBe(3768);
  });
  it('a times the float inverse differs from a / b, and 1 / 0 is infinite', () => {
    const m = pixelsAndPercentAt(0, Math.fround(41.1), toFloat(fromCssPx(125)));
    expect(calcToLu(floatMul(m, Math.fround(1 / 3)), true)).toBe(1096);
    expect(calcToLu(floatDiv(m, 3), true)).toBe(1095);
    expect(floatInvert(0)).toBe(Infinity);
  });
  it('R6: viewport units read float(ceil(w * z) / z)', () => {
    expect(viewportUnitBase(300, 2.625)).toBe(Math.fround(788 / 2.625));
    expect(viewportUnitBase(300, 2.625)).not.toBe(300);
    expect(viewportUnitBase(400, 2)).toBe(400);
  });
  it('the double min and max steps keep Blink signed zeros and std::min order', () => {
    expect(Object.is(doubleMinStep(0, -0), -0)).toBe(true);
    expect(Object.is(doubleMaxStep(-0, 0), 0)).toBe(true);
    expect(doubleMinStep(Number.NaN, 1)).toBeNaN();
    expect(calcToLu(Number.NaN, false)).toBe(0);
    expect(calcToLu(-1, true)).toBe(0);
    expect(calcToLu(-1, false)).toBe(-64);
  });
});

describe('length helpers (box.ts) and the environment pass (environment.ts)', () => {
  const pp = (pixels: number, percent: number, explicitPercent: boolean) => ({ kind: 'calc', expr: { kind: 'pixels-and-percent', pixels, percent, explicitPixels: true, explicitPercent }, range: 'non-negative' } as const);
  it('hasPercent is true for a percentage and for a calculation with an explicit percentage, 0% included', () => {
    expect(hasPercent({ kind: 'px', value: 1 })).toBe(false);
    expect(hasPercent({ kind: 'percent', value: 0 })).toBe(true);
    expect(hasPercent(pp(10, 0, true))).toBe(true);
    expect(hasPercent(pp(10, 0, false))).toBe(false);
  });
  it('resolveLengthOrNull: a percentage against an indefinite basis has no value; resolveMinLength resolves it against 0', () => {
    expect(resolveLengthOrNull(pp(10, 5, true), null, NO_ENGINE_FAULTS)).toBeNull();
    expect(resolveLengthOrNull({ kind: 'px', value: 10 }, null, NO_ENGINE_FAULTS)).toBe(640);
    expect(resolveLengthOrNull(pp(10, 5, true), null, { ...NO_ENGINE_FAULTS, calcPercentIndefiniteAsLength: true })).toBe(640);
    expect(resolveMinLength(pp(30, 10, true), null, NO_ENGINE_FAULTS)).toBe(1920);
    expect(resolveMinLength({ kind: 'percent', value: 10 }, null, NO_ENGINE_FAULTS)).toBe(0);
    expect(resolveLength(pp(10, 50, true), 12800 as LU, NO_ENGINE_FAULTS)).toBe(640 + 6400);
  });
  it('evaluateCalc: clamp lets MIN win, and planted clampMaxWins lets MAX win', () => {
    const e = { kind: 'clamp', min: { kind: 'pixels-and-percent', pixels: 200, percent: 0, explicitPixels: true, explicitPercent: false }, value: { kind: 'pixels-and-percent', pixels: 0, percent: 50, explicitPixels: false, explicitPercent: true }, max: { kind: 'number', value: 100 } } as const;
    expect(evaluateCalc(e, 400, NO_ENGINE_FAULTS)).toBe(200);
    expect(evaluateCalc(e, 400, { ...NO_ENGINE_FAULTS, clampMaxWins: true })).toBe(100);
  });
  it('the pass returns an input without calculations itself at DPR 1, and resolves one with calculations', () => {
    const g = read('clamp-min-wins-dpr-1');
    const plain = JSON.parse(readFileSync(join(dir, '..', 'block-border-box.json'), 'utf8')) as Golden;
    expect(zoomInput(plain.input, NO_ENGINE_FAULTS)).toBe(plain.input);
    const resolved = zoomInput(g.input, NO_ENGINE_FAULTS);
    expect(resolved).not.toBe(g.input);
    expect(JSON.stringify(resolved)).not.toContain('"kind":"clamp","min":{"kind":"px"');
    expect(layout(g.input, measurer())).toEqual({ kind: 'ok', boxes: g.output, dependencies: environmentDependencies(g.input), widthDependence: null });
  });
});

describe('the validator takes calculation trees (validate.ts calc rule)', () => {
  const base = read('clamp-min-wins-dpr-1').input;
  const withWidth = (width: unknown): unknown => {
    const copy = JSON.parse(JSON.stringify(base)) as { root: { children: { children: { style: Record<string, unknown> }[] }[] } };
    (copy.root.children[0] as { children: { style: Record<string, unknown> }[] }).children[0]!.style['width'] = width;
    return copy;
  };
  it('accepts every node kind and rejects an unknown kind, an empty operand list, a missing key and a non-finite number', () => {
    const ok = { kind: 'calc', range: 'all', expr: { kind: 'sum', terms: [{ kind: 'px', value: 1 }, { kind: 'percent', value: 2 }, { kind: 'viewport', value: 1, axis: 'min', size: 'large' }, { kind: 'em', value: 1, fontSize: { kind: 'px', value: 10 } }, { kind: 'product', terms: [{ kind: 'px', value: 2 }, { kind: 'invert', term: { kind: 'number', value: 3 } }] }, { kind: 'clamp', min: { kind: 'px', value: 0 }, value: { kind: 'min', terms: [{ kind: 'px', value: 1 }] }, max: { kind: 'max', terms: [{ kind: 'px', value: 2 }] } }, { kind: 'pixels-and-percent', pixels: 1, percent: 2, explicitPixels: true, explicitPercent: false }] } };
    expect(validateLayoutInput(withWidth(ok)).ok).toBe(true);
    for (const bad of [
      { kind: 'calc', range: 'all', expr: { kind: 'pow', terms: [] } },
      { kind: 'calc', range: 'all', expr: { kind: 'min', terms: [] } },
      { kind: 'calc', range: 'all', expr: { kind: 'em', value: 1 } },
      { kind: 'calc', range: 'some', expr: { kind: 'px', value: 1 } },
      { kind: 'calc', range: 'all', expr: { kind: 'viewport', value: 1, axis: 'inline' } },
      { kind: 'calc', range: 'all', expr: { kind: 'pixels-and-percent', pixels: 1, percent: 2, explicitPixels: 1, explicitPercent: false } },
    ]) expect(validateLayoutInput(withWidth(bad)).ok, JSON.stringify(bad)).toBe(false);
  });
  it('type-checks the tree (css-values-4 §10.9): no number beside a length, one non-number factor, only numbers inverted, px em font sizes, no number result', () => {
    const px = (value: number) => ({ kind: 'px', value });
    const n = (value: number) => ({ kind: 'number', value });
    const pct = (value: number) => ({ kind: 'percent', value });
    const calc = (expr: unknown) => ({ kind: 'calc', range: 'all', expr });
    for (const ok of [
      calc({ kind: 'product', terms: [n(2), { kind: 'sum', terms: [px(1), pct(5)] }, { kind: 'invert', term: { kind: 'sum', terms: [n(1), n(2)] } }] }),
      calc({ kind: 'clamp', min: px(1), value: pct(50), max: { kind: 'em', value: 2, fontSize: px(10) } }),
      calc({ kind: 'max', terms: [pct(10), pct(20)] }),
    ]) expect(validateLayoutInput(withWidth(ok)).ok, JSON.stringify(ok)).toBe(true);
    for (const bad of [
      calc({ kind: 'sum', terms: [px(1), n(2)] }),
      calc({ kind: 'min', terms: [pct(1), n(2)] }),
      calc({ kind: 'clamp', min: n(0), value: px(1), max: px(2) }),
      calc({ kind: 'product', terms: [px(1), pct(2)] }),
      calc({ kind: 'product', terms: [px(1), { kind: 'invert', term: px(2) }] }),
      calc({ kind: 'em', value: 1, fontSize: pct(50) }),
      calc({ kind: 'sum', terms: [px(1), { kind: 'em', value: 1, fontSize: n(10) }] }),
      calc(n(3)),
      calc({ kind: 'product', terms: [n(2), n(3)] }),
    ]) {
      const r = validateLayoutInput(withWidth(bad));
      expect(r.ok, JSON.stringify(bad)).toBe(false);
      if (!r.ok) expect(r.errors.map((e) => e.code), JSON.stringify(bad)).toEqual(['bad-value']);
    }
  });
});

describe('intrinsic contributions of calculations with a percentage (css-sizing-3 §5.2.1; Blink ResolveInlineLengthInternal)', () => {
  // Expected sizes are Chrome 145.0.7632.6's for the same styles: a child of 'XXXX' in 10px Ahem (40px of content) under a
  // shrink-to-fit abspos parent, a flex item with an auto basis, a column flex item at flex-start and a nested flex container.
  const px = (value: number) => ({ kind: 'px', value }) as const;
  const pc = (value: number) => ({ kind: 'percent', value }) as const;
  const calc = (expr: CalcExpr) => ({ kind: 'calc', expr, range: 'non-negative' }) as const;
  const CASES: readonly (readonly [string, Partial<LayoutStyle>, number])[] = [
    ['min-width: calc(60px - 10%) resolves against 0', { minWidth: calc({ kind: 'sum', terms: [px(60), pc(-10)] }) }, 60],
    ['min-width: calc(60px + 5%) resolves against 0', { minWidth: calc({ kind: 'sum', terms: [px(60), pc(5)] }) }, 60],
    ['min-width: min(60px, 50%) resolves against 0', { minWidth: calc({ kind: 'min', terms: [px(60), pc(50)] }) }, 40],
    ['min-width: clamp(55px, 10%, 70px) resolves against 0', { minWidth: calc({ kind: 'clamp', min: px(55), value: pc(10), max: px(70) }) }, 55],
    ['min-width: 60% resolves against 0', { minWidth: pc(60) }, 40],
    ['width: calc(50px - 10%) is auto', { width: calc({ kind: 'sum', terms: [px(50), pc(-10)] }) }, 40],
    ['width: min(30px, 50%) is auto', { width: calc({ kind: 'min', terms: [px(30), pc(50)] }) }, 40],
    ['max-width: calc(10px + 5%) is none', { maxWidth: calc({ kind: 'sum', terms: [px(10), pc(5)] }) }, 40],
    ['max-width: calc(100% - 20px) is none', { maxWidth: calc({ kind: 'sum', terms: [pc(100), px(-20)] }) }, 40],
  ];
  const child = (s: Partial<LayoutStyle>) => box('c', { height: px(10), ...s }, [text('t', 'XXXX')]);
  const PARENTS: readonly (readonly [string, (c: LayoutBox) => LayoutBox])[] = [
    ['abspos shrink-to-fit', (c) => box('w', { position: 'relative', height: px(20) }, [box('p', { position: 'absolute', top: px(0), left: px(0) }, [c])])],
    ['flex item with an auto basis', (c) => box('w', { display: 'flex', width: px(400) }, [box('p', { flexShrink: 0 }, [c])])],
    ['column flex item at flex-start', (c) => box('w', { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', width: px(400) }, [box('p', {}, [c])])],
    ['nested flex container', (c) => box('w', { display: 'flex', width: px(400) }, [box('p', { display: 'flex', flexShrink: 0 }, [c])])],
  ];
  for (const [parent, wrap] of PARENTS) {
    it(`${parent}: each contributes as Chrome 145 does`, () => {
      for (const [name, s, want] of CASES) {
        const root = box('html', {}, [box('body', { marginTop: px(0), marginLeft: px(0) }, [wrap(child(s))])]);
        const r = layoutWithFaults({ viewport: { width: 800, height: 600 }, devicePixelRatio: 1, ...neutralEnvironment({ width: 800, height: 600 }), root }, ahemMeasurer, NO_ENGINE_FAULTS);
        if (r.kind !== 'ok') throw new Error(JSON.stringify(r.unsupported));
        expect(absoluteRects(r.boxes).get('p')?.width, `${parent}, ${name}`).toBe(want * 64);
      }
    });
  }
  it('a calculation with no percentage is definite: the environment pass makes it px before any contribution is taken', () => {
    const r = layoutWithFaults({ viewport: { width: 800, height: 600 }, devicePixelRatio: 1, ...neutralEnvironment({ width: 800, height: 600 }), root: box('html', {}, [box('w', { position: 'relative' }, [box('p', { position: 'absolute' }, [child({ width: calc({ kind: 'sum', terms: [px(20), px(5)] }) })])])]) }, ahemMeasurer, NO_ENGINE_FAULTS);
    if (r.kind !== 'ok') throw new Error(JSON.stringify(r.unsupported));
    expect(absoluteRects(r.boxes).get('p')?.width).toBe(25 * 64);
  });
});

// T130: Blink CSSMathFunctionValue::ComputeInteger (css_math_function_value.cc 89-97) over RoundHalfTowardsPositiveInfinity
// (math_extras.h 133-139): floor(v + 0.5) in double, then ClampToWithNaNTo0<int>. Each row was read from Chrome 145's getComputedStyle.
describe('order from a math function: rounded half toward +infinity, then clamped to int', () => {
  const ROWS: readonly (readonly [number, number])[] = [
    [1.5, 2], [-1.5, -1], [0.5, 1], [-0.5, 0], [2.5, 3], [-2.5, -2], [1.49, 1], [-1.51, -2], [0.49999999999999994, 1],
    [-0.49999999999999994, 0], [3e9, 2147483647], [-3e9, -2147483648], [1e20, 2147483647], [-1e20, -2147483648], [1e300, 2147483647],
    [2147483647.5, 2147483647], [2147483646.5, 2147483647], [-2147483648.5, -2147483648], [-2147483647.5, -2147483647], [7, 7], [-0, 0],
  ];
  it('orderInteger matches Chrome on every row; the planted faults differ on a tie and beyond the int range', () => {
    for (const [v, want] of ROWS) expect(orderInteger(v, false, false), String(v)).toBe(want);
    expect([-1.5, 0.5, 2.5, 2147483646.5].map((v) => orderInteger(v, true, false))).toEqual([-2, 0, 2, 2147483646]);
    expect([3e9, -3e9, 2147483647.5].map((v) => orderInteger(v, false, true))).toEqual([3e9, -3e9, 2147483648]);
  });
  const flex = (orders: readonly number[], dpr: number): LayoutInput => ({
    viewport: { width: 400, height: 300 },
    devicePixelRatio: dpr,
    ...neutralEnvironment({ width: 400, height: 300 }),
    root: box('html', {}, [box('f', { display: 'flex', width: { kind: 'px', value: 300 }, height: { kind: 'px', value: 8 } }, orders.map((o, i) => box(`i${i}`, { width: { kind: 'px', value: 10 * (i + 1) }, order: o })))]),
  });
  it('the validator takes a non-integer order, and the environment pass resolves it at DPR 1 and 2 (an integer input is returned as is)', () => {
    for (const dpr of [1, 2]) {
      const input = flex([2, 1.5, 2, 3e9, 2147483647], dpr);
      const v = validateLayoutInput(input);
      if (!v.ok) throw new Error(JSON.stringify(v.errors));
      const kids = (zoomInput(v.input, NO_ENGINE_FAULTS).root.children[0] as LayoutBox).children as LayoutBox[];
      expect(kids.map((k) => k.style.order), `@${dpr}`).toEqual([2, 2, 2, 2147483647, 2147483647]);
    }
    const whole = flex([2, -1, 2147483647], 1);
    expect(zoomInput(whole, NO_ENGINE_FAULTS)).toBe(whole);
    expect(validateLayoutInput({ ...flex([1], 1), root: { ...flex([1], 1).root, style: { ...flex([1], 1).root.style, order: Number.NaN } } }).ok).toBe(false);
  });
  it('items with a tied rounded order keep document order; each planted fault moves them', () => {
    const lefts = (orders: readonly number[], faults: EngineFaults): number[] => {
      const r = layoutWithFaults(flex(orders, 1), ahemMeasurer, faults);
      if (r.kind !== 'ok') throw new Error(JSON.stringify(r.unsupported));
      const a = absoluteRects(r.boxes);
      return orders.map((_, i) => (a.get(`i${i}`)?.x ?? -1) / 64);
    };
    expect(lefts([2, 1.5, 2], NO_ENGINE_FAULTS)).toEqual([0, 10, 30]);
    expect(lefts([-1, -1.5, -1], NO_ENGINE_FAULTS)).toEqual([0, 10, 30]);
    expect(lefts([-1, -1.5, -1], { ...NO_ENGINE_FAULTS, orderHalfEven: true })).toEqual([20, 0, 30]);
    expect(lefts([2147483647, 3e9, 2147483647], NO_ENGINE_FAULTS)).toEqual([0, 10, 30]);
    expect(lefts([2147483647, 3e9, 2147483647], { ...NO_ENGINE_FAULTS, orderUnclamped: true })).toEqual([0, 40, 10]);
  });
});

// A replaced flex item (REPL-a) carries order too: at DPR 1 the environment pass must still round a non-integer one.
describe('order of a replaced flex item from a math function', () => {
  it('is rounded at DPR 1, so a 1.5 ties with 2 and keeps document order', async () => {
    const { divStyle } = await import('./helpers.ts');
    const px = (value: number) => ({ kind: 'px', value }) as const;
    const img = { kind: 'replaced', id: 'r', style: { ...divStyle, width: px(10), height: px(8), order: 1.5 }, natural: { kind: 'image', width: 10, height: 8 }, defaultWidth: 300, defaultHeight: 150, objectFit: 'fill', objectPositionX: px(0), objectPositionY: px(0) } as const;
    const flex = { ...box('f', { display: 'flex', width: px(300), height: px(8) }), children: [box('a', { width: px(20), order: 2 }), img] } as unknown as LayoutBox;
    const input: LayoutInput = { viewport: { width: 400, height: 300 }, devicePixelRatio: 1, ...neutralEnvironment({ width: 400, height: 300 }), root: box('html', {}, [flex]) };
    const r = layout(input, ahemMeasurer);
    if (r.kind !== 'ok') throw new Error(JSON.stringify(r.unsupported));
    const a = absoluteRects(r.boxes);
    expect([(a.get('a') as LayoutRect).x / 64, (a.get('r') as LayoutRect).x / 64]).toEqual([0, 20]);
  });
});

describe('a length measured in a font whose size reads the viewport makes the layout depend on the root width (textReadsViewport)', () => {
  const vwFont = { ...ahemFont(16), specifiedSize: { kind: 'viewport', value: 4, axis: 'width', size: 'large' } } as const;
  const input = (width: CalcExpr): LayoutInput => ({ ...read('clamp-min-wins-dpr-1').input, root: box('root', {}, [box('gap', { width: { kind: 'calc', expr: width, range: 'non-negative' } })]) });
  it('an ex length over a vw font on an empty box reads it; over a px font it does not', () => {
    expect(textReadsViewport(input({ kind: 'font-metric', value: 10, metric: 'ex', font: vwFont }))).toBe(true);
    expect(textReadsViewport(input({ kind: 'font-metric', value: 10, metric: 'ex', font: ahemFont(16) }))).toBe(false);
  });
  it('an lh length over a vw font reads it', () => {
    expect(textReadsViewport(input({ kind: 'lh', value: 2, font: vwFont, lineHeight: { kind: 'normal' } }))).toBe(true);
    expect(textReadsViewport(input({ kind: 'lh', value: 2, font: ahemFont(16), lineHeight: { kind: 'normal' } }))).toBe(false);
  });
  it('an em length over a vw font is arithmetic and measures nothing', () => {
    expect(textReadsViewport(input({ kind: 'em', value: 2, fontSize: vwFont.specifiedSize }))).toBe(false);
  });  it('a select reads it through its option labels or its own font', () => {
    const select = (font: FontSpec, spacing: CalcExpr): LayoutInput => ({ ...read('clamp-min-wins-dpr-1').input, root: box('root', {}, [control('s', { kind: 'select-menulist', font, lineHeight: { kind: 'normal' }, arrowWidth: 0, options: [text('o', 'one', { letterSpacing: spacing })] }, {})]) });
    expect(textReadsViewport(select(ahemFont(16), { kind: 'viewport', value: 1, axis: 'width', size: 'large' }))).toBe(true);
    expect(textReadsViewport(select(vwFont, { kind: 'px', value: 0 }))).toBe(true);
    expect(textReadsViewport(select(ahemFont(16), { kind: 'px', value: 0 }))).toBe(false);
  });
});

describe('viewport sizes (T012-v2 ruling 3): each viewport unit reads its own viewport', () => {
  // Chrome's oracle has sv = lv = dv = v, so only distinct sizes here prove that a length reads the one it names.
  it('small, large and dynamic lengths, alone and in a sum, resolve against their own viewport', () => {
    const vp = (size: 'small' | 'large' | 'dynamic', axis: 'width' | 'height' | 'min' | 'max', value: number): CalcExpr => ({ kind: 'viewport', value, axis, size });
    const w = (expr: CalcExpr) => ({ width: { kind: 'calc', expr, range: 'non-negative' }, height: { kind: 'px', value: 1 } }) as Partial<LayoutStyle>;
    const root = box('html', {}, [box('body', { marginTop: { kind: 'px', value: 0 }, marginLeft: { kind: 'px', value: 0 } }, [
      box('s', w(vp('small', 'width', 50))),
      box('l', w(vp('large', 'width', 50))),
      box('d', w(vp('dynamic', 'width', 50))),
      box('h', w(vp('small', 'height', 10))),
      box('m', w(vp('dynamic', 'min', 10))),
      box('sum', w({ kind: 'sum', terms: [vp('small', 'width', 10), vp('dynamic', 'height', 10)] })),
    ])]);
    const viewportUnits = { small: { width: 300, height: 400 }, large: { width: 500, height: 700 }, dynamic: { width: 400, height: 600 } };
    const r = layoutWithFaults({ viewport: { width: 500, height: 700 }, devicePixelRatio: 1, ...neutralEnvironment({ width: 500, height: 700 }), viewportUnits, root }, ahemMeasurer, NO_ENGINE_FAULTS);
    if (r.kind !== 'ok') throw new Error(JSON.stringify(r.unsupported));
    const widths = Object.fromEntries(['s', 'l', 'd', 'h', 'm', 'sum'].map((id) => [id, (absoluteRects(r.boxes).get(id)?.width ?? NaN) / 64]));
    expect(widths).toEqual({ s: 150, l: 250, d: 200, h: 40, m: 40, sum: 90 });
  });
});
