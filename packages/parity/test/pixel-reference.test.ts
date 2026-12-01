// The Chrome pixel reference and the points protocol (notes/T015-p4-review-p5-plan.md section 4 item 5): one committed PNG per case
// per device DPR at the raster size rule, the manifest's sha256 and sizes, the glyph rule from engine data and the font's glyph boxes
// (Ahem only), the run file the apps read, and check (c) against the committed PNGs.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { NativeProgram } from 'dragon';
import { CHROME_VERSION, pixelArgsAt } from '../src/chrome.ts';
import { readBreakVector } from '../src/line-breaks.ts';
import { readSamples } from '../src/native-compare.ts';
import { deviceCheckCases, nativeCases, nativeCompile } from '../src/native-host.ts';
import { nativePrograms } from 'dragon';
import { DPRS, layoutCases } from '../src/dpr.ts';
import { repoPath } from '../src/paths.ts';
import type { PixelManifest } from '../src/pixel-reference.ts';
import type { BottomScanlines } from '../src/pixel-reference.ts';
import { PLANT_CASE } from '../src/device-run.ts';
import { ahemGlyphBoxes, BOTTOM_SCANLINES_PATH, casePoints, caseSamples, checkCasePixels, committedPixels, decodePng, expectedPixelsDir, expectedPixelsPath, glyphLines, PIXEL_MANIFEST, pngSize, rasterSize, RASTER_RULE, runFileText } from '../src/pixel-reference.ts';
import { BACKEND_OF } from '../src/native-host.ts';
import { deviceDprs } from '../src/targets.ts';
import { shapedCaseIds } from '../src/text-latin-run.ts';
import { withoutTransforms } from '../src/paint-samples/transform.ts';
import type { SamplePoint } from '../src/samples.ts';
import { generateGlyphSamples, GLYPH_EDGE_RULE, glyphClearance, ruleKind, SAMPLE_INSET_DEVICE_PX } from '../src/samples.ts';

const cases = nativeCases();
const I = SAMPLE_INSET_DEVICE_PX;

describe('committed Chrome pixels', () => {
  const manifest = JSON.parse(readFileSync(PIXEL_MANIFEST(), 'utf8')) as PixelManifest;
  it('the raster rule: ceil(viewport x DPR), so the 2.625 root of a 400x300 viewport is 1050x788', () => {
    expect(rasterSize({ width: 400, height: 300 }, 2.625)).toEqual({ width: 1050, height: 788 });
    expect(rasterSize({ width: 400, height: 300 }, 3)).toEqual({ width: 1200, height: 900 });
    expect(manifest.rasterRule).toBe(RASTER_RULE);
  });
  it('one PNG per case per device DPR, each at the raster size, with the manifest sha256, Chrome version and flags', () => {
    expect(manifest.chrome).toBe(CHROME_VERSION);
    expect(manifest.sets.map((s) => s.dpr)).toEqual([...DPRS]);
    for (const s of manifest.sets) {
      expect(s.flags).toEqual(pixelArgsAt(s.dpr));
      // SELD-R2 PR 5: the device pixels lane's cases, the forced device cases after the layout device cases (deviceCheckCases).
      const shot = deviceCheckCases();
      expect(s.cases.map((c) => c.case)).toEqual(shot.map((n) => n.case.id));
      expect(readdirSync(expectedPixelsDir(s.dpr)).filter((f) => f.endsWith('.png')).length).toBe(shot.length);
      for (const c of s.cases) {
        const png = readFileSync(expectedPixelsPath(c.case, s.dpr));
        expect(createHash('sha256').update(png).digest('hex'), `${c.case}@${s.dpr}`).toBe(c.sha256);
        const n = shot.find((x) => x.case.id === c.case);
        expect([c.width, c.height]).toEqual(Object.values(rasterSize(n?.case.environment.viewport ?? { width: 0, height: 0 }, s.dpr)));
      }
    }
  });
  it('the committed set is at most 50 MB', () => {
    const size = (dir: string): number => readdirSync(dir).reduce((n, f) => n + (statSync(join(dir, f)).isDirectory() ? size(join(dir, f)) : statSync(join(dir, f)).size), 0);
    expect(size(repoPath('packages/parity/expected-pixels'))).toBeLessThanOrEqual(50e6);
  });
  it('the PNG reader reads what Chrome wrote', () => {
    const img = decodePng(readFileSync(expectedPixelsPath('color-border-sides', 3)));
    expect([img.width, img.height, img.data.length]).toEqual([1200, 900, 1200 * 900 * 4]);
    expect([...img.data.slice(0, 4)]).toEqual([255, 255, 255, 255]);
  });
});

// interaction-focus~fx504fb92901bd-rtl forces :focus-visible after the page has painted, and its focus ring crosses a raster tile
// edge at DPR 3. With partial raster, Chrome re-rasters only the invalidated part of a tile that was already rastered, so the
// ring's anti-aliased corners came out one of two ways, depending on whether the unforced page had been rastered before the force:
// about half of all shots each way, and every regeneration rewrote the committed PNG. pixel-capture launches with
// WHOLE_TILE_RASTER, so the pixels no longer depend on what the page painted before.
describe('a forced case shoots the same pixels every time', () => {
  it('interaction-focus~fx504fb92901bd-rtl at DPR 3, 16 shots 8 at a time, as pixel-capture takes them', async () => {
    const { launchChrome, launchArgsOf, openPage, pixelArgsAt, WHOLE_TILE_RASTER } = await import('../src/chrome.ts');
    const { inOrder } = await import('../src/chrome-pool.ts');
    const { atDpr } = await import('../src/dpr.ts');
    const c = deviceCheckCases().find((n) => n.case.id === 'interaction-focus~fx504fb92901bd-rtl')?.case;
    if (c === undefined || c.authoredPrepare === null) throw new Error('no forced case interaction-focus~fx504fb92901bd-rtl');
    const prepare = c.authoredPrepare;
    const browser = await launchChrome(3, { extra: [WHOLE_TILE_RASTER] });
    try {
      // Every pixel-capture flag reaches Chrome, through the overlay-scrollbar launch of the reference platform too.
      expect(launchArgsOf(browser)?.slice(0, pixelArgsAt(3).length)).toEqual(pixelArgsAt(3));
      const shots = await inOrder([...Array(16).keys()], 8, async () => {
        const page = await openPage(browser, c.authoredHtml, atDpr(c.environment, 3));
        try {
          await prepare(page);
          const cdp = await page.context().newCDPSession(page);
          const r = (await cdp.send('Page.captureScreenshot', { format: 'png' })) as { data: string };
          return createHash('sha256').update(Buffer.from(r.data, 'base64')).digest('hex');
        } finally {
          await page.context().close();
        }
      });
      expect(new Set(shots).size).toBe(1);
    } finally {
      await browser.close();
    }
  }, 120_000);
});

describe('the glyph rule', () => {
  it("Ahem's glyph boxes from the font: X is the em square, the space is blank", () => {
    const b = ahemGlyphBoxes();
    expect(b.get(0x58)).toEqual({ xMin: 0, yMin: -200, xMax: 1000, yMax: 800 });
    expect(b.get(0x20)).toBeNull();
  });
  it('interior points clear of every glyph edge by the inset; one scanline across the first left and the last right glyph edge', () => {
    const line = { id: 't:text0:line0', glyphs: [{ left: 10.25, right: 40.25, top: 5, bottom: 35 }, { left: 40.25, right: 70.25, top: 5, bottom: 35 }] };
    const pts = generateGlyphSamples([line], { width: 200, height: 100 });
    expect(generateGlyphSamples([line], { width: 200, height: 100 })).toEqual(pts);
    const interior = pts.filter((p) => ruleKind(p.rule) === 'glyph');
    expect(interior.map((p) => p.rule)).toEqual(['glyph:t:text0:line0:0', 'glyph:t:text0:line0:1']);
    line.glyphs.forEach((g, k) => {
      const p = interior[k];
      expect(p !== undefined && p.x >= g.left + I && p.x + 1 <= g.right - I && p.y >= g.top + I && p.y + 1 <= g.bottom - I).toBe(true);
    });
    const left = pts.filter((p) => p.rule === 'edge:t:text0:line0:glyph-left');
    const right = pts.filter((p) => p.rule === 'edge:t:text0:line0:glyph-right');
    expect(left[0]?.x).toBeLessThanOrEqual(10.25 - I - 1);
    expect(left[left.length - 1]?.x).toBeGreaterThanOrEqual(10.25 + I);
    expect(right[0]?.x).toBeGreaterThanOrEqual(70.25 + I);
    expect(right[right.length - 1]?.x).toBeLessThanOrEqual(70.25 - I - 1);
    expect(left.every((p, i) => i === 0 || p.x === (left[i - 1]?.x ?? 0) + 1)).toBe(true);
  });
  it('every case at every device DPR gets glyph points from engine data; text-wrap-spaces has them on every line inside the raster', () => {
    const n = cases.find((c) => c.case.id === 'text-wrap-spaces');
    if (n === undefined) throw new Error('no text-wrap-spaces');
    const pts = casePoints(n.programs.uikit, n.case.environment.viewport, 3);
    const lines = glyphLines(n.programs.uikit, n.case.environment.viewport, 3);
    expect(lines.length).toBe(readBreakVector('text-wrap-spaces', 3)?.texts.reduce((k, t) => k + t.lines.length, 0));
    const size = rasterSize(n.case.environment.viewport, 3);
    const inside = lines.filter((l) => l.glyphs.some((g) => g.right <= size.width && g.bottom <= size.height));
    expect(inside.length).toBeGreaterThan(0);
    for (const l of inside) expect(pts.some((p) => p.rule.startsWith(`glyph:${l.id}:`)), l.id).toBe(true);
    for (const l of lines.filter((x) => !inside.includes(x))) expect(pts.some((p) => p.rule.startsWith(`glyph:${l.id}:`)), l.id).toBe(false);
    expect(pts.filter((p) => p.rule.endsWith(':glyph-left')).length).toBeGreaterThan(0);
    for (const dpr of DPRS) for (const c of cases) expect(() => casePoints(c.programs.uikit, c.case.environment.viewport, dpr), `${c.case.id}@${dpr}`).not.toThrow();
  });
  // TXT1a-2 retarget: a real bundled face has glyph boxes now (its shaped HarfBuzz extents); a face the host was never given is refused.
  it('refuses a face that is not bundled', () => {
    const n = cases.find((c) => c.case.id === 'text-wrap-spaces');
    if (n === undefined) throw new Error('no text-wrap-spaces');
    const other = JSON.parse(JSON.stringify(n.programs.uikit).replaceAll('"family":"Ahem"', '"family":"Inter"')) as NativeProgram;
    expect(() => glyphLines(other, n.case.environment.viewport, 3)).toThrow(/the engine refused the input/);
  });

  it('gives a real face its shaped glyph boxes on every inked line of every real-face shaped case (native lowering, as the devices run it)', () => {
    // The glyph rule's real-face extents, on each real-face case's native lowering (on by default since TXT1a-2 phase R).
    const shaped = shapedCaseIds();
    let lines = 0;
    for (const { spec, cases: own } of layoutCases()) {
      if (spec.id === 'text-ahem-fractional' || !own.some((c) => shaped.has(c.id))) continue;
      for (const c of own) {
        const p = nativePrograms(nativeCompile(spec, c.environment.direction, true), c.assignment);
        if (p.kind !== 'ready') throw new Error(`${c.id}: ${p.reason}`);
        for (const l of glyphLines(p.programs.uikit, c.environment.viewport, 3)) {
          lines++;
          expect(l.glyphs.length, l.id).toBeGreaterThan(0);
          for (const g of l.glyphs) expect(g.right > g.left && g.bottom > g.top, l.id).toBe(true);
        }
      }
    }
    expect(lines).toBeGreaterThan(50);
  });
});

describe('the glyph clearance over the corpus (T093 ruling A)', () => {
  // Per target and device DPR and per case, the rules whose point no along-position keeps clear of the engine's glyph boxes, by
  // rule kind (edge:glyph is a glyph-edge scanline), and of those the edge and border rules that kept clear pixels as "<rule>:clear"
  // colour points (addendum F2). A change here changes what the device lanes compare; it needs a written reason. PIN-DERIVE: the
  // pins are one line per case in glyph-clearance-pins.json, keyed <target>@<dpr> (a case with none has no line), so a new case adds
  // its own line and leaves every other case's pin alone. Rewrite with DRAGON_PIN_WRITE=1; give a written reason for every changed line.
  const PINS = new URL('./glyph-clearance-pins.json', import.meta.url);
  type Tally = { dropped: Record<string, number>; rescued: Record<string, number> };
  const byCase = JSON.parse(readFileSync(PINS, 'utf8')) as Record<string, Record<string, Tally>>;
  const isCounts = (v: unknown): boolean => typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((n) => Number.isInteger(n) && (n as number) > 0);
  /** The pins file's shape problems: each case maps <target>@<dpr> to exactly { dropped, rescued } positive counts. */
  function pinsShape(): string[] {
    if (typeof byCase !== 'object' || byCase === null || Array.isArray(byCase)) return ['not an object of cases'];
    return Object.entries(byCase).flatMap(([c, v]) => {
      if (typeof v !== 'object' || v === null || Array.isArray(v)) return [`${c}: not an object of <target>@<dpr> tallies`];
      return Object.entries(v as Record<string, unknown>).flatMap(([at, t]) => {
        const ok = /^(ios|android)@[0-9.]+$/.test(at) && typeof t === 'object' && t !== null && Object.keys(t).sort().join() === 'dropped,rescued' && isCounts((t as Tally).dropped) && isCounts((t as Tally).rescued);
        return ok ? [] : [`${c} ${at}: not { dropped, rescued } counts`];
      });
    });
  }
  /** The pins of one <target>@<dpr>, by case. */
  const pinsAt = (at: string): Record<string, Tally> => Object.fromEntries(Object.entries(byCase).flatMap(([c, v]) => (v[at] === undefined ? [] : [[c, v[at]]])));
  /** The tallies computed in this run, by <target>@<dpr>: a rewrite takes these and keeps the file's pins only for the rest. */
  const fresh: Record<string, Record<string, Tally>> = {};
  const bottoms = JSON.parse(readFileSync(BOTTOM_SCANLINES_PATH(), 'utf8')) as BottomScanlines;
  for (const target of ['ios', 'android'] as const) {
    it(`${target}: dropped and rescued rules and per-case glyph-bottom scanlines are pinned; every point is clear of every glyph box edge but a glyph-edge scanline's own`, () => {
      expect(pinsShape()).toEqual([]);
      const got: Record<string, Record<string, Tally>> = {};
      const gotBottoms: Record<string, Record<string, [number, number]>> = {};
      for (const dpr of deviceDprs(target)) {
        const tallies: Record<string, Tally> = {};
        const perCase: Record<string, [number, number]> = {};
        for (const n of cases) {
          const p = n.programs[BACKEND_OF[target]];
          const r = caseSamples(p, n.case.environment.viewport, dpr);
          const dropped: Record<string, number> = {};
          const rescued: Record<string, number> = {};
          for (const d of r.dropped) {
            const k = `${ruleKind(d)}${GLYPH_EDGE_RULE.test(d) ? ':glyph' : ''}`;
            dropped[k] = (dropped[k] ?? 0) + 1;
          }
          for (const d of r.rescued) rescued[ruleKind(d)] = (rescued[ruleKind(d)] ?? 0) + 1;
          if (r.dropped.length + r.rescued.length > 0) tallies[n.case.id] = { dropped, rescued };
          const lines = glyphLines(p, n.case.environment.viewport, dpr);
          const glyphs = lines.flatMap((l) => l.glyphs);
          const rules = new Set(r.points.map((q) => q.rule));
          const inked = lines.filter((l) => l.glyphs.length > 0);
          if (inked.length > 0) perCase[n.case.id] = [inked.filter((l) => rules.has(`edge:${l.id}:glyph-bottom`)).length, inked.length];
          const unclear = (q: SamplePoint) => glyphs.filter((g) => glyphClearance(q.x, q.y, g) < I).length;
          const scanlines = new Map<string, SamplePoint[]>();
          // The glyph boxes are untransformed, so the clearance is judged on the base points; the transform module maps them and keeps
          // each mapped point clear of the transformed edges (PNT2, pnt2-samples.test.ts).
          const plain = withoutTransforms(p);
          for (const q of (plain === p ? r : caseSamples(plain, n.case.environment.viewport, dpr)).points) {
            if (GLYPH_EDGE_RULE.test(q.rule)) scanlines.set(q.rule, [...(scanlines.get(q.rule) ?? []), q]);
            else if (unclear(q) > 0) throw new Error(`${target} ${n.case.id}@${dpr}: ${q.rule} at ${q.x},${q.y} is within ${I} device px of a glyph box edge`);
          }
          for (const [rule, line] of scanlines) {
            const ends = [line[0], line[line.length - 1]] as SamplePoint[];
            if (ends.some((q) => unclear(q) > 0) || line.some((q) => unclear(q) > 1)) throw new Error(`${target} ${n.case.id}@${dpr}: ${rule} is not clear of the other glyph boxes`);
          }
        }
        got[`${target}@${dpr}`] = tallies;
        gotBottoms[String(dpr)] = perCase;
        // The plant case has a glyph-bottom scanline and an x centre pair on every line (addendum F1).
        const plant = cases.find((c) => c.case.id === PLANT_CASE);
        if (plant === undefined) throw new Error(`no plant case ${PLANT_CASE}`);
        const plantLines = glyphLines(plant.programs[BACKEND_OF[target]], plant.case.environment.viewport, dpr).filter((l) => l.glyphs.length > 0);
        const plantRules = new Set(casePoints(plant.programs[BACKEND_OF[target]], plant.case.environment.viewport, dpr).map((q) => q.rule));
        expect(plantLines.length).toBeGreaterThan(0);
        for (const l of plantLines) for (const side of ['bottom', 'left', 'right']) expect(plantRules.has(`edge:${l.id}:glyph-${side}`), `${PLANT_CASE}@${dpr} ${l.id} glyph-${side}`).toBe(true);
      }
      if (process.env['DRAGON_PIN_WRITE'] === '1') {
        // Pins this run computed replace the file's at their <target>@<dpr> (a case with no drops there loses its entry); pins of
        // a target this run did not reach are kept, so the ios and android tests never overwrite each other's.
        Object.assign(fresh, got);
        const written: Record<string, Record<string, Tally>> = {};
        for (const [c, v] of Object.entries(byCase)) for (const [at, t] of Object.entries(v)) if (!(at in fresh)) (written[c] ??= {})[at] = t;
        for (const [at, tallies] of Object.entries(fresh)) for (const [c, t] of Object.entries(tallies)) (written[c] ??= {})[at] = t;
        const sorted = <T>(o: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
        const lines = Object.keys(written).sort().map((c) => `  ${JSON.stringify(c)}: ${JSON.stringify(sorted(Object.fromEntries(Object.entries(written[c] ?? {}).map(([at, t]) => [at, { dropped: sorted(t.dropped), rescued: sorted(t.rescued) }]))))}`);
        writeFileSync(PINS, `{\n${lines.join(',\n')}\n}\n`);
      }
      for (const at of Object.keys(got)) expect(got[at], at).toEqual(pinsAt(at));
      // A pin at a DPR this target does not run would never be compared.
      expect([...new Set(Object.values(byCase).flatMap((v) => Object.keys(v)).filter((at) => at.startsWith(`${target}@`) && !(at in got)))]).toEqual([]);
      // Regenerate with pnpm run parity:glyph-b3 -- --write-bottom-pins, and give a written reason for every change.
      expect(gotBottoms).toEqual(bottoms[target]);
    });
  }
});

describe('the points protocol and check (c)', () => {
  it('the run file names the cases in order, then each point, then the hold flag; a tab in an id is refused', () => {
    expect(runFileText([{ id: 'a', points: [{ x: 1, y: 2, rule: 'interior:n1' }] }, { id: 'b#0', points: [] }], true)).toBe('case\ta\npoint\ta\t1\t2\tinterior:n1\ncase\tb#0\nhold\t1\n');
    expect(() => runFileText([{ id: 'a\tb', points: [] }], false)).toThrow(/tab or newline/);
  });
  it("samples read from Chrome's own PNG pass (c); a capture of the wrong size fails before any colour", () => {
    const n = cases.find((c) => c.case.id === 'color-border-sides');
    const img = committedPixels('color-border-sides', 2.625);
    if (n === undefined || img === null) throw new Error('no color-border-sides pixels');
    const pts = casePoints(n.programs['android-views'], n.case.environment.viewport, 2.625);
    const want = rasterSize(n.case.environment.viewport, 2.625);
    expect(checkCasePixels(readSamples(img, pts), pts, img, want, want).problems).toEqual([]);
    expect(checkCasePixels(readSamples(img, pts), pts, img, want, { width: 1050, height: 787 }).problems).toEqual(['the native capture is 1050x787, the raster rule 1050x788']);
  });
});

describe('pngSize', () => {
  it('reads the IHDR size of every committed pixel PNG the same as a full decode', () => {
    const dir = repoPath('packages/parity/expected-pixels/darwin-arm64/dpr-2');
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.png')).slice(0, 25)) {
      const png = readFileSync(join(dir, f));
      const img = decodePng(png);
      expect(pngSize(png)).toEqual({ width: img.width, height: img.height });
    }
  });
  it('refuses bytes that are not a PNG', () => {
    expect(() => pngSize(new Uint8Array(30))).toThrow('not a PNG');
  });
});
