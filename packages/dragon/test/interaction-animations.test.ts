// ANIM-i: on native, an interaction state (:hover, :active, :focus) may change nothing the animator animates, since a host runs the
// animator over the assignment beneath the state; web runs Chrome's own transitions.
import { describe, expect, it } from 'vitest';
import { createProject } from '../src/index.ts';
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

  it('refuses a transition or animation declared in a rule that applies only in an interaction state', () => {
    const { i, refused } = compile('.a { height: 10px; } .a:hover { transition: width 1s; }');
    expect(refused.map((d) => [d.target, spanTextOf(i, d)])).toEqual([['ios', 'width 1s'], ['android', 'width 1s']]);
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
});
