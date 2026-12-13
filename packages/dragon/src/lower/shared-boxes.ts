// An interaction state's lowered tree differs from its case's only where the state changes a style, so every subtree, or failing
// that every style, equal to the case's node of the same id is the case's object: the trees are readonly, so sharing changes no value.
import type { LayoutBox } from '@dragon/layout';
import type { NativeProgram } from './native-program.ts';
import type { SeldR2Faults } from '../faults/seld-r2.ts';

type Node = { readonly id: string; readonly style?: unknown; readonly children?: readonly Node[] };

/** Whether two lowered values are equal: plain objects and arrays by their entries, anything else only when it is the same value. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (Array.isArray(b) || !plain(a) || !plain(b)) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => Object.hasOwn(b, k) && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** Whether two nodes are equal in every field but their children. */
function sameFields(a: Node, b: Node): boolean {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => k === 'children' || (Object.hasOwn(b, k) && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])));
}

const plain = (o: object): boolean => {
  const p = Object.getPrototypeOf(o) as unknown;
  return p === Object.prototype || p === null;
};

/** tree, with each node equal to base's node of its id replaced by base's, and each other node's equal style by base's style. */
export function sharedWith(base: LayoutBox, tree: LayoutBox): LayoutBox {
  const byId = new Map<string, Node>();
  const index = (n: Node): void => {
    byId.set(n.id, n);
    for (const c of n.children ?? []) index(c);
  };
  index(base as Node);
  const share = (n: Node): Node => {
    const kids = n.children?.map(share);
    const own = kids !== undefined && kids.some((k, i) => k !== n.children?.[i]) ? { ...n, children: kids } : n;
    const b = byId.get(n.id);
    if (b === undefined) return own;
    // An equal child is already base's object, so children compare by identity.
    const childrenSame = own.children === undefined ? b.children === undefined : b.children !== undefined && own.children.length === b.children.length && own.children.every((k, i) => k === b.children?.[i]);
    if (childrenSame && sameFields(own, b)) return b;
    return own.style !== undefined && own.style !== b.style && same(own.style, b.style) ? { ...own, style: b.style } : own;
  };
  return share(tree as Node) as LayoutBox;
}

// A state's program is shared with its case's once, however many targets and tables read it.
const SHARED = new WeakMap<NativeProgram, { readonly base: NativeProgram; readonly shared: NativeProgram }>();

/** program, with its layout tree shared with base's (sharedWith) and each node equal to base's node of its id replaced by base's. */
export function sharedProgram(base: NativeProgram, program: NativeProgram, faults: Pick<SeldR2Faults, 'stateProgramBaseIgnored'> = { stateProgramBaseIgnored: false }): NativeProgram {
  const known = SHARED.get(program);
  if (known !== undefined && (known.base === base || faults.stateProgramBaseIgnored)) return known.shared;
  const nodes = new Map(base.nodes.map((n) => [n.id, n] as const));
  const shared: NativeProgram = {
    ...program,
    root: sharedWith(base.root, program.root),
    nodes: program.nodes.map((n) => {
      const b = nodes.get(n.id);
      return b !== undefined && same(n, b) ? b : n;
    }),
  };
  SHARED.set(program, { base, shared });
  return shared;
}
