// ANIM-i: on native, an interaction state (:hover, :active, :focus) may change nothing the animator animates, since a host runs the
// animator over the assignment beneath the state; web runs Chrome's own transitions.
import { describe, expect, it } from 'vitest';
import { createProject } from '../src/index.ts';
import { createProjectWith, NO_FAULTS } from '../src/internal.ts';
import { div, expectCatalogued, inputFor, spanTextOf } from './helpers.ts';

const FONT = 'body { margin: 0; font-family: Ahem; font-size: 10px; }';
const TARGETS = { ios: { minimum: '15.0' }, android: { minSdk: 31 }, web: {} } as const;
const compile = (css: string) => {
  const i = inputFor(`${FONT} ${css}`, (r) => [div(r, 'a', ['a'], [div(r, 'b', ['b'])])]);
  const c = createProject({ projectId: 'test', targets: TARGETS }).compile(i);
  const refused = c.diagnostics.filter((d) => d.message.includes('(package ANIM-i)'));
  return { i, c, refused };
};

describe('ANIM-i: interaction states beside transitions and animations on native', () => {
  it('refuses a transitioned value an interaction state changes, on ios and android, at the transition', () => {
    const { i, c, refused } = compile('.a { height: 10px; background-color: #ffffff; transition: background-color 1s; } .a:hover { background-color: #264653; }');
    expect(refused.map((d) => [d.code, d.target, spanTextOf(i, d)])).toEqual(['ios', 'android'].map((t) => ['DRAGON_UNSUPPORTED_VALUE', t, 'background-color 1s']));
    expect(refused[0]?.message).toContain('changes background-color there');
    expect(c.outputs.web.kind).toBe('ready');
    expectCatalogued(c.diagnostics);
  });

  it('accepts an interaction state that changes only what does not animate', () => {
    expect(compile('.a { height: 10px; background-color: #ffffff; transition: background-color 1s; } .a:hover { outline: 2px solid #264653; }').refused).toEqual([]);
    expect(compile('.a { height: 10px; transition: background-color 0s; } .a:hover { background-color: #264653; }').refused).toEqual([]);
  });

  it('refuses a state that changes a keyframed property\'s base, an animated box\'s rendering or an animated colour\'s closure', () => {
    for (const [css, says] of [
      ['.a { height: 10px; animation: k 1s infinite; } @keyframes k { to { opacity: 0.5; } } .a:hover { opacity: 0.8; }', 'changes opacity there'],
      ['.b { height: 4px; animation: k 1s infinite; } @keyframes k { to { opacity: 0.5; } } .a:hover .b { display: none; }', 'changes whether it is rendered there'],
      ['.a { height: 10px; animation: k 1s infinite; } @keyframes k { to { color: #ff0000; } } .a:hover .b { color: #00ff00; }', 'changes what inherits its color there'],
    ] as const) {
      const { refused } = compile(css);
      expect(refused.map((d) => d.target), css).toEqual(['ios', 'android']);
      expect(refused[0]?.message, css).toContain(says);
    }
  });

  it('refuses a state that changes the font size an em keyframe resolves against', () => {
    const { refused } = compile('.a { height: 10px; animation: k 1s infinite; } @keyframes k { to { width: 2em; } } .a:hover { font-size: 20px; }');
    expect(refused.map((d) => d.target)).toEqual(['ios', 'android']);
    expect(refused[0]?.message).toContain('changes the font size its keyframes resolve against there');
  });

  it('compiles a state whose font size follows the viewport, refusing it only where a keyframe resolves against it', () => {
    expect(compile('.a { height: 10px; animation: k 1s infinite; } @keyframes k { to { width: 20px; } } .a:hover { font-size: 2vw; }').refused).toEqual([]);
    const { refused } = compile('.a { height: 10px; animation: k 1s infinite; } @keyframes k { to { width: 2em; } } .a:hover { font-size: 2vw; }');
    expect(refused.map((d) => d.target)).toEqual(['ios', 'android']);
    expect(refused[0]?.message).toContain('changes the font size its keyframes resolve against there');
  });

  it('refuses a state that changes the font size a transitioned ch length resolves against', () => {
    const { refused } = compile('.a { height: 10px; width: 4ch; transition: width 1s; } .a:hover { font-size: 20px; }');
    expect(refused.map((d) => d.target)).toEqual(['ios', 'android']);
    expect(refused[0]?.message).toContain('changes the font size its ex, ch or cap length resolves against there');
    expect(compile('.a { height: 10px; width: 40px; transition: width 1s; } .a:hover { font-size: 20px; }').refused).toEqual([]);
  });

  it('refuses a state that changes a transform the animator writes, from a riding translate or a transform', () => {
    for (const [css, says] of [
      ['.a { height: 10px; translate: 0px; transition: translate 1s; } .a:hover { transform: rotate(10deg); }', 'changes transform there'],
      ['.a { height: 10px; animation: k 1s infinite; } @keyframes k { to { transform: translateX(10px); } } .a:hover { rotate: 10deg; }', 'changes rotate there'],
    ] as const) {
      const { refused } = compile(css);
      expect(refused.map((d) => d.target), css).toEqual(['ios', 'android']);
      expect(refused[0]?.message, css).toContain(says);
    }
    expect(compile('.a { height: 10px; translate: 0px; transition: translate 1s; } .a:hover { outline: 2px solid #264653; }').refused).toEqual([]);
  });

  it('checks each interaction state\'s tree for a paint the animator cannot follow, as it checks the case\'s', () => {
    const paint = (css: string) => compile(css).c.diagnostics.filter((d) => d.target === 'ios' && d.message.includes('currentcolor')).map((d) => d.message);
    const resting = paint('.a { height: 10px; outline: 2px dotted currentcolor; animation: k 1s infinite; } @keyframes k { to { color: #ff0000; } }');
    expect(resting.length).toBeGreaterThan(0);
    expect(paint('.a { height: 10px; animation: k 1s infinite; } @keyframes k { to { color: #ff0000; } } .a:hover { outline: 2px dotted currentcolor; }')).toEqual(resting);
  });

  it('skips a focus state a host that never forces does not reach', () => {
    const css = '.a { height: 10px; transition: color 1s; } .a:focus { color: #ff0000; }';
    const refusedWith = (hostUnforced: boolean) => {
      const i = inputFor(`${FONT} ${css}`, (r) => [div(r, 'a', ['a'], [div(r, 'b', ['b'])])]);
      return createProjectWith({ projectId: 'test', targets: TARGETS }, { faults: NO_FAULTS, profiles: 'derive', direction: 'ltr', rootFont: 'ahem', interactionLanes: true, hostUnforced }).compile(i).diagnostics.filter((d) => d.message.includes('(package ANIM-i)'));
    };
    expect(refusedWith(false).length).toBeGreaterThan(0);
    expect(refusedWith(true)).toEqual([]);
  });
});
