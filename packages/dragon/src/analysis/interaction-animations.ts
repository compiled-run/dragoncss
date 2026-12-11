// ANIM-i: the native animator runs over the program's assignments, and a host gives it the assignment beneath an interaction state
// (:hover, :active, :focus), so an interaction state must change nothing it animates: Chrome starts a transition when a state
// changes a transitioned value, and a state that changes an animation's list, a keyframed property's base, a transform origin, an
// animated box's rendering or an animated colour's closure changes the frames. Refused on the native targets until the tables
// cover interaction states.
import type { Longhand } from '../css/properties.ts';
import { authored, diagnostic } from '../diagnostics/catalogue.ts';
import type { Diagnostic, Span } from '../types.ts';
import { fontMetric, isIndividualTransform, keyframeEndpointOf, type AnimationAnalysis } from './animations.ts';
import type { ResolvedValue } from './computed.ts';
import type { ResolvedElement } from './resolve.ts';

/** One analysed case: its resolved root and its interaction states (forcedOnly: one a host that never forces does not reach). */
export type InteractionCase = { readonly resolved: ResolvedElement; readonly interaction: readonly { readonly value: { readonly key: string }; readonly resolved: ResolvedElement; readonly forcedOnly?: boolean }[] };

type Node = { readonly el: ResolvedElement; readonly rendered: boolean };

function index(root: ResolvedElement): Map<string, Node> {
  const out = new Map<string, Node>();
  const walk = (el: ResolvedElement, rendered: boolean): void => {
    const shown = rendered && !keywordIs((el.props.get('display') as ResolvedValue).value, 'none');
    out.set(el.element.address, { el, rendered: shown });
    for (const c of el.children) if (c.kind === 'element') walk(c, shown);
  };
  walk(root, true);
  return out;
}

const keywordIs = (v: ResolvedValue['value'], k: string): boolean => v.kind === 'keyword' && v.value === k;
const TRANSFORM_INPUTS = ['transform', 'translate', 'rotate', 'scale'] as const satisfies readonly Longhand[];
const pxSize = (el: ResolvedElement): number | null => {
  const v = (el.props.get('font-size') as ResolvedValue).value;
  return v.kind === 'length' && v.unit === 'px' ? v.value : null;
};
const valueText = (n: Node | undefined, p: Longhand): string => JSON.stringify((n?.el.props.get(p) as ResolvedValue | undefined)?.value ?? null);

/** The descendants that inherit an element's colour, and its currentcolor border sides: what lowerAnimProgram's closure writes. */
function closureOf(n: Node | undefined): string {
  if (n === undefined) return '';
  const out: string[] = [];
  const walk = (el: ResolvedElement, self: boolean): void => {
    if (!self && (el.props.get('color') as ResolvedValue).origin !== 'inherited') return;
    if (!self) out.push(`${el.element.address} color`);
    for (const p of ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'] as const) if (keywordIs((el.props.get(p) as ResolvedValue).value, 'currentcolor')) out.push(`${el.element.address} ${p}`);
    for (const c of el.children) if (c.kind === 'element') walk(c, false);
  };
  walk(n.el, true);
  return out.join(',');
}

/**
 * bands: each band's animation analysis with its cases, in the analysis's order (the cases that resolved). A transition or animation
 * declared in an interactive rule is refused on every target already (DRAGON_UNSUPPORTED_SELECTOR), so the lists are the base's.
 * Each refusal is reported once per target, at the element's first animating declaration.
 */
export function refuseInteractionAnimations(bands: readonly { readonly analysis: AnimationAnalysis; readonly cases: readonly InteractionCase[] }[], nativeTargets: readonly string[], diagnostics: Diagnostic[]): void {
  if (nativeTargets.length === 0) return;
  const reported = new Set<string>();
  const push = (id: string, span: Span, message: string, manual: string): void => {
    if (reported.has(id)) return;
    reported.add(id);
    for (const target of nativeTargets) diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(span), target, message, manual }));
  };
  for (const { analysis, cases } of bands) {
    analysis.cases.forEach((ac, ci) => {
      const c = cases[ci];
      if (c === undefined) throw new Error(`refuseInteractionAnimations: no case ${ci} beside its analysis`);
      if (c.interaction.length === 0) return;
      const base = index(c.resolved);
      for (const ea of ac.elements.values()) {
        const transitioned = [...ea.listings].filter(([, l]) => l.mode === 'listed' && l.delay + l.duration > 0).map(([p]) => p);
        const animations = ea.animations.filter((a) => a.hasKeyframes && a.name !== 'none');
        if (transitioned.length === 0 && animations.length === 0) continue;
        const keyframed = animations.flatMap((a) => (analysis.keyframes.get(a.name)?.blocks ?? []).flatMap((b) => b.values.map((v) => v.property)));
        const colored = transitioned.includes('color') || keyframed.includes('color');
        // The keyframes as lowerAnimProgram resolves them in a tree: em and rem from the element's and the root's font size, none for a
        // size that follows the viewport (CALC-2).
        const frames = (n: Node | undefined, root: ResolvedElement): string => {
          if (n === undefined) return '';
          const fontSize = pxSize(n.el);
          const rootSize = pxSize(root);
          return JSON.stringify(animations.map((a) => (analysis.keyframes.get(a.name)?.blocks ?? []).map((b) => b.values.map((v) => keyframeEndpointOf(v.property, v.value, fontSize, rootSize)))));
        };
        // The animator writes the element's transform, from all four longhands, for a transform or a riding translate, rotate or scale.
        const writesTransform = (n: Node | undefined): boolean => transitioned.includes('transform') || keyframed.includes('transform') || (transitioned.some(isIndividualTransform) && n !== undefined && keywordIs((n.el.props.get('transform') as ResolvedValue).value, 'none'));
        const declaration = ea.declarations[0];
        if (declaration === undefined) continue;
        for (const state of c.interaction) {
          if (state.forcedOnly) continue;
          const at = index(state.resolved);
          const was = base.get(ea.address);
          const now = at.get(ea.address);
          const changed: string | undefined =
            (was?.rendered ?? false) !== (now?.rendered ?? false) ? 'whether it is rendered'
            : transitioned.find((p) => valueText(was, p) !== valueText(now, p))
            // An ex, ch or cap length that reads the same still moves when the font size changes (analyzeAnimations' metricMoves).
            ?? (transitioned.some((p) => [was, now].some((n) => { const v = n?.el.props.get(p) as ResolvedValue | undefined; return v !== undefined && fontMetric(v.value); })) && valueText(was, 'font-size') !== valueText(now, 'font-size') ? 'the font size its ex, ch or cap length resolves against' : undefined)
            ?? keyframed.find((p) => valueText(was, p) !== valueText(now, p))
            ?? (animations.length > 0 && frames(was, c.resolved) !== frames(now, state.resolved) ? 'the font size its keyframes resolve against' : undefined)
            ?? (writesTransform(was) ? TRANSFORM_INPUTS.find((p) => valueText(was, p) !== valueText(now, p)) : undefined)
            ?? (valueText(was, 'transform-origin') !== valueText(now, 'transform-origin') ? 'transform-origin' : undefined)
            ?? (colored && closureOf(was) !== closureOf(now) ? 'what inherits its color' : undefined);
          if (changed === undefined) continue;
          const what = transitioned.length > 0 ? 'transitions' : 'animates';
          push(`el|${ea.address}|${changed}`, declaration.valueSpan, `${ea.address} ${what}, and the interaction state ${state.value.key} changes ${changed} there: the native animator's tables do not cover interaction states yet, so Chrome's frames there are not run (package ANIM-i)`, `Keep ${changed} on ${ea.address} the same in every interaction state, or remove its transition or animation.`);
        }
      }
    });
  }
}
