// P4 (notes/T013-p3-review-p4-plan.md section 2 items 1 and 2): one lowered program per backend from the one native layout tree,
// the emitted Swift and Kotlin (typed engine constructors, no CSS, selector, class name or JSON decoding), and the checked int
// conversion, which traps on 1.5 and on 2^31 in both languages on the host.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it, onTestFinished } from 'vitest';
import { CALC_LISTS, CALC_UNION, checkedConversionSource, ENGINE_ARRAY_FIELDS, inputFunctions, STYLE_FIELDS, swiftEngineArrayType } from '../src/emit/native-support.ts';
import type { EmitCase, NativeProgram } from '../src/internal.ts';
import { createProjectWith, emitAndroidViewsCases, emitNativeSupport, emitUikitCases, nativeLayoutProjection, nativePrograms, NO_FAULTS, VOCABULARY, WRITE_CSS } from '../src/internal.ts';
import { div, inputFor, text } from './helpers.ts';
import { movingTransforms } from '../src/lower/native-program.ts';
import { scrollDragKotlinSource } from '../src/emit/paint/scroll.ts';
import { liveKeysKotlinSource } from '../src/emit/paint/effects.ts';
import { internalRecord } from '../src/project.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CSS = 'body { margin: 0; font-family: Ahem; font-size: 10px; color: navy; } .a { width: 50%; padding: 3px; border: 1px dashed red; background-color: #3366ff; } .b { display: flex; gap: 2px; overflow: hidden; border-style: dotted solid double none; } .c { border-top: 2px solid; }';
const input = inputFor(CSS, (r) => [div(r, 'a', ['a'], [text(r, 't', 'AB CD')]), div(r, 'b', ['b'], [div(r, 'c', ['c']), text(r, 'u', 'X')])]);
const ENV = { viewport: { width: 400, height: 300 }, devicePixelRatio: 1, direction: 'ltr', rootFont: 'ua-default' } as const;
const both = () => createProjectWith({ projectId: 'test', targets: { ios: { minimum: '15.0' }, android: { minSdk: 31 } } }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(input);

function programs() {
  const p = nativePrograms(both(), []);
  if (p.kind !== 'ready') throw new Error(p.reason);
  return p.programs;
}

describe('the lowered programs', () => {
  it('both backends come from the one native layout tree: same root object, same node ids, kinds, parents and write kinds', () => {
    const c = both();
    const p = nativePrograms(c, []);
    if (p.kind !== 'ready') throw new Error(p.reason);
    const proj = nativeLayoutProjection(c, ENV, []);
    if (proj.kind !== 'ready') throw new Error(proj.reason);
    expect(p.programs.uikit.root).toBe(proj.input.root);
    expect(p.programs['android-views'].root).toBe(proj.input.root);
    const shape = (x: NativeProgram) => x.nodes.map((n) => [n.id, n.kind, n.parent, n.clips, n.text, n.writes.map((w) => [w.kind, w.css, w.technique])]);
    expect(shape(p.programs.uikit)).toEqual(shape(p.programs['android-views']));
    expect(p.programs.uikit.version).toBe('dragon.uikit-program/1');
    expect(p.programs['android-views'].version).toBe('dragon.android-views-program/1');
  });
  it('every write has a backend key, a technique and CSS longhands; borders are Dragon-owned paint on both, the clip is on the padding box', () => {
    const p = programs();
    for (const prog of [p.uikit, p['android-views']]) {
      for (const n of prog.nodes) {
        for (const w of n.writes) {
          expect(w.key).toBe(VOCABULARY[prog.backend][w.kind].key);
          expect(w.css).toEqual(WRITE_CSS[w.kind]);
          if (w.kind.startsWith('border-')) expect(w.technique).toBe('dragon-owned-paint');
        }
      }
      const b = prog.nodes.find((n) => n.id === 'b');
      expect(b?.clips).toBe(true);
      expect(b?.writes.map((w) => w.kind)).toContain('padding-box-clip');
      expect(b?.writes.find((w) => w.kind === 'border-styles')).toMatchObject({ styles: ['dotted', 'solid', 'double', 'none'] });
      expect(prog.nodes.find((n) => n.id === 'a')?.writes.find((w) => w.kind === 'border-styles')).toMatchObject({ styles: ['dashed', 'dashed', 'dashed', 'dashed'] });
      expect(prog.nodes.find((n) => n.id === 'a:text0')?.writes).toMatchObject([{ kind: 'font', font: { family: 'Ahem', size: 10 } }, { kind: 'text-color', color: { r: 0, g: 0, b: 128, alpha: 255 } }]);
    }
  });
  it('programs need both native targets checked; a web-only or ios-only result has none', () => {
    const iosOnly = createProjectWith({ projectId: 'test', targets: { ios: { minimum: '15.0' } } }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(input);
    expect(nativePrograms(iosOnly, [])).toMatchObject({ kind: 'blocked', reason: 'the android target is not configured' });
    expect(nativePrograms({}, []).kind).toBe('blocked');
  });
});

function emitCase(p: NativeProgram): EmitCase {
  return { id: 'case-1', fixture: 'fixture-1', direction: 'ltr', compilerDigest: 'digest', viewport: { width: 400, height: 300 }, program: p, expectedDigests: [{ dpr: 2, sha256: 'x'.repeat(64) }, { dpr: 3, sha256: 'y'.repeat(64) }] };
}

describe('the emitted Swift and Kotlin', () => {
  it('build the engine input with typed constructors and the native tree with property writes; no stylesheet, selector or JSON decoding', () => {
    const p = programs();
    const swift = emitUikitCases([emitCase(p.uikit)]).map((f) => f.text).join('\n');
    const kotlin = emitAndroidViewsCases([emitCase(p['android-views'])]).map((f) => f.text).join('\n');
    expect(swift).toContain('LayoutStyle(JsString("block")');
    // The background writer is the module's runtime writer on both backends (PNT1: a rounded box paints its colour itself).
    expect(swift).toMatch(/dragonBackground\(v\d+, DragonRGBA8\(51, 102, 255, 255\)\)/);
    expect(swift).toContain('.dragonEnableClip()');
    expect(kotlin).toContain('LayoutStyle("block"');
    expect(kotlin).toContain('dragonBackground(v');
    expect(kotlin).toContain('.dragonBorderStyles = arrayOf("dotted", "solid", "double", "none")');
    const support = [...emitNativeSupport('uikit'), ...emitNativeSupport('android-views')].map((f) => f.text).join('\n');
    for (const src of [swift, kotlin, support]) {
      expect(src).not.toMatch(/JSONDecoder|JSONSerialization|JSONObject|org\.json|kotlinx\.serialization|Codable|Decodable/);
      for (const rule of CSS.split('}').map((r) => r.trim()).filter((r) => r.length > 0)) expect(src).not.toContain(rule);
    }
    for (const src of [swift, kotlin]) for (const cls of ['a', 'b', 'c']) expect(src).not.toMatch(new RegExp(`\\.${cls}(?![\\w-])`));
  });
  it('construct the engine Ctx through the translated newCtx with every parameter it takes, so the support compiles against the current engine', () => {
    // Only the device build compiles the support, so a field added to Ctx (gridFaults) is caught here on the host.
    const gen = join(root, 'packages', 'layout', 'generated');
    const swiftInit = /\npublic func block_newCtx\(([^)]*)\)/.exec(readFileSync(join(gen, 'swift', 'Sources', 'DragonLayout', 'Block.swift'), 'utf8'))?.[1];
    const kotlinInit = /\nfun block_newCtx\(([^)]*)\)/.exec(readFileSync(join(gen, 'kotlin', 'src', 'main', 'kotlin', 'dev', 'dragon', 'layout', 'Block.kt'), 'utf8'))?.[1];
    // A parameter type or an argument can hold commas and parentheses of its own (JsObjectMap<LayoutBox, Ifc>()).
    const topLevel = (list: string): string[] => {
      const parts: string[] = [];
      let depth = 0;
      let part = '';
      for (const ch of list) {
        if (ch === '(' || ch === '<') depth++;
        if (ch === ')' || ch === '>') depth--;
        if (ch === ',' && depth === 0) {
          parts.push(part);
          part = '';
        } else part += ch;
      }
      return [...parts, part].filter((x) => x.trim() !== '');
    };
    const argsAt = (text: string, open: number): string => {
      let depth = 0;
      for (let i = open; i < text.length; i++) {
        if (text[i] === '(') depth++;
        if (text[i] === ')' && --depth === 0) return text.slice(open + 1, i);
      }
      throw new Error(`unclosed block_newCtx( at ${open}`);
    };
    for (const [backend, params] of [['uikit', swiftInit], ['android-views', kotlinInit]] as const) {
      if (params === undefined) throw new Error(`no block_newCtx in the generated ${backend} engine`);
      const arity = topLevel(params).length;
      const files = emitNativeSupport(backend);
      const calls = files.flatMap((f) => [...f.text.matchAll(/\bblock_newCtx\(/g)].map((m) => argsAt(f.text, (m.index as number) + 'block_newCtx'.length)));
      expect(calls.length, backend).toBeGreaterThan(0);
      for (const args of calls) expect(topLevel(args).length, `${backend}: block_newCtx(${args})`).toBe(arity);
      expect(files.filter((f) => /\bCtx\(/.test(f.text)).map((f) => f.path), `${backend}: a Ctx built by hand misses the fields newCtx adds`).toEqual([]);
    }
    expect(emitNativeSupport('android-views').some((f) => f.text.includes('import dev.dragon.layout.grid_NO_GRID_FAULTS'))).toBe(true);
  });
  it("name every calculation's operand list by the union the translator lowers its element type to", async () => {
    type Ty = { readonly k: string; readonly name?: string; readonly elem?: Ty };
    type Decl = { readonly kind: string; readonly name: string; readonly fields?: readonly { readonly name: string; readonly ty: Ty }[] };
    const { lowerAll } = (await import(pathToFileURL(join(root, 'packages/translate/src/generate.ts')).href)) as { lowerAll: () => { engine: { decls: readonly Decl[] } } };
    const decls = lowerAll().engine.decls;
    for (const cls of Object.values(CALC_LISTS)) {
      const lists = (decls.find((d) => d.kind === 'class' && d.name === cls)?.fields ?? []).filter((f) => f.ty.k === 'array' && f.ty.elem?.k === 'union');
      expect(lists.map((f) => f.ty.elem?.name), cls).toEqual([CALC_UNION]);
    }
  }, 120_000);
  it('spell every engine array the device cases build as the translator spells that field in Swift', async () => {
    type Ty = { readonly k: string };
    type Decl = { readonly kind: string; readonly name: string; readonly fields?: readonly { readonly name: string; readonly ty: Ty }[] };
    const { lowerAll } = (await import(pathToFileURL(join(root, 'packages/translate/src/generate.ts')).href)) as { lowerAll: () => { engine: { decls: readonly Decl[] } } };
    const { SwiftEmitter } = (await import(pathToFileURL(join(root, 'packages/translate/src/emit-swift.ts')).href)) as { SwiftEmitter: new (o: object, classes: ReadonlyMap<string, Decl>) => { ty: (t: Ty) => string } };
    const decls = lowerAll().engine.decls;
    const em = new SwiftEmitter({ access: 'public', stringsEnum: 'S', strings: new Map() }, new Map(decls.filter((d) => d.kind === 'class').map((d) => [d.name, d])));
    for (const { cls, field, elem } of ENGINE_ARRAY_FIELDS) {
      const ty = decls.find((d) => d.kind === 'class' && d.name === cls)?.fields?.find((f) => f.name === field)?.ty;
      if (ty === undefined) throw new Error(`the translated engine has no ${cls}.${field}`);
      expect(swiftEngineArrayType(elem), `${cls}.${field}`).toBe(em.ty(ty));
    }
  }, 120_000);
});

describe('the LayoutStyle constructor arguments', () => {
  it('STYLE_FIELDS names every LayoutStyle field of input.ts, in declaration order (the translated constructor order)', () => {
    const src = readFileSync(join(root, 'packages/layout/src/input.ts'), 'utf8');
    const body = /export type LayoutStyle = \{\n([\s\S]*?)\n\};/.exec(src)?.[1] ?? '';
    const fields = [...body.matchAll(/^ {2}readonly (\w+):/gm)].map((m) => m[1]);
    expect(fields.length).toBeGreaterThan(40);
    expect([...STYLE_FIELDS]).toEqual(fields);
  });
  it('an aspect ratio is its typed constructor on both backends: ratio, auto-ratio, and auto for a box without one, before the null grid fields', () => {
    const css = 'body { margin: 0; } .a { width: 64px; aspect-ratio: 16 / 9; } .b { width: 64px; aspect-ratio: auto 2 / 1; } .c { width: 64px; aspect-ratio: 1.1875626880641925; }';
    const ratioInput = inputFor(css, (r) => [div(r, 'a', ['a']), div(r, 'b', ['b']), div(r, 'c', ['c'])]);
    const p = nativePrograms(createProjectWith({ projectId: 'test', targets: { ios: { minimum: '15.0' }, android: { minSdk: 31 } } }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(ratioInput), []);
    if (p.kind !== 'ready') throw new Error(p.reason);
    const swift = emitUikitCases([emitCase(p.programs.uikit)]).map((f) => f.text).join('\n');
    const kotlin = emitAndroidViewsCases([emitCase(p.programs['android-views'])]).map((f) => f.text).join('\n');
    // INL1a: verticalAlign follows aspectRatio (input.ts order), always baseline from the compiler; then TXT2-f's textOverflow,
    // TXT2-h's textIndent, TXT2-g's lineClamp, CONTAIN's containLayout, containPaint, containSize and contain-intrinsic sizes, TXT-TW's
    // textWrapStyle (auto), multicol (nil off a multi-column container), textBoxTrim (nil without text-box-trim), GRID's grid and gridItem, nil off a grid, anchor (nil off an anchored box), and ZOOM's zoom chain, empty without zoom.
    const swiftAlign = ', VerticalAlignKeywordValue(JsString("keyword"), JsString("baseline")), JsString("clip"), Px(JsString("px"), 0.0), 0.0, false, false, JsString("none"), NoneValue(JsString("none")), NoneValue(JsString("none")), Auto(JsString("auto")), nil, nil, nil, nil, nil, JsArray<Double>([]))';
    const kotlinAlign = ', VerticalAlignKeywordValue("keyword", "baseline"), "clip", Px("px", 0.0), 0.0, false, false, "none", NoneValue("none"), NoneValue("none"), Auto("auto"), null, null, null, null, null, jsArrayOf<Double>())';
    expect(swift).toContain(`AspectRatioValue_ratio(JsString("ratio"), 16.0, 9.0)${swiftAlign}`);
    // ARAT: the authored parts, which the engine converts; a fractional part keeps every bit.
    expect(swift).toContain(`AspectRatioValue_ratio(JsString("ratio"), 1.1875626880641925, 1.0)${swiftAlign}`);
    expect(swift).toContain(`AspectRatioValue_autoRatio(JsString("auto-ratio"), 2.0, 1.0)${swiftAlign}`);
    expect(swift).toContain(`JsString("start"), Auto(JsString("auto"))${swiftAlign}`);
    expect(kotlin).toContain(`AspectRatioValue_ratio("ratio", 16.0, 9.0)${kotlinAlign}`);
    expect(kotlin).toContain(`AspectRatioValue_ratio("ratio", 1.1875626880641925, 1.0)${kotlinAlign}`);
    expect(kotlin).toContain(`AspectRatioValue_autoRatio("auto-ratio", 2.0, 1.0)${kotlinAlign}`);
  });
});

type Outcome = { readonly arg: string; readonly status: number; readonly out: string };
type Native = {
  readonly swiftTool: () => { readonly swiftc: string } | null;
  readonly kotlinTool: () => { readonly kotlinc: string; readonly javaHome: string } | null;
  readonly missingToolchain: (subject: string, missing: string) => string;
};
// packages/dragon does not depend on packages/translate, so its tool lookups are loaded at run time from its source.
const translateNative = async (): Promise<Native> => (await import(pathToFileURL(join(root, 'packages/translate/src/native.ts')).href)) as Native;

// Linux Swift's runtime backtracer symbolicates every trap before exiting, which ate the CI time budget.
const NO_BACKTRACE = { ...process.env, SWIFT_BACKTRACE: 'enable=no' };

/** The outcomes per argument, or the blocked (owner tooling) line when the toolchain is missing (an error with DRAGON_REQUIRE_NATIVE=1). */
function trapRun(lang: 'swift' | 'kotlin', dir: string, native: Native): Outcome[] | string {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const args = ['7', '1.5', '2147483648', '-2147483649', '-2147483648'];
  if (lang === 'swift') {
    const tool = native.swiftTool();
    if (tool === null) return native.missingToolchain('checked int swift', 'swiftc not found');
    writeFileSync(join(dir, 'Checked.swift'), checkedConversionSource('uikit'));
    writeFileSync(join(dir, 'main.swift'), 'import Foundation\nlet v = Double(CommandLine.arguments[1])!\nprint(dragonCheckedInt(v, "test"))\n');
    const c = spawnSync(tool.swiftc, ['-O', '-o', join(dir, 'checked'), join(dir, 'Checked.swift'), join(dir, 'main.swift')], { encoding: 'utf8' });
    if (c.status !== 0) throw new Error(`swiftc failed: ${c.stderr ?? ''}${c.error ?? ''}`);
    return args.map((arg) => { const r = spawnSync(join(dir, 'checked'), [arg], { encoding: 'utf8', env: NO_BACKTRACE }); return { arg, status: r.status ?? -1, out: `${r.stdout}${r.stderr}` }; });
  }
  const tool = native.kotlinTool();
  if (tool === null) return native.missingToolchain('checked int kotlin', 'no JDK 17+ or kotlinc');
  writeFileSync(join(dir, 'Checked.kt'), checkedConversionSource('android-views'));
  writeFileSync(join(dir, 'Main.kt'), 'package dev.dragon.views\n\nfun main(args: Array<String>) {\n  println(dragonCheckedInt(args[0].toDouble(), "test"))\n}\n');
  const jar = join(dir, 'checked.jar');
  const env = { ...process.env, JAVA_HOME: tool.javaHome, PATH: `${join(tool.javaHome, 'bin')}:${process.env['PATH'] ?? ''}` };
  const c = spawnSync(tool.kotlinc, ['-include-runtime', '-d', jar, join(dir, 'Checked.kt'), join(dir, 'Main.kt')], { encoding: 'utf8', env });
  if (c.status !== 0) throw new Error(`kotlinc failed: ${c.stderr ?? ''}${c.error ?? ''}`);
  return args.map((arg) => { const r = spawnSync(join(tool.javaHome, 'bin', 'java'), ['-cp', jar, 'dev.dragon.views.MainKt', arg], { encoding: 'utf8', env }); return { arg, status: r.status ?? -1, out: `${r.stdout}${r.stderr}` }; });
}

// OVFL-B: the Android scroll view's drag arithmetic (DragonDragAxis), driven as onTouchEvent drives it: the slop is crossed, then
// every move steps. Prints the summed scroll delta, the delta of the move that started the drag, and the largest delta of one move.
const DRAG_MAIN = 'package dev.dragon.views\n\nfun main(args: Array<String>) {\n  val slop = args[0].toInt()\n  val down = args[1].toFloat()\n  val move = args[2].toFloat()\n  val n = args[3].toInt()\n  val a = DragonDragAxis(slop)\n  a.down(down)\n  var dragging = false\n  var total = 0\n  var first = 0\n  var most = 0\n  for (k in 1..n) {\n    val pos = down + move * k\n    var start = false\n    if (!dragging && a.pastSlop(pos)) {\n      dragging = true\n      start = true\n    }\n    if (dragging) {\n      val d = a.step(pos, start)\n      if (start) first = d\n      total += d\n      most = maxOf(most, kotlin.math.abs(d))\n    }\n  }\n  println("" + total + " " + first + " " + most)\n}\n';

describe('OVFL-B: the Android scroll view drag (DragonDragAxis on the JVM)', () => {
  it('sub-pixel moves add up to the finger\'s whole-px displacement less the slop, and the drag starts without jumping by the slop', async () => {
    const native = await translateNative();
    const tool = native.kotlinTool();
    if (tool === null) {
      console.log(native.missingToolchain('drag axis kotlin', 'no JDK 17+ or kotlinc'));
      return;
    }
    const dir = join(tmpdir(), `dragon-ovflb-drag-${process.pid}`);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    writeFileSync(join(dir, 'Drag.kt'), scrollDragKotlinSource());
    writeFileSync(join(dir, 'Main.kt'), DRAG_MAIN);
    const jar = join(dir, 'drag.jar');
    const env = { ...process.env, JAVA_HOME: tool.javaHome, PATH: `${join(tool.javaHome, 'bin')}:${process.env['PATH'] ?? ''}` };
    const c = spawnSync(tool.kotlinc, ['-include-runtime', '-d', jar, join(dir, 'Drag.kt'), join(dir, 'Main.kt')], { encoding: 'utf8', env });
    if (c.status !== 0) throw new Error(`kotlinc failed: ${c.stderr ?? ''}${c.error ?? ''}`);
    const run = (...args: string[]): number[] => {
      const r = spawnSync(join(tool.javaHome, 'bin', 'java'), ['-cp', jar, 'dev.dragon.views.MainKt', ...args], { encoding: 'utf8', env });
      if (r.status !== 0) throw new Error(`drag run failed: ${r.stdout}${r.stderr}`);
      return r.stdout.trim().split(' ').map(Number);
    };
    // 100 moves of 0.3 px up from 100.5 (to 70.5): 30 whole px less the 8 px slop; no move scrolls more than 1 px.
    expect(run('8', '100.5', '-0.3', '100')).toEqual([22, 1, 1]);
    // 20 moves of 2.7 px down from 10.2 (to 64.2): 54 whole px less the slop, the other way; the start moves at most one move's worth.
    const [total, first, most] = run('8', '10.2', '2.7', '20');
    expect(total).toBe(-46);
    expect(Math.abs(first as number)).toBeLessThanOrEqual(3);
    expect(most).toBeLessThanOrEqual(3);
  }, 180_000);
});

// A key set as a WeakHashMap's is after the collector clears an entry between size() and next(): size() still counts it, the iterator
// no longer yields it. Prints how master's toList() copy and dragonLiveKeys each fare, then dragonLiveKeys over a real weak map.
const LIVE_KEYS_MAIN = 'package dev.dragon.views\n\nclass ClearedKeys : AbstractCollection<String>() {\n  override val size: Int get() = 1\n  override fun iterator(): Iterator<String> = emptyList<String>().iterator()\n}\n\nfun main() {\n  val toList = try { ClearedKeys().toList().size.toString() } catch (e: NoSuchElementException) { "NoSuchElementException" }\n  println("toList " + toList)\n  println("live " + dragonLiveKeys(ClearedKeys()).size)\n  val held = listOf("a", "b", "c").map { String(it.toCharArray()) }\n  val weak = java.util.WeakHashMap<String, Boolean>()\n  for (k in held) weak[k] = true\n  println("weak " + dragonLiveKeys(weak.keys).sorted().joinToString(","))\n}\n';

describe('the Android group overlays copy their weak map through its iterator (dragonLiveKeys on the JVM)', () => {
  it('a key the collector cleared after size() is skipped, where toList() throws NoSuchElementException', async () => {
    const native = await translateNative();
    const tool = native.kotlinTool();
    if (tool === null) {
      console.log(native.missingToolchain('live keys kotlin', 'no JDK 17+ or kotlinc'));
      return;
    }
    const dir = join(tmpdir(), `dragon-live-keys-${process.pid}`);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    writeFileSync(join(dir, 'LiveKeys.kt'), liveKeysKotlinSource());
    writeFileSync(join(dir, 'Main.kt'), LIVE_KEYS_MAIN);
    const jar = join(dir, 'live-keys.jar');
    const env = { ...process.env, JAVA_HOME: tool.javaHome, PATH: `${join(tool.javaHome, 'bin')}:${process.env['PATH'] ?? ''}` };
    const c = spawnSync(tool.kotlinc, ['-include-runtime', '-d', jar, join(dir, 'LiveKeys.kt'), join(dir, 'Main.kt')], { encoding: 'utf8', env });
    if (c.status !== 0) throw new Error(`kotlinc failed: ${c.stderr ?? ''}${c.error ?? ''}`);
    const r = spawnSync(join(tool.javaHome, 'bin', 'java'), ['-cp', jar, 'dev.dragon.views.MainKt'], { encoding: 'utf8', env });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    expect(r.stdout.trim().split('\n')).toEqual(['toList NoSuchElementException', 'live 0', 'weak a,b,c']);
  }, 180_000);
});

describe('the checked int conversion (View.layout ints)', () => {
  for (const lang of ['swift', 'kotlin'] as const) {
    it(`${lang}: traps on 1.5, 2^31 and -2^31 - 1, and passes 7 and -2^31`, async () => {
      const dir = join(tmpdir(), `dragon-t014-checked-${lang}-${process.pid}`);
      onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
      const outcomes = trapRun(lang, dir, await translateNative());
      if (typeof outcomes === 'string') {
        // Reported as blocked (owner tooling), never as a pass, the way the lanes record it (lanes.ts).
        console.log(outcomes);
        return;
      }
      const by = new Map(outcomes.map((o) => [o.arg, o]));
      expect(by.get('7')).toMatchObject({ status: 0 });
      expect(by.get('7')?.out.trim()).toBe('7');
      expect(by.get('-2147483648')?.out.trim()).toBe('-2147483648');
      for (const bad of ['1.5', '2147483648', '-2147483649']) {
        expect(by.get(bad)?.status, `${lang} ${bad}`).not.toBe(0);
        expect(by.get(bad)?.out).toMatch(/dragonCheckedInt: test = .* is not an Int32 integer/);
      }
    }, 120_000);
  }
});

describe('a calculated line height is built as the engine\'s LineHeightCalc (non-negative range), never LengthCalc', () => {
  const px = (value: number) => ({ kind: 'px', value }) as const;
  const font = { family: 'Ahem', size: 10, specifiedSize: px(10), absoluteSize: true } as const;
  const lhCalc = { kind: 'calc', expr: px(12), range: 'non-negative' } as const;
  const style = (width: unknown) => ({ ...(nativeRoot().style as object), width }) as never;
  function nativeRoot() {
    const c = createProjectWith({ projectId: 'test', targets: { ios: { minimum: '15.0' }, android: { minSdk: 31 }, web: {} } }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(inputFor('body { margin: 0; font-family: Ahem; font-size: 10px; }', (r) => [div(r, 'a', [], [text(r, 't', 'XX')])]));
    const p = nativeLayoutProjection(c, { viewport: { width: 400, height: 300 }, devicePixelRatio: 1, rootFont: 'ua-default', direction: 'ltr' }, []);
    if (p.kind !== 'ready') throw new Error(p.reason);
    return p.input.root;
  }
  it('on a text leaf and inside an lh leaf, in Swift and Kotlin', () => {
    const leaf = { kind: 'text', id: 'p:t', text: 'XX', font, lineHeight: lhCalc, whiteSpaceCollapse: 'collapse', textWrapMode: 'wrap', letterSpacing: { kind: 'px', value: 0 }, wordSpacing: { kind: 'px', value: 0 }, overflowWrap: 'normal', wordBreak: 'normal', smallCaps: false, variantNumeric: { figure: 'normal', spacing: 'normal', fraction: 'normal', ordinal: false, slashedZero: false } } as const;
    const width = { kind: 'calc', range: 'non-negative', expr: { kind: 'lh', value: 2, font, lineHeight: lhCalc } } as const;
    // INL1a: the container's strut has the leaf's font and line-height (validate.ts leaf-font), so it is a third LineHeightCalc.
    const root = { kind: 'box', id: 'p', boxType: 'element', style: style(width), strut: { font, lineHeight: lhCalc }, marker: null, children: [leaf] } as const;
    for (const lang of ['swift', 'kotlin'] as const) {
      const src = inputFunctions(lang, root as never, 't').decls.join('\n');
      const q = lang === 'swift' ? (s: string) => `JsString("${s}")` : (s: string) => `"${s}"`;
      expect(src.split(`LineHeightCalc(${q('calc')}, Px(${q('px')}, 12.0), ${q('non-negative')})`).length - 1, lang).toBe(3);
      expect(src, lang).not.toContain(`LengthCalc(${q('calc')}, Px(${q('px')}, 12.0)`);
    }
  });
  it('refuses a style without its grid fields instead of building it (they are null where unused)', () => {
    const { grid: _grid, ...rest } = nativeRoot().style;
    const root = { kind: 'box', id: 'p', boxType: 'element', style: rest, strut: null, marker: null, children: [] } as const;
    for (const lang of ['swift', 'kotlin'] as const) expect(() => inputFunctions(lang, root as never, 't'), lang).toThrow('LayoutStyle.grid is missing');
  });
  // An inline-block checkbox (controls-checkbox-inline) written as select-inner is no atomic inline on the device: every host
  // crashed warming the case up with "words mixes boxes and inline content".
  it('writes each field-less control kind as itself: a theme-leaf checkbox stays a theme-leaf', () => {
    const base = nativeRoot();
    const control = (kind: string) => ({ kind: 'control', id: 'c', boxType: 'element', style: { ...(base.style as object), display: 'inline-block' }, control: { kind }, strut: null, children: [] });
    const types: Record<string, string> = { 'theme-leaf': 'ControlKind_themeLeaf', 'select-inner': 'ControlKind_selectInner', 'button-block': 'ControlKind_buttonBlock', 'text-editor': 'ControlKind_textEditor', 'text-placeholder': 'ControlKind_textPlaceholder', fieldset: 'ControlKind_fieldset', legend: 'ControlKind_legend' };
    for (const lang of ['swift', 'kotlin'] as const) {
      const q = lang === 'swift' ? (s: string) => `JsString("${s}")` : (s: string) => `"${s}"`;
      for (const [kind, type] of Object.entries(types)) {
        const src = inputFunctions(lang, { ...base, children: [control(kind)] } as never, 't').decls.join('\n');
        expect(src, `${lang} ${kind}`).toContain(`${type}(${q(kind)})`);
      }
    }
  });
});

// Review of #72 at 42fd630b81: an element whose computed transform differs between two reachable cases (a state change) moves
// its transform at run time, as does one with a listed transform transition; an unchanged transform does not.
describe('movingTransforms', () => {
  const resolvedOf = (css: string) => {
    const c = both2(css);
    const r = internalRecord(c)?.cases[0]?.resolved;
    if (r === undefined || r === null) throw new Error('no resolved case');
    return r;
  };
  const both2 = (css: string) => createProjectWith({ projectId: 'test', targets: { ios: { minimum: '15.0' }, android: { minSdk: 31 } } }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr' }).compile(inputFor(`body { margin: 0; font-family: Ahem; font-size: 10px; } ${css}`, (r) => [div(r, 'p', ['p'], [div(r, 'q', ['q'])])]));
  it('a transform that differs between cases moves; an equal one, and none, do not', () => {
    const a = resolvedOf('.p { transform: scale(2); } .q { transform: translate(1px, 0); }');
    const b = resolvedOf('.p { transform: scale(3); } .q { transform: translate(1px, 0); }');
    const moved = [...movingTransforms([a, b], null)];
    expect(moved.length).toBe(1);
    expect(moved[0]).toMatch(/p/);
    expect([...movingTransforms([a, a, null], null)]).toEqual([]);
  });
  // Review of #511 at 78f4d9cf: an individual transform that differs between cases moves the element too.
  it('a rotate, scale or translate that differs between cases moves', () => {
    for (const [x, y] of [['rotate: 10deg', 'rotate: 20deg'], ['scale: 2', 'scale: 3'], ['translate: 1px', 'translate: 2px']]) {
      const moved = [...movingTransforms([resolvedOf(`.p { ${x}; }`), resolvedOf(`.p { ${y}; }`)], null)];
      expect(moved.length, x).toBe(1);
      expect(moved[0]).toMatch(/p/);
    }
  });
});

