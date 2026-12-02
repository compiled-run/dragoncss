// Host primitives of the translated harness. This file is never translated: each emitter maps these functions to prelude
// helpers (emit-swift.ts, emit-kotlin.ts). The TypeScript bodies here are the reference the helpers must equal.

const view = new DataView(new ArrayBuffer(8));

/** The IEEE 754 bit pattern of a double as 16 lowercase hex digits. */
export function bitsHex(x: number): string {
  view.setFloat64(0, x);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

export function hexBits(s: string): number {
  if (!/^[0-9a-f]{16}$/.test(s)) throw new Error('bad bit pattern');
  view.setBigUint64(0, BigInt(`0x${s}`));
  return view.getFloat64(0);
}

/** A JSON number token, as JSON.parse reads it. */
export function parseNumber(s: string): number {
  if (!/^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?$/.test(s)) throw new Error('bad number');
  return Number(s);
}

export function fromCodePoints(cps: readonly number[]): string {
  let out = '';
  for (const cp of cps) out += String.fromCodePoint(cp);
  return out;
}

/** The ops of `scanJson` (harness.ts readJson and the prelude helpers use the same numbers). */
const JSON_NULL = 0;
const JSON_TRUE = 1;
const JSON_FALSE = 2;
const JSON_NUM = 3;
const JSON_STR = 4;
const JSON_ARR = 5;
const JSON_ARR_END = 6;
const JSON_OBJ = 7;
const JSON_OBJ_END = 8;
const JSON_FAULT = 9;

class Fault extends Error {}

/**
 * JSON text read flat, in pre-order, as the harness's JSON reader (harness.ts parseJson) reads it: one op per value, its
 * strings pushed to `strs` and its numbers to `nums` in order, an object's key a string op before its value, and an array's or
 * object's end its own op. Where the text stops being JSON the ops end with JSON_FAULT and `strs` with the reason, positions
 * counted in code points (a lone surrogate is one). Duplicate keys are not checked here: the reader checks them in order.
 */
export function scanJson(text: string, strs: string[], nums: number[]): number[] {
  const cps: number[] = [];
  for (const ch of text) cps.push(ch.codePointAt(0) as number);
  const ops: number[] = [];
  let pos = 0;
  const fault = (detail: string): never => {
    throw new Fault(detail);
  };
  const peekAt = (k: number): number => (pos + k < cps.length ? (cps[pos + k] as number) : -1);
  const skipWs = (): void => {
    while (peekAt(0) === 0x20 || peekAt(0) === 0x09 || peekAt(0) === 0x0a || peekAt(0) === 0x0d) pos++;
  };
  const expect = (cp: number): void => {
    if (peekAt(0) !== cp) fault(`expected U+${cp.toString(16)} at ${pos}`);
    pos++;
  };
  const isDigit = (cp: number): boolean => cp >= 0x30 && cp <= 0x39;
  const hex4 = (): number => {
    let v = 0;
    for (let i = 0; i < 4; i++) {
      const cp = peekAt(0);
      const d = isDigit(cp) ? cp - 0x30 : cp >= 0x61 && cp <= 0x66 ? cp - 0x61 + 10 : cp >= 0x41 && cp <= 0x46 ? cp - 0x41 + 10 : fault('bad hex digit');
      v = v * 16 + d;
      pos++;
    }
    return v;
  };
  const string = (): string => {
    expect(0x22);
    let out = '';
    for (;;) {
      const ch = peekAt(0);
      if (ch === -1) fault('unterminated string');
      pos++;
      if (ch === 0x22) return out;
      if (ch < 0x20) fault('control character in string');
      if (ch !== 0x5c) {
        out += String.fromCodePoint(ch);
        continue;
      }
      const e = peekAt(0);
      pos++;
      if (e === 0x22 || e === 0x5c || e === 0x2f) out += String.fromCodePoint(e);
      else if (e === 0x62) out += '\b';
      else if (e === 0x66) out += '\f';
      else if (e === 0x6e) out += '\n';
      else if (e === 0x72) out += '\r';
      else if (e === 0x74) out += '\t';
      else if (e === 0x75) {
        const u = hex4();
        if (u >= 0xd800 && u <= 0xdbff && peekAt(0) === 0x5c && peekAt(1) === 0x75) {
          pos += 2;
          const lo = hex4();
          if (lo >= 0xdc00 && lo <= 0xdfff) out += String.fromCodePoint((u - 0xd800) * 0x400 + (lo - 0xdc00) + 0x10000);
          else fault('lone surrogate');
        } else if (u >= 0xd800 && u <= 0xdfff) fault('lone surrogate');
        else out += String.fromCodePoint(u);
      } else fault('bad escape');
    }
  };
  const number = (): number => {
    const start = pos;
    const digits = (): void => {
      if (!isDigit(peekAt(0))) fault('digit expected');
      while (isDigit(peekAt(0))) pos++;
    };
    if (peekAt(0) === 0x2d) pos++;
    if (peekAt(0) === 0x30) pos++;
    else digits();
    if (peekAt(0) === 0x2e) {
      pos++;
      digits();
    }
    if (peekAt(0) === 0x65 || peekAt(0) === 0x45) {
      pos++;
      if (peekAt(0) === 0x2b || peekAt(0) === 0x2d) pos++;
      digits();
    }
    return Number(String.fromCodePoint(...cps.slice(start, pos)));
  };
  const word = (w: readonly number[]): void => {
    for (const cp of w) expect(cp);
  };
  const value = (): void => {
    skipWs();
    const ch = peekAt(0);
    if (ch === 0x7b) {
      pos++;
      ops.push(JSON_OBJ);
      skipWs();
      if (peekAt(0) === 0x7d) {
        pos++;
        ops.push(JSON_OBJ_END);
        return;
      }
      for (;;) {
        skipWs();
        const key = string();
        ops.push(JSON_STR);
        strs.push(key);
        skipWs();
        expect(0x3a);
        value();
        skipWs();
        if (peekAt(0) === 0x2c) {
          pos++;
          continue;
        }
        expect(0x7d);
        ops.push(JSON_OBJ_END);
        return;
      }
    }
    if (ch === 0x5b) {
      pos++;
      ops.push(JSON_ARR);
      skipWs();
      if (peekAt(0) === 0x5d) {
        pos++;
        ops.push(JSON_ARR_END);
        return;
      }
      for (;;) {
        value();
        skipWs();
        if (peekAt(0) === 0x2c) {
          pos++;
          continue;
        }
        expect(0x5d);
        ops.push(JSON_ARR_END);
        return;
      }
    }
    if (ch === 0x22) {
      const s = string();
      ops.push(JSON_STR);
      strs.push(s);
    } else if (ch === 0x74) {
      word([0x74, 0x72, 0x75, 0x65]);
      ops.push(JSON_TRUE);
    } else if (ch === 0x66) {
      word([0x66, 0x61, 0x6c, 0x73, 0x65]);
      ops.push(JSON_FALSE);
    } else if (ch === 0x6e) {
      word([0x6e, 0x75, 0x6c, 0x6c]);
      ops.push(JSON_NULL);
    } else {
      const n = number();
      ops.push(JSON_NUM);
      nums.push(n);
    }
  };
  try {
    value();
    skipWs();
    if (pos !== cps.length) fault('trailing characters');
  } catch (e) {
    if (!(e instanceof Fault)) throw e;
    ops.push(JSON_FAULT);
    strs.push(e.message);
  }
  return ops;
}
