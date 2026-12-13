// T065 R2, R18: the Chrome capture of a frame case. The page opens frozen (chrome.ts openFrozenPage); a state step morphs the
// DOM in place to the next assignment's authored (or compiled) rendering, so the elements keep their transitions and animations,
// as one style change event; an advance sets currentTime += delta on every running animation and transition and never pauses one
// (a script-paused CSS animation survives a name change, M16); a dump reads each element's box, its text boxes and lines, and the
// computed value of every tracked property. document.timeline.currentTime is checked to stay 0 at every step. For the device-anim
// lane, the authored capture at a device DPR also reads Chrome's breaks at every dump and screenshots each R18 pixel sample.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import type { Browser, CDPSession } from 'playwright';
import type { LayoutRect, Matrix2D, TransformOp, TransformOrigin } from '@dragon/layout';
import { absoluteRects, layout, LU_PER_PX, mapPoint, paintTransformMatrix, rtEasing, rtInterpolate, transformFunctionsMatrix } from '@dragon/layout';
import type { CapturedNode, CollectedElement, Rect } from './capture.ts';
import { nameCollected } from './capture.ts';
import type { AnimCase, FrameDump, FrameStep } from './anim-cases.ts';
import { animCasesOf, animFixtures, frameScript, runFrameScript, trackedProperties } from './anim-cases.ts';
import { compareZoomedLayout, GATE_DEVICE_PX } from './compare.ts';
import { referenceMeasurer } from './native-host.ts';
import { repoPath } from './paths.ts';
import { canonicalJsonText } from './state-cases.ts';
import { chromeArgsAt, CHROME_VERSION, injectHarness, launchArgsOf, openFrozenPage } from './chrome.ts';
import { type MemoStats, memoizedJson } from './chrome-memo.ts';
import type { ChromeBreaks, ChromeBreakText } from './line-breaks.ts';
import { captureBreakTexts } from './line-breaks.ts';
import type { RgbaImage } from './native-compare.ts';
import type { RasterPath } from './pixel-reference.ts';
import { decodePng, PIXEL_CAPTURE, RASTER_RULE, rasterPathProblems, rasterSize } from './pixel-reference.ts';
import { transformedIds } from './transform-capture.ts';
import { authoredModel } from './render.ts';
import { fixtureInput } from './cases.ts';
import type { Assignment } from 'dragon';
import { programAt, programInput, StateRuntime, webClassMap } from 'dragon';
import type { AnimFaults } from './anim-cases.ts';
import { closureFrame, NO_ANIM_FAULTS, trackKey } from './anim-cases.ts';

export const FRAMES_CAPTURE_SCHEMA = 'dragon-frames-capture/1';

export type FrameSample = { readonly at: number; readonly settle: boolean; readonly nodes: readonly CapturedNode[] };

export type FrameCapture = {
  readonly schema: string;
  readonly case: string;
  readonly chrome: string;
  readonly rendering: 'authored' | 'compiled';
  readonly devicePixelRatio: number;
  readonly direction: 'ltr' | 'rtl';
  readonly viewport: { readonly width: number; readonly height: number };
  readonly steps: number;
  readonly samples: readonly FrameSample[];
};

type PageStep = { readonly kind: 'morph'; readonly html: string } | { readonly kind: 'advance'; readonly ms: number } | { readonly kind: 'dump' };

/** The HTML of every assignment the script reaches, in the authored rendering or the compiled one (chrome-dual). */
function renderings(c: AnimCase, steps: readonly FrameStep[], rendering: 'authored' | 'compiled', css: string | null): { initial: string; pageSteps: PageStep[] } {
  const model = authoredModel(fixtureInput(c.fixture.spec));
  const render = (a: Assignment): string => {
    if (rendering === 'authored') return model.render(a, { kind: 'authored' });
    const classOf = webClassMap(c.webCompiled, a);
    if (classOf === null || css === null) throw new Error(`${c.id}: the compiled web output is not ready`);
    return model.render(a, { kind: 'compiled', classOf, css });
  };
  const rt = new StateRuntime(c.sp);
  const initial = render((c.sp.assignments[rt.assignment] as { assignment: Assignment }).assignment);
  const pageSteps: PageStep[] = steps.map((s) => {
    if (s.kind === 'advance') return { kind: 'advance', ms: s.ms };
    if (s.kind === 'dump') return { kind: 'dump' };
    for (const x of s.sets) rt.set(x.state, x.value);
    return { kind: 'morph', html: render((c.sp.assignments[rt.assignment] as { assignment: Assignment }).assignment) };
  });
  return { initial, pageSteps };
}

/** Captures one frame case at one DPR in one rendering. */
export async function captureFrames(browser: Browser, c: AnimCase, steps: readonly FrameStep[], dpr: number, rendering: 'authored' | 'compiled' = 'authored', css: string | null = null): Promise<FrameCapture> {
  return (await runFramesMemo(browser, c, steps, dpr, rendering, css, null)).capture;
}

/** The code that decides a frame run beside its pages: this driver, the frozen page setup, the break reader and the raster rule. */
const FRAME_CODE = ['packages/parity/src/frame-capture.ts', 'packages/parity/src/capture.ts', 'packages/parity/src/node-ids.ts', 'packages/dragon/src/analysis/link.ts', 'packages/parity/src/chrome.ts', 'packages/parity/src/line-breaks.ts', 'packages/parity/src/pixel-reference.ts', 'packages/parity/src/transform-capture.ts'];
/** Remembered and fresh frame runs of this process (chrome-memo.ts). */
export const FRAME_MEMO: MemoStats = { hits: 0, misses: 0 };

type StoredRun = { readonly capture: FrameCapture; readonly refs: { readonly breaks: FrameRefs['breaks']; readonly pixels: readonly (readonly [number, string])[] } | null };

/**
 * runFrames, remembered (chrome-memo.ts) by everything sent to the page: the harnessed initial page, every morph, advance and
 * dump, the tracked properties, the viewport, DPR and direction, the samples screenshotted, and the browser's launch flags. The
 * case id and the dump times are in the key too, as they are written into the capture. A browser launchChrome did not start
 * always runs.
 */
async function runFramesMemo(browser: Browser, c: AnimCase, steps: readonly FrameStep[], dpr: number, rendering: 'authored' | 'compiled', css: string | null, pixels: ReadonlySet<number> | null): Promise<{ readonly capture: FrameCapture; readonly refs: FrameRefs | null }> {
  const args = launchArgsOf(browser);
  if (args === null) return runFrames(browser, c, steps, dpr, rendering, css, pixels);
  const { initial, pageSteps } = renderings(c, steps, rendering, css);
  const env = { viewport: c.viewport, devicePixelRatio: dpr, direction: c.direction, rootFont: 'ahem' as const };
  const parts = { case: c.id, rendering, initial: injectHarness(initial, env), pageSteps, steps, tracked: trackedProperties(c.ap), env, pixels: pixels === null ? null : [...pixels].sort((a, b) => a - b), args };
  const stored = await memoizedJson<StoredRun>('frames', parts, FRAME_CODE, FRAME_MEMO, async () => {
    const r = await runFrames(browser, c, steps, dpr, rendering, css, pixels);
    return { capture: r.capture, refs: r.refs === null ? null : { breaks: r.refs.breaks, pixels: [...r.refs.pixels].map(([k, png]) => [k, png.toString('base64')] as const) } };
  });
  return { capture: stored.capture, refs: stored.refs === null ? null : { breaks: stored.refs.breaks, pixels: new Map(stored.refs.pixels.map(([k, b64]) => [k, Buffer.from(b64, 'base64')])) } };
}

/** The device lanes' per-sample Chrome references (R18): the breaks at every dump, and the PNG at each pixel sample (dump index). */
export type FrameRefs = { readonly breaks: readonly (readonly ChromeBreakText[])[]; readonly pixels: ReadonlyMap<number, Buffer> };

/** captureFrames in the authored rendering, also reading Chrome's breaks at every dump and screenshotting each of `pixels`. */
export async function captureFramesWithRefs(browser: Browser, c: AnimCase, steps: readonly FrameStep[], dpr: number, pixels: readonly number[]): Promise<{ readonly capture: FrameCapture; readonly refs: FrameRefs }> {
  const r = await runFramesMemo(browser, c, steps, dpr, 'authored', null, new Set(pixels));
  if (r.refs === null) throw new Error(`${c.id}: no references were read`);
  return { capture: r.capture, refs: r.refs };
}

/** Page.captureScreenshot as a PNG buffer. */
async function screenshot(cdp: CDPSession): Promise<Buffer> {
  return Buffer.from(((await cdp.send('Page.captureScreenshot', { format: 'png' })) as { data: string }).data, 'base64');
}

/** A base background no fixture shows, so setting it, and clearing it again, changes every pixel the page does not paint over. */
const REPAINT_BACKGROUND = { r: 255, g: 0, b: 255, a: 1 };

/**
 * A screenshot of the page's current state that does not depend on the frames Chrome happened to raster before it. The page
 * moves through every sample's state but rasters only the states a compositor frame happened to catch, and Chrome re-rasters
 * only the rectangles it invalidates. At a fractional DPR such a rectangle can miss the antialiased device column of an edge
 * that moved, so a column of an earlier frame stayed in the screenshot. anim-layout-margin-rtl at 2.625 and 3 showed it: k7
 * (at 501), k9 (at 600) and k10 (at 601) differed only in device column 358, the margin's edge at an earlier sample, depending on
 * which frames had been rastered. Changing the base background invalidates the whole view; each change is rastered by its own
 * screenshot, so the kept one is painted from scratch. Two such repaints must give the same bytes, or the capture fails closed.
 */
async function repaintedScreenshot(cdp: CDPSession, at: string): Promise<Buffer> {
  const repaint = async (): Promise<Buffer> => {
    await cdp.send('Emulation.setDefaultBackgroundColorOverride', { color: REPAINT_BACKGROUND });
    await screenshot(cdp);
    await cdp.send('Emulation.setDefaultBackgroundColorOverride', {});
    return screenshot(cdp);
  };
  const a = await repaint();
  const b = await repaint();
  if (!a.equals(b)) throw new Error(`${at}: two full repaints of the same frame gave different screenshots; the frame is not pinned`);
  return a;
}

async function runFrames(browser: Browser, c: AnimCase, steps: readonly FrameStep[], dpr: number, rendering: 'authored' | 'compiled', css: string | null, pixels: ReadonlySet<number> | null): Promise<{ readonly capture: FrameCapture; readonly refs: FrameRefs | null }> {
  const { initial, pageSteps } = renderings(c, steps, rendering, css);
  const page = await openFrozenPage(browser, initial, { viewport: c.viewport, devicePixelRatio: dpr, direction: c.direction, rootFont: 'ahem' });
  try {
    const tracked = trackedProperties(c.ap);
    type Tracked = typeof tracked;
    // Without references the script runs in one call; with them, in chunks that each end at a dump, read between chunks.
    const chunks: PageStep[][] = [[]];
    for (const s of pageSteps) {
      (chunks[chunks.length - 1] as PageStep[]).push(s);
      if (pixels !== null && s.kind === 'dump') chunks.push([]);
    }
    const dumps: CapturedNode[][] = [];
    const breaks: ChromeBreakText[][] = [];
    const shots = new Map<number, Buffer>();
    let cdp: CDPSession | null = null;
    // The page script of one chunk; a replay page (below) runs the same chunks.
    const play = ({ pageSteps, tracked }: { readonly pageSteps: readonly PageStep[]; readonly tracked: Tracked }): CollectedElement[][] => {
        const frozen = (): void => {
          if (document.timeline.currentTime !== 0) throw new Error(`document.timeline.currentTime is ${String(document.timeline.currentTime)}, not 0`);
        };
        const idOf = (n: Node): string | null => (n.nodeType === Node.ELEMENT_NODE ? (n as Element).getAttribute('data-dragon-id') : null);
        // Morphs `to` into `from` in place: attributes, text and children by data-dragon-id; an element is moved only when out of place.
        const sync = (from: Element, to: Element): void => {
          for (const a of Array.from(from.attributes)) if (!to.hasAttribute(a.name)) from.removeAttribute(a.name);
          for (const a of Array.from(to.attributes)) if (from.getAttribute(a.name) !== a.value) from.setAttribute(a.name, a.value);
          const old = new Map(Array.from(from.children).flatMap((e) => {
            const id = idOf(e);
            return id === null ? [] : [[id, e] as const];
          }));
          const wanted: Node[] = [];
          for (const n of Array.from(to.childNodes)) {
            const id = idOf(n);
            if (id !== null && old.has(id)) {
              const kept = old.get(id) as Element;
              sync(kept, n as Element);
              wanted.push(kept);
            } else wanted.push(document.importNode(n, true));
          }
          wanted.forEach((n, i) => {
            if (from.childNodes[i] !== n) from.insertBefore(n, from.childNodes[i] ?? null);
          });
          while (from.childNodes.length > wanted.length) from.removeChild(from.lastChild as Node);
          for (const n of Array.from(from.childNodes)) if (n.nodeType === Node.TEXT_NODE && !wanted.includes(n)) from.removeChild(n);
        };
        const dump = (): CollectedElement[] => {
          const out: CollectedElement[] = [];
          const rect = (r: DOMRect): Rect => ({ x: r.x, y: r.y, width: r.width, height: r.height });
          for (const el of Array.from(document.querySelectorAll('[data-dragon-id]'))) {
            const id = el.getAttribute('data-dragon-id') as string;
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            const computed: Record<string, string> = {};
            for (const t of tracked) if (t.node === id) computed[t.property] = cs.getPropertyValue(t.property);
            const texts: CollectedElement['texts'][number][] = [];
            for (const child of Array.from(el.childNodes)) {
              if (child.nodeType !== Node.TEXT_NODE) continue;
              const range = document.createRange();
              range.selectNodeContents(child);
              texts.push({ data: (child as Text).data, box: rect(range.getBoundingClientRect()), rects: Array.from(range.getClientRects()).map(rect) });
            }
            out.push({ node: { id, kind: 'element', hasBox: el.getClientRects().length > 0, x: r.x, y: r.y, width: r.width, height: r.height, computed }, lines: [], texts });
          }
          return out;
        };
        const out: CollectedElement[][] = [];
        for (const s of pageSteps) {
          if (s.kind === 'morph') {
            const next = new DOMParser().parseFromString(s.html, 'text/html');
            sync(document.body, next.body);
            getComputedStyle(document.body).width;
          } else if (s.kind === 'advance') {
            for (const a of document.getAnimations()) if (a.playState === 'running') a.currentTime = Number(a.currentTime) + s.ms;
          } else out.push(dump());
          frozen();
        }
        return out;
    };
    const env = { viewport: c.viewport, devicePixelRatio: dpr, direction: c.direction, rootFont: 'ahem' as const };
    const ran: PageStep[][] = [];
    for (const chunk of chunks) {
      if (chunk.length === 0) continue;
      const k = dumps.length;
      ran.push(chunk);
      dumps.push(...(await page.evaluate(play, { pageSteps: chunk, tracked })).map(nameCollected));
      if (pixels === null || dumps.length === k) continue;
      if (dumps.length !== k + 1) throw new Error(`${c.id}: a reference chunk gave ${dumps.length - k} dumps`);
      // ANIM-b2: captureBreakTexts reads the lines on the transform twin, whose transform: none !important would change the page's
      // transforms for the rest of the script, and cancel a running transition of transform (its after-change style changes). So
      // when an element is transformed, the breaks are read on a fresh page that replays every chunk so far and is then closed; its
      // last dump must equal this page's.
      const transformed = (await transformedIds(page)).length > 0;
      if (!transformed) breaks.push(await captureBreakTexts(page));
      else {
        const replay = await openFrozenPage(browser, initial, env);
        try {
          let last: CapturedNode[] | undefined;
          for (const r of ran) last = (await replay.evaluate(play, { pageSteps: r, tracked })).map(nameCollected).at(-1) ?? last;
          if (JSON.stringify(last) !== JSON.stringify(dumps[k])) throw new Error(`${c.id} sample ${k}: the replay page's dump differs from the capture's`);
          // A transition sits above !important in the cascade, so the twin cannot override one, and the twin's transform: none would
          // start one wherever transform is a transition property. So on the replay page each element's transition-property becomes
          // its running transitions' properties other than the transform ones: those keep running (their end values are unchanged)
          // and the transform ones, paint only, are cancelled, which leaves the lines as they are.
          await replay.evaluate(() => {
            const moving = ['transform', 'rotate', 'scale', 'translate'];
            for (const el of Array.from(document.querySelectorAll('[data-dragon-id]')) as HTMLElement[]) {
              const kept = el.getAnimations().flatMap((a) => (a instanceof CSSTransition && !moving.includes(a.transitionProperty) ? [a.transitionProperty] : []));
              el.style.setProperty('transition-property', kept.length === 0 ? 'none' : kept.join(', '), 'important');
            }
          });
          breaks.push(await captureBreakTexts(replay));
        } finally {
          await replay.context().close();
        }
      }
      if (!pixels.has(k)) continue;
      // As parity:pixel-capture shoots: CDP Page.captureScreenshot, checked against the raster size rule, but from a full repaint.
      cdp ??= await page.context().newCDPSession(page);
      const png = await repaintedScreenshot(cdp, `${c.id}@${dpr} sample ${k}`);
      const img = decodePng(png);
      const want = rasterSize(c.viewport, dpr);
      if (img.width !== want.width || img.height !== want.height) throw new Error(`${c.id}@${dpr} sample ${k}: Chrome captured ${img.width}x${img.height}, the raster rule is ${want.width}x${want.height}`);
      const t = await page.evaluate(() => document.timeline.currentTime);
      if (t !== 0) throw new Error(`${c.id} sample ${k}: document.timeline.currentTime is ${String(t)} after the screenshot, not 0`);
      shots.set(k, png);
    }
    const dumpSteps = steps.filter((s): s is Extract<FrameStep, { kind: 'dump' }> => s.kind === 'dump');
    if (dumps.length !== dumpSteps.length) throw new Error(`${c.id}: Chrome gave ${dumps.length} dumps for ${dumpSteps.length} dump steps`);
    if (pixels !== null && (breaks.length !== dumps.length || shots.size !== pixels.size)) throw new Error(`${c.id}: ${breaks.length} break reads and ${shots.size} screenshots for ${dumps.length} dumps and ${pixels.size} pixel samples`);
    const capture: FrameCapture = {
      schema: FRAMES_CAPTURE_SCHEMA,
      case: c.id,
      chrome: CHROME_VERSION,
      rendering,
      devicePixelRatio: dpr,
      direction: c.direction,
      viewport: c.viewport,
      steps: steps.length,
      samples: dumps.map((nodes, i) => ({ at: (dumpSteps[i] as { at: number }).at, settle: (dumpSteps[i] as { settle: boolean }).settle, nodes })),
    };
    return { capture, refs: pixels === null ? null : { breaks, pixels: shots } };
  } finally {
    await page.context().close();
  }
}

export function frameCaptureJson(c: FrameCapture): string {
  return `${JSON.stringify(c, null, 1)}\n`;
}

// ---------------------------------------------------------------------------------------------------------------------
// The device-anim lane's references (R18): Chrome's breaks at every dump and its PNG at each pixel sample, authored, device DPRs.

export const FRAME_BREAKS_SCHEMA = 'dragon-frame-breaks/1';
export const FRAME_PIXELS_SCHEMA = 'dragon-frame-pixels/1';

export const expectedFramesRoot = (): string => repoPath('packages/parity/expected-frames');
export const frameBreaksPath = (caseId: string, dpr: number, dir: string = expectedFramesRoot()): string => `${dir}/${caseId}/breaks-dpr${dpr}.json`;
export const framePixelsDir = (caseId: string, dpr: number, dir: string = expectedFramesRoot()): string => `${dir}/${caseId}/pixels-dpr${dpr}`;

/** The breaks file of an authored capture: one record per dump, in dump order, each text one line. */
export function frameBreaksJson(cap: FrameCapture, breaks: readonly (readonly ChromeBreakText[])[]): string {
  if (cap.rendering !== 'authored' || breaks.length !== cap.samples.length) throw new Error(`${cap.case}: ${breaks.length} break records for ${cap.samples.length} ${cap.rendering} samples`);
  const samples = cap.samples.map((s, i) => {
    const texts = (breaks[i] as readonly ChromeBreakText[]).map((t) => `   ${JSON.stringify(t)}`).join(',\n');
    return `  {"at": ${JSON.stringify(s.at)}, "texts": [${texts === '' ? '' : `\n${texts}\n  `}]}`;
  });
  return `{\n "schema": ${JSON.stringify(FRAME_BREAKS_SCHEMA)},\n "case": ${JSON.stringify(cap.case)},\n "chrome": ${JSON.stringify(cap.chrome)},\n "dpr": ${JSON.stringify(cap.devicePixelRatio)},\n "samples": [\n${samples.join(',\n')}\n ]\n}\n`;
}

export type FramePixelManifest = {
  readonly schema: string;
  readonly case: string;
  readonly chrome: string;
  readonly capture: string;
  readonly rasterRule: string;
  readonly dpr: number;
  readonly flags: readonly string[];
  readonly raster: RasterPath;
  readonly samples: readonly { readonly k: number; readonly at: number; readonly width: number; readonly height: number; readonly sha256: string }[];
};

/** The manifest of a case's pixel samples at a DPR, beside the PNGs as manifest.json: the raster path and each PNG's sha256. */
export function framePixelManifestJson(cap: FrameCapture, raster: RasterPath, pngs: ReadonlyMap<number, Uint8Array>): string {
  const problems = rasterPathProblems(raster);
  if (problems.length > 0) throw new Error(`${cap.case}: ${problems.join('; ')}`);
  const samples = [...pngs].sort(([a], [b]) => a - b).map(([k, png]) => {
    const s = cap.samples[k];
    if (s === undefined) throw new Error(`${cap.case}: pixel sample ${k} is not one of ${cap.samples.length} dumps`);
    const img = decodePng(png);
    return `  ${JSON.stringify({ k, at: s.at, width: img.width, height: img.height, sha256: createHash('sha256').update(png).digest('hex') })}`;
  });
  const head = { schema: FRAME_PIXELS_SCHEMA, case: cap.case, chrome: cap.chrome, capture: PIXEL_CAPTURE, rasterRule: RASTER_RULE, dpr: cap.devicePixelRatio, flags: chromeArgsAt(cap.devicePixelRatio), raster: { rasterization: raster.rasterization, gpu_compositing: raster.gpu_compositing } };
  const lines = Object.entries(head).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  return `{\n${lines.join(',\n')},\n "samples": [\n${samples.join(',\n')}\n ]\n}\n`;
}

/** The committed authored capture a reference file belongs to; a reference without one is refused. */
function authoredFor(path: string, caseId: string, dpr: number, chrome: unknown, ats: readonly unknown[], dir: string): FrameCapture {
  const cap = committedFrames(caseId, 'authored', dpr, dir);
  if (cap === null) throw new Error(`${path}: no committed authored capture of ${caseId} at DPR ${dpr}`);
  if (chrome !== cap.chrome) throw new Error(`${path}: Chrome ${String(chrome)}, the authored capture ${cap.chrome}`);
  ats.forEach((at, i) => {
    if (cap.samples[i]?.at !== at) throw new Error(`${path}: sample ${i} at ${String(at)} ms, the authored capture's at ${String(cap.samples[i]?.at)}`);
  });
  return cap;
}

const isBreakText = (t: unknown): t is ChromeBreakText => {
  const x = (typeof t === 'object' && t !== null ? t : {}) as Record<string, unknown>;
  const ints = (v: unknown): boolean => Array.isArray(v) && v.every((n) => Number.isInteger(n));
  return typeof x['id'] === 'string' && typeof x['data'] === 'string' && Number.isInteger(x['lines']) && ints(x['units']) && ints(x['blank']) && (x['transform'] === undefined || typeof x['transform'] === 'string');
};

/** Chrome's breaks at every dump of a frame case at a device DPR, in dump order; null when none are committed. */
export function committedFrameBreaks(caseId: string, dpr: number, dir: string = expectedFramesRoot()): readonly ChromeBreaks[] | null {
  const path = frameBreaksPath(caseId, dpr, dir);
  if (!existsSync(path)) return null;
  const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  const samples = raw['samples'];
  if (raw['schema'] !== FRAME_BREAKS_SCHEMA || raw['case'] !== caseId || raw['dpr'] !== dpr || !Array.isArray(samples)) throw new Error(`${path} is not the frame breaks of ${caseId} at DPR ${dpr}`);
  const cap = authoredFor(path, caseId, dpr, raw['chrome'], samples.map((s: { at?: unknown }) => s?.at), dir);
  if (samples.length !== cap.samples.length) throw new Error(`${path}: ${samples.length} samples, the authored capture ${cap.samples.length}`);
  return samples.map((s: { texts?: unknown }, i) => {
    if (!Array.isArray(s.texts) || !s.texts.every(isBreakText)) throw new Error(`${path}: sample ${i} has no list of break texts`);
    return { case: caseId, chrome: cap.chrome, dpr, texts: s.texts };
  });
}

const pixelManifests = new Map<string, FramePixelManifest>();

/** A case's committed pixel manifest at a DPR, checked against its authored capture and the software raster path; null when absent. */
export function committedFramePixelManifest(caseId: string, dpr: number, dir: string = expectedFramesRoot()): FramePixelManifest | null {
  const path = `${framePixelsDir(caseId, dpr, dir)}/manifest.json`;
  const hit = pixelManifests.get(path);
  if (hit !== undefined) return hit;
  if (!existsSync(path)) return null;
  const m = JSON.parse(readFileSync(path, 'utf8')) as FramePixelManifest;
  if (m.schema !== FRAME_PIXELS_SCHEMA || m.case !== caseId || m.dpr !== dpr || !Array.isArray(m.samples)) throw new Error(`${path} is not the frame pixel manifest of ${caseId} at DPR ${dpr}`);
  const problems = rasterPathProblems(m.raster);
  if (problems.length > 0) throw new Error(`${path}: ${problems.join('; ')}`);
  const cap = authoredFor(path, caseId, dpr, m.chrome, [], dir);
  const size = rasterSize(cap.viewport, dpr);
  m.samples.forEach((s, i) => {
    const prev = i === 0 ? -1 : (m.samples[i - 1] as { k: number }).k;
    if (!Number.isInteger(s?.k) || s.k <= prev || cap.samples[s.k]?.at !== s.at || typeof s.sha256 !== 'string') throw new Error(`${path}: sample entry ${i} is not an ascending dump index of the authored capture with its time and sha256`);
    if (s.width !== size.width || s.height !== size.height) throw new Error(`${path}: sample ${s.k} is ${String(s.width)}x${String(s.height)}, the raster rule ${size.width}x${size.height}`);
  });
  pixelManifests.set(path, m);
  return m;
}

/** The dump indexes whose Chrome PNG is committed for a case at a DPR; null when none are. */
export function framePixelSamples(caseId: string, dpr: number, dir: string = expectedFramesRoot()): readonly number[] | null {
  return committedFramePixelManifest(caseId, dpr, dir)?.samples.map((s) => s.k) ?? null;
}

const framePngs = new Map<string, RgbaImage>();

/** Chrome's PNG of a frame case's dump k at a device DPR, decoded; null when the case has no pixel references at that DPR. */
export function committedFramePixels(caseId: string, dpr: number, k: number, dir: string = expectedFramesRoot()): RgbaImage | null {
  const m = committedFramePixelManifest(caseId, dpr, dir);
  if (m === null) return null;
  const entry = m.samples.find((s) => s.k === k);
  if (entry === undefined) throw new Error(`${caseId} DPR ${dpr}: dump ${k} is not a pixel sample (${m.samples.map((s) => s.k).join(', ')})`);
  const path = `${framePixelsDir(caseId, dpr, dir)}/${k}.png`;
  const hit = framePngs.get(path);
  if (hit !== undefined) return hit;
  if (!existsSync(path)) throw new Error(`${path}: listed in the manifest but missing`);
  const png = readFileSync(path);
  if (createHash('sha256').update(png).digest('hex') !== entry.sha256) throw new Error(`${path}: the sha256 differs from the manifest`);
  const img = decodePng(png);
  if (img.width !== entry.width || img.height !== entry.height) throw new Error(`${path}: ${img.width}x${img.height}, the manifest ${entry.width}x${entry.height}`);
  framePngs.set(path, img);
  return img;
}

// ---------------------------------------------------------------------------------------------------------------------
// The host frame lanes (R18), against the committed captures.

/** The committed capture of a frame case, or null when it has none. */
export function committedFrames(caseId: string, rendering: 'authored' | 'compiled', dpr: number, dir: string = expectedFramesRoot()): FrameCapture | null {
  const path = `${dir}/${caseId}/${rendering}-dpr${dpr}.json`;
  if (!existsSync(path)) return null;
  const c = JSON.parse(readFileSync(path, 'utf8')) as FrameCapture;
  if (c.schema !== FRAMES_CAPTURE_SCHEMA || c.case !== caseId || c.rendering !== rendering || c.devicePixelRatio !== dpr) throw new Error(`${path} is not the ${rendering} capture of ${caseId} at DPR ${dpr}`);
  return c;
}

/**
 * The properties whose getComputedStyle string is the computed value, so the animator's string must equal it. transform (ANIM-b2)
 * is Chrome's matrix of the functions at the element's border box, compared at DPR 1 as PNT2 compares it (pnt2-quads.test.ts);
 * the transformed geometry is compared at every DPR by bounding box.
 */
const STRING_COMPARED = (p: string): boolean => p === 'color' || p.endsWith('-color') || p.startsWith('margin-') || p === 'transform' || p === 'translate';

const multiply = (m1: Matrix2D, m2: Matrix2D): Matrix2D => ({ full: true, a: m1.a * m2.a + m1.c * m2.b, b: m1.b * m2.a + m1.d * m2.b, c: m1.a * m2.c + m1.c * m2.d, d: m1.b * m2.c + m1.d * m2.d, e: m1.a * m2.e + m1.c * m2.f + m1.e, f: m1.b * m2.e + m1.d * m2.f + m1.f });
const shift = (x: number, y: number): Matrix2D => ({ full: true, a: 1, b: 0, c: 0, d: 1, e: x, f: y });

const INDIVIDUAL = ['translate', 'rotate', 'scale'] as const;
const IDENTITY_TEXT: { readonly [P in (typeof INDIVIDUAL)[number]]: string } = { translate: '0px', rotate: '0deg', scale: '1' };

/**
 * The translate, rotate and scale a riding transform write holds (ANIM-b2: one function each, in that order), serialized as Chrome
 * computes them; Chrome's 6 significant digits are compared as text, since a matrix rebuilt from them differs past that precision.
 */
function individualTexts(ops: readonly TransformOp[]): { readonly [P in (typeof INDIVIDUAL)[number]]: string } {
  const out = { translate: 'none', rotate: 'none', scale: 'none' };
  for (const op of ops) {
    if (op.fn === 'translate') out.translate = rtInterpolate.serializeLength(op.x) + (op.y.kind === 'px' && op.y.px === 0 ? '' : ' ' + rtInterpolate.serializeLength(op.y));
    else if (op.fn === 'rotate') out.rotate = rtInterpolate.serializeAngle(op.angle);
    else if (op.fn === 'scale') out.scale = rtInterpolate.serializeNumber(op.sx) + (op.sy === op.sx ? '' : ' ' + rtInterpolate.serializeNumber(op.sy));
    else throw new Error(`a riding transform write holds ${op.fn}, which is no individual transform`);
  }
  return out;
}

/** Chrome's computed translate, rotate and scale against the write's, where none equals the identity function the write pairs it with. */
function individualMismatch(computed: Readonly<Record<string, string>>, ops: readonly TransformOp[]): string | null {
  const mine = individualTexts(ops);
  const off = INDIVIDUAL.filter((p) => {
    const chrome = computed[p] ?? 'none';
    return chrome !== mine[p] && !(chrome === 'none' && mine[p] === IDENTITY_TEXT[p]);
  });
  return off.length === 0 ? null : off.map((p) => `${p} chrome ${computed[p] ?? 'none'}, dragon ${mine[p]}`).join('; ');
}

/** The transform of each node of a dump as the views write it: the animated ones, then every other node's static transform. */
function dumpTransforms(d: FrameDump): Map<string, { readonly ops: readonly TransformOp[]; readonly origin: TransformOrigin }> {
  const out = new Map<string, { ops: readonly TransformOp[]; origin: TransformOrigin }>();
  for (const n of d.program.nodes) for (const w of n.writes) if (w.kind === 'transform') out.set(n.id, { ops: w.ops, origin: w.origin });
  return out;
}

/**
 * The page matrix of a captured node (an element, or a text or line of one): each transformed ancestor-or-self's T(box) · paint
 * matrix · T(-box), outermost first, in CSS px; null when no ancestor-or-self is transformed.
 */
function pageMatrix(d: FrameDump, rects: ReadonlyMap<string, LayoutRect>, transforms: ReadonlyMap<string, { readonly ops: readonly TransformOp[]; readonly origin: TransformOrigin }>, id: string, scale: number): Matrix2D | null {
  const parents = new Map(d.program.nodes.map((n) => [n.id, n.parent]));
  const chain: string[] = [];
  for (let at: string | null = id.split(':')[0] as string; at !== null; at = parents.get(at) ?? null) chain.unshift(at);
  let m: Matrix2D | null = null;
  for (const a of chain) {
    const t = transforms.get(a);
    const r = rects.get(a);
    if (t === undefined || t.ops.length === 0 || r === undefined) continue;
    const b = { x: r.x / scale, y: r.y / scale, w: r.width / scale, h: r.height / scale };
    m = multiply(m ?? shift(0, 0), multiply(multiply(shift(b.x, b.y), paintTransformMatrix(t.ops, t.origin, b.w, b.h, { sin: Math.sin, cos: Math.cos })), shift(-b.x, -b.y)));
  }
  return m;
}

export type AnimReport = { readonly cases: number; readonly samples: number; readonly values: number; readonly boxes: number; readonly dual: number; readonly settles: number; readonly failures: readonly string[]; readonly passingCases: readonly string[] };

/** One frame case's host lanes; the failures name the case, DPR, sample time and what differs. */
export function animCaseReport(c: AnimCase, dprs: readonly number[] = [1, 2, 2.625, 3], faults: rtEasing.RtFaults = rtEasing.NO_RT_FAULTS, anim: AnimFaults = NO_ANIM_FAULTS, frames: typeof committedFrames = committedFrames): Omit<AnimReport, 'cases' | 'passingCases'> {
  const failures: string[] = [];
  const steps = frameScript(c);
  const dumps = runFrameScript(c, steps, faults, anim);
  const tracked = trackedProperties(c.ap);
  let samples = 0;
  let values = 0;
  let boxes = 0;
  let dual = 0;
  let settles = 0;
  const trig = { sin: Math.sin, cos: Math.cos };
  for (const dpr of dprs) {
    const cap = frames(c.id, 'authored', dpr);
    if (cap === null) {
      failures.push(`${c.id} DPR ${dpr}: no committed frame capture (pnpm run parity:anim-capture)`);
      continue;
    }
    if (cap.steps !== steps.length || cap.samples.length !== dumps.length) {
      failures.push(`${c.id} DPR ${dpr}: the capture has ${cap.samples.length} samples of ${cap.steps} steps, the script ${dumps.length} of ${steps.length}`);
      continue;
    }
    const env = { viewport: c.viewport, devicePixelRatio: dpr, direction: c.direction, rootFont: 'ahem' as const };
    cap.samples.forEach((s, i) => {
      const d = dumps[i] as FrameDump;
      const shown = closureFrame(d.frame, c.ap, anim);
      samples++;
      if (s.at !== d.at) failures.push(`${c.id} DPR ${dpr} sample ${i}: captured at ${s.at} ms, scripted at ${d.at} ms`);
      const input = programInput(d.program, c.viewport, dpr);
      const out = layout(input, referenceMeasurer());
      if (out.kind !== 'ok') {
        failures.push(`${c.id} DPR ${dpr} t=${s.at}: the engine refused the live program`);
        return;
      }
      const rects = absoluteRects(out.boxes);
      const scale = LU_PER_PX * dpr;
      const transforms = dumpTransforms(d);
      for (const t of tracked) {
        if (!STRING_COMPARED(t.property)) continue;
        if ((t.property === 'transform' || t.property === 'translate') && dpr !== 1) continue;
        const node = s.nodes.find((n) => n.id === t.node);
        if (node === undefined || !node.hasBox) continue;
        const want = (node.computed ?? {})[t.property];
        if (t.property === 'translate') {
          // A riding rotate or scale is tracked with translate (trackedProperties), so the three compare once, under translate.
          values++;
          const off = rects.get(t.node) === undefined ? 'no box' : individualMismatch(node.computed ?? {}, transforms.get(t.node)?.ops ?? []);
          if (off !== null) failures.push(`${c.id} DPR ${dpr} t=${s.at} ${t.node} ${off}`);
          continue;
        }
        if (t.property === 'transform') {
          // The functions' matrix at the engine's border box of this frame (the views resolve percentages against it at use).
          const r = rects.get(t.node);
          const w = transforms.get(t.node);
          values++;
          const got = r === undefined ? 'no box' : w === undefined || w.ops.length === 0 ? 'none' : rtInterpolate.serializeMatrix(transformFunctionsMatrix(w.ops, r.width / scale, r.height / scale, trig));
          if (got !== want) failures.push(`${c.id} DPR ${dpr} t=${s.at} ${t.node} ${t.property}: chrome ${String(want)}, dragon ${got}`);
          continue;
        }
        const mine = shown.get(trackKey(t.node, t.property)) ?? staticValue(c, d, t.node, t.property);
        if (mine === null) continue;
        values++;
        const got = rtInterpolate.serializeValue(mine, 0, 0, trig);
        if (got !== want) failures.push(`${c.id} DPR ${dpr} t=${s.at} ${t.node} ${t.property}: chrome ${String(want)}, dragon ${got}`);
      }
      // ANIM-b2: Chrome's rect of a node under a transform is its transformed bounding box, so those nodes are compared by mapping
      // the engine's box through the page matrix (within the PNT2 quad gate); every other node is compared exactly in zoomed LU.
      const moved = s.nodes.filter((n) => n.hasBox && pageMatrix(d, rects, transforms, n.id, scale) !== null);
      for (const n of moved) {
        const r = rects.get(n.id);
        const m = pageMatrix(d, rects, transforms, n.id, scale) as Matrix2D;
        boxes++;
        if (r === undefined) {
          failures.push(`${c.id} DPR ${dpr} t=${s.at} ${n.id}: Chrome has a transformed box but Dragon has none`);
          continue;
        }
        const b = { x: r.x / scale, y: r.y / scale, w: r.width / scale, h: r.height / scale };
        const corners = [mapPoint(m, b.x, b.y), mapPoint(m, b.x + b.w, b.y), mapPoint(m, b.x + b.w, b.y + b.h), mapPoint(m, b.x, b.y + b.h)];
        const xs = corners.map((p) => p.x);
        const ys = corners.map((p) => p.y);
        const edges = [Math.min(...xs) - n.x, Math.min(...ys) - n.y, Math.max(...xs) - (n.x + n.width), Math.max(...ys) - (n.y + n.height)];
        if (!edges.every((e) => Math.abs(e) * dpr <= GATE_DEVICE_PX)) failures.push(`${c.id} DPR ${dpr} t=${s.at} ${n.id}: the transformed bounding box is off by ${JSON.stringify(edges)} CSS px (gate ${GATE_DEVICE_PX} device px)`);
      }
      const still = s.nodes.filter((n) => !moved.includes(n));
      const capture = { fixture: c.id, chrome: cap.chrome, browser: '', platform: '', viewport: c.viewport, devicePixelRatio: dpr, direction: c.direction, nodes: still };
      const cmp = compareZoomedLayout(capture, new Map([...rects].filter(([id]) => !moved.some((n) => n.id === id))), input, env);
      boxes += cmp.nodes.length;
      for (const p of cmp.problems) failures.push(`${c.id} DPR ${dpr} t=${s.at}: ${p}`);
      for (const n of cmp.nodes) if (n.dragon !== null && !n.exactLu) failures.push(`${c.id} DPR ${dpr} t=${s.at} ${n.id}: not exact in zoomed LU (chrome ${JSON.stringify(n.chrome)}, engine LU ${JSON.stringify(n.dragonLu)})`);
      if (s.settle && dpr === dprs[0]) {
        settles++;
        // The settle rule (R16): past every transition's end, the live program is the end assignment's static program, unless an
        // animation still runs or fills there.
        if (d.frame.size === 0 && canonicalJsonText(d.program) !== canonicalJsonText(programAt(c.sp, d.assignment))) failures.push(`${c.id}: the settle dump differs from the end assignment's static program`);
      }
    });
    if (dpr === 1) {
      const compiled = frames(c.id, 'compiled', 1);
      if (compiled === null) failures.push(`${c.id}: no committed compiled-rendering capture (chrome-dual)`);
      else {
        // Judged over every authored sample: a short, empty or stale compiled capture fails rather than proving its prefix.
        if (compiled.steps !== cap.steps || compiled.samples.length !== cap.samples.length) failures.push(`${c.id}: chrome-dual: the compiled capture has ${compiled.samples.length} samples of ${compiled.steps} steps, the authored one ${cap.samples.length} of ${cap.steps}`);
        cap.samples.forEach((a, i) => {
          dual++;
          const s = compiled.samples[i];
          if (s === undefined || s.at !== a.at || canonicalJsonText(s.nodes) !== canonicalJsonText(a.nodes)) failures.push(`${c.id} t=${a.at}: chrome-dual: the compiled rendering differs from the authored one`);
        });
      }
    }
  }
  return { samples, values, boxes, dual, settles, failures };
}

/** A tracked property's static value in a dump's assignment when nothing animates it: colours from the tables, margins from the engine input. */
function staticValue(c: AnimCase, d: FrameDump, node: string, property: string): rtInterpolate.AnimatedValue | null {
  const slot = c.ap.slots.find((s) => s.node === node && s.property === property);
  const base = c.ap.bases.find((b) => b.node === node && b.property === property);
  const v = (slot?.values[d.assignment] ?? base?.values[d.assignment]) ?? null;
  if (v === null) {
    // R9: a closure write inherits its source's colour or is currentcolor of it, so its static value is the source's.
    const source = c.ap.closure.find((x) => x.writes.some((w) => w.node === node && w.property === property))?.source;
    return source === undefined ? null : staticValue(c, d, source.node, source.property);
  }
  // The colour as the runtime decodes a table value (an oklab one keeps its computed serialization while nothing mixes it).
  if (v.kind === 'color') return { kind: 'color', number: 0, length: rtInterpolate.ZERO_PX, color: rtInterpolate.endpointColor(v.r, v.g, v.b, v.alpha, v.oklab, v.okL, v.okA, v.okB, v.css), ops: [] };
  if (v.kind === 'length' && !v.calc) return { kind: 'length', number: 0, length: v.percent !== 0 ? rtInterpolate.lengthPercent(v.percent) : rtInterpolate.lengthPx(v.px), color: rtInterpolate.TRANSPARENT, ops: [] };
  return null;
}

/** Every frame case's host lanes. */
export function animReport(dprs: readonly number[] = [1, 2, 2.625, 3]): AnimReport {
  const cases = animFixtures().flatMap(animCasesOf);
  const failures: string[] = [];
  const passingCases: string[] = [];
  const total = { samples: 0, values: 0, boxes: 0, dual: 0, settles: 0 };
  for (const c of cases) {
    const r = animCaseReport(c, dprs);
    failures.push(...r.failures);
    if (r.failures.length === 0) passingCases.push(c.id);
    total.samples += r.samples;
    total.values += r.values;
    total.boxes += r.boxes;
    total.dual += r.dual;
    total.settles += r.settles;
  }
  return { cases: cases.length, ...total, failures, passingCases };
}
