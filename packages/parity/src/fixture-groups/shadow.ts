// Fixture group shadow (PNT1, css-backgrounds-3 §7.1): outer shadows (offsets, blur, spread, negative spread, several per box, a
// transparent box), shadows of rounded, pill, oval and per-corner rounded boxes (the corner correction of the spread), inset
// shadows (square, rounded, bordered, offset, full-cover), the cascade (em, rem, mm and pt lengths, currentcolor, var(), a list,
// none, inherit, and an inherited currentcolor shadow that paints in the inheriting element's color), the -webkit-box-shadow alias
// (alone, a list with inset, both orders with box-shadow, none, !important and inherit; no rounded box, which the hit lane refuses
// by name), the outer shadows of scaled and translated cards (Chrome draws them under the box's transform), the outer shadows of positioned
// boxes (a popup list over later cards and text, a relative card, a badge over an earlier positioned box), and the calibration set the
// shadow allowance is measured on (blurs 1 to 16 px, rounded, oval and inset shapes, five colours over a light and a dark
// backdrop), in both environment directions. A calculation with em, rem or a viewport unit, and a viewport unit, in a shadow is refused.
import type { FixtureSpec } from '../fixtures.ts';
import { both, reject } from './define.ts';

export const SHADOW: readonly FixtureSpec[] = [
  both('shadow-basic'),
  both('shadow-rounded'),
  both('shadow-inset'),
  both('shadow-cascade'),
  both('shadow-webkit-alias'),
  both('shadow-transform'),
  both('shadow-transform-order'),
  // COL4 shadow colours: a color-mix() ring (Tailwind's), oklch(), lab(), currentcolor of an oklch() color, and a mixed list.
  both('shadow-color-mix'),
  both('shadow-positioned'),
  both('calib-shadow-blur'),
  both('calib-shadow-colors'),
  reject('reject-shadow-calc', 'DRAGON_UNSUPPORTED_VALUE', 'calc(1em + 1px)', 'box-shadow: calc(1em + 1px) is unsupported: a calculation in a shadow is supported over px and the absolute lengths only'),
  reject('reject-shadow-viewport', 'DRAGON_UNSUPPORTED_VALUE', '1vw', 'box-shadow: 1vw is unsupported: a shadow length in a viewport unit'),
];
