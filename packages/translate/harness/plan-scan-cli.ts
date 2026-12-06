// usage: node plan-scan-cli.ts <plan.json> <plan.scan> [<plan.json> <plan.scan> ...]
// Writes each plan text's build reading (plan-scan.ts) in one process, for a build that runs Dragon from its checkout.
import { readFileSync, writeFileSync } from 'node:fs';
import { writeMarklessPlanScan } from './plan-scan.ts';

const args = process.argv.slice(2).filter((a) => a !== '--');
if (args.length === 0 || args.length % 2 !== 0) {
  process.stderr.write('usage: plan-scan-cli.ts <plan.json> <plan.scan> [...]\n');
  process.exit(2);
}
for (let i = 0; i < args.length; i += 2) {
  const from = args[i] as string;
  try {
    writeFileSync(args[i + 1] as string, writeMarklessPlanScan(readFileSync(from, 'utf8')));
  } catch (e) {
    process.stderr.write(`${from}: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  }
}
