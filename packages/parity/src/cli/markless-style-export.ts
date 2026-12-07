// pnpm run markless:style-export -- <native-style-input.json> <native-style.json>: a Markless component's style input
// (markless.native-style-input/0) to its dragon.native-style-export/1 (or /2 when its states are factored into groups), compiled as the device lanes compile
// (docs/markless-native-styles.md "From a Markless style input"), and the decoded sfnt of each WOFF or WOFF2 author font beside the
// (docs/system-fonts.md; `--fonts pinned` for the stated reference's pinned faces); `--plan` adds each target's layout plan, for a
// phone that lays the page out at its own size (markless-plan.ts); `--plan-reach mac` records it for a Mac window instead of a phone's
// (PLAN_REACHES). Exits 1 naming every error.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { marklessStyleExport } from '../markless-style-input.ts';
import type { PlanReachName } from '../markless-plan.ts';
import { PLAN_REACHES } from '../markless-plan.ts';
import { serializeNativeStyleExport } from '../native-style-export.ts';
import { traceStage } from '../export-trace.ts';

const given = process.argv.slice(2).filter((a) => a !== '--');
const plan = given.includes('--plan');
const flagged = given.filter((a) => a !== '--plan');
const option = (name: string, absent: string): string | undefined => {
  const i = flagged.indexOf(name);
  return i < 0 ? absent : flagged.splice(i, 2)[1];
};
const mode = option('--fonts', 'system');
const reach = option('--plan-reach', 'phone') ?? '';
const args = flagged;
if (args.length !== 2 || (mode !== 'system' && mode !== 'pinned') || !(reach in PLAN_REACHES) || (reach !== 'phone' && !plan)) {
  console.error(`usage: pnpm run markless:style-export -- <native-style-input.json> <native-style.json> [--fonts system|pinned] [--plan [--plan-reach ${Object.keys(PLAN_REACHES).join('|')}]]`);
  process.exit(2);
}
// pnpm runs a script in the repository root; relative paths are the caller's.
const [inputPath, outputPath] = args.map((a) => resolve(process.env['INIT_CWD'] ?? process.cwd(), a)) as [string, string];
try {
  const { exported, decoded } = marklessStyleExport(readFileSync(inputPath, 'utf8'), args[0] as string, (file) => readFileSync(resolve(dirname(inputPath), file)), mode, undefined, plan, undefined, reach as PlanReachName);
  for (const f of decoded) {
    const path = resolve(dirname(inputPath), f.file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, f.bytes);
  }
  traceStage('exported', { schema: exported.schema });
  // Written without indentation: a phone reads the file, and indentation more than doubles a page with many states.
  writeFileSync(outputPath, `${serializeNativeStyleExport(exported)}\n`);
  const t = exported.targets.ios ?? exported.targets.android;
  const groups = t?.groups === undefined ? '' : ` and ${t.groups.length} group table(s) of ${t.groups.map((g) => g.assignments.length).join(', ')}`;
  console.log(`${outputPath}: ${exported.schema}, ${t?.assignments.length ?? 0} assignment(s) per target${groups}, readiness ${t?.readiness.kind ?? 'none'}`);
} catch (e) {
  // A refusal is an Error and names its reason; a TypeError or the like is a defect, and its stack names where it threw.
  const err = e as Error;
  console.error(err.name === 'Error' ? err.message : (err.stack ?? err.message));
  process.exit(1);
}
