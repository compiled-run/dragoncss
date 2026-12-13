// pnpm run parity:pixel-capture [-- --recheck <n>] (notes/T015-p4-review-p5-plan.md section 4 item 5): Chrome's pixels of every layout
// case at every device DPR, by CDP Page.captureScreenshot with chrome.ts flags (imported, unchanged) and the zoom guard, into
// packages/parity/expected-pixels/<platform>/dpr-<d>/<case>.png with a manifest (sha256, Chrome, flags, size, the raster rule).
// --recheck n re-captures every n-th case per DPR and requires it byte-identical to the committed PNG; nothing is written. Every
// launch first requires CDP SystemInfo to report the software raster path (requireSoftwareRaster) and records it in the manifest.
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { injectHarness, launchChrome, openPage, pixelArgsAt, WHOLE_TILE_RASTER } from '../chrome.ts';
import { type MemoStats, memoized } from '../chrome-memo.ts';
import { CHROME_PAGES, inOrder } from '../chrome-pool.ts';
import type { ParityCase } from '../cases.ts';
import { atDpr, DPRS, zoomGuard } from '../dpr.ts';
import { deviceCheckCases } from '../native-host.ts';
import { repoPath } from '../paths.ts';
import type { RasterPath } from '../pixel-reference.ts';
import { decodePng, expectedPixelsDir, expectedPixelsPath, manifestText, PIXEL_MANIFEST, pixelManifest, rasterSize, requireSoftwareRaster } from '../pixel-reference.ts';
import { hostPlatform, REFERENCE_PLATFORM } from '../platform.ts';

const args = process.argv.slice(2);
const recheckAt = args.indexOf('--recheck');
const recheck = recheckAt >= 0 ? Number(args[recheckAt + 1]) : null;
if (recheck !== null && !(Number.isInteger(recheck) && recheck > 0)) throw new Error('--recheck takes a positive whole number');
const platform = hostPlatform();
if (platform !== REFERENCE_PLATFORM) throw new Error(`pixel captures are taken on the reference platform ${REFERENCE_PLATFORM}, not ${platform}`);
// SELD-R2 PR 5: the device check lanes' cases, the forced device cases included (forced-device.ts).
const cases = deviceCheckCases();

async function shoot(browser: Browser, c: ParityCase, dpr: number): Promise<Buffer> {
  const page = await openPage(browser, c.authoredHtml, atDpr(c.environment, dpr));
  try {
    if (c.authoredPrepare !== null) await c.authoredPrepare(page);
    const cdp = await page.context().newCDPSession(page);
    // The first raster takes each image decoded in the raster task or from the decode cache, whichever is ready, and the two
    // sample a clipped pixelated image's edge differently (replaced-pixelated); LayerTree.enable rasters the page again, and two
    // frames later every image draws from the cache (120 of 120 captures alike, against 1 to 8 in 20 differing).
    await cdp.send('LayerTree.enable');
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    const r = (await cdp.send('Page.captureScreenshot', { format: 'png' })) as { data: string };
    const png = Buffer.from(r.data, 'base64');
    const img = decodePng(png);
    const want = rasterSize(c.environment.viewport, dpr);
    if (img.width !== want.width || img.height !== want.height) throw new Error(`${c.id}@${dpr}: Chrome captured ${img.width}x${img.height}, the raster rule is ${want.width}x${want.height}`);
    return png;
  } finally {
    await page.context().close();
  }
}

// The code that decides a screenshot's bytes beside the page itself: this capture, the page setup and the DPR environment.
const PIXEL_CODE = ['packages/parity/src/cli/pixel-capture.ts', 'packages/parity/src/chrome.ts', 'packages/parity/src/dpr.ts'];
const memo: MemoStats = { hits: 0, misses: 0 };

/** shoot, remembered by its page (chrome-memo.ts); a case with a prepare script runs code the key cannot see, so it always shoots. */
function shootMemo(browser: Browser, c: ParityCase, dpr: number): Promise<Buffer> {
  if (c.authoredPrepare !== null) return shoot(browser, c, dpr);
  const env = atDpr(c.environment, dpr);
  return memoized('pixel', { html: injectHarness(c.authoredHtml, env), env, args: pixelArgsAt(dpr), raster: rasterSize(c.environment.viewport, dpr) }, PIXEL_CODE, memo, () => shoot(browser, c, dpr));
}

function dirBytes(dir: string): number {
  let n = 0;
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    const s = statSync(p);
    n += s.isDirectory() ? dirBytes(p) : s.size;
  }
  return n;
}

let exit = 0;
const sets: { dpr: number; raster: RasterPath; cases: { case: string; png: Uint8Array }[] }[] = [];
for (const dpr of DPRS) {
  const dir = expectedPixelsDir(dpr, platform);
  // Whole-tile raster (chrome.ts WHOLE_TILE_RASTER): a forced case's pixels no longer depend on what the page painted before.
  const browser = await launchChrome(dpr, { extra: [WHOLE_TILE_RASTER] });
  try {
    // The software-raster precondition (T085, P6a): no pixel is captured unless SystemInfo proves the CPU raster path.
    const raster = await requireSoftwareRaster(async () => {
      const cdp = await browser.newBrowserCDPSession();
      try {
        return await cdp.send('SystemInfo.getInfo');
      } finally {
        await cdp.detach();
      }
    });
    console.log(`parity:pixel-capture: DPR ${dpr}: SystemInfo rasterization ${raster.rasterization}, gpu_compositing ${raster.gpu_compositing}`);
    await zoomGuard(browser, dpr);
    const t = Date.now();
    if (recheck !== null) {
      let same = 0;
      const subset = cases.filter((_, i) => i % recheck === 0);
      const pngs = await inOrder(subset, CHROME_PAGES, (n) => shoot(browser, n.case, dpr));
      for (const [k, n] of subset.entries()) {
        const png = pngs[k] as Buffer;
        const committed = readFileSync(expectedPixelsPath(n.case.id, dpr, platform));
        if (Buffer.compare(png, committed) === 0) same++;
        else {
          console.log(`parity:pixel-capture --recheck: ${n.case.id}@${dpr}: the re-capture differs from the committed PNG`);
          exit = 1;
        }
      }
      console.log(`parity:pixel-capture --recheck ${recheck}: DPR ${dpr}: ${same}/${subset.length} re-captures byte-identical`);
    } else {
      mkdirSync(dir, { recursive: true });
      for (const f of readdirSync(dir)) if (f.endsWith('.png')) rmSync(join(dir, f));
      // Each case in its own context, CHROME_PAGES at a time; the manifest keeps case order.
      const set = await inOrder(cases, CHROME_PAGES, async (n) => {
        const png = await shootMemo(browser, n.case, dpr);
        writeFileSync(expectedPixelsPath(n.case.id, dpr, platform), png);
        return { case: n.case.id, png: png as Uint8Array };
      });
      sets.push({ dpr, raster, cases: set });
      const written = readdirSync(dir).filter((f) => f.endsWith('.png')).length;
      if (written !== cases.length) throw new Error(`DPR ${dpr}: ${written} PNGs written, ${cases.length} cases`);
      console.log(`parity:pixel-capture: DPR ${dpr}: ${memo.hits} remembered, ${memo.misses} shot (chrome-memo.ts)`);
      memo.hits = 0;
      memo.misses = 0;
      console.log(`parity:pixel-capture: DPR ${dpr}: ${written} cases in ${((Date.now() - t) / 1000).toFixed(1)} s -> packages/parity/expected-pixels/${platform}/dpr-${dpr}`);
    }
    await zoomGuard(browser, dpr);
  } finally {
    await browser.close();
  }
}
if (recheck === null) writeFileSync(PIXEL_MANIFEST(platform), manifestText(pixelManifest(sets)));
const bytes = dirBytes(repoPath(`packages/parity/expected-pixels/${platform}`));
console.log(`parity:pixel-capture: committed size ${(bytes / 1e6).toFixed(2)} MB (${bytes} bytes; limit 50 MB)`);
if (bytes > 50e6) exit = 1;
process.exitCode = exit;
