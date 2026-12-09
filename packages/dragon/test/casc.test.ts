// CASC: @supports decided at build time (css/at-rules/supports.ts) and revert / revert-layer rolled back to the user-agent origin
// (analysis/resolve.ts). packages/parity's casc group proves both against Chrome 145; these pin the decisions and refusals.
import { describe, expect, it } from 'vitest';
import type { Compiled, FrontEndResult } from '../src/index.ts';
import type { CompilerFaults } from '../src/internal.ts';
import { createProjectWith, NO_FAULTS } from '../src/internal.ts';
import { evaluateSupports, parseSupportsCondition } from '../src/css/at-rules/supports.ts';
import { parseStylesheet } from '../src/css/stylesheet.ts';
import type { Diagnostic } from '../src/types.ts';
import type { LinkedElement, LinkedText } from '../src/analysis/link.ts';
import { usedKeys } from '../src/analysis/context.ts';
import { resolveTree } from '../src/analysis/resolve.ts';
import { referenceDataset } from '../src/ua/datasets.ts';
import { div, expectCatalogued, explainOne, inputFor, spanTextOf, text } from './helpers.ts';

type K = 'ios' | 'android' | 'web';
const compile = (css: string, opts: { faults?: CompilerFaults; profiles?: 'enforce' | 'derive'; tag?: string } = {}): { input: FrontEndResult; c: Compiled<K> } => {
  const input = inputFor(`body { margin: 0; } ${css}`, (r) => [{ ...div(r, 'a', ['a']), tag: opts.tag ?? 'div' }]);
  const project = createProjectWith({ projectId: 'test', targets: { ios: { minimum: '15.0' }, android: { minSdk: 31 }, web: {} } }, { faults: opts.faults ?? NO_FAULTS, profiles: opts.profiles ?? 'derive', direction: 'ltr' });
  return { input, c: project.compile(input) };
};
const value = (c: Compiled<K>, property: string): string => explainOne(c, 'web', 'a', property).value;
const decide = (prelude: string): boolean | string => {
  const c = parseSupportsCondition(prelude);
  return typeof c === 'string' ? `undecided: ${c}` : evaluateSupports(c);
};

describe('@supports conditions', () => {
  it('a declaration Chrome keeps holds and one it drops does not, through not, and, or and nested parentheses', () => {
    expect(decide('(display: flex)')).toBe(true);
    expect(decide('(width: 1px 2px)')).toBe(false);
    expect(decide('not (color: 12px)')).toBe(true);
    expect(decide('(display: flex) and (color: 12px)')).toBe(false);
    expect(decide('(width: 1px 2px) or (margin-left: 3px)')).toBe(true);
    expect(decide('((display: block))')).toBe(true);
    expect(decide('(not (display: block))')).toBe(false);
    expect(decide('(DISPLAY: Flex)')).toBe(true);
    expect(decide('(color: red !important)')).toBe(true);
    expect(decide('(--x: 1)')).toBe(true);
    expect(decide('(width: var(--w))')).toBe(true);
    expect(decide('(width: 1px 2px)')).toBe(false);
    expect(decide('(display: flex) AND (width: 1px) and (height: 2px)')).toBe(true);
  });

  it('a form Dragon does not evaluate is undecided, with the reason', () => {
    expect(decide('selector(a > b)')).toBe('undecided: selector() is not evaluated');
    expect(decide('font-tech(color-COLRv1)')).toBe('undecided: font-tech() is not evaluated');
    expect(decide('display: grid')).toBe('undecided: "display" is not a parenthesized condition or declaration');
    expect(decide('(x)')).toBe('undecided: "(x)" is <general-enclosed>, which Dragon does not evaluate');
    expect(decide('(width: 1px) and (height: 1px) or (color: red)')).toBe('undecided: "and" and "or" mixed without parentheses');
    expect(decide('(display: flex)and (width: 1px)')).toBe('undecided: an operator without white space before it');
    expect(decide('not(display: flex)')).toBe('undecided: not() is not evaluated');
    expect(decide('(display: flex) and')).toBe('undecided: "and" not followed by white space');
    expect(decide('')).toBe('undecided: an empty condition');
    // A kept value is trusted only when a web profile row proves it: the grammar lists values Chrome 145 has not shipped.
    for (const decl of ['text-align: match-parent', 'text-align: justify-all', 'display: inline-table', 'transition: opacity 1s']) {
      expect(decide(`(${decl})`), decl).toMatch(/^Dragon cannot tell whether Chrome keeps .* is not a value Dragon has proven Chrome 145 keeps\)$/);
    }
    // GRID G1a's fixtures prove display: grid on web, so it is no longer such a value.
    expect(decide('(display: grid)')).toBe(true);
    // A grammar naming a type it does not define is undecided, not a crash.
    expect(decide('(width: calc-size(auto, size))')).toMatch(/names a type it does not define/);
    // A dropped value is trusted only when the grammar lists every keyword in it: Chrome keeps legacy keywords the grammar lacks.
    for (const decl of ['overflow: overlay', 'text-align: -webkit-center', 'color: -webkit-link', 'position: -webkit-sticky', 'width: foo']) {
      const keyword = (decl.split(': ')[1] as string);
      expect(decide(`not (${decl})`), decl).toBe(`Dragon cannot tell whether Chrome keeps (${decl}) (Chrome may keep "${keyword}" for ${decl.split(':')[0]}, a keyword the CSS grammar Dragon checks does not list)`);
    }
    // Chrome's prefixed sizing keywords are in the grammar now (css/size-keywords.ts): -webkit-fill-available computes to stretch,
    // which web rows prove for height, so Chrome keeps it.
    expect(decide('not (height: -webkit-fill-available)')).toBe(false);
    expect(decide('(foo: bar)')).toMatch(/^Dragon cannot tell whether Chrome keeps \(foo: bar\) \(foo is not supported/);
    // A decided operand settles the condition whatever an undecided one is: a false one an "and", a true one an "or" (Chrome's
    // answer cannot change). Tailwind's preflight relies on it: (not (-webkit-appearance: -apple-pay-button)) or (contain-intrinsic-size: 1px).
    expect(decide('(width: 1px 2px) and (foo: bar)')).toBe(false);
    expect(decide('(display: flex) or (foo: bar)')).toBe(true);
    expect(decide('not ((width: 1px 2px) and (foo: bar))')).toBe(true);
    expect(decide('(not (-webkit-appearance: -apple-pay-button)) or (contain-intrinsic-size: 1px)')).toBe(true);
    // Otherwise an undecided operand still refuses it.
    expect(decide('(display: flex) and (foo: bar)')).toMatch(/^Dragon cannot tell whether Chrome keeps \(foo: bar\)/);
    expect(decide('(width: 1px 2px) or (foo: bar)')).toMatch(/^Dragon cannot tell whether Chrome keeps \(foo: bar\)/);
    expect(decide('not ((display: flex) and (foo: bar))')).toMatch(/^Dragon cannot tell whether Chrome keeps \(foo: bar\)/);
  });
});

describe('@supports in a stylesheet', () => {
  it('a true condition keeps its rules as plain rules, and a false one drops them without a diagnostic', () => {
    const { c } = compile('.a { width: 10px; } @supports (display: flex) { .a { width: 20px; } } @supports (width: 1px 2px) { .a { height: 9px; } }');
    expect(c.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    expect(value(c, 'width')).toBe('20px');
    expect(value(c, 'height')).toBe('auto');
  });

  it('a prelude css-tree cannot parse is read as written: (not (a)) or (b) at the top level, in @layer and nested in a rule', () => {
    // css-tree's prelude location drops the outer parentheses of such a prelude, which made it "not one condition after not".
    const tw = '(not (-webkit-appearance: -apple-pay-button)) or (contain-intrinsic-size: 1px)';
    for (const css of [
      `.a { width: 10px; } @supports ${tw} { .a { width: 20px; } }`,
      `@layer base { .a { width: 10px; } @supports ${tw} { .a { width: 20px; } } }`,
      `.a { width: 10px; @supports ${tw} { width: 20px; } }`,
      `.a { width: 10px; } @supports ((display: block)) or (width: 1px 2px) { .a { width: 20px; } }`,
    ]) {
      const { c } = compile(css);
      expect(c.diagnostics.filter((d) => d.severity !== 'info'), css).toEqual([]);
      expect(value(c, 'width'), css).toBe('20px');
    }
  });

  it('a comment in a prelude is white space: @layer and @supports read as without it (#895 review)', () => {
    for (const css of [
      '@layer base /* x */ { .a { width: 20px; } }',
      '@layer /* x */ base { .a { width: 20px; } }',
      '@layer a, b /* t; */ ; @layer b { .a { width: 20px; } }',
      '@layer components /* utilities */ { .a { width: 20px; } }',
      '@supports /* c */ (display: flex) /* d */ { .a { width: 20px; } }',
      '@supports (not (-webkit-appearance: -apple-pay-button)) /* or */ or (contain-intrinsic-size: 1px) { .a { width: 20px; } }',
    ]) {
      const { c } = compile(css);
      expect(c.diagnostics.filter((d) => d.severity !== 'info'), css).toEqual([]);
      expect(value(c, 'width'), css).toBe('20px');
    }
  });

  it('"/*" inside a string in a prelude is not a comment', () => {
    const { c } = compile('@supports (content: "/*") { .a { width: 20px; } }');
    expect(c.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  });

  it('a value whose grammar names a type it does not define is refused in a style rule, not a crash', () => {
    const { c } = compile('.a { width: calc-size(auto, size); }', { profiles: 'enforce' });
    expect(c.diagnostics.map((d) => [d.code, /names a type it does not define/.test(d.message)])).toEqual([['DRAGON_UNSUPPORTED_VALUE', true]]);
  });

  it('a false condition\'s rules are never analysed: a refused value inside it reports nothing', () => {
    const { c } = compile('@supports not (display: block) { .a { foo: bar; width: 1px 2px; } }');
    expect(c.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  });

  it('a true condition\'s rules keep their order in the cascade, and !important inside it wins', () => {
    const { c } = compile('@supports (width: 1px) { .a { width: 35px !important; height: 3px; } } .a { width: 36px; height: 4px; }');
    expect(value(c, 'width')).toBe('35px');
    expect(value(c, 'height')).toBe('4px');
  });

  it('@supports inside @media keeps the @media condition, and @media inside @supports too', () => {
    const css = '@media (min-width: 1px) { @supports (display: flex) { .a { width: 30px; } } } @supports (display: flex) { @media (min-width: 2px) { .a { height: 31px; } } }';
    const diagnostics: Diagnostic[] = [];
    const rules = parseStylesheet(css, { source: { uri: 'test', revision: 'r', hash: 'h' }, start: 0, end: css.length }, { id: 's', owner: 'o', scope: 'document' }, 0, diagnostics);
    expect(diagnostics).toEqual([]);
    expect(rules.map((r) => [r.declarations.map((d) => d.text), (r.condition ?? []).map((c) => c.text)])).toEqual([[['30px'], ['(min-width: 1px)']], [['31px'], ['(min-width: 2px)']]]);
  });

  for (const [css, span, message] of [
    ['@supports selector(a > b) { .a { width: 20px; } }', '@supports selector(a > b) { .a { width: 20px; } }', '@supports selector(a > b) in the stylesheet is not supported: selector() is not evaluated'],
    ['.a { @supports (display: flex); }', '@supports (display: flex);', '@supports in a rule block is not supported in milestone 1'],
    ['@supports (display: flex);', '@supports (display: flex);', '@supports in the stylesheet is not supported in milestone 1'],
  ] as const) {
    it(`refuses ${css}`, () => {
      const { input, c } = compile(css, { profiles: 'enforce' });
      const refusals = c.diagnostics.filter((d) => d.code === 'DRAGON_UNSUPPORTED_AT_RULE');
      expect(refusals.length).toBe(1);
      expect(refusals[0]?.message.startsWith(message), refusals[0]?.message).toBe(true);
      expect(spanTextOf(input, refusals[0] as (typeof refusals)[number])).toBe(span);
      expectCatalogued(c.diagnostics);
    });
  }

  it('planted fault supportsConditionIgnored applies a false condition\'s rules', () => {
    const css = '.a { width: 10px; } @supports (width: 1px 2px) { .a { width: 90px; } }';
    expect(value(compile(css).c, 'width')).toBe('10px');
    expect(value(compile(css, { faults: { ...NO_FAULTS, supportsConditionIgnored: true } }).c, 'width')).toBe('90px');
  });
});

describe('revert and revert-layer', () => {
  it('roll an author declaration back to the user-agent value: a p\'s margins, a div\'s display', () => {
    const p = compile('.a { margin: 0; display: flex; } .a { margin: revert; display: revert-layer; }', { tag: 'p' }).c;
    expect(value(p, 'margin-top')).toBe('16px');
    expect(value(p, 'margin-left')).toBe('0px');
    expect(value(p, 'display')).toBe('block');
    const d = compile('.a { display: flex; padding: 3px; } .a { display: revert; padding: revert; }').c;
    expect(value(d, 'display')).toBe('block');
    expect(value(d, 'padding-top')).toBe('0px');
  });

  it('an inherited property with no user-agent value takes the parent\'s, as unset does', () => {
    const { c } = compile('body { color: #123456; } .a { color: #654321; } .a { color: revert; }');
    expect(value(c, 'color')).toBe('rgb(18, 52, 86)');
  });

  it('explain reports a reverted value as the user agent one', () => {
    const { c } = compile('.a { display: flex; } .a { display: revert; }');
    expect(explainOne(c, 'web', 'a', 'display').cascade).toBe('user-agent');
  });

  it('planted fault revertAsUnset: a p\'s reverted margin falls to its initial 0', () => {
    const css = '.a { margin: 0; } .a { margin: revert; }';
    expect(value(compile(css, { tag: 'p', faults: { ...NO_FAULTS, revertAsUnset: true } }).c, 'margin-top')).toBe('0px');
  });
});

describe('all', () => {
  const codes = (c: Compiled<K>): string[] => c.diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.code} ${String(d.target)}`);
  it('sets every longhand but direction to its CSS-wide keyword, and a later declaration wins over it', () => {
    const css = '.a { all: UNSET; }';
    const d = parseStylesheet(css, { source: { uri: 's.css', revision: '', hash: '' }, start: 0, end: css.length }, { id: 'sheet', owner: 'o', scope: 'document' }, 0, [])[0]?.declarations[0];
    expect(d?.property).toBe('all');
    expect(d?.longhands.some((lh) => lh.property === 'direction')).toBe(false);
    expect(d?.longhands.some((lh) => lh.property === 'display')).toBe(true);
    expect(new Set(d?.longhands.map((lh) => JSON.stringify(lh.value)))).toEqual(new Set([JSON.stringify({ kind: 'keyword', value: 'unset' })]));
    expect([...(d?.animation?.longhands.values() ?? [])].every((l) => l.kind === 'wide' && l.keyword === 'unset')).toBe(true);
    const { c } = compile('.a { width: 20px; color: #ff0000; direction: rtl; } .a { all: initial; color: #00ff00; }');
    expect(value(c, 'width')).toBe('auto');
    expect(value(c, 'display')).toBe('inline');
    expect(value(c, 'color')).toBe('rgb(0, 255, 0)');
    expect(value(c, 'direction')).toBe('rtl');
  });
  it('takes only a CSS-wide keyword, and refuses var()', () => {
    expect(codes(compile('.a { all: red; }').c)).toEqual(['DRAGON_CSS_INVALID_VALUE null']);
    expect(codes(compile('.a { all: initial initial; }').c)).toEqual(['DRAGON_CSS_INVALID_VALUE null']);
    expect(codes(compile('.a { all: var(--k); }').c)).toEqual(['DRAGON_UNSUPPORTED_VALUE null']);
  });
  it('a longhand a later declaration of the same rule overrides needs no support, unless it is the more important one', () => {
    const refused = (css: string): string[] => compile(css, { profiles: 'enforce' }).c.diagnostics.filter((d) => d.code === 'DRAGON_UNSUPPORTED_VALUE' && d.message.startsWith('font-family: initial')).map((d) => String(d.target));
    expect(refused('.a { font-family: initial; }').sort()).toEqual(['android', 'ios', 'web']);
    expect(refused('.a { all: initial; font-family: Ahem; }')).toEqual([]);
    expect(refused('.a { all: initial !important; font-family: Ahem !important; }')).toEqual([]);
    expect(refused('.a { all: initial !important; font-family: Ahem; }').sort()).toEqual(['android', 'ios', 'web']);
    expect(refused('.a { font-family: Ahem; } .a { all: initial; }').sort()).toEqual(['android', 'ios', 'web']);
  });
  it('leaves unicode-bidi alone, as Chrome 145 does', () => {
    const { c } = compile('.a { unicode-bidi: isolate; } .a { all: unset; }');
    expect(value(c, 'unicode-bidi')).toBe('isolate');
  });
});

describe('CSS-wide keywords against the support profiles (CASC)', () => {
  // The probe of coverage-rank: text inside the element, so text longhands are checked where their values reach.
  const errors = (css: string): string[] => {
    const input = inputFor(`body { margin: 0; } ${css}`, (r) => [div(r, 'p', ['p'], [div(r, 'a', ['a'], [text(r, 't', 'Hi')])])]);
    const project = createProjectWith({ projectId: 'test', targets: { ios: { minimum: '15.0' }, android: { minSdk: 31 }, web: {} } }, { faults: NO_FAULTS, profiles: 'enforce', direction: 'ltr', rootFont: 'ahem' });
    return project.compile(input).diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.code} ${String(d.target)} ${d.message}`);
  };
  it('all: unset, revert and inherit compile on every target where each longhand keeps or takes a proven value', () => {
    for (const kw of ['unset', 'revert', 'inherit']) expect(errors(`.a { all: ${kw}; }`), kw).toEqual([]);
  });
  it('a keyword that leaves the value unchanged needs no row: position: initial on a block is static', () => {
    expect(errors('.a { position: initial; top: initial; margin: initial; }')).toEqual([]);
  });
  it('a keyword is checked as the value it computes to in its own context', () => {
    // width: inherit takes the body's auto here, which no declaration needs; from a px width it takes a proven px width.
    expect(errors('body { width: 50px; } .a { width: inherit; }')).toEqual([]);
  });
  it('an inherited border or outline width is 0 where the parent style is none, as Chrome 145 computes it', () => {
    // A 3px medium border here would draw on native where Chrome draws none.
    expect(errors('.p { display: flex; } .a { border-top-style: solid; border-top-width: inherit; }')).toEqual([]);
    expect(value(compile('body { border-top-width: 5px; outline-width: 5px; } .a { border-top-style: solid; border-top-width: inherit; outline-style: solid; outline-width: inherit; }').c, 'border-top-width')).toBe('0px');
    expect(value(compile('body { border-top-width: 5px; border-top-style: solid; } .a { border-top-width: inherit; }').c, 'border-top-width')).toBe('5px');
  });
  it('a keyword is not unchanged where a later UA pass sets the longhand: font-weight: unset on h1', () => {
    const SRC = { uri: 's.css', revision: 'r', hash: 'h' };
    const css = 'h1 { font-weight: unset; } div { font-weight: unset; }';
    const rules = parseStylesheet(css, { source: SRC, start: 0, end: css.length }, { id: 'sheet', owner: 'o', scope: 'document' }, 0, [], [], [], [], [], NO_FAULTS, []);
    const origin = { kind: 'unlocated', reason: 'test' } as const;
    const el = (id: string, tag: string, children: (LinkedElement | LinkedText)[] = []): LinkedElement => ({
      kind: 'element', address: id, instance: 'doc', owner: 'App', tag, classes: [], attributes: new Map(), children, node: { kind: 'element', id, tag, classes: [], attributes: [], children: [], origin },
    });
    const txt = (id: string): LinkedText => ({ kind: 'text', address: id, instance: 'doc', owner: 'App', text: 'Hi', node: { kind: 'text', id, text: 'Hi', origin } });
    const root = resolveTree(el('html', 'html', [el('body', 'body', [el('h', 'h1', [txt('ht')]), el('d', 'div', [txt('dt')])])]), rules, NO_FAULTS, { direction: 'ltr', rootFont: 'ahem', ua: referenceDataset() });
    const unchanged = (address: string): boolean | undefined => usedKeys(root).find((u) => u.address === address && u.property === 'font-weight')?.resolved?.unchanged;
    expect(unchanged('ht')).toBe(false);
    expect(unchanged('dt')).toBe(true);
  });
  it('a keyword that computes to an unsupported value is refused, naming the value', () => {
    const e = errors('.a { all: initial; }');
    for (const t of ['ios', 'android', 'web']) {
      expect(e, t).toContainEqual(expect.stringMatching(new RegExp(`^DRAGON_UNSUPPORTED_VALUE ${t} font-family: initial \\(set by all: initial\\) on \\S+ computes to Times, which is unsupported`)));
    }
  });
});

describe('css-nesting-1', () => {
  it('a nested rule reads & as :is() of its parent list, relative ones as descendants or after their combinator', () => {
    const { c } = compile('.a { width: 10px; & { height: 3px; } :is(body) & { width: 20px; } }');
    expect(value(c, 'width')).toBe('20px');
    expect(value(c, 'height')).toBe('3px');
    expect(value(compile('div { .a { width: 5px; } }').c, 'width')).toBe('auto');
    expect(value(compile('body { > .a { width: 6px; } }').c, 'width')).toBe('6px');
    expect(value(compile('body { div& { width: 7px; } }').c, 'width')).toBe('auto');
    expect(value(compile('.a { body & { width: 8px; } }').c, 'width')).toBe('8px');
  });
  it('a nested selector takes the specificity of :is() of the parent list', () => {
    // :is(.a, #z) .x is (1,1,0) even where .a matched, so it beats .q.r.s (0,3,0).
    const { c } = compile('body, #z { .a { width: 9px; } } .a.a.a { width: 4px; }');
    expect(value(c, 'width')).toBe('9px');
  });
  it('declarations after a nested rule keep their order', () => {
    const { c } = compile('.a { width: 1px; & { width: 2px; } width: 3px; }');
    expect(value(c, 'width')).toBe('3px');
  });
});

describe('css-nesting-1 block splitting', () => {
  it('a selector with no block is dropped up to its ";", and the declarations after it still apply', () => {
    const css = '.a { & { width: 1px; } .b; height: 4px; }';
    const diagnostics: Diagnostic[] = [];
    const rules = parseStylesheet(css, { source: { uri: 's.css', revision: '', hash: '' }, start: 0, end: css.length }, { id: 'sheet', owner: 'o', scope: 'document' }, 0, diagnostics);
    expect(diagnostics.map((d) => `${d.code} ${css.slice(d.origin.kind === 'authored' ? d.origin.span.start : 0, d.origin.kind === 'authored' ? d.origin.span.end : 0)}`)).toEqual(['DRAGON_CSS_PARSE .b']);
    expect(rules.map((r) => r.declarations.map((d) => `${d.property}: ${d.text}`))).toEqual([['height: 4px'], ['width: 1px']]);
  });
  it('an identifier item with a {} block after other tokens is a rule, and a custom property keeps its block', () => {
    const { c } = compile('.a { & { width: 1px; } div:not(.z)& { height: 5px; } --k: {x}; }');
    expect(value(c, 'height')).toBe('5px');
  });
  it('a nested rule whose selector starts with a type and a colon is a rule, alone in its block', () => {
    expect(value(compile('body { div:first-child { width: 9px; } }').c, 'width')).toBe('9px');
    expect(value(compile('body { margin-left: 1px; div:not(.z) { width: 8px; } }').c, 'width')).toBe('8px');
    expect(value(compile('body { div:is(.a) { width: 7px; } }').c, 'width')).toBe('7px');
  });
  it('a selector that ends with a combinator or has two in a row is dropped, nested or not', () => {
    for (const css of ['body { > { width: 9px; } }', 'body { & > { width: 9px; } }', 'body { .a, > { width: 9px; } }', 'body { > > .a { width: 9px; } }', 'body > { width: 9px; }', 'body > > .a { width: 9px; }', 'body ~ + .a { width: 9px; }']) {
      const diagnostics: Diagnostic[] = [];
      const rules = parseStylesheet(css, { source: { uri: 's.css', revision: '', hash: '' }, start: 0, end: css.length }, { id: 'sheet', owner: 'o', scope: 'document' }, 0, diagnostics);
      expect(diagnostics.map((d) => d.code), css).toEqual(['DRAGON_SELECTOR_DROPPED']);
      expect(rules.filter((r) => r.selectors.some((x) => x.dropped !== true)).flatMap((r) => r.declarations.map((d) => d.text)), css).toEqual([]);
    }
    expect(value(compile('body { > .a { width: 6px; } }').c, 'width')).toBe('6px');
  });
  it('a nested rule with an invalid selector is diagnosed and dropped alone, and the declarations around it are kept', () => {
    for (const css of ['.a { margin-left: 3px; .b:: { margin-left: 9px } height: 4px; }', '.a { margin-left: 3px; .a) {} height: 4px; }', '.a { margin-left: 3px; .b] {} height: 4px; }', '.a { margin-left: 3px; "x" {} height: 4px; }', '.a { margin-left: 3px; 1px {} height: 4px; }', '.a { margin-left: 3px; @ { } .b {} height: 4px; }', '.a { margin-left: 3px; .b {} margin-left 1px {} height: 4px; }', '.a { margin-left: 3px; @media (min-width: 1px) { & { .b:: {} } } height: 4px; }', '.a { margin-left: 3px; & { & { .b:: {} } } height: 4px; }']) {
      const diagnostics: Diagnostic[] = [];
      const rules = parseStylesheet(css, { source: { uri: 's.css', revision: '', hash: '' }, start: 0, end: css.length }, { id: 'sheet', owner: 'o', scope: 'document' }, 0, diagnostics);
      expect(diagnostics.map((d) => d.code), css).toEqual(['DRAGON_CSS_PARSE']);
      expect(rules[0]?.declarations.map((d) => `${d.property}: ${d.text}`), css).toEqual(['margin-left: 3px', 'height: 4px']);
    }
  });
});

describe('css-nesting-1 conditional rules', () => {
  it('@media and @supports nested in a style rule apply to the parent while they hold, with & as the parent inside', () => {
    const css = '.a { width: 1px; @media (min-width: 1px) { width: 2px; .b { height: 3px; } } }';
    const diagnostics: Diagnostic[] = [];
    const rules = parseStylesheet(css, { source: { uri: 's.css', revision: '', hash: '' }, start: 0, end: css.length }, { id: 'sheet', owner: 'o', scope: 'document' }, 0, diagnostics);
    expect(diagnostics).toEqual([]);
    expect(rules.map((r) => [r.selectors.map((x) => x.specificity.join()), r.condition?.map((c) => c.text) ?? [], r.declarations.map((d) => `${d.property}: ${d.text}`)])).toEqual([
      [['0,1,0'], [], ['width: 1px']],
      [['0,1,0'], ['(min-width: 1px)'], ['width: 2px']],
      [['0,2,0'], ['(min-width: 1px)'], ['height: 3px']],
    ]);
    expect(value(compile('.a { width: 1px; @supports (display: flex) { width: 3px; } }').c, 'width')).toBe('3px');
    expect(value(compile('.a { width: 1px; @supports (width: 1px 2px) { width: 3px; } }').c, 'width')).toBe('1px');
    expect(value(compile('body { @supports (display: flex) { > .a { width: 4px; } } }').c, 'width')).toBe('4px');
    expect(value(compile('.a { @supports (display: flex) { @supports (display: grid) { width: 5px; } } }').c, 'width')).toBe('5px');
  });
});
