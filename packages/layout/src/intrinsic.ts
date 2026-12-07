// Intrinsic inline sizes (css-sizing-3 §5) and flex container intrinsic inline sizes (css-flexbox-1 §9.9.1, §9.9.2).
import type { Auto, ControlBox, LayoutBox, LayoutNode, NoneValue } from './input.ts';
import type { LU } from './units.ts';
import { add, ceilFloatToWholePx, fromCssPx, max, min, sum, toPx, ZERO, mulInt } from './units.ts';
import { borderBoxFromSpecified, hasPercent, lengthMaxWidth, lengthMinWidth, lengthWidth, resolveBorder, resolveLength, resolveMinLength, sumEdges } from './box.ts';
import type { Ctx, IntrinsicMemo } from './block.ts';
import { notedSince, noteAgain, memoAnswers } from './block.ts';
import { compressesPercentWidth, plainBox, textAreaInlineSize, textFieldInlineSize } from './controls.ts';
import { gridIntrinsicContentInlineSize } from './grid.ts';
import { inlineIntrinsicSize, leafFontOf } from './inline.ts';
import { isOutOfFlow } from './position.ts';
import { hasAspectRatio, ratioInlineContribution } from './ratio.ts';
import { replacedContribution } from './replaced.ts';
import { unsupported } from './unsupported.ts';

export type IntrinsicKind = 'min' | 'max';

const AUTO: Auto = { kind: 'auto' };
const NONE: NoneValue = { kind: 'none' };

// css-sizing-3 §5.1: the min-content or max-content inline size of a box's content box. Absolutely positioned children take no
// part (CSS2 §9.3.1). A range's is its default track length, whatever its children (length_utils.cc:1918-1928
// CalculateMinMaxSizesIgnoringChildren). css-contain-2 §3.1: under size or inline-size containment it is contain-intrinsic-width, none
// being 0.
export function intrinsicContentInlineSize(ctx: Ctx, node: LayoutBox | ControlBox, kind: IntrinsicKind): LU {
  const memos = ctx.shared !== null && ctx.shared.free.has(node) ? ctx.shared.intrinsics : ctx.intrinsics;
  const kept = memos.get(node);
  if (kept !== undefined) {
    for (const m of kept) {
      if (m.kind === kind && memoAnswers(ctx, m.sure)) {
        noteAgain(ctx, m.why);
        return m.size;
      }
    }
  }
  const before = ctx.widthDependence.length;
  const size = intrinsicContentInlineSizeOnce(ctx, node, kind);
  const memo: IntrinsicMemo = { kind, size, why: notedSince(ctx, before), sure: before === 0 };
  if (kept === undefined) memos.set(node, [memo]);
  else kept.push(memo);
  return size;
}

function intrinsicContentInlineSizeOnce(ctx: Ctx, node: LayoutBox | ControlBox, kind: IntrinsicKind): LU {
  if (node.kind === 'control' && node.control.kind === 'range') return fromCssPx(node.control.defaultInlineSize);
  // FORM-b: a text field's is size x its average character width, whatever its value (controls.ts textFieldInlineSize).
  if (node.kind === 'control' && node.control.kind === 'text-field') {
    if (node.control.avgChar === 'unmeasured') unsupported('text-field-avg-char', node.id, 'css-sizing-3 §5.1', `the ${kind}-content size of the text field ${node.id} reads its average character width, which is proven only for Ahem`);
    return textFieldInlineSize(ctx.measurer, node.control);
  }
  if (node.kind === 'control' && node.control.kind === 'select-menulist') return menuListNaturalInlineSize(ctx, node);
  // FORM-b: a textarea's is cols x the advance of 0, whatever its text (controls.ts textAreaInlineSize).
  if (node.kind === 'control' && node.control.kind === 'text-area') {
    if (node.control.avgChar === 'unmeasured') unsupported('text-field-avg-char', node.id, 'css-sizing-3 §5.1', `the ${kind}-content size of the textarea ${node.id} reads its average character width, which is proven only for Ahem`);
    return textAreaInlineSize(ctx.measurer, node.control);
  }
  const box = plainBox(node);
  // css-contain-2 §3.2 and css-sizing-4 §5.2: a size-contained box sizes as if it had no content, or content of its
  // contain-intrinsic-width. An empty grid keeps its explicit tracks and gaps (Chrome 145: an inline-grid of 30px 40px columns with a
  // 5px column-gap is 75px wide).
  const w = box.style.containIntrinsicWidth;
  if (box.style.containSize !== 'none' && !ctx.faults.containedContentSized) return w.kind === 'px' ? fromCssPx(w.value) : box.style.display === 'grid' ? gridIntrinsicContentInlineSize(ctx, { ...box, children: [] }, kind) : ZERO;
  const kids = box.children;
  if (box.style.multicol !== null) unsupported('multicol', box.id, 'css-multicol-1 §3.4', `the ${kind}-content size of the multi-column container ${box.id} is not yet proven against Chrome`);
  if (box.style.display === 'flex') return flexIntrinsicContent(ctx, box, kind);
  if (box.style.display === 'grid') return gridIntrinsicContentInlineSize(ctx, box, kind);
  if (box.strut !== null) return inlineIntrinsicSize(ctx, box, kind);
  if (kids.some((k) => k.kind !== 'box' && k.kind !== 'control' && k.kind !== 'replaced')) throw new Error(`${box.id}: inline content without a strut (validateLayoutInput rejects it)`);
  // CSS2 §9.5 (Blink BlockNode::ComputeMinMaxSizes): floats sit beside each other on one "line", so in the max-content size the left
  // floats' contributions add up, as do the right floats', and the two sides add up; each float alone bounds the min-content size.
  // The compiler keeps every float of a formatting context after its in-flow boxes, with no clear (computed-checks.ts checkFloats).
  let widest = ZERO;
  let left = ZERO;
  let right = ZERO;
  for (const k of kids) {
    if ((k.kind !== 'box' && k.kind !== 'control' && k.kind !== 'replaced') || isOutOfFlow(ctx, k)) continue;
    const c = inlineContribution(ctx, k, kind);
    if (kind === 'max' && k.style.float === 'left') left = add(left, c);
    else if (kind === 'max' && k.style.float === 'right') right = add(right, c);
    else widest = max(widest, c);
  }
  return max(widest, add(left, right));
  return widest;
}

/**
 * FORM-b S4: a menulist's min- and max-content inline size, whatever the shown option: its widest option label measured in the
 * inner element's text style, rounded up to a whole px, plus the inner element's inline margins (Chrome 145, controls-select-
 * natural-width). The planted menuListShownLabelOnly measures only the shown label.
 */
function menuListNaturalInlineSize(ctx: Ctx, node: ControlBox): LU {
  const c = node.control;
  if (c.kind !== 'select-menulist') throw new Error(`${node.id} is not a select`);
  let insets = ZERO;
  let shown = '';
  let inners = 0;
  for (const k of node.children) {
    if (k.kind !== 'control' || k.control.kind !== 'select-inner') continue;
    inners = inners + 1;
    if (k.style.marginLeft.kind === 'px') insets = add(insets, fromCssPx(k.style.marginLeft.value));
    if (k.style.marginRight.kind === 'px') insets = add(insets, fromCssPx(k.style.marginRight.value));
    for (const t of k.children) {
      if (t.kind === 'text') shown = shown + t.text;
    }
  }
  if (inners !== 1) throw new Error(`${node.id}: a select-menulist control without exactly one select-inner control (validateLayoutInput rejects it)`);
  let widest = 0;
  for (const o of c.options) {
    if (ctx.faults.menuListShownLabelOnly && o.text !== shown) continue;
    const m = ctx.measurer.measure(o.text, leafFontOf(o));
    if (!m.ok) {
      if (m.code === 'text-script') unsupported('text-script', o.id, 'notes/T056-txt1a-spec.md R4', m.reason);
      unsupported('text-glyph', o.id, 'css-fonts-4 §5', m.reason);
    }
    const w = toPx(m.measure.width);
    if (w > widest) widest = w;
  }
  return add(ceilFloatToWholePx(widest), insets);
}

// css-sizing-3 §5.2: a box's outer inline-size contribution. §5.2.1 cyclic percentages: percentage width behaves as auto, percentage
// min-width as auto and max-width as none, percentage padding and margins and auto margins contribute zero (fixture intrinsic-percent).
export function inlineContribution(ctx: Ctx, node: LayoutNode, kind: IntrinsicKind): LU {
  const s = node.style;
  const margin = (v: typeof s.marginLeft): LU => (v.kind === 'px' ? fromCssPx(v.value) : v.kind === 'calc' ? resolveLength(v, ZERO, ctx.faults) : ZERO);
  // A replaced box contributes its replaced size, which already holds min-width and max-width (replaced.ts).
  if (node.kind === 'replaced') return add(replacedContribution(ctx, node, kind), add(margin(s.marginLeft), margin(s.marginRight)));
  const box = plainBox(node);
  const bor = resolveBorder(s, ctx.devicePixelRatio);
  // A calculation evaluates against a basis of 0 (Blink MinimumValueForLength with no percentage resolution size): calc(10px + 5%) is 10px.
  const pad = (v: typeof s.paddingLeft): LU => (v.kind === 'px' ? fromCssPx(v.value) : v.kind === 'calc' ? resolveLength(v, ZERO, ctx.faults) : ZERO);
  const bp = sumEdges(bor.left, bor.right, pad(s.paddingLeft), pad(s.paddingRight));
  // css-sizing-3 §5.2: min-content and max-content contribute that size of the content box, fit-content the size being asked for
  // (Blink ComputeMinMaxInlineSizes resolves a keyword width, min-width or max-width through the box's own min and max content).
  // stretch has no size without an available space: a width or min-width of stretch contributes as auto, a max-width as none.
  const keyword = (k: string): LU | null => {
    if (k !== 'min-content' && k !== 'max-content' && k !== 'fit-content') return null;
    if (hasAspectRatio(s, ctx.faults)) return unsupported('intrinsic-size-keyword', box.id, 'css-sizing-4 §5.1', `${k} with an aspect-ratio`);
    return add(intrinsicContentInlineSize(ctx, node.kind === 'control' ? node : box, k === 'min-content' ? 'min' : k === 'max-content' ? 'max' : kind), bp);
  };
  const width = keyword(s.width.kind);
  const maxWidth = keyword(s.maxWidth.kind);
  const minWidth = keyword(s.minWidth.kind);
  // Blink ResolveInlineLengthInternal with an indefinite percentage basis: a width or max-width with a percentage is auto or none,
  // a min-width with one resolves against 0, so min-width: calc(60px - 10%) contributes 60px (probed in Chrome 145).
  let size: LU;
  if (width !== null) {
    size = width;
  } else {
    const w = s.width.kind === 'stretch' ? AUTO : lengthWidth(box.id, s.width);
    if (w.kind !== 'auto' && !hasPercent(w)) size = borderBoxFromSpecified(resolveLength(w, ZERO, ctx.faults), bp, s.boxSizing);
    else if (w.kind !== 'auto' && kind === 'min' && node.kind === 'control' && compressesPercentWidth(node)) size = borderBoxFromSpecified(resolveLength(w, ZERO, ctx.faults), bp, s.boxSizing);
    else if (hasAspectRatio(s, ctx.faults)) size = ratioInlineContribution(ctx, box, kind);
    else size = add(intrinsicContentInlineSize(ctx, node, kind), bp);
  }
  if (maxWidth !== null) {
    size = min(size, maxWidth);
  } else {
    const hi = s.maxWidth.kind === 'stretch' ? NONE : lengthMaxWidth(box.id, s.maxWidth);
    if (hi.kind !== 'none' && !hasPercent(hi)) size = min(size, borderBoxFromSpecified(resolveLength(hi, ZERO, ctx.faults), bp, s.boxSizing));
  }
  if (minWidth !== null) {
    size = max(size, minWidth);
  } else {
    const lo = s.minWidth.kind === 'stretch' ? AUTO : lengthMinWidth(box.id, s.minWidth);
    if (lo.kind !== 'auto') size = max(size, borderBoxFromSpecified(resolveMinLength(lo, null, ctx.faults), bp, s.boxSizing));
  }
  size = max(size, bp);
  return add(size, add(margin(s.marginLeft), margin(s.marginRight)));
}

// css-flexbox-1 §9.9.1 (row): max-content sums item contributions plus gaps; min-content sums them for a single line and takes the
// largest for a multi-line container. §9.9.2 (column, single-line): the largest contribution.
function flexIntrinsicContent(ctx: Ctx, box: LayoutBox, kind: IntrinsicKind): LU {
  const s = box.style;
  const items = box.children.filter((k): k is LayoutNode => (k.kind === 'box' || k.kind === 'control' || k.kind === 'replaced') && !isOutOfFlow(ctx, k));
  const contributions = items.map((k) => inlineContribution(ctx, k, kind));
  const isRow = s.flexDirection === 'row' || s.flexDirection === 'row-reverse';
  if (!isRow && s.flexWrap !== 'nowrap') unsupported('flex-intrinsic-wrap-column', box.id, 'css-flexbox-1 §9.9.2', 'intrinsic inline size of a multi-line column flex container');
  if (!isRow || (kind === 'min' && s.flexWrap !== 'nowrap')) {
    let widest = ZERO;
    for (const c of contributions) widest = max(widest, c);
    return widest;
  }
  const gap = s.columnGap;
  if (gap.kind !== 'normal' && hasPercent(gap)) unsupported('percent-gap', box.id, 'css-align-3 §8.1', 'percentage gap (not yet supported)');
  const gapLu = gap.kind === 'normal' ? ZERO : resolveLength(gap, ZERO, ctx.faults);
  const gaps = items.length > 1 ? mulInt(gapLu, items.length - 1) : ZERO;
  return add(sum(contributions), gaps);
}
