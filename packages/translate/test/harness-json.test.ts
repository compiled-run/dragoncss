// The harness reads JSON through the host (host.ts scanJson, a native helper on the phones) and builds the value itself
// (harness.ts parseJson). It must give the same value, and the same first fault, as the code-point reader it replaced, which is
// kept below as the reference: real plans, every example input, and texts broken at every kind of place.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HarnessError, parseJson } from '../harness/harness.ts';
import { ROOT } from '../src/generate.ts';

type JsonValue =
  | { readonly kind: 'null' }
  | { readonly kind: 'bool'; readonly flag: boolean }
  | { readonly kind: 'num'; readonly num: number }
  | { readonly kind: 'str'; readonly text: string }
  | { readonly kind: 'arr'; readonly items: readonly JsonValue[] }
  | { readonly kind: 'obj'; readonly keys: readonly string[]; readonly values: ReadonlyMap<string, JsonValue> };

// ---------------------------------------------------------------- the code-point reader the harness used before (reference)

type Cursor = { readonly cps: readonly number[]; pos: number };
const fail = (detail: string): never => {
  throw new HarnessError(detail);
};
const peekAt = (c: Cursor, k: number): number => c.cps[c.pos + k] ?? -1;
const peek = (c: Cursor): number => peekAt(c, 0);
const skipWs = (c: Cursor): void => {
  while (peek(c) === 0x20 || peek(c) === 0x09 || peek(c) === 0x0a || peek(c) === 0x0d) c.pos++;
};
const expectCp = (c: Cursor, cp: number): void => {
  if (peek(c) !== cp) fail(`expected U+${cp.toString(16)} at ${c.pos}`);
  c.pos++;
};
const isDigit = (cp: number): boolean => cp >= 0x30 && cp <= 0x39;
const hexDigit = (cp: number): number => (isDigit(cp) ? cp - 0x30 : cp >= 0x61 && cp <= 0x66 ? cp - 0x61 + 10 : cp >= 0x41 && cp <= 0x46 ? cp - 0x41 + 10 : fail('bad hex digit'));
const hex4 = (c: Cursor): number => {
  let v = 0;
  for (let i = 0; i < 4; i++) {
    v = v * 16 + hexDigit(peek(c));
    c.pos++;
  }
  return v;
};
function refString(c: Cursor): string {
  expectCp(c, 0x22);
  const out: number[] = [];
  for (;;) {
    const ch = peek(c);
    if (ch === -1) fail('unterminated string');
    c.pos++;
    if (ch === 0x22) return String.fromCodePoint(...out);
    if (ch < 0x20) fail('control character in string');
    if (ch !== 0x5c) {
      out.push(ch);
      continue;
    }
    const e = peek(c);
    c.pos++;
    if (e === 0x22 || e === 0x5c || e === 0x2f) out.push(e);
    else if (e === 0x62) out.push(0x08);
    else if (e === 0x66) out.push(0x0c);
    else if (e === 0x6e) out.push(0x0a);
    else if (e === 0x72) out.push(0x0d);
    else if (e === 0x74) out.push(0x09);
    else if (e === 0x75) {
      const u = hex4(c);
      if (u >= 0xd800 && u <= 0xdbff && peek(c) === 0x5c && peekAt(c, 1) === 0x75) {
        c.pos += 2;
        const lo = hex4(c);
        if (lo >= 0xdc00 && lo <= 0xdfff) out.push((u - 0xd800) * 0x400 + (lo - 0xdc00) + 0x10000);
        else fail('lone surrogate');
      } else if (u >= 0xd800 && u <= 0xdfff) fail('lone surrogate');
      else out.push(u);
    } else fail('bad escape');
  }
}
function refNum(c: Cursor): number {
  const out: number[] = [];
  const take = (): void => {
    out.push(peek(c));
    c.pos++;
  };
  const digits = (): void => {
    if (!isDigit(peek(c))) fail('digit expected');
    while (isDigit(peek(c))) take();
  };
  if (peek(c) === 0x2d) take();
  if (peek(c) === 0x30) take();
  else digits();
  if (peek(c) === 0x2e) {
    take();
    digits();
  }
  if (peek(c) === 0x65 || peek(c) === 0x45) {
    take();
    if (peek(c) === 0x2b || peek(c) === 0x2d) take();
    digits();
  }
  return Number(String.fromCodePoint(...out));
}
function refValue(c: Cursor): JsonValue {
  skipWs(c);
  const ch = peek(c);
  if (ch === 0x7b) {
    c.pos++;
    const keys: string[] = [];
    const values = new Map<string, JsonValue>();
    skipWs(c);
    if (peek(c) === 0x7d) {
      c.pos++;
      return { kind: 'obj', keys, values };
    }
    for (;;) {
      skipWs(c);
      const key = refString(c);
      skipWs(c);
      expectCp(c, 0x3a);
      const v = refValue(c);
      if (values.has(key)) fail(`duplicate key ${key}`);
      keys.push(key);
      values.set(key, v);
      skipWs(c);
      if (peek(c) === 0x2c) {
        c.pos++;
        continue;
      }
      expectCp(c, 0x7d);
      return { kind: 'obj', keys, values };
    }
  }
  if (ch === 0x5b) {
    c.pos++;
    const items: JsonValue[] = [];
    skipWs(c);
    if (peek(c) === 0x5d) {
      c.pos++;
      return { kind: 'arr', items };
    }
    for (;;) {
      items.push(refValue(c));
      skipWs(c);
      if (peek(c) === 0x2c) {
        c.pos++;
        continue;
      }
      expectCp(c, 0x5d);
      return { kind: 'arr', items };
    }
  }
  if (ch === 0x22) return { kind: 'str', text: refString(c) };
  for (const [w, v] of [[[0x74, 0x72, 0x75, 0x65], { kind: 'bool', flag: true }], [[0x66, 0x61, 0x6c, 0x73, 0x65], { kind: 'bool', flag: false }], [[0x6e, 0x75, 0x6c, 0x6c], { kind: 'null' }]] as const) {
    if (ch === w[0]) {
      for (const cp of w) expectCp(c, cp);
      return v;
    }
  }
  return { kind: 'num', num: refNum(c) };
}
function reference(text: string): JsonValue {
  const cps: number[] = [];
  for (const ch of text) cps.push(ch.codePointAt(0) as number);
  const c: Cursor = { cps, pos: 0 };
  const v = refValue(c);
  skipWs(c);
  if (c.pos !== cps.length) fail('trailing characters');
  return v;
}

// ---------------------------------------------------------------- comparison

/** A reading as plain data: the value (numbers by bit pattern, so -0 and NaN count), or the fault it stops with. */
function outcome(read: (t: string) => JsonValue, text: string): unknown {
  const plain = (v: JsonValue): unknown => {
    switch (v.kind) {
      case 'null':
        return null;
      case 'bool':
        return v.flag;
      case 'num':
        return ['num', Object.is(v.num, -0) ? '-0' : String(v.num)];
      case 'str':
        return ['str', v.text];
      case 'arr':
        return v.items.map(plain);
      case 'obj':
        return ['obj', v.keys, [...v.values].map(([k, x]) => [k, plain(x)])];
    }
  };
  try {
    return plain(read(text));
  } catch (e) {
    return e instanceof HarnessError ? ['fault', e.detail] : ['threw', String(e)];
  }
}

const same = (text: string, what: string): void => {
  expect(outcome(parseJson as (t: string) => JsonValue, text), what).toEqual(outcome(reference, text));
};

/** A small deterministic generator, so a failing text can be found again. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const EDGES = [
  '', ' ', 'null', 'true', 'false', 'nul', 'tru', 'fals', '0', '-0', '-', '01', '1.', '1.5e', '1e+', '1E-7', '-1.25e+300', '1e400', '-1e400', '0.1', '123456789012345678901234567890',
  '""', '"a', '"\\u00e9"', '"\\ud83d\\ude00"', '"\\ud83d"', '"\\ude00"', '"\\ud83dx"', '"\\ud83d\\u0041"', '"\\uZZZZ"', '"\\q"', '"\u0001"', '"😀"', '"\ud83d"', '\ud83d', '"é"',
  '[]', '[', '[1,]', '[,1]', '[1 2]', '[1,2]', ' [ 1 , [ ] , { } ] ', '{}', '{', '{"a"}', '{"a":}', '{"a":1,}', '{"a":1,"a":2}', '{"a":1,"a":[}', '{"a":{"b":1,"b":2},"c":[}', '{1:2}', '{"a":1 "b":2}',
  '[1] x', '[1]\n\t ', '{"k":"v"}garbage', ' []', '[\r\n1\r\n]', 'NaN', 'Infinity', '+1', '.5', '[true,false,null]', '{"":0}', '{"a":1,"b":{"a":1}}',
];

describe('the harness JSON reader', () => {
  it('reads edge-case texts exactly as the code-point reader did', () => {
    for (const t of EDGES) same(t, JSON.stringify(t));
  });

  it('reads a number token longer than the engine takes as call arguments', () => {
    // The code-point reader above spread the token into one call and threw a RangeError here, so this checks the value itself.
    const long = `1${'0'.repeat(300)}.${'0'.repeat(1_000_000)}`;
    expect(parseJson(long)).toEqual({ kind: 'num', num: 1e300 });
    expect(parseJson(`[${long}]`)).toEqual(parseJson('[1e300]'));
  });

  it('reads every example plan and input exactly as before, and every text cut short or broken in it', () => {
    const dirs = ['examples/markless-styles/input', 'packages/translate/test'].map((d) => join(ROOT, d));
    const texts: string[] = [];
    for (const d of dirs) for (const f of readdirSync(d)) if (f.endsWith('.json')) texts.push(readFileSync(join(d, f), 'utf8'));
    expect(texts.length).toBeGreaterThan(10);
    const r = rng(7);
    let broken = 0;
    for (const text of texts) {
      same(text, `${text.slice(0, 40)}…`);
      // Each text cut at, and broken by one character at, 40 places.
      for (let k = 0; k < 40; k++) {
        const at = Math.floor(r() * text.length);
        same(text.slice(0, at), `cut at ${at}`);
        const ch = ['"', '\\', ',', ':', '{', '}', '[', ']', ' ', 'x', '\u0001', '\ud800', '😀', '0', '-', 'e'][Math.floor(r() * 16)] as string;
        same(text.slice(0, at) + ch + text.slice(at + 1), `broken at ${at} by ${JSON.stringify(ch)}`);
        broken += 2;
      }
    }
    expect(broken).toBeGreaterThan(800);
  });

  it('reads random small documents and their mutations exactly as before', () => {
    const r = rng(11);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
    const gen = (depth: number): unknown => {
      const k = r();
      if (depth > 3 || k < 0.3) return pick([null, true, false, 0, -0.5, 1e21, 3.25, 'a', 'é😀', '\\"', '\n', '']);
      if (k < 0.65) return Array.from({ length: Math.floor(r() * 4) }, () => gen(depth + 1));
      return Object.fromEntries(Array.from({ length: Math.floor(r() * 4) }, () => [pick(['a', 'b', 'k', 'é', '']), gen(depth + 1)]));
    };
    for (let i = 0; i < 3000; i++) {
      const text = JSON.stringify(gen(0), null, r() < 0.5 ? 0 : 1);
      same(text, text);
      const at = Math.floor(r() * (text.length + 1));
      const m = pick(['delete', 'insert', 'swap']);
      const ch = pick(['"', '\\', ',', ':', '{', '}', '[', ']', 'u', '1', '.', 'E', '\ud83d', ' ']);
      const mutated = m === 'delete' ? text.slice(0, at) + text.slice(at + 1) : m === 'insert' ? text.slice(0, at) + ch + text.slice(at) : text.slice(0, at) + ch + text.slice(at + 1);
      same(mutated, `${m} ${JSON.stringify(ch)} at ${at} of ${text}`);
    }
  });
});
