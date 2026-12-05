// The harness's field readers name the path of a field only when it is wrong (numField, kindOf): the refusal still names the full
// path, as a host's log needs it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { marklessStyleExport } from '../src/markless-style-input.ts';
import { repoPath } from '../src/paths.ts';

type Parsed = { readonly plan: unknown };
const harness = (await import(new URL('../../translate/harness/harness.ts', import.meta.url).href)) as {
  parseMarklessPlan(text: string): Parsed;
  runMarklessLayoutWithPlan(line: string, sent: Parsed): string;
};

const FILE = 'examples/markless-styles/input/rows.native-style-input.json';

describe('harness field paths', () => {
  it('lays the example out, and names a number field that is not a number by its path', () => {
    const x = marklessStyleExport(readFileSync(repoPath(FILE), 'utf8'), FILE, undefined, 'system', undefined, true).exported.targets.ios!;
    const line = (dpr: unknown): string => JSON.stringify({ assignment: 0, dpr, viewport: x.viewport, safeArea: { top: 0, right: 0, bottom: 0, left: 0 }, sticky: true, textAreas: true });
    const sent = harness.parseMarklessPlan(JSON.stringify(x.plan));
    expect(harness.runMarklessLayoutWithPlan(line(x.dpr), sent).startsWith('["ok"')).toBe(true);
    expect(harness.runMarklessLayoutWithPlan(line('three'), sent)).toBe('["harness-error","$.dpr: expected a number"]');
  });
});
