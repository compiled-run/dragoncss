// Fixture group color-functions (COL4): color-mix() in each interpolation space and hue method, nested; relative colours with calc()
// channels and alpha; and absolute lab(), oklch(), hwb() and color() colours, as backgrounds, borders and Ahem text, both directions.
// Chrome 145 paints each one's 8-bit sRGB clamp (css/color-space.ts). The reject: reject-color-lab, a translucent colour outside sRGB.
import type { FixtureSpec } from '../fixtures.ts';
import { both, layout } from './define.ts';

export const COLOR_FUNCTIONS: readonly FixtureSpec[] = [
  both('color-functions'),
  // css-color-5 §2: currentcolor inside color-mix() and a relative colour, resolved on each element against its color (its parent's in
  // color itself).
  both('color-currentcolor-mix'),
  // Tailwind's preflight ::placeholder rule, color-mix(in oklab, currentcolor 50%, transparent), on a text field: left to right only,
  // as an inline text field is laid out only in a left-to-right line.
  layout('color-currentcolor-placeholder'),
];
