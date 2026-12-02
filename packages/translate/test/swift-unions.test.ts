// Unions in the Swift translation are one class, JsTagged, that every member extends: narrowing between unions prints no cast,
// a union's shared field is a class getter, and a member told apart by a field other than kind still translates bit for bit.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ClassDecl, Expr, FuncDecl, Ty, UnionDecl } from '../src/ir.ts';
import { stringNames, SwiftEmitter, swiftStringLiteral, UNION_BASE } from '../src/emit-swift.ts';
import { createProgram, Lowerer } from '../src/lower.ts';
import { swiftTool } from '../src/native.ts';
import { swiftPrelude } from '../src/prelude-swift.ts';

const PROBE = `
export type Px = { readonly kind: 'px'; readonly value: number };
export type Percent = { readonly kind: 'percent'; readonly value: number };
export type Auto = { readonly kind: 'auto' };
export type Length = Px | Percent | Auto;
export type Fits = { readonly ok: true; readonly width: number; readonly lines: number };
export type Overflows = { readonly ok: false; readonly width: number; readonly by: number };
export type Fit = Fits | Overflows;

export function definite(l: Length): Px | Percent | null {
  if (l.kind === 'auto') return null;
  return l;
}

export function amount(d: Px | Percent): number {
  return d.value;
}

export function resolve(l: Length, basis: number): number {
  const d = definite(l);
  if (d === null) return basis;
  if (d.kind === 'px') return d.value;
  return (basis * amount(d)) / 100;
}

export function fit(width: number, room: number): Fit {
  return width <= room ? { ok: true, width, lines: 1 } : { ok: false, width, by: width - room };
}

export function score(f: Fit): number {
  if (f.ok) return f.width + f.lines;
  return f.width * 1000 + f.by;
}

export function probeMain(): readonly number[] {
  const ls: Length[] = [{ kind: 'px', value: 12.5 }, { kind: 'percent', value: 37.5 }, { kind: 'auto' }];
  const out: number[] = [];
  for (const l of ls) {
    const v = resolve(l, 333);
    out.push(v);
    out.push(score(fit(v, 100)));
  }
  const auto = ls.find((l) => l.kind === 'auto');
  out.push(auto === undefined ? -1 : resolve(auto, 1));
  return out;
}
`;

function bits(x: number): string {
  const b = new DataView(new ArrayBuffer(8));
  b.setFloat64(0, x);
  return b.getBigUint64(0).toString(16);
}

describe('Swift unions are one base class', () => {
  let dir = '';
  let file = '';
  let unions: UnionDecl[] = [];
  let classes: ClassDecl[] = [];
  let funcs: FuncDecl[] = [];
  let strings: readonly string[] = [];
  let expected: string[] = [];
  afterAll(() => {
    if (dir !== '') rmSync(dir, { recursive: true, force: true });
  });
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'dragon-swift-unions-'));
    file = join(dir, 'unions-probe.ts');
    writeFileSync(file, PROBE);
    const lowerer = new Lowerer(createProgram([file]), { files: [file], hostFile: null, root: dir, collect: true, roots: null });
    const program = lowerer.lower();
    expect(lowerer.violations).toEqual([]);
    unions = program.decls.filter((d): d is UnionDecl => d.kind === 'union');
    classes = program.decls.filter((d): d is ClassDecl => d.kind === 'class');
    funcs = program.decls.filter((d): d is FuncDecl => d.kind === 'func');
    strings = program.strings;
    const mod = (await import(file)) as { probeMain: () => readonly number[] };
    expected = mod.probeMain().map(bits);
  });

  it('prints no cast between two unions and a class cast to a member', () => {
    const em = new SwiftEmitter({ access: '', stringsEnum: 'S', strings: new Map() }, new Map());
    const loc = { file: 'probe.ts', line: 1 };
    const wide: Ty = { k: 'union', name: 'U_Wide' };
    const narrow: Ty = { k: 'union', name: 'U_Narrow' };
    const v: Expr = { e: 'local', name: 'v', ty: wide };
    const fn = (ret: Ty, e: Expr): FuncDecl => ({ kind: 'func', name: 'f', params: [{ name: 'v', ty: wide }], ret, body: [{ s: 'return', e, loc }], loc });
    expect(em.funcDecl(fn(narrow, { e: 'cast', x: v, ty: narrow }))).toContain('  return v\n');
    expect(em.funcDecl(fn({ k: 'opt', inner: narrow }, { e: 'castOpt', x: { ...v, ty: { k: 'opt', inner: wide } }, ty: { k: 'opt', inner: narrow } }))).toContain('  return v\n');
    expect(em.funcDecl(fn({ k: 'class', name: 'Member' }, { e: 'cast', x: v, ty: { k: 'class', name: 'Member' } }))).toContain('  return (v as! Member)\n');
    expect(em.unionDecl({ kind: 'union', name: 'U_Wide', members: ['A', 'B'], common: [] })).toContain(`typealias U_Wide = ${UNION_BASE}`);
  });

  it.runIf(process.platform === 'darwin')('the Swift translation compiles and returns the TypeScript result bit for bit', () => {
    expect(swiftTool(), 'swiftc is part of Xcode on the macOS reference machine').not.toBeNull();
    expect(unions.some((u) => !u.common.some((f) => f.name === 'kind')), 'a union told apart by ok').toBe(true);
    expect(unions.some((u) => u.common.some((f) => f.name !== 'kind')), 'a union with a shared field other than kind').toBe(true);
    const S = stringNames(strings);
    const em = new SwiftEmitter({ access: '', stringsEnum: 'S', strings: S }, new Map(classes.map((c) => [c.name, c])));
    const unionMap = new Map(unions.map((u) => [u.name, u]));
    const main = funcs.find((f) => f.name.endsWith('probeMain')) as FuncDecl;
    const src = [
      swiftPrelude(null),
      `enum S {\n${[...S.entries()].map(([s, n]) => `  static let ${n} = JsString(${swiftStringLiteral(s)})`).join('\n')}\n}`,
      em.unionBase(unions),
      ...unions.map((u) => em.unionDecl(u)),
      ...classes.map((c) => em.classDecl(c, unionMap)),
      ...funcs.map((f) => em.funcDecl(f)),
      `let r = try ${main.name}()\nvar i = 0\nwhile Double(i) < jsLength(r) { print(String(r.items[i].bitPattern, radix: 16)); i += 1 }\n`,
    ].join('\n\n');
    writeFileSync(join(dir, 'main.swift'), src);
    const build = spawnSync('swiftc', ['-O', '-suppress-warnings', '-o', 'probe', 'main.swift'], { cwd: dir, encoding: 'utf8', env: { ...process.env, TMPDIR: dir } });
    expect(build.status, `${build.stdout}${build.stderr}`).toBe(0);
    const run = spawnSync(join(dir, 'probe'), [], { cwd: dir, encoding: 'utf8' });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout.trim().split('\n')).toEqual(expected);
  }, 300_000);
});
