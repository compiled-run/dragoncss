import { describe, expect, it } from 'vitest';
import { CoreTextUnavailable } from '../src/system-fonts/coretext.ts';
import { SYSTEM_FONT_STEPS, warmSystemFonts, type WarmStep } from '../../../scripts/vitest-system-fonts.ts';

describe("the build Mac's system-font work before the tests", () => {
  it('compiles the Core Text helper and lists the iOS runtimes, in that order', () => {
    expect(SYSTEM_FONT_STEPS.map((s) => s.name)).toEqual(['the Core Text helper', 'the iOS simulator runtime']);
  });

  it('runs each step and says how long it took', () => {
    const ran: string[] = [];
    const said: string[] = [];
    const steps: WarmStep[] = [
      { name: 'one', run: () => ran.push('one') },
      { name: 'two', run: () => ran.push('two') },
    ];
    warmSystemFonts(steps, (line) => said.push(line));
    expect(ran).toEqual(['one', 'two']);
    expect(said.map((l) => l.replace(/[\d.]+ s$/, 'N s'))).toEqual(['system fonts: one ready in N s', 'system fonts: two ready in N s']);
  });

  it('stops without failing the run on a Mac without Xcode, whose tests report the missing toolchain', () => {
    const ran: string[] = [];
    const said: string[] = [];
    const steps: WarmStep[] = [
      { name: 'one', run: () => { throw new CoreTextUnavailable('no swiftc'); } },
      { name: 'two', run: () => ran.push('two') },
    ];
    warmSystemFonts(steps, (line) => said.push(line));
    expect(ran).toEqual([]);
    expect(said).toEqual(['system fonts: one is unavailable, so the tests that need it say so: no swiftc']);
  });

  it('fails the run on any other error', () => {
    const steps: WarmStep[] = [{ name: 'one', run: () => { throw new Error('broken'); } }];
    expect(() => warmSystemFonts(steps, () => undefined)).toThrow('broken');
  });
});
