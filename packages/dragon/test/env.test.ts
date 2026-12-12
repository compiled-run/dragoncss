// css-env-1 env(safe-area-inset-*) (ENV-SAFE): accepted wherever a length is, emitted as written for web, lowered to the engine's
// EnvLength for native, keyed <env()> so only its own profile rows prove it, and every other environment variable refused by name.
// env(titlebar-area-*, <px fallback>): the same, lowered to a TitlebarAreaLength with its fallback and keyed <env(titlebar-area)>.
import { describe, expect, it } from 'vitest';
import type { CalcExpr, LayoutBox } from '@dragon/layout';
import type { CompilerFaults } from '../src/internal.ts';
import { compiledFeatures, createProjectWith, iosLayoutProjection, NO_FAULTS, WEB_CSS_PATH } from '../src/internal.ts';
import { envAsZero } from '../src/css/env.ts';
import { mathFunctionRefusal } from '../src/css/units.ts';
import { div, inputFor } from './helpers.ts';

const FONT = 'body { margin: 0; font-family: Ahem; font-size: 10px; }';
const ENV = { viewport: { width: 400, height: 300 }, devicePixelRatio: 1, direction: 'ltr', rootFont: 'ua-default' } as const;
const project = (faults: CompilerFaults = NO_FAULTS, profiles: 'derive' | 'enforce' = 'derive') =>
  createProjectWith({ projectId: 'test', targets: { ios: { minimum: '15.0' }, web: {} } }, { faults, profiles, direction: 'ltr' });
const tree = (ref: Parameters<typeof div>[0]) => [div(ref, 'x', ['x'])];
const compile = (css: string, faults: CompilerFaults = NO_FAULTS, profiles: 'derive' | 'enforce' = 'derive') => project(faults, profiles).compile(inputFor(`${FONT} ${css}`, tree));

function find(b: LayoutBox, id: string): LayoutBox | null {
  if (b.id === id) return b;
  for (const c of b.children) {
    if (c.kind !== 'box') continue;
    const hit = find(c, id);
    if (hit !== null) return hit;
  }
  return null;
}

function styleOf(css: string, faults: CompilerFaults = NO_FAULTS): LayoutBox['style'] {
  const c = compile(css, faults);
  const p = iosLayoutProjection(c, ENV, []);
  if (p.kind !== 'ready') throw new Error(`${p.reason} ${c.diagnostics.map((d) => d.message).join('; ')}`);
  const box = find(p.input.root, 'x');
  if (box === null) throw new Error('no box x');
  return box.style;
}

function webCss(css: string, faults: CompilerFaults = NO_FAULTS): string {
  const web = compile(css, faults).outputs.web;
  if (web.kind !== 'ready') throw new Error('web output not ready');
  return (web.files.find((f) => f.path === WEB_CSS_PATH) as { text: string }).text;
}

const env = (side: 'top' | 'right' | 'bottom' | 'left', value = 1): CalcExpr => ({ kind: 'env', value, side });

describe('env(safe-area-inset-*) is accepted wherever a length is', () => {
  it('alone, with a fallback, and in the padding, margin and inset longhands and shorthands', () => {
    const s = styleOf('.x { position: absolute; width: env(safe-area-inset-top); height: env(safe-area-inset-bottom, 20px); padding: env(safe-area-inset-top) env(safe-area-inset-right) 0 env(safe-area-inset-left); margin-bottom: env(safe-area-inset-bottom); top: env(safe-area-inset-top); left: env(safe-area-inset-left); }');
    expect(s.width).toEqual({ kind: 'calc', expr: env('top'), range: 'non-negative' });
    expect(s.height).toEqual({ kind: 'calc', expr: env('bottom'), range: 'non-negative' });
    expect([s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft]).toEqual([
      { kind: 'calc', expr: env('top'), range: 'non-negative' },
      { kind: 'calc', expr: env('right'), range: 'non-negative' },
      { kind: 'px', value: 0 },
      { kind: 'calc', expr: env('left'), range: 'non-negative' },
    ]);
    expect(s.marginBottom).toEqual({ kind: 'calc', expr: env('bottom'), range: 'all' });
    expect(s.top).toEqual({ kind: 'calc', expr: env('top'), range: 'all' });
    expect(s.left).toEqual({ kind: 'calc', expr: env('left'), range: 'all' });
  });

  it('inside calc(), min(), max() and clamp(): the inset stays a leaf the engine reads, and subtraction negates it exactly', () => {
    const s = styleOf('.x { width: calc(100% - env(safe-area-inset-left) - env(safe-area-inset-right)); height: max(env(safe-area-inset-bottom), 12px); padding-top: calc(env(safe-area-inset-top) + 8px); padding-left: min(env(safe-area-inset-left), 5%); padding-bottom: clamp(4px, env(safe-area-inset-bottom), 30px); }');
    expect(s.width).toEqual({ kind: 'calc', expr: { kind: 'sum', terms: [{ kind: 'percent', value: 100 }, env('left', -1), env('right', -1)] }, range: 'non-negative' });
    expect(s.height).toEqual({ kind: 'calc', expr: { kind: 'max', terms: [env('bottom'), { kind: 'px', value: 12 }] }, range: 'non-negative' });
    expect(s.paddingTop).toEqual({ kind: 'calc', expr: { kind: 'sum', terms: [env('top'), { kind: 'px', value: 8 }] }, range: 'non-negative' });
    expect(s.paddingLeft).toEqual({ kind: 'calc', expr: { kind: 'min', terms: [env('left'), { kind: 'percent', value: 5 }] }, range: 'non-negative' });
    expect(s.paddingBottom).toEqual({ kind: 'calc', expr: { kind: 'clamp', min: { kind: 'px', value: 4 }, value: env('bottom'), max: { kind: 'px', value: 30 } }, range: 'non-negative' });
  });

  it('web output keeps env() as written; the feature key is <env()>, alone or inside a math function', () => {
    const css = '.x { width: env(safe-area-inset-top, 20px); padding-top: calc(env(safe-area-inset-top) + 8px); height: 10px; }';
    const out = webCss(css);
    expect(out).toContain('width: env(safe-area-inset-top,20px);');
    expect(out).toContain('padding-top: calc(env(safe-area-inset-top) + 8px);');
    const c = compile(css);
    for (const t of ['ios', 'web'] as const) {
      const keys = compiledFeatures(c, t, []);
      expect(keys.some((k) => k.startsWith('width:<env()>@')), t).toBe(true);
      expect(keys.some((k) => k.startsWith('padding-top:<env()>@')), t).toBe(true);
      expect(keys.some((k) => k.startsWith('padding-top:<calc()>@')), t).toBe(false);
    }
  });

  it('through var(): a custom property holding env() substitutes it', () => {
    const s = styleOf(':root { --top: env(safe-area-inset-top); } .x { padding-top: var(--top); margin-top: calc(var(--top) + 2px); }');
    expect(s.paddingTop).toEqual({ kind: 'calc', expr: env('top'), range: 'non-negative' });
    expect(s.marginTop).toEqual({ kind: 'calc', expr: { kind: 'sum', terms: [env('top'), { kind: 'px', value: 2 }] }, range: 'all' });
  });

  it('env() is no longer a refused math function', () => {
    expect(mathFunctionRefusal('env')).toBeNull();
  });
});

describe('what env() refuses, by name', () => {
  const refusal = (css: string): string => {
    const c = compile(css, NO_FAULTS, 'enforce');
    const d = c.diagnostics.find((x) => x.severity === 'error');
    if (d === undefined) throw new Error(`no error for ${css}`);
    expect(c.outputs.web.kind, css).toBe('blocked');
    expect(c.outputs.ios.kind, css).toBe('blocked');
    return `${d.code} ${d.message}`;
  };
  it('every name but the four insets, a misplaced call, and a calculation the inset cannot complete', () => {
    expect(refusal('.x { width: env(safe-area-max-inset-top); }')).toMatch(/^DRAGON_UNSUPPORTED_VALUE width: env\(safe-area-max-inset-top\) is unsupported: .*collapsing toolbars/);
    expect(refusal('.x { width: env(keyboard-inset-height, 0px); }')).toMatch(/^DRAGON_UNSUPPORTED_VALUE .*on-screen keyboard.*KBD/);
    expect(refusal('.x { width: env(nope, 5px); }')).toMatch(/^DRAGON_UNSUPPORTED_VALUE .*env\(nope\) is not a safe-area inset or titlebar-area value, so Chrome uses its fallback/);
    expect(refusal('.x { width: env(nope); }')).toMatch(/Chrome 145 does not define it/);
    expect(refusal('.x { width: env(SAFE-AREA-INSET-TOP, 5px); }')).toMatch(/case-sensitive/);
    expect(refusal('.x { width: calc(1px + env(safe-area-max-inset-left)); }')).toMatch(/^DRAGON_UNSUPPORTED_VALUE width: env\(safe-area-max-inset-left\)/);
    expect(refusal('.x { background-color: rgb(env(safe-area-inset-top) 0 0); }')).toMatch(/env\(\) is supported only as a length/);
    expect(refusal('.x { transform: translateX(env(safe-area-inset-top)); }')).toMatch(/env\(\) in transform is not supported/);
    expect(refusal('.x { width: calc(env(safe-area-inset-top) + 2); }')).toMatch(/^DRAGON_UNSUPPORTED_VALUE .*adds a number and a length/);
    expect(refusal('.x { font-size: env(safe-area-inset-top); }')).toMatch(/^DRAGON_UNSUPPORTED_VALUE .*font-size/);
    expect(refusal('.x { color: env(safe-area-inset-top); }')).toMatch(/^DRAGON_CSS_INVALID_VALUE/);
    expect(refusal('.x { width: env(nope, var(--a)); }')).toMatch(/holds var\(\) in its fallback, and Dragon does not substitute env\(\) fallbacks/);
    expect(refusal('.x { animation: k 1s; } @keyframes k { from { width: env(safe-area-inset-left); } to { width: 100px; } }')).toMatch(/^DRAGON_UNSUPPORTED_VALUE width: env\(safe-area-inset-left\) in @keyframes k is unsupported: no frame fixture proves a keyframe that reads env\(\)/);
  });
});

describe('planted faults', () => {
  it('envResolvedToZero writes 0px for every env() call', () => {
    expect(envAsZero('calc(env(safe-area-inset-top, calc(1px + 2px)) + env(safe-area-inset-left))')).toBe('calc(0px + 0px)');
    expect(webCss('.x { width: env(safe-area-inset-top); padding-top: calc(env(safe-area-inset-top) + 8px); }', { ...NO_FAULTS, envResolvedToZero: true })).toMatch(/width: 0px;[\s\S]*padding-top: calc\(0px \+ 8px\);/);
  });
  it('envSideSwapped lowers each inset to the opposite side', () => {
    const s = styleOf('.x { width: env(safe-area-inset-top); padding-left: calc(env(safe-area-inset-left) + 1px); }', { ...NO_FAULTS, envSideSwapped: true });
    expect(s.width).toEqual({ kind: 'calc', expr: env('bottom'), range: 'non-negative' });
    expect(s.paddingLeft).toEqual({ kind: 'calc', expr: { kind: 'sum', terms: [env('right'), { kind: 'px', value: 1 }] }, range: 'non-negative' });
  });
});

describe('ENV-SAFE: native refuses animating a value that reads a safe-area inset', () => {
  const refusals = (css: string) => compile(css).diagnostics.filter((d) => d.message.includes('reads env(safe-area-inset-*)'));
  it('refuses a transition of a property whose value reads env(), on native only', () => {
    const r = refusals('.x { padding-top: env(safe-area-inset-top); transition: padding-top 0.3s; }');
    expect(r.map((d) => d.target)).toEqual(['ios']);
    expect(r[0]?.message).toContain('a transition of padding-top on');
  });
  it('refuses an animation over a base that reads env() (a keyframe that reads env() is refused on every target already)', () => {
    const base = refusals('@keyframes k { to { padding-top: 10px; } } .x { padding-top: calc(4px + env(safe-area-inset-top)); animation: k 1s; }');
    expect(base.map((d) => d.target)).toEqual(['ios']);
  });
  it('keeps a transition of a value without env(), and env() on a property nothing animates', () => {
    expect(refusals('.x { padding-top: 4px; margin-top: env(safe-area-inset-top); transition: padding-top 0.3s; }')).toEqual([]);
  });
});

const titlebar = (name: 'x' | 'y' | 'width' | 'height', fallback: number, value = 1): CalcExpr => ({ kind: 'titlebar-area', value, name, fallback });

describe('env(titlebar-area-*, <fallback>) is accepted wherever a length is', () => {
  it('alone and inside calc(), min(), max() and clamp(): a leaf with its fallback folded to px', () => {
    const s = styleOf('.x { height: env(titlebar-area-height, 30px); padding-left: env(titlebar-area-x, 0.25in); width: calc(env(titlebar-area-width, 400px) / 4 - 10px); margin-top: max(env(titlebar-area-y, 2px), 5px); padding-bottom: clamp(4px, env(titlebar-area-height, 1cm), 40px); margin-left: calc(env(titlebar-area-x, 6px) * 2 - env(titlebar-area-x, 6px)); }');
    expect(s.height).toEqual({ kind: 'calc', expr: titlebar('height', 30), range: 'non-negative' });
    expect(s.paddingLeft).toEqual({ kind: 'calc', expr: titlebar('x', 24), range: 'non-negative' });
    expect(s.width).toEqual({ kind: 'calc', expr: { kind: 'sum', terms: [{ kind: 'product', terms: [titlebar('width', 400), { kind: 'invert', term: { kind: 'number', value: 4 } }] }, { kind: 'px', value: -10 }] }, range: 'non-negative' });
    expect(s.marginTop).toEqual({ kind: 'calc', expr: { kind: 'max', terms: [titlebar('y', 2), { kind: 'px', value: 5 }] }, range: 'all' });
    expect(s.paddingBottom).toEqual({ kind: 'calc', expr: { kind: 'clamp', min: { kind: 'px', value: 4 }, value: titlebar('height', 96 / 2.54), max: { kind: 'px', value: 40 } }, range: 'non-negative' });
    // A product by a number stays a product, as a safe-area leaf's does; the subtracted leaf is negated exactly.
    expect(s.marginLeft).toEqual({ kind: 'calc', expr: { kind: 'sum', terms: [{ kind: 'product', terms: [titlebar('x', 6), { kind: 'number', value: 2 }] }, titlebar('x', 6, -1)] }, range: 'all' });
  });

  it('two fallbacks of one name stay two leaves, since either may be the one Chrome uses', () => {
    const s = styleOf('.x { margin-left: calc(env(titlebar-area-x, 6px) + env(titlebar-area-x, 7px)); }');
    expect(s.marginLeft).toEqual({ kind: 'calc', expr: { kind: 'sum', terms: [titlebar('x', 6), titlebar('x', 7)] }, range: 'all' });
  });

  it('web output keeps env() as written; the feature key is <env(titlebar-area)>, never <env()> or <calc()>', () => {
    const css = '.x { width: env(titlebar-area-width, 20px); padding-top: calc(env(titlebar-area-height, 0px) + env(safe-area-inset-top)); height: 10px; }';
    const out = webCss(css);
    expect(out).toContain('width: env(titlebar-area-width,20px);');
    expect(out).toContain('padding-top: calc(env(titlebar-area-height,0px) + env(safe-area-inset-top));');
    const c = compile(css);
    for (const t of ['ios', 'web'] as const) {
      const keys = compiledFeatures(c, t, []);
      expect(keys.some((k) => k.startsWith('width:<env(titlebar-area)>@')), t).toBe(true);
      expect(keys.some((k) => k.startsWith('padding-top:<env(titlebar-area)>@')), t).toBe(true);
      expect(keys.some((k) => k.startsWith('width:<env()>@') || k.startsWith('padding-top:<calc()>@')), t).toBe(false);
    }
  });

  it('through var(): a custom property holding env(titlebar-area-*) substitutes it', () => {
    const s = styleOf(':root { --x: env(titlebar-area-x, 12px); } .x { padding-left: var(--x); }');
    expect(s.paddingLeft).toEqual({ kind: 'calc', expr: titlebar('x', 12), range: 'non-negative' });
  });
});

describe('what env(titlebar-area-*) refuses', () => {
  const refusal = (css: string): string => {
    const c = compile(css, NO_FAULTS, 'enforce');
    const d = c.diagnostics.find((x) => x.severity === 'error');
    if (d === undefined) throw new Error(`no error for ${css}`);
    return `${d.code} ${d.message}`;
  };
  it('a missing fallback, and a fallback that is not one non-negative absolute length', () => {
    expect(refusal('.x { width: env(titlebar-area-width); }')).toMatch(/^DRAGON_UNSUPPORTED_VALUE width: env\(titlebar-area-width\) is unsupported: env\(titlebar-area-width\) has no fallback/);
    for (const f of ['100%', '-2px', '1em', '2vw', '0', '1px 2px', 'calc(1px + 2px)', 'auto']) {
      expect(refusal(`.x { width: env(titlebar-area-width, ${f}); }`), f).toMatch(/a titlebar-area fallback is supported only as one non-negative absolute length/);
    }
    expect(refusal('.x { width: calc(1px + env(titlebar-area-width)); }')).toMatch(/env\(titlebar-area-width\) has no fallback/);
    expect(refusal('.x { width: calc(1px + env(titlebar-area-width, 5%)); }')).toMatch(/one non-negative absolute length/);
    expect(refusal('.x { width: env(titlebar-area-width, var(--w)); }')).toMatch(/holds var\(\) in its fallback, and Dragon does not substitute var\(\) inside env\(\); write the fallback as a px length/);
    expect(refusal('.x { width: env(TITLEBAR-AREA-WIDTH, 5px); }')).toMatch(/case-sensitive/);
    expect(refusal('.x { transform: translateX(env(titlebar-area-x, 0px)); }')).toMatch(/env\(\) in transform is not supported/);
    expect(refusal('.x { font-size: env(titlebar-area-height, 10px); }')).toMatch(/^DRAGON_UNSUPPORTED_VALUE .*font-size/);
    expect(refusal('.x { animation: k 1s; } @keyframes k { from { width: env(titlebar-area-x, 0px); } to { width: 100px; } }')).toMatch(/in @keyframes k is unsupported: no frame fixture proves a keyframe that reads env\(\)/);
  });

  it('native refuses a transition of a value that reads a titlebar-area value, naming it', () => {
    const r = compile('.x { padding-left: env(titlebar-area-x, 0px); transition: padding-left 0.3s; }').diagnostics.filter((d) => d.message.includes('whose value reads env(titlebar-area-*)'));
    expect(r.map((d) => d.target)).toEqual(['ios']);
  });

  it('planted envResolvedToZero writes 0px for a titlebar-area call too', () => {
    expect(webCss('.x { width: env(titlebar-area-width, 20px); }', { ...NO_FAULTS, envResolvedToZero: true })).toContain('width: 0px;');
  });
});
