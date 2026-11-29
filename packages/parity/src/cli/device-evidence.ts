// device-evidence.ts <ios|android> <out.json>: writes the target's evidence stamp (deviceEvidence) as JSON, for a device run that
// takes it from a child process (device-ci.ts evidenceApart) so the device cases the stamp builds are not held through its run.
import { writeFileSync } from 'node:fs';
import { deviceEvidence } from '../device-evidence.ts';

const [target, out] = process.argv.slice(2);
if (process.argv.length !== 4 || (target !== 'ios' && target !== 'android') || out === undefined) {
  console.error('usage: device-evidence.ts <ios|android> <out.json>');
  process.exit(2);
}
writeFileSync(out, `${JSON.stringify(deviceEvidence(target))}\n`);
