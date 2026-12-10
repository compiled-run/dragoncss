// A Markless plan read flat at build time (scanJson, host.ts), so a phone builds only the trees a layout names and scans no text.
// Little-endian: "DMPS", u32 version, u32 counts of values, numbers, string uses, places, distinct strings; one u8 kind per value
// (scanJson's ops 0 to 8, and 10); padding to 8; one f64 per number; one u32 per string use, its table index; one u32 per place
// (parseMarklessPlanScanned); each distinct string's UTF-8 byte length as u32, then all their bytes. Version 2: an array or
// object holding no "id" key that equals one written before is op 10 with three numbers, where that one's op, string and number
// readings start, so a phone builds each distinct style once (harness.ts readValue).

import { lazyPlanList, parseMarklessPlan } from './harness.ts';
import { scanJson } from './host.ts';

export const PLAN_SCAN_MAGIC = 'DMPS';
export const PLAN_SCAN_VERSION = 2;
/** The versions readMarklessPlanScan reads: version 1 has no op 10. */
const READ_VERSIONS: readonly number[] = [1, 2];
const SHARED_OP = 10;
const HEADER = 28;

/** `planText` read flat as a phone reads it, in the bytes `readMarklessPlanScan` reads; a plan a phone would refuse is refused here. */
/** version: 1 writes no op 10, as a build before version 2 did. */
export function writeMarklessPlanScan(planText: string, version: 1 | 2 = PLAN_SCAN_VERSION): Uint8Array {
  const refused = parseMarklessPlan(planText).fault;
  if (refused !== '') throw new Error(`the plan is not one a phone reads: ${refused}`);
  const scannedStrs: string[] = [];
  const scannedNums: number[] = [];
  const scannedOps = scanJson(planText, scannedStrs, scannedNums);
  const { ops, strs, nums } = version === 1 ? { ops: scannedOps, strs: scannedStrs, nums: scannedNums } : shareRepeats(scannedOps, scannedStrs, scannedNums);
  const places = planPlaces(ops, strs);
  const index = new Map<string, number>();
  const table: Uint8Array[] = [];
  const encoder = new TextEncoder();
  const uses = strs.map((s) => {
    let at = index.get(s);
    if (at === undefined) {
      at = table.length;
      index.set(s, at);
      table.push(encoder.encode(s));
    }
    return at;
  });
  const numbersAt = align8(HEADER + ops.length);
  const usesAt = numbersAt + nums.length * 8;
  const placesAt = usesAt + uses.length * 4;
  const tableAt = placesAt + places.length * 4;
  const bytesAt = tableAt + table.length * 4;
  const out = new Uint8Array(bytesAt + table.reduce((n, b) => n + b.length, 0));
  const view = new DataView(out.buffer);
  out.set(encoder.encode(PLAN_SCAN_MAGIC), 0);
  [version, ops.length, nums.length, uses.length, places.length, table.length].forEach((n, i) => view.setUint32(4 + i * 4, n, true));
  out.set(ops, HEADER);
  nums.forEach((n, i) => view.setFloat64(numbersAt + i * 8, n, true));
  uses.forEach((u, i) => view.setUint32(usesAt + i * 4, u, true));
  places.forEach((p, i) => view.setUint32(placesAt + i * 4, p, true));
  let at = bytesAt;
  table.forEach((b, i) => {
    view.setUint32(tableAt + i * 4, b.length, true);
    out.set(b, at);
    at += b.length;
  });
  return out;
}

/** The plan `writeMarklessPlanScan` wrote: its reading's ops, strings pushed to `strs`, numbers to `nums` and places to `places`. */
export function readMarklessPlanScan(bytes: Uint8Array, strs: string[], nums: number[], places: number[]): number[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (new TextDecoder().decode(bytes.subarray(0, 4)) !== PLAN_SCAN_MAGIC) throw new Error('not a scanned Markless plan');
  const [version, values, numbers, uses, placeCount, distinct] = [0, 1, 2, 3, 4, 5].map((i) => view.getUint32(4 + i * 4, true)) as [number, number, number, number, number, number];
  if (!READ_VERSIONS.includes(version)) throw new Error(`scanned plan version ${version}, this reader reads ${READ_VERSIONS.join(' and ')}`);
  const numbersAt = align8(HEADER + values);
  for (let i = 0; i < numbers; i++) nums.push(view.getFloat64(numbersAt + i * 8, true));
  const usesAt = numbersAt + numbers * 8;
  const placesAt = usesAt + uses * 4;
  for (let i = 0; i < placeCount; i++) places.push(view.getUint32(placesAt + i * 4, true));
  const tableAt = placesAt + placeCount * 4;
  const decoder = new TextDecoder();
  const table: string[] = [];
  let at = tableAt + distinct * 4;
  for (let i = 0; i < distinct; i++) {
    const n = view.getUint32(tableAt + i * 4, true);
    table.push(decoder.decode(bytes.subarray(at, at + n)));
    at += n;
  }
  for (let i = 0; i < uses; i++) strs.push(table[view.getUint32(usesAt + i * 4, true)] as string);
  return Array.from(bytes.subarray(HEADER, HEADER + values));
}

/** The places parseMarklessPlanScanned reads: for each lazy list of the top object, its items' starts and its end. */
function planPlaces(ops: readonly number[], strs: readonly string[]): number[] {
  const places: number[] = [];
  if (ops[0] !== 7) return places;
  const at = { op: 1, str: 0, num: 0 };
  const skip = (): void => {
    const op = ops[at.op++] as number;
    if (op === SHARED_OP) at.num += 3;
    else if (op === 3) at.num++;
    else if (op === 4) at.str++;
    else if (op === 5 || op === 7) {
      while (ops[at.op] !== op + 1) skip();
      at.op++;
    }
  };
  while (ops[at.op] !== 8) {
    at.op++;
    const key = strs[at.str++] as string;
    if (!lazyPlanList(key) || ops[at.op] !== 5) {
      skip();
      continue;
    }
    at.op++;
    const starts: number[] = [];
    while (ops[at.op] !== 6) {
      starts.push(at.op, at.str, at.num);
      skip();
    }
    places.push(starts.length / 3);
    for (const s of starts) places.push(s);
    places.push(at.op, at.str, at.num);
    at.op++;
  }
  return places;
}

/**
 * The reading with every array or object that holds no "id" key and equals one before it as op 10, naming where that one's
 * readings start. A box or text leaf has an id, so each stays its own; what repeats is styles, lengths and the like.
 */
export function shareRepeats(ops: readonly number[], strs: readonly string[], nums: readonly number[]): { ops: number[]; strs: string[]; nums: number[] } {
  const out = { ops: [] as number[], strs: [] as string[], nums: [] as number[] };
  const at = { op: 0, str: 0, num: 0 };
  // Each value's structure as a small number: equal numbers are equal values (a zero's sign counts, as harness.ts sameJsonPart).
  const interned = new Map<string, number>();
  const intern = (key: string): number => {
    let n = interned.get(key);
    if (n === undefined) {
      n = interned.size;
      interned.set(key, n);
    }
    return n;
  };
  const firstAt = new Map<number, readonly [number, number, number]>();
  const copy = (): { readonly key: number; readonly hasId: boolean } => {
    const start = [out.ops.length, out.strs.length, out.nums.length] as const;
    const op = ops[at.op++] as number;
    let key: string;
    let hasId = false;
    if (op === 0 || op === 1 || op === 2) {
      out.ops.push(op);
      key = `o${op}`;
    } else if (op === 3) {
      const n = nums[at.num++] as number;
      out.ops.push(op);
      out.nums.push(n);
      key = Object.is(n, -0) ? 'n-0' : `n${n}`;
    } else if (op === 4) {
      const s = strs[at.str++] as string;
      out.ops.push(op);
      out.strs.push(s);
      key = `s${s}`;
    } else if (op === 5) {
      out.ops.push(op);
      const parts: number[] = [];
      while (ops[at.op] !== 6) {
        const c = copy();
        parts.push(c.key);
        hasId ||= c.hasId;
      }
      at.op++;
      out.ops.push(6);
      key = `a${parts.join(',')}`;
    } else if (op === 7) {
      out.ops.push(op);
      const parts: string[] = [];
      while (ops[at.op] !== 8) {
        if (ops[at.op] !== 4) throw new Error('an object key that is not a string');
        at.op++;
        const name = strs[at.str++] as string;
        out.ops.push(4);
        out.strs.push(name);
        if (name === 'id') hasId = true;
        const c = copy();
        parts.push(`${intern(`s${name}`)}:${c.key}`);
        hasId ||= c.hasId;
      }
      at.op++;
      out.ops.push(8);
      key = `b${parts.join(',')}`;
    } else throw new Error(`a reading with op ${op}, which a plan the phone reads has none of`);
    const id = intern(key);
    if ((op === 5 || op === 7) && !hasId) {
      const first = firstAt.get(id);
      if (first !== undefined) {
        out.ops.length = start[0];
        out.strs.length = start[1];
        out.nums.length = start[2];
        out.ops.push(SHARED_OP);
        out.nums.push(first[0], first[1], first[2]);
      } else firstAt.set(id, start);
    }
    return { key: id, hasId };
  };
  copy();
  if (at.op !== ops.length) throw new Error('a reading with more than one value');
  return out;
}

function align8(n: number): number {
  return (n + 7) & ~7;
}
