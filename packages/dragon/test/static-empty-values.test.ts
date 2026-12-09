// A value Dragon refuses in a rule only for statically empty parts changes nothing: with no host the rule matches nothing,
// and with one its selector is refused. Tailwind's preflight writes ::-webkit-date-and-time-value { min-height: 1lh }.
import { describe, expect, it } from 'vitest';
import type { AttributeBinding, Origin, SourceRef, TreeNode } from '../src/index.ts';
import { createProjectWith, NO_FAULTS } from '../src/internal.ts';
import { always, DOC, inputFor, staticClass } from './helpers.ts';

const PREFLIGHT = '::-webkit-date-and-time-value { min-height: 1lh; text-align: inherit; }';
const LH = 'min-height: 1lh is unsupported: it is the used line height';

function el(ref: SourceRef, id: string, tag: string, classes: string[] = [], type: string | null = null): TreeNode {
  const origin: Origin = { kind: 'authored', span: { source: ref, start: 0, end: 0 } };
  const attributes: AttributeBinding[] = type === null ? [] : [{ name: 'type', value: [{ when: always, value: type }], origin }];
  return { kind: 'element', id, tag, classes: classes.map((name) => staticClass({ owner: DOC, sheet: 's', name }, origin)), attributes, children: [], origin };
}

const messages = (css: string, body: (r: SourceRef) => TreeNode[]): string[] =>
  createProjectWith({ projectId: 'test', targets: { ios: { minimum: '15.0' }, android: { minSdk: 31 }, web: {} } }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' })
    .compile(inputFor(`body { font-family: Ahem; } .a { width: 10px; height: 10px; } ${css}`, body)).diagnostics.map((d) => `${d.code} ${String(d.target)} ${d.message}`);
const plain = (r: SourceRef): TreeNode[] => [el(r, 'a', 'div', ['a'])];

describe('a refused value in a rule only for statically empty parts', () => {
  it('is not reported where no element hosts the part: preflight\'s date field rule, bare, in @layer and in @media', () => {
    expect(messages(PREFLIGHT, plain)).toEqual([]);
    expect(messages(`@layer base { ${PREFLIGHT} }`, plain)).toEqual([]);
    expect(messages(`@media (min-width: 1px) { ${PREFLIGHT} }`, plain)).toEqual([]);
    expect(messages('::-webkit-inner-spin-button, ::-webkit-date-and-time-value { min-height: 1lh; }', plain)).toEqual([]);
    expect(messages(`@supports (display: grid) { ${PREFLIGHT} }`, plain)).toEqual([]);
    expect(messages('.a::-webkit-date-and-time-value { min-height: 1lh; @media (min-width: 1px) { min-height: 2lh; } }', plain)).toEqual([]);
  });

  it('has a host check that sees every element Chrome gives the part: an input with a list attribute, which Chrome gives a picker indicator, is refused', () => {
    const m = messages('::-webkit-calendar-picker-indicator { min-height: 1lh; }', (r) => {
      const input = el(r, 'l', 'input', [], 'text') as TreeNode & { attributes: AttributeBinding[] };
      return [{ ...input, attributes: [...input.attributes, { name: 'list', value: [{ when: always, value: 'd' }], origin: input.origin }] }];
    });
    expect(m.filter((x) => x.startsWith('DRAGON_UNSUPPORTED_ATTRIBUTE') && x.includes('list'))).toHaveLength(1);
  });

  it('leaves the selector refused where an element hosts the part, for each date and time type', () => {
    for (const type of ['date', 'time', 'datetime-local', 'month', 'week']) {
      const m = messages(PREFLIGHT, (r) => [el(r, 'd', 'input', [], type)]);
      expect(m, type).toEqual([expect.stringMatching(new RegExp(`^DRAGON_UNSUPPORTED_SELECTOR null ::-webkit-date-and-time-value is accepted only when no element can host it, but d may: <input type=${type}>`))]);
    }
  });

  it('is still reported on ::backdrop, which a host that presents the top layer lays out, and beside an ordinary selector', () => {
    expect(messages('::backdrop { min-height: 1lh; }', plain)).toEqual([expect.stringContaining(LH)]);
    expect(messages('.a, ::-webkit-date-and-time-value { min-height: 1lh; }', plain)).toEqual([expect.stringContaining(LH)]);
    expect(messages('.a::-webkit-date-and-time-value, .a::before { min-height: 1lh; }', plain)).toEqual([expect.stringContaining(LH)]);
    expect(messages('.a { min-height: 1lh; }', plain)).toEqual([expect.stringContaining(LH)]);
  });

  it('keeps a value Chrome itself drops as invalid', () => {
    const m = messages('::-webkit-date-and-time-value { min-height: red; }', plain);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatch(/^DRAGON_CSS_INVALID_VALUE /);
  });
});
