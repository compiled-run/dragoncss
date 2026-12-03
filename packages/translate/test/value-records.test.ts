// value-records.ts decides from the lowered IR which records print as Swift structs; every rule that keeps a class is shown by a
// record that breaks only it, and the probe translated with those structs returns the TypeScript result bit for bit.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ClassDecl, FuncDecl, Program, UnionDecl } from '../src/ir.ts';
import { stringNames, SwiftEmitter, swiftStringLiteral } from '../src/emit-swift.ts';
import { createProgram, Lowerer } from '../src/lower.ts';
import { swiftTool } from '../src/native.ts';
import { swiftPrelude } from '../src/prelude-swift.ts';
import { valueRecords } from '../src/value-records.ts';

const PROBE = `
export type Span = { readonly start: number; readonly end: number };
export type Gap = { readonly span: Span; readonly weight: number | null; readonly open: boolean };
export type Counter = { n: number };
export type Seen = { readonly at: number };
export type Keyed = { readonly k: number };
export type Chain = { readonly v: number; readonly next: Chain | null };
export type Named = { readonly id: string; readonly v: number };
export type Auto = { readonly kind: 'auto' };
export type Fixed = { readonly kind: 'fixed'; readonly v: number };
export type Size = Auto | Fixed;

export function width(g: Gap): number {
  return g.span.end - g.span.start + (g.weight === null ? 0 : g.weight);
}

export function probeMain(): readonly number[] {
  const c: Counter = { n: 0 };
  const gaps: Gap[] = [{ span: { start: 1.5, end: 4.25 }, weight: null, open: true }, { span: { start: 2, end: 9 }, weight: 0.125, open: false }];
  const out: number[] = [];
  for (const g of gaps) {
    c.n += 1;
    out.push(width(g));
  }
  const a: Seen = { at: 1 };
  const b: Seen = { at: 1 };
  out.push(a === b ? 1 : 0);
  const m = new Map<Keyed, number>();
  const key: Keyed = { k: 3 };
  m.set(key, 7);
  const got = m.get(key);
  out.push(got === undefined ? -1 : got);
  const chain: Chain = { v: 2, next: { v: 5, next: null } };
  out.push(chain.next === null ? -1 : chain.next.v);
  const named: Named = { id: 'x', v: 4 };
  out.push(named.v);
  const sizes: Size[] = [{ kind: 'auto' }, { kind: 'fixed', v: 6 }];
  for (const s of sizes) out.push(s.kind === 'fixed' ? s.v : -1);
  out.push(c.n);
  return out;
}
`;

function bits(x: number): string {
  const b = new DataView(new ArrayBuffer(8));
  b.setFloat64(0, x);
  return b.getBigUint64(0).toString(16);
}

describe('records the Swift translation prints as structs', () => {
  let dir = '';
  let file = '';
  let program: Program;
  let expected: string[] = [];
  afterAll(() => {
    if (dir !== '') rmSync(dir, { recursive: true, force: true });
  });
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'dragon-value-records-'));
    file = join(dir, 'records-probe.ts');
    writeFileSync(file, PROBE);
    const lowerer = new Lowerer(createProgram([file]), { files: [file], hostFile: null, root: dir, collect: true, roots: null });
    program = lowerer.lower();
    expect(lowerer.violations).toEqual([]);
    const mod = (await import(file)) as { probeMain: () => readonly number[] };
    expected = mod.probeMain().map(bits);
  });

  it('are records of numbers and booleans the IR shows are never changed, compared by identity or used as a map key', () => {
    const facts = valueRecords([program]);
    const name = (suffix: string): string => {
      const d = program.decls.find((x) => x.kind === 'class' && x.name.endsWith(suffix));
      expect(d, suffix).toBeDefined();
      return (d as ClassDecl).name;
    };
    expect([...facts.values].sort()).toEqual([name('Gap'), name('Span')].sort());
    expect(facts.kept.get(name('Counter'))).toBe('field n is mutable');
    expect(facts.kept.get(name('Seen'))).toBe('compared by identity');
    expect(facts.kept.get(name('Keyed'))).toBe('an object map key');
    expect(facts.kept.get(name('Chain'))).toBe('it holds itself through its fields');
    expect(facts.kept.get(name('Named'))).toBe('it holds a reference');
    expect(facts.kept.get(name('Auto'))).toBe('a union member');
    expect(facts.kept.get(name('Fixed'))).toBe('a union member');
  });

  it.runIf(process.platform === 'darwin')('the Swift translation with those structs compiles and returns the TypeScript result bit for bit', () => {
    expect(swiftTool(), 'swiftc is part of Xcode on the macOS reference machine').not.toBeNull();
    const unions = program.decls.filter((d): d is UnionDecl => d.kind === 'union');
    const classes = program.decls.filter((d): d is ClassDecl => d.kind === 'class');
    const funcs = program.decls.filter((d): d is FuncDecl => d.kind === 'func');
    const S = stringNames(program.strings);
    const em = new SwiftEmitter({ access: '', stringsEnum: 'S', strings: S, values: valueRecords([program]).values }, new Map(classes.map((c) => [c.name, c])));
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
