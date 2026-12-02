// A ctx keeps each layoutContents result and intrinsic inline size by node and arguments (block.ts Ctx layouts and intrinsics).
// This lays out every DPR-1, DPR-3 and DPR-2.625 vector twice, keeping nothing and keeping, and needs the answers byte-identical.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { layout, measurerFor, validateLayoutInput } from '../src/index.ts';

const kept = vi.hoisted(() => {
  const state = { keep: true, lookups: 0, hits: 0 };
  class Counted<K, V> extends Map<K, V> {
    override get(k: K): V | undefined {
      state.lookups++;
      const v = state.keep ? super.get(k) : undefined;
      if (v !== undefined) state.hits++;
      return v;
    }
  }
  return { state, Counted };
});

vi.mock(import('../src/block.ts'), async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, newCtx: (...a: Parameters<typeof real.newCtx>) => ({ ...real.newCtx(...a), layouts: new kept.Counted(), intrinsics: new kept.Counted() }) };
});

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'vectors');
const folders = [dir, join(dir, 'dpr-3'), join(dir, 'dpr-2.625')];

function answer(file: string, keep: boolean): string {
  const v = JSON.parse(readFileSync(file, 'utf8')) as { platform: string; input: unknown };
  const m = measurerFor(v.platform);
  if (m.kind !== 'ok') throw new Error(`${file}: ${m.code}`);
  const valid = validateLayoutInput(v.input);
  if (!valid.ok) throw new Error(`${file}: ${JSON.stringify(valid.errors)}`);
  kept.state.keep = keep;
  try {
    return JSON.stringify(layout(valid.input, m.measurer));
  } catch (e) {
    return `threw ${String(e)}`;
  } finally {
    kept.state.keep = true;
  }
}

describe('a layout that keeps results within a pass answers exactly as one that keeps none', () => {
  for (const folder of folders) {
    const files = readdirSync(folder).filter((f) => f.endsWith('.json')).sort();
    it(`${folder.slice(dir.length) || 'DPR 1'}: all ${files.length} vectors byte-identical, and kept results are reused`, () => {
      expect(files.length).toBeGreaterThan(0);
      kept.state.lookups = 0;
      kept.state.hits = 0;
      for (const f of files) expect(answer(join(folder, f), true), f).toBe(answer(join(folder, f), false));
      expect(kept.state.lookups).toBeGreaterThan(0);
      expect(kept.state.hits).toBeGreaterThan(0);
    });
  }

  it('keeping nothing really keeps nothing: the planted switch turns every hit off', () => {
    const f = join(dir, (readdirSync(dir).filter((n) => n.endsWith('.json')).sort()[0]) as string);
    kept.state.hits = 0;
    kept.state.lookups = 0;
    answer(f, false);
    expect(kept.state.lookups).toBeGreaterThan(0);
    expect(kept.state.hits).toBe(0);
  });
});
