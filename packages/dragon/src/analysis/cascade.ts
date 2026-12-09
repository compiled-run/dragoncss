// css-cascade-5 §6: the cascade of author declarations for one element. Only the author origin has declarations (user-agent
// values come from the captured dataset, computed.ts, and Chrome's UA rules for the supported tags hold no !important), so the
// order is importance, then cascade layer, then specificity, then order of appearance.
import type { Longhand } from '../css/properties.ts';
import type { GeneratedPseudo, ControlPart, Selector } from '../css/selectors.ts';
import type { CssValue, Declaration, Rule } from '../css/stylesheet.ts';
import type { Registrations } from '../css/at-rules/property.ts';
import { NO_REGISTRATIONS } from '../css/at-rules/property.ts';
import type { CompilerFaults } from '../faults.ts';
import type { LinkedElement } from './link.ts';
import type { Direction, DirectionContext } from './logical.ts';
import { elementDirection, hasDirectionalValues, inDirection } from './logical.ts';
import type { InteractionState } from './match.ts';
import { NO_INTERACTION, partSelectorMatches, pseudoSelectorMatches, selectorMatches, specificityFor } from './match.ts';
import type { CustomProperties, SubstitutedDeclaration, Substitution, VarScope } from './variables.ts';
import { computeCustoms } from './variables.ts';
import { rollBackLayers } from './layers.ts';

/**
 * One declared longhand value competing in the cascade, with the specificity of the selector that matched it. substitution: set by
 * the var() hook on a winner whose declaration held var() (analysis/variables.ts).
 */
export type Candidate = {
  readonly declaration: Declaration;
  readonly value: CssValue;
  readonly specificity: readonly [number, number, number];
  readonly substitution?: Substitution;
};

/**
 * css-cascade-5 §6.2-§6.5: importance (author !important over author normal), element-attached declarations (a style attribute's)
 * over those a selector maps, cascade layers (a later layer wins for normal declarations and an earlier one for !important ones;
 * unlayered declarations rank above every layer), specificity, then order of appearance.
 */
export function beats(a: Pick<Candidate, 'declaration' | 'specificity'>, b: Pick<Candidate, 'declaration' | 'specificity'>): boolean {
  const ia = a.declaration.important === true;
  const ib = b.declaration.important === true;
  if (ia !== ib) return ia;
  const aa = a.declaration.attached === true;
  if (aa !== (b.declaration.attached === true)) return aa;
  const la = a.declaration.layer ?? Number.POSITIVE_INFINITY;
  const lb = b.declaration.layer ?? Number.POSITIVE_INFINITY;
  if (la !== lb) return ia ? la < lb : la > lb;
  for (let i = 0; i < 3; i++) {
    const x = a.specificity[i] as number;
    const y = b.specificity[i] as number;
    if (x !== y) return x > y;
  }
  return a.declaration.order > b.declaration.order;
}

/**
 * The cascade-group hook (css-logical-1 §4): longhands in one group (a logical property and the physical property it maps to)
 * share one cascade, so the winner of the group decides each member. It runs after the per-longhand winners of an element are
 * chosen, with every candidate that matched it, and returns the winners to use. Empty: the horizontal-tb groups are applied before
 * the per-longhand cascade (logical.ts), so it returns the winners it is given.
 */
export type CascadeGroupHook = (winners: ReadonlyMap<Longhand, Candidate>, candidates: readonly (readonly [Longhand, Candidate])[], el: LinkedElement) => ReadonlyMap<Longhand, Candidate>;

export const cascadeGroups: CascadeGroupHook = (winners) => winners;

/**
 * The cascade result of one element: each longhand's winner, every declaration that matched it, in order of appearance, and the
 * var() scope its winners substitute with (its computed custom properties).
 */
export type CascadeResult = {
  readonly winners: ReadonlyMap<Longhand, Candidate>;
  readonly matched: ReadonlyMap<Longhand, readonly Declaration[]>;
  readonly scope: VarScope;
  /** Registered custom property values on this element that Dragon refuses to compute after substitution, by declaration. */
  readonly customRefusals: ReadonlyMap<Declaration, string>;
};

/** GEN-a (notes/T151-gen-spec.md R6): the cascade of a ::before, ::after or ::marker box, and its host's direction, which it takes. */
export type CascadePseudo = { readonly name: GeneratedPseudo | 'marker' | 'backdrop'; readonly direction: Direction };

/** A range part's cascade: the part's pseudo-element (null for the container, which no author selector reaches) and its direction. */
export type CascadePart = { readonly name: ControlPart | null; readonly direction: Direction };

/** css-variables-1 §3.1: a longhand of a declaration holding var() competes with this value until substitution. */
const NO_ATTACHED: readonly Declaration[] = [];

const pendingValue = (d: Declaration): CssValue => ({ kind: 'other', type: 'var()', text: d.text });

/**
 * Runs the cascade for chain's last element over every rule, in rule, selector, declaration and longhand order, in Chrome's
 * order: custom properties first (over the parent's, inherited), then direction with var() substituted, then every other
 * longhand with each flow-relative declaration mapped to the physical side of that direction.
 */
export function cascadeElement(rules: readonly Rule[], chain: readonly LinkedElement[], faults: CompilerFaults, direction: DirectionContext, inheritedCustoms: CustomProperties, ix: InteractionState = NO_INTERACTION, registered: Registrations = NO_REGISTRATIONS, pseudo: CascadePseudo | null = null, part: CascadePart | null = null, attached: readonly Declaration[] = NO_ATTACHED): CascadeResult {
  // css-style-attr §4: the element's style attribute declarations apply to it alone, matched by no selector.
  const own: { readonly declarations: readonly Declaration[]; readonly specificity: readonly [number, number, number] }[] = attached.length === 0 ? [] : [{ declarations: attached, specificity: [0, 0, 0] }];
  // GEN-a: a generated box cascades only its own pseudo-element's selectors, matched on its host's chain (chain ends with the host).
  // FORM-a A4: a range part (::-webkit-slider-thumb, ::-webkit-slider-runnable-track) cascades only its own pseudo-element
  // selectors, matched on the input's chain; the element's cascade never takes them (match.ts selectorMatches).
  const matches = (rule: Rule, sel: Selector): boolean =>
    pseudo !== null ? pseudoSelectorMatches(rule, sel, chain, pseudo.name, faults, ix)
      : part !== null ? part.name !== null && partSelectorMatches(rule, sel, chain, part.name, faults, ix)
      : selectorMatches(rule, sel, chain, chain.length - 1, 0, faults, ix);
  const customs = new Map<string, { declaration: Declaration; specificity: readonly [number, number, number] }>();
  const groups = [
    ...rules.flatMap((rule) => rule.selectors.flatMap((sel) => (matches(rule, sel) ? [{ declarations: rule.declarations, specificity: specificityFor(sel, faults) }] : []))),
    ...own,
  ];
  for (const { declarations, specificity } of groups) {
    for (const d of declarations) {
      if (d.custom === undefined) continue;
      const cand = { declaration: d, specificity };
      const prev = customs.get(d.custom.name);
      if (prev === undefined || beats(cand, prev)) customs.set(d.custom.name, cand);
    }
  }
  const customRefusals = new Map<Declaration, string>();
  const scope: VarScope = { customs: computeCustoms(new Map([...customs].map(([name, c]) => [name, c.declaration])), inheritedCustoms, registered, customRefusals), memo: new Map<Declaration, SubstitutedDeclaration>() };
  // css-logical-1 §4: flow-relative declarations take part as the physical longhands of the element's direction (logical.ts).
  // A generated box takes its host's direction (R6), and a range part the one it inherits from the input; computed-checks.ts
  // refuses an authored direction on either.
  const directional = hasDirectionalValues(rules) || attached.some((d) => d.pending?.sides !== undefined || d.longhands.some((lh) => lh.direction !== undefined));
  const dir = !directional ? null : pseudo !== null ? pseudo.direction : part !== null ? part.direction : elementDirection(rules, chain, faults, direction, scope);
  const winners = new Map<Longhand, Candidate>();
  const matched = new Map<Longhand, Declaration[]>();
  const candidates: (readonly [Longhand, Candidate])[] = [];
  for (const { declarations, specificity } of groups) {
    for (const declared of declarations) {
      const d = dir === null ? declared : inDirection(declared, dir, faults);
      const pending = (d.pending?.longhands ?? []).map((property) => ({ property, value: pendingValue(d) }));
      for (const lh of [...d.longhands, ...pending]) {
        const cand: Candidate = { declaration: d, value: lh.value, specificity };
        candidates.push([lh.property, cand]);
        const prev = winners.get(lh.property);
        if (prev === undefined || beats(cand, prev)) winners.set(lh.property, cand);
        const all = matched.get(lh.property) ?? [];
        if (!all.includes(d)) all.push(d);
        matched.set(lh.property, all);
      }
    }
  }
  // css-cascade-5 §7.4: a revert-layer winner takes the winner of the layers below it (layers.ts).
  rollBackLayers(winners, candidates, beats, faults);
  return {
    winners: cascadeGroups(winners, candidates, chain[chain.length - 1] as LinkedElement),
    matched,
    scope,
    customRefusals,
  };
}
