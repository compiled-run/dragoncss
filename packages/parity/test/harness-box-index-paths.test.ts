// The harness indexes a group tree's boxes without spelling each node's path, and spells it again when it refuses one.
import { describe, expect, it } from 'vitest';

type Json = unknown;
const harness = (await import(new URL('../../translate/harness/harness.ts', import.meta.url).href)) as {
  parseJson(text: string): Json;
  indexBoxes(root: Json, at: string): { readonly boxes: Map<string, unknown>; readonly parents: Map<string, string> };
};

const box = (id: unknown, children: unknown[]): unknown => ({ kind: 'box', id, children });
const tree = (inner: unknown): Json =>
  harness.parseJson(JSON.stringify(box('root', [{ kind: 'text', text: 'a' }, box('a', [{ kind: 'control', id: 'c' }]), box('b', [box('d', []), inner])])));

describe('harness box index paths', () => {
  it('indexes every node with an id under its parent', () => {
    const index = harness.indexBoxes(tree(box('e', [])), '$.t');
    expect([...index.parents]).toEqual([['root', ''], ['a', 'root'], ['c', 'a'], ['b', 'root'], ['d', 'b'], ['e', 'b']]);
  });

  it('names a refused node by its full path', () => {
    expect(() => harness.indexBoxes(tree(box('a', [])), '$.t')).toThrow('$.t.children[2].children[1]: box a is listed twice');
    expect(() => harness.indexBoxes(tree(box(7, [])), '$.t')).toThrow('$.t.children[2].children[1].id');
    expect(() => harness.indexBoxes(tree({ kind: 'box', id: 'e' }), '$.t')).toThrow('$.t.children[2].children[1]');
  });
});
