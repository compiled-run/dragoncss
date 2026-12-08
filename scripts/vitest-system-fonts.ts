// Vitest global setup: the build Mac's one-time system-font work (the Core Text helper's compile, the first `simctl list runtimes`,
// which starts CoreSimulatorService and mounts the iOS runtime) runs before the tests, not inside the first test that needs it.
import { writeSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { CoreTextUnavailable, coreTextHelper, iosRuntimeRoot } from '../packages/parity/src/system-fonts/coretext.ts';

/** A named piece of that work. */
export type WarmStep = { readonly name: string; run(): unknown };

export const SYSTEM_FONT_STEPS: readonly WarmStep[] = [
  { name: 'the Core Text helper', run: coreTextHelper },
  { name: 'the iOS simulator runtime', run: iosRuntimeRoot },
];

/** Runs each step and reports how long it took; a Mac without Xcode skips the rest, and its tests report the missing toolchain. */
export function warmSystemFonts(steps: readonly WarmStep[] = SYSTEM_FONT_STEPS, say: (line: string) => void = (line) => writeSync(2, `${line}\n`)): void {
  for (const step of steps) {
    const start = performance.now();
    try {
      step.run();
    } catch (e) {
      if (!(e instanceof CoreTextUnavailable)) throw e;
      say(`system fonts: ${step.name} is unavailable, so the tests that need it say so: ${e.message}`);
      return;
    }
    say(`system fonts: ${step.name} ready in ${((performance.now() - start) / 1000).toFixed(1)} s`);
  }
}

export default function setup(): void {
  if (process.platform === 'darwin') warmSystemFonts();
}
