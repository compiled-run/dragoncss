// env(titlebar-area-*) in the emitted runtimes, as generated text: every way a host sets the area (DragonTree.titlebarArea, the
// state mount, the interaction mount) lays the views out again with it when it changed and not when it is the same, and every
// input the machines lay out or hit test carries it.
import { describe, expect, it } from 'vitest';
import { emitNativeSupport } from 'dragon';
import { interactionGlueKotlin, interactionGlueSwift } from '../src/emit/runtime/interaction-glue.ts';
import { interactionSupport } from '../src/emit/runtime/interaction.ts';

const support = (backend: 'uikit' | 'android-views'): string => emitNativeSupport(backend, null).map((f) => f.text).join('\n');
const swift = support('uikit');
const kotlin = support('android-views');
const swiftInteraction = interactionSupport('uikit', () => '').text;
const kotlinInteraction = interactionSupport('android-views', () => '').text;

/** The text of the declaration that starts at `start`, up to the first line that closes it at `indent`. */
function block(text: string, start: string, indent: string): string {
  const at = text.indexOf(start);
  expect(at, start).toBeGreaterThan(-1);
  const end = text.indexOf(`\n${indent}}\n`, at);
  expect(end, `${start}: no closing brace at its indent`).toBeGreaterThan(at);
  return text.slice(at, end + indent.length + 2);
}

/** Each occurrence of a mount's setter, which must render only when the machine reports a change. */
function mountSetters(text: string, decl: string): string[] {
  const out: string[] = [];
  for (let at = text.indexOf(decl); at >= 0; at = text.indexOf(decl, at + 1)) out.push(text.slice(at, text.indexOf('\n  }\n', at) + 5));
  return out;
}

describe('a host sets the titlebar area through each mount', () => {
  it('Swift: the state mount and the interaction mount render again exactly when the machine reports a changed area', () => {
    // The support files hold both mounts; the interaction glue alone holds the interaction mount's.
    const state = mountSetters(swift, 'public func setTitlebarArea(_ t: TitlebarArea?) {\n    if machine.');
    const interaction = mountSetters(interactionGlueSwift(), 'public func setTitlebarArea(_ t: TitlebarArea?) {\n    if machine.');
    expect(state.length).toBe(2);
    expect(interaction.length).toBe(1);
    for (const s of [...state, ...interaction]) expect(s).toBe('public func setTitlebarArea(_ t: TitlebarArea?) {\n    if machine.setTitlebarArea(t) { render() }\n  }\n');
  });

  it('Kotlin: the state mount and the interaction mount render again exactly when the machine reports a changed area', () => {
    const state = mountSetters(kotlin, 'fun setTitlebarArea(t: TitlebarArea?) {\n    if (machine.');
    const interaction = mountSetters(interactionGlueKotlin(), 'fun setTitlebarArea(t: TitlebarArea?) {\n    if (machine.');
    expect(state.length).toBe(2);
    expect(interaction.length).toBe(1);
    for (const s of [...state, ...interaction]) expect(s).toBe('fun setTitlebarArea(t: TitlebarArea?) {\n    if (machine.setTitlebarArea(t)) render()\n  }\n');
  });

  it('each machine reports a change only for a different area, and lays out and hit tests with the one it holds', () => {
    // State machine and interaction machine, both backends: the same area (none equal to none) is no change.
    const machines = [
      block(swift, '  @discardableResult public func setTitlebarArea(_ t: TitlebarArea?) -> Bool {', '  '),
      block(swiftInteraction, '  @discardableResult public func setTitlebarArea(_ t: TitlebarArea?) -> Bool {', '  '),
    ];
    for (const m of machines) expect(m).toMatch(/^ {2}@discardableResult public func setTitlebarArea\(_ t: TitlebarArea\?\) -> Bool \{\n {4}if dragonSameTitlebarArea\(t, titlebarArea\) \{ return false \}\n {4}titlebarArea = t\n/);
    expect(machines[1]).toMatch(/titlebarArea = t\n {4}hitTables = \[:\]\n[\s\S]*rtInteraction_layoutChanged\(tables, pointer, h, faults\)/);
    const kMachines = [block(kotlin, '  fun setTitlebarArea(t: TitlebarArea?): Boolean {', '  '), block(kotlinInteraction, '  fun setTitlebarArea(t: TitlebarArea?): Boolean {', '  ')];
    for (const m of kMachines) expect(m).toMatch(/^ {2}fun setTitlebarArea\(t: TitlebarArea\?\): Boolean \{\n {4}if \(dragonSameTitlebarArea\(t, titlebarArea\)\) return false\n {4}titlebarArea = t\n/);
    // The interaction machine lays its hit tables out again and hits a hovering pointer again, as a safe-area change does.
    expect(kMachines[1]).toMatch(/titlebarArea = t\n {4}hitTables\.clear\(\)\n[\s\S]*rtInteraction_layoutChanged\(tables, pointer, h, faults\)/);
  });

  it('DragonTree.titlebarArea replaces the input\'s area when set and keeps it when nil, on both backends', () => {
    expect(swift).toContain('let insets = safeArea.map { dragonWithSafeArea(given, $0) } ?? given\n    let input = titlebarArea.map { dragonWithTitlebarArea(insets, $0) } ?? insets');
    expect(kotlin).toContain('val insets = safeArea?.let { dragonWithSafeArea(given, it) } ?: given\n    val input = titlebarArea?.let { dragonWithTitlebarArea(insets, it) } ?: insets');
  });

  it('dragonSameTitlebarArea: none equals none only, and two areas are equal field by field', () => {
    expect(swift).toContain('guard let a = a, let b = b else { return a == nil && b == nil }\n  return a.x == b.x && a.y == b.y && a.width == b.width && a.height == b.height');
    expect(kotlin).toContain('if (a == null || b == null) a == null && b == null else a.x == b.x && a.y == b.y && a.width == b.width && a.height == b.height');
  });
});
