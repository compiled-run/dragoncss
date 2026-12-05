// Kotlin's `s += x` copies the whole string on each append, so a string local the IR shows is only ever appended to is kept in a
// StringBuilder; one that is assigned, or whose name is declared twice in the function, keeps the plain String.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { KotlinEmitter } from '../src/emit-kotlin.ts';
import type { FuncDecl } from '../src/ir.ts';
import { createProgram, Lowerer } from '../src/lower.ts';
import { appendOnlyStrings } from '../src/walk.ts';

const PROBE = `
export function quote(s: string): string {
  let out = '"';
  for (const ch of s) out += ch === '"' ? '\\\\"' : ch;
  return out + '"';
}

export function joined(xs: readonly string[]): string {
  let out = '[';
  xs.forEach((x, i) => {
    out += (i === 0 ? '' : ',') + x;
  });
  return out + ']';
}

export function reset(xs: readonly string[]): string {
  let out = '';
  for (const x of xs) {
    if (x === '') out = '';
    else out += x;
  }
  return out;
}

export function shadowed(xs: readonly string[]): string {
  let out = '';
  for (const x of xs) out += x;
  xs.forEach((out) => {
    if (out === '') throw new Error('empty');
  });
  return out;
}

export function counted(xs: readonly string[]): number {
  let n = 0;
  for (const x of xs) n += x === '' ? 0 : 1;
  return n;
}
`;

describe('Kotlin string builders', () => {
  let dir = '';
  let funcs = new Map<string, FuncDecl>();
  afterAll(() => {
    if (dir !== '') rmSync(dir, { recursive: true, force: true });
  });
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'dragon-kotlin-builders-'));
    const file = join(dir, 'builders-probe.ts');
    writeFileSync(file, PROBE);
    const lowerer = new Lowerer(createProgram([file]), { files: [file], hostFile: null, root: dir, collect: true, roots: null });
    const program = lowerer.lower();
    expect(lowerer.violations).toEqual([]);
    funcs = new Map(program.decls.filter((d): d is FuncDecl => d.kind === 'func').map((f) => [f.name.replace(/^.*_/, ''), f]));
  });
  const builders = (name: string): string[] => {
    const f = funcs.get(name) as FuncDecl;
    return [...appendOnlyStrings(f.params, f.body)];
  };

  it('finds the string locals that are only appended to, closures included', () => {
    expect(builders('quote')).toEqual(['out']);
    expect(builders('joined')).toEqual(['out']);
  });
  it('leaves a string assigned with =, a name declared twice, and a number', () => {
    expect(builders('reset')).toEqual([]);
    expect(builders('shadowed')).toEqual([]);
    expect(builders('counted')).toEqual([]);
  });
  it('prints the builder, its appends and its reads', () => {
    const em = new KotlinEmitter(new Map());
    const quote = em.funcDecl(funcs.get('quote') as FuncDecl);
    expect(quote).toContain('val out: StringBuilder = StringBuilder("\\"")');
    expect(quote).toMatch(/out\.append\(/);
    expect(quote).toContain('return (out.toString() + "\\"")');
    expect(quote).not.toContain('out +=');
    const joined = em.funcDecl(funcs.get('joined') as FuncDecl);
    expect(joined).toMatch(/\n {4}out\.append\(/);
    const reset = em.funcDecl(funcs.get('reset') as FuncDecl);
    expect(reset).toContain('var out: String = ""');
    expect(reset).toContain('out += x');
  });
});
