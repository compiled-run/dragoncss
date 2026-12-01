// An export file writes each distinct node and plan entry of an ungrouped page's interaction states, and each distinct product
// interaction level of a grouped page, once; reading it back gives the export.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import type { MarklessPlan } from '../src/markless-plan.ts';
import { marklessStyleExport } from '../src/markless-style-input.ts';
import type { ExportTarget } from '../src/native-style-export.ts';
import { parseNativeStyleExport, serializeNativeStyleExport } from '../src/native-style-export.ts';
import { repoPath } from '../src/paths.ts';
import { exportOf, TEXT } from './markless-state-groups-model.ts';

const { runMarklessLayout } = (await import(new URL('../../translate/harness/harness.ts', import.meta.url).href)) as { runMarklessLayout(line: string): string };
const FLUID = 'examples/markless-styles/input/fluid.native-style-input.json';
const withCss = (path: string, css: string): string => {
  const read = JSON.parse(readFileSync(repoPath(path), 'utf8')) as { css: string };
  return JSON.stringify({ ...read, css: `${read.css}\n${css}` });
};

// Four links in a row, each with :hover, :active and :focus-visible: every interaction state repeats the other links unchanged.
const links = ['h1', 'h2', 'h3', 'h4'];
const input = JSON.stringify({
  version: 'markless.native-style-input/0',
  component: 'Page',
  nodes: [
    { kind: 'element', id: 'h0', element: 'nav', parent: null, attributes: { class: 'bar' } },
    ...links.flatMap((id, i) => [
      { kind: 'element', id, element: 'a', parent: 'h0', attributes: { class: 'link', href: `/p${i}` } },
      { kind: 'text', id: `${id}t`, parent: id, text: `Page ${i}` },
    ]),
  ],
  css: '.bar { display: flex; gap: 8px; } .link { padding: 4px; color: #123; text-decoration: none; } .link:hover { color: #a00; } .link:active { background: #eee; } .link:focus-visible { outline: 2px solid #06c; }',
  states: [],
});

describe('serializeNativeStyleExport', () => {
  afterEach(() => {
    delete process.env['DRAGON_EXPORT_MAX_MB'];
  });

  it('writes each distinct interaction node once, and the file reads back as the export', () => {
    const { exported } = marklessStyleExport(input, 'links.json');
    const text = serializeNativeStyleExport(exported, 1);
    const file = JSON.parse(text) as { targets: Record<string, { interactionNodes: unknown[]; interaction: { levels: { states: { nodes: unknown[] }[] }[] } }> };
    for (const t of ['ios', 'android'] as const) {
      const full = exported.targets[t]!.interaction!.levels.flatMap((l) => l.states.flatMap((s) => s.nodes));
      const written = file.targets[t]!;
      expect(written.interaction.levels.flatMap((l) => l.states.flatMap((s) => s.nodes)).every((n) => typeof n === 'number'), t).toBe(true);
      expect(written.interactionNodes.length, t).toBeLessThan(full.length / 2);
    }
    expect(parseNativeStyleExport(text)).toEqual(exported);
    expect(text.length).toBeLessThan(JSON.stringify(exported, null, 1).length / 2);
  });

  it.each([
    ['links', input, 'links.json'],
    ['fluid cells', withCss(FLUID, '.cell:active { background: #2a9d8f; } .cell:focus-visible { outline: 2px solid #06c; }'), FLUID],
  ])('writes the plan entry of %s interaction states once where they share it, and each state lays out as before', (_, text, path) => {
    const at = { viewport: { width: 402, height: 778 }, dpr: 2 };
    const { exported } = marklessStyleExport(text, path, undefined, 'system', { ios: at, android: at }, true);
    const written = serializeNativeStyleExport(exported);
    const file = JSON.parse(written) as { targets: Record<string, Pick<ExportTarget, 'assignments' | 'plan' | 'planNames' | 'interaction'>> };
    for (const t of ['ios', 'android'] as const) {
      const whole = exported.targets[t]!;
      const slim = file.targets[t]!;
      const own = whole.assignments.length;
      const [wholePlan, slimPlan] = [whole.plan as MarklessPlan, slim.plan as MarklessPlan];
      expect(slimPlan.assignments.length, t).toBeLessThan(wholePlan.assignments.length);
      expect(slim.planNames?.length, t).toBe(slimPlan.assignments.length);
      expect(slimPlan.assignments.slice(0, own), t).toEqual(wholePlan.assignments.slice(0, own));
      const layoutOf = (plan: MarklessPlan, assignment: number): string => runMarklessLayout(JSON.stringify({ assignment, dpr: at.dpr, viewport: at.viewport, safeArea: { top: 0, right: 0, bottom: 0, left: 0 }, plan }));
      for (const [i, level] of whole.interaction!.levels.entries()) {
        for (const [k, before] of (level.planAssignments ?? []).entries()) {
          const after = slim.interaction!.levels[i]!.planAssignments![k]!;
          expect(after, `${t} level ${i} state ${k}`).toBeGreaterThanOrEqual(own);
          expect([slimPlan.assignments[after], slim.planNames![after]], `${t} level ${i} state ${k}`).toEqual([wholePlan.assignments[before], whole.planNames![before]]);
          expect(layoutOf(slimPlan, after), `${t} level ${i} state ${k}`).toBe(layoutOf(wholePlan, before));
        }
      }
    }
    expect(parseNativeStyleExport(written)).toEqual(exported);
  });

  it('refuses a file whose state names a plan entry that is no interaction state’s', () => {
    const at = { viewport: { width: 402, height: 778 }, dpr: 2 };
    const { exported } = marklessStyleExport(input, 'links.json', undefined, 'system', { ios: at, android: at }, true);
    const file = JSON.parse(serializeNativeStyleExport(exported)) as { targets: { ios: { interaction: { levels: { planAssignments: number[] }[] } } } };
    file.targets.ios.interaction.levels[0]!.planAssignments[0] = 0;
    expect(() => parseNativeStyleExport(JSON.stringify(file))).toThrow("native style export: level 0 names plan entry 0, which is no interaction state's entry");
  });

  it('stops with the stack of the state that passes the byte bound', () => {
    const { exported } = marklessStyleExport(input, 'links.json');
    process.env['DRAGON_EXPORT_MAX_MB'] = '0.001';
    expect(() => serializeNativeStyleExport(exported)).toThrow(/Page: ios's assignment 0 interaction state \d+ brings the export to [\d.]+ MB of JSON, past the 0 MB bound \(DRAGON_EXPORT_MAX_MB\)\nError:? ?\n\s+at [^]*\bat indexOf /);
  });

  it('writes each distinct product interaction level of a grouped page once, and the file reads back as the export', () => {
    const exported = exportOf(TEXT, true, false);
    const written = serializeNativeStyleExport(exported);
    const file = JSON.parse(written) as { targets: Record<string, { product: { interaction: { levels: unknown[]; pool: unknown[] } } }> };
    for (const t of ['ios', 'android'] as const) {
      const levels = exported.targets[t]!.product!.interaction!.levels;
      const { levels: index, pool } = file.targets[t]!.product.interaction;
      expect(levels.length, t).toBeGreaterThan(1);
      expect(index.every((k) => typeof k === 'number'), t).toBe(true);
      expect(pool.length, t).toBe(new Set(levels.map((l) => JSON.stringify(l))).size);
    }
    expect(parseNativeStyleExport(written)).toEqual(exported);
  });

  it('refuses a file whose product combination names a level the pool has not', () => {
    const file = JSON.parse(serializeNativeStyleExport(exportOf(TEXT, true, false))) as { targets: { ios: { product: { interaction: { levels: number[] } } } } };
    file.targets.ios.product.interaction.levels[0] = 10_000;
    expect(() => parseNativeStyleExport(JSON.stringify(file))).toThrow('native style export: a product combination names interaction level 10000, which the pool has not');
  });

  it('refuses a file whose state names a node the pool has not', () => {
    const { exported } = marklessStyleExport(input, 'links.json');
    const file = JSON.parse(serializeNativeStyleExport(exported)) as { targets: { ios: { interaction: { levels: { states: { nodes: number[] }[] }[] } } } };
    (file.targets.ios.interaction.levels[0]!.states[0]!.nodes as number[])[0] = 10_000;
    expect(() => parseNativeStyleExport(JSON.stringify(file))).toThrow('native style export: an interaction state names node 10000, which interactionNodes has not');
  });
});
