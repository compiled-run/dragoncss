// The rt's oklab colour (rt-interpolate.ts) against Dragon's port of Blink's colour code (css/color-space.ts): the bytes Chrome
// paints (Color::ToSRGB, then each channel scaled to 255) and the computed serialization, over random oklab colours. The rt's
// powf is correctly rounded with five linear inputs pinned to Apple's, proven exhaustively in C on the capture host (#642).
import { describe, expect, it } from 'vitest';
import { colorRgba8, endpointColor, formatPrecision, interpolateColor, serializeColor } from '../../layout/src/rt-interpolate.ts';
import { NO_RT_FAULTS } from '../../layout/src/rt-easing.ts';
import { BlinkColor, chromeFixedPrecision } from '../src/css/color-space.ts';

const f = Math.fround;
let seed = 7;
const random = (): number => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

describe('the rt oklab colour equals Blink', () => {
  it('paints the bytes and writes the text of BlinkColor for 20000 random oklab colours', () => {
    for (let i = 0; i < 20000; i++) {
      const l = f(random());
      const a = f(random() * 0.8 - 0.4);
      const b = f(random() * 0.8 - 0.4);
      const alpha = i % 3 === 0 ? 1 : f(random());
      const rt = endpointColor(0, 0, 0, alpha, true, l, a, b, '');
      const blink = BlinkColor.of('oklab', l, a, b, alpha);
      const want = blink.paintChannels();
      expect(colorRgba8(rt), `${l} ${a} ${b} ${alpha}`).toEqual({ r: want.r, g: want.g, b: want.b, alpha: want.alpha });
      expect(serializeColor(rt), `${l} ${a} ${b} ${alpha}`).toBe(blink.serialize());
    }
  });

  it('formats a parameter as Chrome does (formatPrecision equals chromeFixedPrecision)', () => {
    for (const v of [0.708, -0.0330228, 1e-7, 0.00001, 123456789, 0.499305, 1, 0.5, 259.815002, -0.000123456789]) expect(formatPrecision(v, 6), String(v)).toBe(chromeFixedPrecision(v, 6));
  });

  it('interpolates two oklab colours premultiplied, as InterpolableColor does', () => {
    const from = endpointColor(0, 0, 0, 1, true, f(0.623), f(-0.0329), f(-0.2119), '');
    const to = endpointColor(0, 0, 0, 0, true, f(0.795), f(0.0207), f(0.1832), '');
    const mid = interpolateColor(from, to, 0.5, NO_RT_FAULTS);
    // Premultiplied: the transparent end contributes nothing, so the parameters stay the opaque end's while alpha halves.
    expect([mid.okL, mid.okA, mid.okB, mid.alpha]).toEqual([f(0.623), f(-0.0329), f(-0.2119), 0.5]);
    expect(serializeColor(mid)).toBe('oklab(0.623 -0.0329 -0.2119 / 0.5)');
  });
});
