// The full `pnpm test` split for CI (.github/workflows/full-test.yml) by recorded file durations, so the shards end together.
//   node scripts/test-shards.ts plan <group> <shard> <count> [<slots>]  the files of one shard (1-based), one per line; with
//                                                              slots, shards 1..slots run on the mini slots and the rest hosted
//   node scripts/test-shards.ts all                            every test file with its group, tab-separated
//   node scripts/test-shards.ts group-files [--root <dir>] <file>... the requested files of the tree at dir with their groups, as
//                                                              all prints them; any file that is not a test file is refused
//   node scripts/test-shards.ts refresh <report>... [--hosted <report>...] updates scripts/test-durations.json from CI reports
// Groups decide the runner: native (swiftc or kotlinc builds; arm64 Linux, swift.org Swift 6.4.0), platform-free
// (packages/layout and packages/dragon; ubuntu), chrome (everything else; macos-26). A file without a recorded duration inherits
// a share of its parent's (a recorded file whose name it extends, split among the parent and its new parts), else the median.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

export type Group = 'native' | 'platform-free' | 'chrome';
export const GROUPS: readonly Group[] = ['native', 'platform-free', 'chrome'];
const ROOT = resolve(import.meta.dirname, '..');
export const DURATIONS_FILE = 'scripts/test-durations.json';

/** The test files that compile the generated engine or a probe with swiftc or kotlinc, whatever their split into files. */
const NATIVE = /^packages\/translate\/test\/(native|planted)-[^/]*\.test\.ts$|^packages\/translate\/test\/calc-probe[^/]*\.test\.ts$|^packages\/dragon\/test\/native-backends[^/]*\.test\.ts$|^packages\/parity\/test\/line-breaks-host-(swift|kotlin)[^/]*\.test\.ts$/;

/**
 * A test that uses a native toolchain (the host lanes' tool lookups, builds and runs, or swiftc or kotlinc by name) runs on the
 * native shards, which require both toolchains, whatever its name: off them a missing toolchain reads as "blocked (owner
 * tooling)", which those tests accept.
 */
export const TOOLCHAIN_USE = /\b(swiftTool|kotlinTool|runTarget|buildSwift|buildKotlin|swiftExec|kotlinExec|runHostLane|runTargetOnDevices|buildIos|buildAndroid|buildIosHarness|buildAndroidHarness)\(|['"`](swiftc|kotlinc|xcrun)['"`]/;

export function groupOf(file: string, text: string = ''): Group {
  if (NATIVE.test(file) || TOOLCHAIN_USE.test(text)) return 'native';
  if (/^packages\/(layout|dragon)\//.test(file)) return 'platform-free';
  return 'chrome';
}

/** Every file vitest runs (vitest.config.ts include: packages/*\/test/**\/*.test.ts), sorted. */
export function testFiles(root: string = ROOT): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (name === 'node_modules') continue;
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.test.ts')) out.push(relative(root, p).split('\\').join('/'));
    }
  };
  for (const pkg of readdirSync(join(root, 'packages'))) {
    try {
      if (statSync(join(root, 'packages', pkg, 'test')).isDirectory()) walk(join(root, 'packages', pkg, 'test'));
    } catch {
      // A package without tests.
    }
  }
  return out.sort();
}

/** Recorded seconds per file (key files: on a slot or the native and ubuntu runners; key hosted: on hosted macos-26), strictly. */
function parseRecord(text: string, key: 'files' | 'hosted'): Record<string, number> {
  const v: unknown = JSON.parse(text);
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error(`${DURATIONS_FILE} is not an object`);
  const files = (v as Record<string, unknown>)[key] ?? (key === 'hosted' ? {} : undefined);
  if (typeof files !== 'object' || files === null || Array.isArray(files)) throw new Error(`${DURATIONS_FILE} has no ${key} object`);
  for (const [f, s] of Object.entries(files)) if (typeof s !== 'number' || !(s >= 0)) throw new Error(`${DURATIONS_FILE}: ${f} has no duration`);
  return files as Record<string, number>;
}

/** Recorded seconds per file; a malformed file is an error, never an empty record. */
export const parseDurations = (text: string): Record<string, number> => parseRecord(text, 'files');

/** Recorded seconds per chrome file on a hosted macos-26 runner (3 cores, 7 GB), where compute-heavy files run several times slower. */
export const parseHostedDurations = (text: string): Record<string, number> => parseRecord(text, 'hosted');

export type Runner = 'mini' | 'hosted';

/**
 * The 90th percentile of hosted over slot seconds, over the files recorded on both that take at least 5 s on a slot (1 with none):
 * the cost factor of a file not yet run hosted. Measured 2026-12-05, about one such file in six ran 2.5 to 31 times its slot time.
 */
export function hostedRatio(durations: Readonly<Record<string, number>>, hosted: Readonly<Record<string, number>>): number {
  const r = Object.keys(hosted).filter((f) => (durations[f] ?? 0) >= 5).map((f) => (hosted[f] as number) / (durations[f] as number)).sort((a, b) => a - b);
  return r.length === 0 ? 1 : (r[Math.floor(r.length * 0.9)] as number);
}

/**
 * The files of a group split into count shards by longest-processing-time-first: each file, longest first, goes to the shard with
 * the least total so far (ties to the lowest shard). Every file of the group is in exactly one shard.
 */
/**
 * The cost of every file: its recorded seconds, or, for a file split off a recorded one (its name extends the parent's, as
 * planted-swift-<fault>.test.ts extends planted-swift.test.ts), the parent's seconds split evenly among the parent, if it is still
 * a file, and its unrecorded parts; else the median of the recorded files.
 */
export function costs(files: readonly string[], durations: Readonly<Record<string, number>>): Map<string, number> {
  const known = Object.values(durations).sort((a, b) => a - b);
  const median = known.length === 0 ? 1 : (known[Math.floor(known.length / 2)] as number);
  const stem = (f: string): string => f.replace(/\.test\.ts$/, '');
  const parentOf = (f: string): string | null => {
    let best: string | null = null;
    for (const p of Object.keys(durations)) if (p !== f && stem(f).startsWith(`${stem(p)}-`) && (best === null || p.length > best.length)) best = p;
    return best;
  };
  const parts = new Map<string, string[]>();
  for (const f of files) {
    if (durations[f] !== undefined) continue;
    const p = parentOf(f);
    if (p !== null) parts.set(p, [...(parts.get(p) ?? []), f]);
  }
  const out = new Map<string, number>();
  for (const f of files) out.set(f, durations[f] ?? median);
  for (const [p, kids] of parts) {
    const share = (durations[p] as number) / (kids.length + (files.includes(p) ? 1 : 0));
    for (const k of kids) out.set(k, share);
    if (files.includes(p)) out.set(p, share);
  }
  return out;
}

export function plan(files: readonly string[], durations: Readonly<Record<string, number>>, count: number): string[][] {
  if (!Number.isInteger(count) || count < 1) throw new Error(`shard count must be a positive whole number, not ${count}`);
  return planOn(files, durations, {}, Array.from({ length: count }, () => 'mini'));
}

/**
 * The files split onto shards that run on different runners: each file, longest first by its slot cost, goes to the shard where it
 * would end earliest, costed at that runner's seconds (ties to the lowest shard). On a hosted shard a file costs its hosted
 * record, else its slot cost times hostedRatio. With one kind of runner this is plan's least-loaded-shard split.
 */
export function planOn(files: readonly string[], durations: Readonly<Record<string, number>>, hosted: Readonly<Record<string, number>>, runners: readonly Runner[]): string[][] {
  if (runners.length < 1) throw new Error('a plan needs at least one shard');
  const each = costs(files, durations);
  const ratio = hostedRatio(durations, hosted);
  const cost = (f: string, on: Runner): number => (on === 'hosted' ? (hosted[f] ?? (each.get(f) as number) * ratio) : (each.get(f) as number));
  const shards = runners.map((on) => ({ on, files: [] as string[], total: 0 }));
  for (const f of [...files].sort((a, b) => cost(b, 'mini') - cost(a, 'mini') || (a < b ? -1 : 1))) {
    const s = shards.reduce((m, x) => (x.total + cost(f, x.on) < m.total + cost(f, m.on) ? x : m), shards[0]!);
    s.files.push(f);
    s.total += cost(f, s.on);
  }
  return shards.map((s) => s.files.sort());
}

type Report = { testResults: { name: string; startTime: number; endTime: number }[] };

/** File durations in seconds from vitest JSON reports (the CI shards'), rounded to 0.1 s. */
export function durationsOf(reports: readonly Report[], root: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of reports) {
    for (const t of r.testResults) {
      const rel = t.name.startsWith('/') ? relative(root, t.name).split('\\').join('/') : t.name;
      const file = rel.includes('packages/') ? rel.slice(rel.indexOf('packages/')) : rel;
      if (!(t.endTime >= t.startTime)) throw new Error(`${file}: the report has no start and end time`);
      out[file] = Math.round((t.endTime - t.startTime) / 100) / 10;
    }
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** The group of a test file of this tree, by its name and its content. */
export const groupOfFile = (file: string, root: string = ROOT): Group => groupOf(file, readFileSync(join(root, file), 'utf8'));

/**
 * The requested test files of the tree at root, each in its group's list (sorted, each once). Every name must be exactly a test
 * file of that tree as testFiles lists it (a leading ./ aside): anything else (a directory, a vitest filter or flag, a missing or
 * misspelled file) is refused, so a run never silently tests fewer files than were asked for.
 */
export function groupFiles(requested: readonly string[], root: string = ROOT): Map<Group, string[]> {
  if (requested.length === 0) throw new Error('no test files were requested');
  const known = new Set(testFiles(root));
  const names = requested.map((f) => f.replace(/^\.\//, ''));
  const unknown = names.filter((f) => !known.has(f));
  if (unknown.length > 0) throw new Error(`not test files of this tree (test-shards.ts all lists them): ${unknown.map((f) => JSON.stringify(f)).join(', ')}`);
  const out = new Map<Group, string[]>(GROUPS.map((g) => [g, []]));
  for (const f of [...new Set(names)].sort()) {
    const list = out.get(groupOfFile(f, root));
    if (list === undefined) throw new Error(`${f} matches no group`);
    list.push(f);
  }
  return out;
}

function main(): void {
  const [mode, ...rest] = process.argv.slice(2);
  const text = (): string => readFileSync(join(ROOT, DURATIONS_FILE), 'utf8');
  if (mode === 'plan' && (rest.length === 3 || rest.length === 4)) {
    const [group, shard, count, mini] = [rest[0] as Group, Number(rest[1]), Number(rest[2]), Number(rest[3] ?? rest[2])];
    if (!GROUPS.includes(group)) throw new Error(`unknown group ${group}; the groups are ${GROUPS.join(', ')}`);
    if (!Number.isInteger(count) || count < 1) throw new Error(`shard count must be a positive whole number, not ${rest[2]}`);
    if (!Number.isInteger(shard) || shard < 1 || shard > count) throw new Error(`shard ${rest[1]} is not 1..${rest[2]}`);
    if (!Number.isInteger(mini) || mini < 0 || mini > count) throw new Error(`slot shard count ${rest[3]} is not 0..${rest[2]}`);
    const runners = Array.from({ length: count }, (_, i): Runner => (i < mini ? 'mini' : 'hosted'));
    const files = planOn(testFiles().filter((f) => groupOfFile(f) === group), parseDurations(text()), parseHostedDurations(text()), runners)[shard - 1]!;
    if (files.length === 0) throw new Error(`${group} shard ${shard}/${count} has no files; lower the shard count`);
    console.log(files.join('\n'));
  } else if (mode === 'all' && rest.length === 0) {
    for (const f of testFiles()) console.log(`${f}\t${groupOfFile(f)}`);
  } else if (mode === 'group-files' && rest.length > (rest[0] === '--root' ? 2 : 0)) {
    const [root, files] = rest[0] === '--root' ? [resolve(rest[1] as string), rest.slice(2)] : [ROOT, rest];
    for (const [g, list] of groupFiles(files, root)) for (const f of list) console.log(`${f}\t${g}`);
  } else if (mode === 'refresh' && rest.length > 0 && rest[0] !== '--hosted') {
    const at = rest.indexOf('--hosted');
    const read = (ps: readonly string[]): Record<string, number> => durationsOf(ps.map((p) => JSON.parse(readFileSync(p, 'utf8')) as Report), ROOT);
    const live = new Set(testFiles());
    const merged = (old: Record<string, number>, now: Record<string, number>): Record<string, number> =>
      Object.fromEntries(Object.entries({ ...old, ...now }).filter(([f]) => live.has(f)).sort(([a], [b]) => (a < b ? -1 : 1)));
    const files = merged(parseDurations(text()), read(at < 0 ? rest : rest.slice(0, at)));
    const hosted = merged(parseHostedDurations(text()), read(at < 0 ? [] : rest.slice(at + 1)));
    const note = 'Seconds per test file on the CI runners (full-test.yml): files on the slots and the native and ubuntu runners, hosted on hosted macos-26; node scripts/test-shards.ts refresh <reports> [--hosted <hosted chrome reports>] replaces the files the reports ran.';
    writeFileSync(join(ROOT, DURATIONS_FILE), `${JSON.stringify({ note, files, hosted }, null, 1)}\n`);
    console.log(`${Object.keys(files).length} file durations and ${Object.keys(hosted).length} hosted ones written to ${DURATIONS_FILE}`);
  } else {
    console.error('usage: test-shards.ts plan <native|platform-free|chrome> <shard> <count> [<slot shards, the first ones; the rest are hosted>] | all | group-files [--root <dir>] <file>... | refresh <vitest-json-report>... [--hosted <hosted chrome report>...]');
    process.exit(2);
  }
}

if (import.meta.main) main();
