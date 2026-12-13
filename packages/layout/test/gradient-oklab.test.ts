// in oklab's arithmetic as Skia 2ab8add5 and skcms run it: cbrtf correctly rounded, and the sRGB encode's constants as
// skcms_TransferFunction_invert computes them from sRGB (SkColorSpace::invTransferFn), with skcms's own powf_.
import { describe, expect, it } from 'vitest';
import { cbrtF32, decodeSrgb, encodeSrgb } from '../src/paint-gradient.ts';

const f = Math.fround;
const view = new DataView(new ArrayBuffer(4));
const bitsOf = (x: number): number => { view.setFloat32(0, x); return view.getInt32(0); };
const fromBits = (b: number): number => { view.setInt32(0, b | 0); return view.getFloat32(0); };
const log2f = (x: number): number => {
  const bits = bitsOf(x);
  const e = f(f(bits) * f(1 / (1 << 23)));
  const m = fromBits((bits & 0x007fffff) | 0x3f000000);
  return f(f(f(e - f(124.22551499)) - f(f(1.498030302) * m)) - f(f(1.72587999) / f(f(0.3520887068) + m)));
};
const exp2f = (x: number): number => {
  const fr = f(x - Math.floor(x));
  const fbits = f(f(1 << 23) * f(f(f(x + f(121.2740575)) - f(f(1.49012907) * fr)) + f(f(27.7280233) / f(f(4.84252568) - fr))));
  return fromBits(Math.trunc(fbits));
};
const powf = (x: number, y: number): number => (x <= 0 ? 0 : x === 1 ? 1 : exp2f(f(log2f(x) * y)));

describe('in oklab arithmetic', () => {
  it("skcms inverts sRGB to skcms_sRGB_Inverse_TransferFunction's floats, which encodeSrgb uses", () => {
    const src = { g: f(2.4), a: f(1 / 1.055), b: f(0.055 / 1.055), c: f(1 / 12.92), d: f(0.04045) };
    const k = powf(src.a, -src.g);
    const inv = { g: f(1 / src.g), a: k, c: f(1 / src.c), d: f(src.c * src.d) };
    // src(1) is in the power segment, so invert sets e to keep inv(src(1)) == 1.
    const s1 = f(powf(f(src.a + src.b), src.g));
    const e = f(1 - powf(f(inv.a * s1), inv.g));
    expect([inv.g, inv.a, inv.c, inv.d, e]).toEqual([0.416666657, 1.137283325, 12.920000076, 0.003130805, -0.054969788].map(f));
  });

  it('cbrtF32 is cbrtf correctly rounded', () => {
    let x = 1e-30;
    for (let i = 0; i < 20000; i++) {
      x = f(x * 1.0071);
      const r = cbrtF32(x);
      const exact = Math.cbrt(x);
      const up = fromBits(bitsOf(r) + 1);
      const down = fromBits(bitsOf(r) - 1);
      expect(Math.abs(r - exact) <= Math.abs(up - exact) && Math.abs(r - exact) <= Math.abs(down - exact), `${x}`).toBe(true);
    }
    expect([cbrtF32(0), cbrtF32(8), cbrtF32(-27), cbrtF32(1)]).toEqual([0, 2, -3, 1]);
  });

  it('the parametric stage decodes and encodes sRGB to within its approximation, exactly at 0 and 1', () => {
    expect([decodeSrgb(0), decodeSrgb(1), encodeSrgb(0), encodeSrgb(1)]).toEqual([0, 1, 0, 1]);
    for (let i = 1; i < 255; i++) {
      const v = f(i / 255);
      expect(Math.abs(encodeSrgb(decodeSrgb(v)) - v)).toBeLessThan(2e-4);
    }
  });
});
