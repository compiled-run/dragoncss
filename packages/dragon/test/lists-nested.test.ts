// html.css's nested-list rules (resolve.ts applyNestedLists): a list inside lists at any depth has no block margins, and an
// unordered one takes circle, then square, markers. The values are Chrome 145's computed ones (getComputedStyle on each shape).
import { describe, expect, it } from 'vitest';
import type { ElementNode, Origin, SourceRef, TreeNode } from '../src/index.ts';
import { createProjectWith, NO_FAULTS } from '../src/internal.ts';
import { nestedListContext } from '../src/analysis/resolve.ts';
import { userAgentContexts as darwin } from '../src/ua/chrome-145.darwin-arm64.generated.ts';
import { userAgentContexts as darwinDark } from '../src/ua/chrome-145.darwin-arm64.dark.generated.ts';
import { userAgentContexts as linux } from '../src/ua/chrome-145.linux-x64.generated.ts';
import { userAgentContexts as linuxDark } from '../src/ua/chrome-145.linux-x64.dark.generated.ts';
import { DOC, explainOne, inputFor, staticClass, text } from './helpers.ts';

const at = (...tags: string[]): { tag: string }[] => tags.map((tag) => ({ tag }));

describe('the captured user-agent contexts', () => {
  // computed-checks.ts skips its context refusal for every list inside a list, since applyNestedLists models those rules: a capture
  // that names another context for another tag must bring its own model first.
  it('name only the nested-list rules applyNestedLists models, on every dataset', () => {
    for (const [name, contexts] of [['darwin-arm64', darwin], ['darwin-arm64 dark', darwinDark], ['linux-x64', linux], ['linux-x64 dark', linuxDark]] as const) {
      const named = Object.entries(contexts).filter(([, c]) => c.length > 0).map(([tag, c]) => [tag, [...c].sort()]);
      expect(named, name).toEqual([['ul', ['dl', 'ol', 'ul']], ['ol', ['dl', 'ol', 'ul']], ['dl', ['dl', 'ol', 'ul']]]);
    }
  });
});

describe('where a list sits among lists', () => {
  it('reaches a list of dir, dl, menu, ol or ul with any of them among its ancestors, through li and div', () => {
    expect(nestedListContext('ul', at('body', 'div'))).toBe('');
    expect(nestedListContext('div', at('ul', 'li'))).toBe('');
    for (const tag of ['ul', 'ol', 'dl']) {
      expect(nestedListContext(tag, at('ul', 'li')), tag).toBe('1');
      expect(nestedListContext(tag, at('ol', 'div')), tag).toBe('1');
      // A dl around it drops the margins but is no list the marker step counts.
      expect(nestedListContext(tag, at('dl', 'dd')), tag).toBe('0');
      expect(nestedListContext(tag, at('ul', 'li', 'ol', 'li', 'menu', 'li')), tag).toBe('2');
    }
  });
});

const project = () => createProjectWith({ projectId: 'test', targets: { ios: { minimum: '15.0' }, web: {} } }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' });

function el(ref: SourceRef, id: string, tag: string, classes: string[] = [], children: TreeNode[] = []): ElementNode {
  const origin: Origin = { kind: 'authored', span: { source: ref, start: 0, end: 0 } };
  return { kind: 'element', id, tag, classes: classes.map((name) => staticClass({ owner: DOC, sheet: 's', name }, origin)), attributes: [], children, origin };
}

const messages = (css: string, body: (r: SourceRef) => TreeNode[]): string[] => project().compile(inputFor(css, body)).diagnostics.map((d) => `${d.code} ${String(d.target)} ${d.message}`);
const nested = (r: SourceRef, cls: string[]): TreeNode[] => [el(r, 'outer', 'ul', cls, [el(r, 'oli', 'li', cls, [text(r, 't1', 'X'), el(r, 'inner', 'ul', cls, [el(r, 'ili', 'li', cls, [text(r, 't2', 'X')])])])])];

describe('a list inside a list', () => {
  it('is no longer refused for the user-agent rule Dragon did not model', () => {
    const out = messages('body { font-family: Ahem; } .n { list-style: none; }', (r) => nested(r, ['n']));
    expect(out.filter((m) => m.includes("Chrome's user-agent stylesheet has a rule for"))).toEqual([]);
  });

  it('takes a circle marker one list deep, which iOS refuses by name as before for an author circle', () => {
    const out = messages('body { font-family: Ahem; }', (r) => nested(r, []));
    expect(out.some((m) => m.includes('display: list-item on <li> ili generates a circle marker') && m.includes('ios'))).toBe(true);
    expect(out.some((m) => m.includes('<li> oli generates a circle marker'))).toBe(false);
  });

  it('resolves circle one list deep and square two deep, a 0 block margin, and decimal for an ol, as Chrome computes them', () => {
    const deep = (r: SourceRef): TreeNode[] => [el(r, 'a', 'ul', [], [el(r, 'ali', 'li', [], [el(r, 'b', 'ol', [], [el(r, 'bli', 'li', [], [el(r, 'c', 'ul', [], [el(r, 'cli', 'li', [], [text(r, 't', 'X')])])])])])])];
    const c = project().compile(inputFor('body { font-family: Ahem; }', deep));
    const value = (node: string, p: string): string => explainOne(c, 'web', node, p).value;
    expect(['a', 'b', 'c'].map((n) => [value(n, 'list-style-type'), value(n, 'margin-top'), value(n, 'margin-bottom')])).toEqual([['disc', '16px', '16px'], ['decimal', '0px', '0px'], ['square', '0px', '0px']]);
    // A list item inherits its list's marker type.
    expect(value('cli', 'list-style-type')).toBe('square');
    const one = project().compile(inputFor('body { font-family: Ahem; }', (r) => nested(r, [])));
    expect(explainOne(one, 'web', 'inner', 'list-style-type').value).toBe('circle');
  });

  it('gives revert the nested rule\'s value, and a presentational hint or the list-style shorthand beats it', () => {
    const c = project().compile(inputFor('body { font-family: Ahem; } .r { margin: revert; } .i { list-style: inside; }', (r) => [el(r, 'outer', 'ul', [], [el(r, 'oli', 'li', [], [el(r, 'rev', 'ul', ['r']), el(r, 'ins', 'ul', ['i'])])])]));
    expect(explainOne(c, 'web', 'rev', 'margin-top').value).toBe('0px');
    expect(explainOne(c, 'web', 'ins', 'list-style-type').value).toBe('disc');
  });

  it('keeps an author list-style-type and margin over the user-agent rule', () => {
    const out = messages('body { font-family: Ahem; } .d { list-style-type: disc; margin: 4px 0; }', (r) => nested(r, ['d']));
    expect(out.filter((m) => m.includes('circle marker'))).toEqual([]);
  });
});
