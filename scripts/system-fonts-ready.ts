// The build machine's one-time system-font work, done before a test run so that no test pays it inside its time limit: compiling
// the Core Text helper into node_modules/.cache, reading iOS's SFUI out of the simulator runtime, and a page exported in system
// fonts with a character their faces lack, which runs macOS's font fallback and Android's fallback walk and caches the Android
// image's font files. Each step's seconds are printed: on a fresh hosted macOS VM the first system-font test took 11 to 160 s for
// a page that exports in 1.7 s once they are done (markless-follows.test.ts, 7 timeouts in full tests to batch 81).
// Run with: node --conditions=dragon-internal scripts/system-fonts-ready.ts
import { coreTextHelper, iosRuntimeFont } from '../packages/parity/src/system-fonts/coretext.ts';
import { marklessStyleExport } from '../packages/parity/src/markless-style-input.ts';

const step = <T>(what: string, run: () => T): T => {
  const at = performance.now();
  const out = run();
  console.log(`system fonts ready: ${what} in ${((performance.now() - at) / 1000).toFixed(1)} s`);
  return out;
};

if (process.platform !== 'darwin') {
  console.log('system fonts ready: nothing to do off macOS, where no system-font test runs');
  process.exit(0);
}
step('the Core Text helper compiled', () => coreTextHelper());
step("iOS's SFUI.ttf read from the simulator runtime", () => iosRuntimeFont('SFUI.ttf'));
const page = JSON.stringify({
  version: 'markless.native-style-input/0',
  component: 'Ready',
  css: 'main { display: block; margin: 0; font-family: system-ui, sans-serif; line-height: 1; }',
  fonts: [],
  states: [],
  nodes: [
    { kind: 'element', id: 'h0', element: 'main', parent: null, attributes: {} },
    { kind: 'element', id: 'h1', element: 'p', parent: 'h0', attributes: {} },
    // U+25CE is in no system-ui face on either platform, so each draws it in a fallback face.
    { kind: 'text', id: 'h1:text0', parent: 'h1', text: 'Rated ◎ 4.5' },
  ],
});
const at = { viewport: { width: 402, height: 778 }, dpr: 3 };
const exported = step('a page with a fallback character exported in system fonts on iOS and Android', () => marklessStyleExport(page, 'ready.native-style-input.json', undefined, 'system', { ios: at, android: at }, true).exported);
for (const t of ['ios', 'android'] as const) {
  const faces = exported.targets[t]?.assignments[0]?.nodes.find((n) => n.id === 'h1:text0')?.lines?.flatMap((l) => l.runs.map((r) => r.face)) ?? [];
  if (!faces.some((f) => f.startsWith('system:fallback:'))) throw new Error(`system fonts ready: ${t} drew no run in a fallback face (${faces.join(', ')}), so its fallback was not run`);
}
