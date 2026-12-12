// An interaction state's lowered tree holds its case's objects wherever it equals them, and its own values everywhere else.
import { describe, expect, it } from 'vitest';
import type { LayoutBox } from '@dragon/layout';
import type { NativeProgram } from '../src/lower/native-program.ts';
import { sharedProgram, sharedWith } from '../src/lower/shared-boxes.ts';

const box = (id: string, color: string, children: unknown[] = []): LayoutBox => ({ kind: 'box', id, boxType: 'block', style: { display: 'block', color: { r: color } }, strut: null, marker: null, children } as unknown as LayoutBox);
const kids = (b: LayoutBox): LayoutBox[] => b.children as LayoutBox[];

describe('sharedWith', () => {
  it("takes the case's object for every equal subtree and keeps the state's own value where it differs", () => {
    const base = box('r', 'a', [box('x', 'a', [box('x1', 'a')]), box('y', 'a')]);
    const state = box('r', 'a', [box('x', 'a', [box('x1', 'a')]), box('y', 'b')]);
    const shared = sharedWith(base, state);
    expect(shared).toEqual(state);
    expect(kids(shared)[0]).toBe(kids(base)[0]);
    expect(kids(shared)[1]).toBe(kids(state)[1]);
    // The root's children differ, so it is a new node over the case's equal style.
    expect(shared).not.toBe(base);
    expect(shared.style).toBe(base.style);
  });

  it('returns the case itself for an equal tree, and leaves a node the case does not have alone', () => {
    const base = box('r', 'a', [box('x', 'a')]);
    expect(sharedWith(base, box('r', 'a', [box('x', 'a')]))).toBe(base);
    const added = box('z', 'a');
    const shared = sharedWith(base, box('r', 'a', [box('x', 'a'), added]));
    expect(kids(shared)[1]).toBe(added);
    expect(kids(shared)[0]).toBe(kids(base)[0]);
  });

  it('shares nothing a value outside plain objects and arrays holds, unless it is the same value', () => {
    const m = new Map([['k', 1]]);
    const base = { ...box('r', 'a'), style: { display: 'block', extra: new Map([['k', 1]]) } } as unknown as LayoutBox;
    const state = { ...box('r', 'a'), style: { display: 'block', extra: new Map([['k', 1]]) } } as unknown as LayoutBox;
    expect(sharedWith(base, state)).toBe(state);
    const withSame = { ...box('r', 'a'), style: { display: 'block', extra: m } } as unknown as LayoutBox;
    expect(sharedWith({ ...withSame }, withSame).style).toBe(withSame.style);
  });
});

describe('sharedProgram', () => {
  const program = (color: string): NativeProgram => ({ version: '1', backend: 'uikit', root: box('r', color, [box('x', 'a')]), rootFontSize: 16, nodes: [{ id: 'x', writes: [] }] } as unknown as NativeProgram);

  it("is made once per state program and case program, and holds the case's objects each time it is asked against another case", () => {
    const state = program('b');
    const first = program('a');
    const second = program('a');
    const once = sharedProgram(first, state);
    expect(sharedProgram(first, state)).toBe(once);
    expect(kids(once.root)[0]).toBe(kids(first.root)[0]);
    expect(once.nodes[0]).toBe(first.nodes[0]);
    const again = sharedProgram(second, state);
    expect(kids(again.root)[0]).toBe(kids(second.root)[0]);
    expect(again.nodes[0]).toBe(second.nodes[0]);
    expect(again).toEqual(state);
  });

  it('planted: a state program shared with one case is given again for another, holding the first case objects', () => {
    const state = program('b');
    const first = program('a');
    const second = program('a');
    sharedProgram(first, state);
    const again = sharedProgram(second, state, { stateProgramBaseIgnored: true });
    expect(again.nodes[0]).not.toBe(second.nodes[0]);
    expect(again.nodes[0]).toBe(first.nodes[0]);
  });
});
