// Which records the Swift translation may print as structs: the facts come from the lowered IR of every program that shares the
// classes, so a record any of them mutates, compares by identity or keys an object map with stays a class.
import type { ClassDecl, Expr, Program, Ty } from './ir.ts';

/** Why a class stays a class, by class name; a class absent here is a value record. */
export type RecordFacts = { readonly values: ReadonlySet<string>; readonly kept: ReadonlyMap<string, string> };

export function valueRecords(programs: readonly Program[]): RecordFacts {
  const classes = new Map<string, ClassDecl>();
  for (const p of programs) for (const d of p.decls) if (d.kind === 'class' && !classes.has(d.name)) classes.set(d.name, d);
  const kept = new Map<string, string>();
  const keep = (name: string, why: string): void => {
    if (classes.has(name) && !kept.has(name)) kept.set(name, why);
  };
  for (const p of programs) {
    for (const d of p.decls) {
      if (d.kind === 'union') for (const m of d.members) keep(m, 'a union member');
      if (d.kind !== 'class') continue;
      if (d.error !== null) keep(d.name, 'an error');
      if (d.unions.length > 0) keep(d.name, 'a union member');
      const mutable = d.fields.find((f) => f.mutable);
      if (mutable !== undefined) keep(d.name, `field ${mutable.name} is mutable`);
    }
  }
  const classOf = (t: Ty): string | null => (t.k === 'class' ? t.name : t.k === 'opt' ? classOf(t.inner) : null);
  const visit = (x: unknown): void => {
    if (Array.isArray(x)) {
      for (const y of x) visit(y);
      return;
    }
    if (typeof x !== 'object' || x === null) return;
    const o = x as Record<string, unknown>;
    if (o['k'] === 'map') {
      const key = classOf(o['key'] as Ty);
      if (key !== null) keep(key, 'an object map key');
    }
    if (o['s'] === 'assign' || o['e'] === 'postInc') {
      const t = o['target'] as Expr;
      if (t.e === 'field') {
        const c = classOf(t.obj.ty);
        if (c !== null) keep(c, `field ${t.name} is assigned`);
      }
    }
    if (o['e'] === 'bin' && o['operand'] === 'ref') {
      for (const side of [o['l'], o['r']] as Expr[]) {
        const c = classOf(side.ty);
        if (c !== null) keep(c, 'compared by identity');
      }
    }
    if (o['e'] === 'instanceOf') keep(o['cls'] as string, 'tested with instanceof');
    if (o['e'] === 'cast' || o['e'] === 'castOpt') {
      const c = classOf(o['ty'] as Ty);
      if (c !== null) keep(c, 'a cast target');
    }
    for (const v of Object.values(o)) visit(v);
  };
  for (const p of programs) visit(p.decls);
  // A struct cannot hold itself: drop every value record on a cycle of direct or optional fields among value records.
  const inline = (name: string): string[] =>
    (classes.get(name)?.fields ?? []).flatMap((f) => {
      const c = classOf(f.ty);
      return c !== null && !kept.has(c) ? [c] : [];
    });
  for (const name of classes.keys()) {
    if (kept.has(name)) continue;
    const seen = new Set<string>();
    const stack = [...inline(name)];
    while (stack.length > 0) {
      const n = stack.pop() as string;
      if (n === name) {
        keep(name, 'it holds itself through its fields');
        break;
      }
      if (seen.has(n)) continue;
      seen.add(n);
      stack.push(...inline(n));
    }
  }
  // Only records of numbers and booleans pay as structs: one holding references costs a retain per field on every copy (measured
  // slower than the class on every recorded phone line), so it stays a class.
  for (;;) {
    const flat = (t: Ty): boolean => t.k === 'num' || t.k === 'bool' || (t.k === 'opt' && flat(t.inner)) || (t.k === 'class' && !kept.has(t.name));
    const holder = [...classes.values()].find((c) => !kept.has(c.name) && c.fields.some((f) => !flat(f.ty)));
    if (holder === undefined) break;
    keep(holder.name, 'it holds a reference');
  }
  return { values: new Set([...classes.keys()].filter((n) => !kept.has(n))), kept };
}
