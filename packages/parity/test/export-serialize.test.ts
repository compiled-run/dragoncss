// An export file writes each distinct node of an ungrouped page's interaction states once; reading the file back gives the export.
import { afterEach, describe, expect, it } from 'vitest';
import { marklessStyleExport } from '../src/markless-style-input.ts';
import { parseNativeStyleExport, serializeNativeStyleExport } from '../src/native-style-export.ts';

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

  it('stops with the stack of the state that passes the byte bound', () => {
    const { exported } = marklessStyleExport(input, 'links.json');
    process.env['DRAGON_EXPORT_MAX_MB'] = '0.001';
    expect(() => serializeNativeStyleExport(exported)).toThrow(/Page: ios's assignment 0 interaction state \d+ brings the export to [\d.]+ MB of JSON, past the 0 MB bound \(DRAGON_EXPORT_MAX_MB\)\nError:? ?\n\s+at [^]*\bat indexOf /);
  });

  it('refuses a file whose state names a node the pool has not', () => {
    const { exported } = marklessStyleExport(input, 'links.json');
    const file = JSON.parse(serializeNativeStyleExport(exported)) as { targets: { ios: { interaction: { levels: { states: { nodes: number[] }[] }[] } } } };
    (file.targets.ios.interaction.levels[0]!.states[0]!.nodes as number[])[0] = 10_000;
    expect(() => parseNativeStyleExport(JSON.stringify(file))).toThrow('native style export: an interaction state names node 10000, which interactionNodes has not');
  });
});
