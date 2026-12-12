// The stacking refusal (T046 §1, lower/paint/stacking.ts): a box with an integer z-index whose layer would take it out of an overflow
// clip in its containing-block chain needs a clip-chain wrapper around its re-hosted view, which EMS's hosting hook does not have,
// so it is refused on the native targets. So is a layer item deeper inside a flex or grid container whose items set order than
// Blink sorts layers by order (lower/paint/stacking.ts unorderedItems). The web target paints both itself.
import { opacityOf, zIndexOf } from '../../css/properties/effects.ts';
import type { Stacking, StackNode } from '../../lower/paint/stacking.ts';
import { FLEX_OR_GRID, stackingOf, transformedForStacking, unorderedItems } from '../../lower/paint/stacking.ts';
import { backfaceHidden } from '../../css/properties/transform-extra.ts';
import { authored, diagnostic } from '../../diagnostics/catalogue.ts';
import { containsDescendants, paintContained } from '../containment.ts';
import type { ResolvedValue } from '../computed.ts';
import type { ResolvedElement } from '../resolve.ts';
import { selectPartOf } from '../select-parts.ts';
import { isTopLayer } from '../top-layer.ts';
import type { Diagnostic } from '../../types.ts';
import type { PaintValues } from './types.ts';

const keyword = (el: ResolvedElement, p: 'display' | 'position' | 'overflow-x'): string => {
  const v = (el.props.get(p) as ResolvedValue).value;
  return v.kind === 'keyword' ? v.value : '';
};

/**
 * The stacking tree of a resolved document: display: none subtrees generate no boxes; text is never positioned. A box clips as the
 * native tree's does (lower/paint/clip.ts: any overflow but visible, paint containment, or a single select's control clip), except
 * an inline box and the element whose overflow the viewport takes (propagated; css-overflow-3 §3.3), which use visible.
 */
export function resolvedStackTree(root: ResolvedElement, propagated: ResolvedElement | null): StackNode {
  let texts = 0;
  const node = (el: ResolvedElement, item: boolean): StackNode => {
    const position = keyword(el, 'position');
    const order = (el.props.get('order') as ResolvedValue).value;
    const z = zIndexOf((el.props.get('z-index') as ResolvedValue).value);
    const opacity = opacityOf((el.props.get('opacity') as ResolvedValue).value);
    if (opacity === null) throw new Error(`${el.element.address}: opacity did not compute to a number`);
    const container = FLEX_OR_GRID.includes(keyword(el, 'display'));
    return {
      id: el.element.address,
      position: position === 'relative' || position === 'absolute' || position === 'fixed' || position === 'sticky' ? position : 'static',
      z: position !== 'static' || item ? z : null,
      // A refused order (an infinite calc()) is reported where it is declared and blocks the native targets.
      ...(item && position !== 'absolute' && position !== 'fixed' && order.kind === 'number' ? { order: order.value } : {}),
      opacity,
      transformed: transformedForStacking(el),
      ...(containsDescendants(el) ? { containsAbsolute: true } : {}),
      ...(backfaceHidden(el) ? { layered: true } : {}),
      ...(isTopLayer(el) ? { topLayer: true } : {}),
      clips: el !== propagated && keyword(el, 'display') !== 'inline' && (keyword(el, 'overflow-x') !== 'visible' || paintContained(el) || selectPartOf(el)?.part === null),
      text: false,
      children: el.children.flatMap((c): StackNode[] => {
        if (c.kind === 'text') return [{ id: `${el.element.address}:text#${texts++}`, position: 'static', z: null, opacity: 1, transformed: false, clips: false, text: true, children: [] }];
        return keyword(c, 'display') === 'none' ? [] : [node(c, container)];
      }),
    };
  };
  return node(root, false);
}

const STACKINGS = new WeakMap<ResolvedElement, { readonly propagated: ResolvedElement | null; readonly tree: StackNode; readonly stacking: Stacking }>();

/** resolvedStackTree and its stackingOf, made once per resolved tree: an interaction state's checks read them in several passes. */
export function resolvedStacking(root: ResolvedElement, propagated: ResolvedElement | null): { readonly tree: StackNode; readonly stacking: Stacking } {
  const known = STACKINGS.get(root);
  if (known !== undefined && known.propagated === propagated) return known;
  const tree = resolvedStackTree(root, propagated);
  const made = { propagated, tree, stacking: stackingOf(tree) };
  STACKINGS.set(root, made);
  return made;
}

/** Where to report a stacking refusal: the declaration that makes the box a layer item (z-index, position, opacity, transform, isolation, FX). */
function itemOrigin(el: ResolvedElement): ReturnType<typeof authored> | ResolvedElement['element']['node']['origin'] {
  for (const p of ['z-index', 'position', 'opacity', 'transform', 'translate', 'rotate', 'scale', 'will-change', 'isolation', 'clip-path', 'backface-visibility', 'contain', 'backdrop-filter', 'mix-blend-mode'] as const) {
    const v = el.props.get(p) as ResolvedValue | undefined;
    if (v === undefined || v.declaration === null) continue;
    if ((p === 'translate' || p === 'rotate' || p === 'scale') && v.value.kind === 'keyword' && v.value.value === 'none') continue;
    if (p === 'z-index' && zIndexOf(v.value) === null) continue;
    if (p === 'position' && v.value.kind === 'keyword' && v.value.value === 'static') continue;
    if ((p === 'isolation' || p === 'clip-path') && v.value.kind === 'keyword' && (v.value.value === 'auto' || v.value.value === 'none')) continue;
    if (p === 'backface-visibility' && !backfaceHidden(el)) continue;
    if (p === 'contain' && !containsDescendants(el)) continue;
    return authored(v.declaration.valueSpan);
  }
  return el.element.node.origin;
}

/** The refusals above over a case's resolved tree, on the native targets. */
export function checkStackingClips(el: ResolvedElement, propagated: ResolvedElement | null, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const byId = new Map<string, ResolvedElement>();
  const walk = (e: ResolvedElement): void => {
    byId.set(e.element.address, e);
    for (const c of e.children) if (c.kind === 'element') walk(c);
  };
  walk(el);
  const { tree, stacking } = resolvedStacking(el, propagated);
  const inlineLevel = (n: StackNode): boolean => ['inline', 'inline-block', 'inline-flex', 'inline-grid'].includes(keyword(byId.get(n.id) ?? el, 'display'));
  for (const { id, container, kind: reason } of unorderedItems(tree, (n, parent) => (!n.text && inlineLevel(n)) || FLEX_OR_GRID.includes(keyword(byId.get(parent.id) ?? el, 'display')))) {
    const at = byId.get(id);
    if (at === undefined) throw new Error(`${id}: an unordered stacking item that is not an element`);
    for (const t of targets) {
      if (t === 'web') continue;
      const key = `${t}|stacking-order|${id}`;
      if (reported.has(key)) continue;
      reported.add(key);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin: itemOrigin(at),
        target: t,
        message: reason === 'deep'
          ? `${id} is a layer item inside ${container}, whose items set order, below an item's child; Chrome sorts a layer by order only as a flex or grid item or an item's child (paint_layer_stacking_node.cc), which ${t}'s paint order does not model`
          : reason === 'barrier'
            ? `${id} clips inside ${container}, whose items set order, below an item's child; Chrome gives it a paint layer that the order sort cannot move past, so the layer items around it keep tree order (paint_layer_stacking_node.cc), which ${t}'s paint order does not model`
            : `${id} is a layer item inside ${container}, whose items set an order that is not a whole 32-bit integer; Chrome paints its layers by the rounded and clamped order, which ${t}'s paint order does not compute`,
        manual: reason === 'fraction'
          ? `Give ${container}'s items whole-number order values.`
          : `Make the item of ${container} that holds ${id} a stacking context or positioned, or give ${container}'s items order: 0.`,
        basis: 'computed-value',
      }));
    }
  }
  for (const { id, clip, kind } of stacking.clipped) {
    const at = byId.get(id);
    if (at === undefined) throw new Error(`${id}: a clipped stacking item that is not an element`);
    for (const t of targets) {
      if (t === 'web') continue;
      const key = `${t}|stacking-${kind}|${id}`;
      if (reported.has(key)) continue;
      reported.add(key);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin: itemOrigin(at),
        target: t,
        message: kind === 'order'
          ? `${id} paints in a stacking context outside ${clip}, whose overflow clip applies to it, and Chrome paints it after content ${t} would paint above it under that clip; ${t} would need a clip-chain view around it, which PNT1's hosting does not have yet`
          : `${id} is not clipped by ${clip} in Chrome (its containing block is outside it), but ${t} hosts it under a stacking context inside ${clip}'s clip view, which would clip it; PNT1's hosting cannot take it out of that clip yet`,
        manual: kind === 'order'
          ? `Make ${clip} a stacking context (position: relative with a z-index), so the box stacks inside its clip, or move the box out of the clipping element.`
          : `Make the stacking context between ${clip} and ${id} its containing block (position: relative), or move ${id} out of ${clip}.`,
        basis: 'computed-value',
      }));
    }
  }
}

export const STACKING_VALUES: PaintValues = { name: 'stacking', compute: () => {}, check: null };
