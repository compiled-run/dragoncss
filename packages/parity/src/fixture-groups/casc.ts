// Fixture group casc: cascade breadth. @supports decided at build time as Chrome 145 decides it (css-conditional-3 §6), and the
// CSS-wide keywords initial, revert and revert-layer (css-cascade-5 §7.3, §7.4); the forms Dragon cannot decide are refused.
import type { FixtureSpec } from '../fixtures.ts';
import { both, reject } from './define.ts';

export const CASC: readonly FixtureSpec[] = [
  both('casc-supports'),
  // Tailwind 4.3.3's @supports preludes: (not (a)) or (b) at the top level, in @layer and nested, an operand that settles and/or
  // whatever an undecided one is, and a property Chrome does not know (-webkit-hyphens), which is not supported.
  both('casc-supports-tailwind'),
  both('casc-css-wide'),
  // all (css-cascade-5 §3.2): each CSS-wide keyword on every property but direction, unicode-bidi and the custom properties; text
  // under all: unset joins its parent's line, and a declaration after all wins over it.
  both('casc-all'),
  // css-nesting-1: nested rules read through &, relative ones with and without a leading combinator, nesting in nesting, and
  // declarations after a nested rule, which match as the parent does.
  both('casc-nesting'),
  // css-nesting-1 §3.3: @media and @supports nested in a style rule, with declarations and nested rules inside, and nested in each other.
  both('casc-nesting-media'),
  // Properties Chrome 145 does not know (css/chrome-dropped.ts), as Tailwind writes them: each declaration is dropped and changes nothing.
  both('syntax-vendor-dropped'),
  // css-syntax-3 §4.3.2: a preserved /*! */ comment (Tailwind's banner) at the top level, in @layer, @media and @supports blocks,
  // between declarations and in a nested rule is no CSS at all.
  both('syntax-preserved-comments'),
  reject('reject-supports-selector', 'DRAGON_UNSUPPORTED_AT_RULE', '@supports selector(a > b) { .a { width: 20px; } }', '@supports selector(a > b) in the stylesheet is not supported: selector() is not evaluated'),
  reject('reject-supports-unknown-property', 'DRAGON_UNSUPPORTED_AT_RULE', '@supports (foo: bar) { .a { width: 20px; } }', '@supports (foo: bar) in the stylesheet is not supported: Dragon cannot tell whether Chrome keeps (foo: bar)'),
  reject('reject-supports-mixed-operators', 'DRAGON_UNSUPPORTED_AT_RULE', '@supports (display: flex) and (width: 1px) or (height: 1px) { .a { width: 20px; } }', '@supports (display: flex) and (width: 1px) or (height: 1px) in the stylesheet is not supported: "and" and "or" mixed without parentheses'),
  reject('reject-supports-legacy-value', 'DRAGON_UNSUPPORTED_AT_RULE', '@supports not (height: -webkit-fill-available) { .a { height: 9px; } }', '@supports not (height: -webkit-fill-available) in the stylesheet is not supported: Dragon cannot tell whether Chrome keeps (height: -webkit-fill-available)'),
  reject('reject-supports-unproven-value', 'DRAGON_UNSUPPORTED_AT_RULE', '@supports (text-align: match-parent) { .a { height: 9px; } }', '@supports (text-align: match-parent) in the stylesheet is not supported: Dragon cannot tell whether Chrome keeps (text-align: match-parent)'),
  reject('reject-supports-in-rule', 'DRAGON_UNSUPPORTED_AT_RULE', '@supports (display: flex) { width: 20px; }', '@supports in a rule block is not supported'),
];
