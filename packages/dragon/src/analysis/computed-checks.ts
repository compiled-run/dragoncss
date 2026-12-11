// Refusals on computed values and laid-out text that no profile row can express: they depend on a value the author did not write
// (the css-overflow-3 §3.1 pair rule, Chrome's user-agent defaults), on where a declaration applies (html and body), or on the
// text and its direction (UAX #9).
import { authored, diagnostic } from '../diagnostics/catalogue.ts';
import { fontLoweringGap, textFieldAvgChar, viewportFontSize } from '../lower/ios-layout.ts';
import { RADIUS_LONGHANDS } from '../css/properties/radius.ts';
import type { Longhand } from '../css/properties.ts';
import { INHERITED, LONGHANDS } from '../css/properties.ts';
import { featureOf, isMathValue } from '../css/values.ts';
import { isPercentMath, mathContextFor, parseMath } from '../css/math.ts';
import type { CssValue, FamilyKeyContext } from '../css/values.ts';
import type { SupportProfile } from '../profiles/types.ts';
import { provenContexts } from '../profiles/types.ts';
import type { FxFaults } from '../faults/fx.ts';
import { FX_FAULTS } from '../faults/fx.ts';
import type { GenBFaults } from '../faults/gen-b.ts';
import { GEN_B_FAULTS } from '../faults/gen-b.ts';
import type { Txt2dFaults } from '../faults/txt2-d.ts';
import { TXT2_D_FAULTS } from '../faults/txt2-d.ts';
import { checkWordBreak } from './break-all.ts';
import { checkWebkitScrollbar } from './webkit-scrollbar.ts';
import type { Txt2lbFaults } from '../faults/txt2-lb.ts';
import { TXT2_LB_FAULTS } from '../faults/txt2-lb.ts';
import { checkLineBreak } from './line-break.ts';
import type { Txt2IFaults } from '../faults/txt2-i.ts';
import { TXT2_I_FAULTS } from '../faults/txt2-i.ts';
import type { Txt2talFaults } from '../faults/txt2-tal.ts';
import { TXT2_TAL_FAULTS } from '../faults/txt2-tal.ts';
import { checkTextAlignLast } from './text-align-last.ts';
import { checkTextBox } from './text-box.ts';
import type { TextBoxFaults } from '../faults/text-box.ts';
import { TEXT_BOX_FAULTS } from '../faults/text-box.ts';
import type { TxtFvFaults } from '../faults/txt-fv.ts';
import { TXT_FV_FAULTS } from '../faults/txt-fv.ts';
import { checkFontVariant } from './font-variant.ts';
import { checkSmallCaps } from './small-caps.ts';
import type { TxtFtFaults } from '../faults/txt-ft.ts';
import { TXT_FT_FAULTS } from '../faults/txt-ft.ts';
import { checkFontTuning } from './font-tuning.ts';
import type { TxtFstretchFaults } from '../faults/txt-fstretch.ts';
import { TXT_FSTRETCH_FAULTS } from '../faults/txt-fstretch.ts';
import { stretchPercent } from '../css/properties/font-stretch.ts';
import type { TxtFfFaults } from '../faults/txt-ff.ts';
import { TXT_FF_FAULTS } from '../faults/txt-ff.ts';
import type { TxtFsFaults } from '../faults/txt-fs.ts';
import { TXT_FS_FAULTS } from '../faults/txt-fs.ts';
import type { TxtFillFaults } from '../faults/txt-fill.ts';
import { TXT_FILL_FAULTS } from '../faults/txt-fill.ts';
import type { TxtFxFaults } from '../faults/txt-fx.ts';
import { TXT_FX_FAULTS } from '../faults/txt-fx.ts';
import type { TxtWFaults } from '../faults/txt-w.ts';
import { TXT_W_FAULTS } from '../faults/txt-w.ts';
import type { TransformExtraFaults } from '../faults/transform-extra.ts';
import { TRANSFORM_EXTRA_FAULTS } from '../faults/transform-extra.ts';
import { checkTransformExtra } from './transform-extra.ts';
import { checkZoom, effectiveZoom, parentZoomOf } from './zoom.ts';
import { checkFontUnits } from './font-units.ts';
import { checkIntrinsicSize } from './contain-intrinsic.ts';
import type { ContainIntrinsicFaults } from '../faults/contain-intrinsic.ts';
import { CONTAIN_INTRINSIC_FAULTS } from '../faults/contain-intrinsic.ts';
import type { ScrollContainmentFaults } from '../faults/scroll-containment.ts';
import { SCROLL_CONTAINMENT_FAULTS } from '../faults/scroll-containment.ts';
import { checkImageRendering, checkPixelatedTransformed } from './image-rendering.ts';
import { checkScrollContainment, checkScrollSnap } from './scroll-containment.ts';
import { checkColorScheme } from './color-scheme.ts';
import { containsDescendants, paintContained } from './containment.ts';
import { checkContainment } from './containment-checks.ts';
import type { MulticolFaults } from '../faults/multicol.ts';
import { MULTICOL_FAULTS } from '../faults/multicol.ts';
import { checkMulticol } from './multicol.ts';
import type { MotionFaults } from '../faults/motion.ts';
import { MOTION_FAULTS } from '../faults/motion.ts';
import { checkMotion } from './motion.ts';
import type { FieldSizingFaults } from '../faults/field-sizing.ts';
import { FIELD_SIZING_FAULTS } from '../faults/field-sizing.ts';
import type { FieldFontWidthFaults } from '../faults/field-font-width.ts';
import { FIELD_FONT_WIDTH_FAULTS } from '../faults/field-font-width.ts';
import type { SeldR2Faults } from '../faults/seld-r2.ts';
import { checkFieldSizing } from './field-sizing.ts';
import type { MaskFaults } from '../faults/mask.ts';
import { MASK_FAULTS } from '../faults/mask.ts';
import { isAcceptedMask, isDrawnMask, MASK_LONGHANDS } from '../css/properties/mask.ts';
import { elementMaskGradient, maskBackdropRefusals, maskDecorationRefusals, maskRefusal, masksInside } from './mask.ts';
import { compositesSubtree, transformsSubtree } from './paint-values/gradient.ts';
import type { BorderImageFaults } from '../faults/border-image.ts';
import { BORDER_IMAGE_FAULTS } from '../faults/border-image.ts';
import { checkBorderImage } from './border-image.ts';
import type { Diagnostic, Origin } from '../types.ts';
import { isolates } from '../css/properties/isolation.ts';
import { browserOnlyEntry } from '../profiles/browser-only-native.ts';
import type { BoxDecorationFaults } from '../faults/box-decoration.ts';
import { BOX_DECORATION_FAULTS } from '../faults/box-decoration.ts';
import { checkBoxDecoration } from './box-decoration.ts';
import type { BackgroundBlendFaults } from '../faults/background-blend.ts';
import { BACKGROUND_BLEND_FAULTS } from '../faults/background-blend.ts';
import { checkBackgroundBlend } from './background-blend.ts';
import type { UaDataset } from '../ua/datasets.ts';
import { uaRows } from '../ua/datasets.ts';
import { checkInlineLevel } from './blockify.ts';
import { isTopLayer, topLayerAncestorsOf } from './top-layer.ts';
import { uaTagOf } from './elements.ts';
import { isDisabled } from './match.ts';
import { clipHidesWhole } from '../css/properties/clip-hidden.ts';
import { buttonAppearance, inputTypeState, isCheckboxType, isControlTag, isRadioType, isRangeType, isTextFieldType, selectAppearance, textAreaAppearance, textFieldAppearance } from './elements/controls.ts';
import { isReplacedTag } from './elements/replaced.ts';
import { isSvgShapeTag, shapeOf, svgGeometryOf, type SvgGeometryProperty, svgPaintRefusal, svgPercentageRefusal, svgShapePainted, svgZeroLengthSubpath } from './elements/svg.ts';
import { colorMatrixFilters } from '../css/properties/filter.ts';
import { dashArrayOf } from '../css/properties/svg-dash.ts';
import { analyzeDecorations } from './text-decoration.ts';
import { checkTextShadows } from './text-shadow.ts';
import { checkTextStrokes } from './text-stroke.ts';
import { isRefusedMath, synthesisAllowedOf, synthesizesBold, textFontOfProps } from './computed.ts';
import { serializeFontStyle, serializeFontWeight } from '../fonts/weight.ts';
import type { ResolvedElement, ResolvedText, ResolvedValue } from './resolve.ts';
import { PAINT_VALUES } from './paint-values/index.ts';
import { blockInInlineChild, customRefusalsOf, environmentOf, generatedPseudoOf, isInitialByProvenance, nestedListContext, rangePartOf, refusedGenerationOf, selectOptionsOf, textFieldPartOf, valueToString } from './resolve.ts';
import { LISTED_OPTIONS_ATTRIBUTE, selectDisplaySize } from '../forms/select.ts';
import { blockInInlineBlocker, isBlockInInline } from './block-in-inline.ts';
import type { Rgba8 } from '../css/color.ts';
import { parseComputedColor, serializeColor } from '../css/color.ts';
import { markerTypeOf } from './markers.ts';
import { glyphFill, usedColors } from '../lower/paint/colors.ts';
import { emptyInlineBox } from './paint-values/empty-inline.ts';
import { checkOutlinePlacement } from './paint-values/outline.ts';
import { checkTransformContexts, elementWillChange } from './paint-values/transform.ts';
import { opacityOf } from '../css/properties/effects.ts';
import { opacityGroupPlans } from './paint-values/effects.ts';
import { checkTextTransform } from './text-transform.ts';
import { checkFx } from './fx.ts';
import { checkLineClamp, isLineClampContainer, lineClampOf } from './line-clamp.ts';
import { parentsOf } from './text-shadow-apart.ts';
import { checkTouchAction, nativePanner, type NativePanner } from './touch-action.ts';

const keywordOf = (v: ResolvedValue): string => (v.value.kind === 'keyword' ? v.value.value : '');
/** css-text-3 §8.1: whether a computed word-spacing adds space, anything but normal and 0px. */
const wordSpaced = (v: ResolvedValue): boolean => keywordOf(v) !== 'normal' && !(v.value.kind === 'length' && v.value.value === 0);
/** A computed length or percentage of zero, as it serializes. */
const isZeroLength = (v: ResolvedValue['value']): boolean => ['0', '0px', '0%'].includes(valueToString(v));

/** UAX #9: in an rtl paragraph only these keep logical order (strong L letters, space, U+200B not at the end). */
const RTL_SAFE = /^[A-Za-z \u200b]*$/u;

// css-overflow-3 §3.1: clip beside visible on the other axis keeps both, and clips one axis only, which native views do not draw
// yet (OVFL-c). Every other computed pair is supported, html and body included: the lowering resolves viewport propagation (§3.3).
function checkOverflow(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const axes: Longhand[] = ['overflow-x', 'overflow-y'];
  const values = axes.map((p) => el.props.get(p) as ResolvedValue);
  const keys = values.map(keywordOf);
  const oneAxisClip = (keys[0] === 'clip') !== (keys[1] === 'clip') && (keys[0] === 'visible' || keys[1] === 'visible');
  if (!oneAxisClip) return;
  const i = keys[0] === 'clip' ? 0 : 1;
  const v = values[i] as ResolvedValue;
  const source = v.declaration !== null ? v : values.find((x) => x.declaration !== null);
  if (source === undefined || source.declaration === null) return;
  const span = source.declaration.valueSpan;
  const property = axes[i] as Longhand;
  const message = `${property}: clip beside ${axes[1 - i] as Longhand}: visible on ${el.element.address} clips one axis only, which needs OVFL-c (css-overflow-3 §3.1)`;
  for (const t of targets) {
    const id = `${t}|${span.source.uri}|${span.start}|${el.element.address}`;
    if (reported.has(id)) continue;
    reported.add(id);
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(span), target: t, message, manual: 'Use overflow: clip on both axes, or hidden.', basis: 'computed-value' }));
  }
}

/**
 * CALC-2: a font size the native targets cannot lower (lower/ios-layout.ts fontLoweringGap): one Chrome takes of a parent font-size
 * that follows the viewport, or a line-height on text whose em or % was taken of one. The line-height is checked only where the
 * element lays out text (a text child, or an inline box), as lowerFont reads it only there. staleLineHeight: the element inherits
 * an em or % line-height through an element (itself included) with its own font size, so the size it was taken of is not this one.
 * Under such a size, an em the native paint programs read (radius, shadow, outline, transform) or the text and border lowering
 * reads (spacing, border widths) stays relative too, and is refused here.
 */
function checkViewportFont(el: ResolvedElement, stale: ReadonlySet<Longhand>, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  if (targets.length === 0) return;
  const get = (p: Longhand): CssValue => (el.props.get(p) as ResolvedValue).value;
  const push = (key: string, message: string, manual: string): void => {
    for (const t of targets) {
      const id = `${t}|viewport-font|${key}|${el.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: el.element.node.origin, target: t, message, manual, basis: 'computed-value' }));
    }
  };
  // A refused calculation is reported where it is declared.
  if (isRefusedMath(get('font-size')) || isRefusedMath(get('line-height'))) return;
  const gap = fontLoweringGap(get('font-size'), get('line-height'), stale.has('line-height'));
  const display = keywordOf(el.props.get('display') as ResolvedValue);
  const laysOutText = el.children.some((c) => c.kind === 'text') || display === 'inline';
  if (gap !== null && (gap.property === 'font-size' || laysOutText)) {
    push('font', `${gap.property}: ${valueToString(get(gap.property))} on <${el.element.tag}> ${el.element.address} is not resolved on the device: ${gap.reason}`, `Set a px or vw ${gap.property} on <${el.element.tag}> ${el.element.address}.`);
  }
  // Any other inherited em length an ancestor took of a size that follows the viewport, where this element reads it.
  const inherits = [...stale].filter((p) => p !== 'line-height' && (laysOutText || display === 'table' || display === 'inline-table')).sort();
  if (inherits.length > 0) {
    push('inherited-em', `${inherits.join(', ')} on <${el.element.tag}> ${el.element.address} ${inherits.length === 1 ? 'inherits an em' : 'inherit ems'} an ancestor took of a font-size that follows the viewport, which the native targets do not resolve yet`, `Use px or vw for ${inherits.join(', ')} where ${inherits.length === 1 ? 'it is' : 'they are'} declared, or set it on <${el.element.tag}> ${el.element.address}.`);
  }
  if (gap?.property === 'font-size' || viewportFontSize(get('font-size')) === null) return;
  const relative = EM_UNDER_VIEWPORT_FONT.filter((p) => EM_IN_VALUE.test(valueToString(get(p))));
  if (relative.length > 0) {
    push('em', `${relative.join(', ')} on <${el.element.tag}> ${el.element.address} ${relative.length === 1 ? 'reads' : 'read'} em of a font-size that follows the viewport, which the native ${relative.length === 1 ? 'target does' : 'targets do'} not resolve there yet`, `Use px or vw for ${relative.join(', ')} on <${el.element.tag}> ${el.element.address}.`);
  }
}

/** CALC-2: the lengths whose em the native lowering needs as px (paint programs, text spacing, border widths). */
const EM_UNDER_VIEWPORT_FONT: readonly Longhand[] = [
  ...RADIUS_LONGHANDS,
  'box-shadow', 'outline-width', 'outline-offset', 'transform', 'transform-origin', 'letter-spacing', 'word-spacing',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', '-webkit-border-horizontal-spacing', '-webkit-border-vertical-spacing',
];
const EM_IN_VALUE = /\dem(?![\w-])/i;

/**
 * CALC-2: the inherited lengths an element reads relative to a font size other than the one Chrome took them of: an em, % or
 * calculated line-height, or another inherited length still holding em (one an ancestor declared under a size that follows the
 * viewport, since under a px size computeLengths makes it px), inherited through an element (this one included) with its own size.
 */
function staleInherited(el: ResolvedElement, parent: ReadonlySet<Longhand>): ReadonlySet<Longhand> {
  const ownSize = (el.props.get('font-size') as ResolvedValue).origin !== 'inherited';
  const out = new Set<Longhand>();
  for (const [p, v] of el.props) {
    if (v.origin !== 'inherited' || !INHERITED.has(p) || !(ownSize || parent.has(p))) continue;
    if (p === 'line-height' ? relativeLineHeight(v.value) : EM_IN_VALUE.test(valueToString(v.value))) out.add(p);
  }
  return out;
}

/** An em, % or calculated line-height, which an element computes against its own font size only when that is px (CALC-2). */
const relativeLineHeight = (v: CssValue): boolean => !((v.kind === 'keyword' && v.value === 'normal') || v.kind === 'number' || (v.kind === 'length' && v.unit === 'px'));

const isScrollKeyword = (k: string): boolean => k === 'hidden' || k === 'auto' || k === 'scroll';

/**
 * OVFL-B: Chrome 145 paints a user-scrollable box's solid background in its scrolling contents (LayoutBox::
 * ComputeBackgroundPaintLocation), over the scrollable overflow rect plus borders at the contents paint offset
 * (BoxFragmentPainter::PaintBoxDecorationBackground), which places it by the scroll origin's whole device px. A scroll container
 * whose overflow may extend past its start (any rtl one, and a reversed flex container: row-reverse, column-reverse or
 * wrap-reverse) has a scroll origin, and where that is a fraction of a device px its background stops up to one device px short
 * of the padding box's end edge (measured: overflow-flex-reverse a2 at DPR 2.625, x 180). The native scroll views paint the
 * background over the whole padding box, so a painted background there is refused on ios and android until it is drawn so.
 */
function checkStartOverflowBackground(el: ResolvedElement, propagated: ResolvedElement | null, nativeTargets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  if (nativeTargets.length === 0 || el === propagated) return;
  const kw = (p: Longhand): string => keywordOf(el.props.get(p) as ResolvedValue);
  const reversed = kw('display') === 'flex' && (kw('flex-direction').endsWith('-reverse') || kw('flex-wrap') === 'wrap-reverse');
  const rtl = kw('direction') === 'rtl';
  const scrolls = (['overflow-x', 'overflow-y'] as const).some((p) => kw(p) === 'auto' || kw(p) === 'scroll');
  const bg = el.props.get('background-color') as ResolvedValue;
  const painted = bg.value.kind === 'color' ? bg.value.value.alpha > 0 : !(bg.value.kind === 'keyword' && bg.value.value === 'transparent');
  if (!(reversed || rtl) || !scrolls || !painted) return;
  const origin = bg.declaration === null ? el.element.node.origin : authored(bg.declaration.valueSpan);
  const shape = reversed ? `a reversed flex scroll container (${kw('flex-direction')}, ${kw('flex-wrap')}${rtl ? ', rtl' : ''})` : 'an rtl scroll container';
  const message = `background-color on ${el.element.address}, ${shape} whose overflow may extend past its start: Chrome paints it in the scrolling contents, offset by the scroll origin's whole device px, which the native scroll view does not draw yet (OVFL-B)`;
  for (const t of nativeTargets) {
    const id = `${t}|ovfl-b-bg|${JSON.stringify(origin)}|${el.element.address}`;
    if (reported.has(id)) continue;
    reported.add(id);
    diagnostics.push(diagnostic('DRAGON_UNPROVEN_CONTEXT', { origin, target: t, message, manual: 'Move the background to a wrapper outside the scroll container, or use overflow: hidden.' }));
  }
}

/**
 * css-overscroll-1: Chrome 145 stops scroll chaining on an axis at a scroll container whose overscroll-behavior there is contain or
 * none, even when its content fits or the axis is hidden (a wheel probe moves the outer scroller 0 px, against 720 with auto). A
 * native scroll view hands such a drag on to a native scroll view around it (it takes no drag without a range, and has none on a
 * hidden axis), and Dragon cannot show the range at compile time. So contain or none on an axis is refused on ios and android
 * where a native scroll view around the box scrolls that axis; with none around, nothing chains and native matches Chrome.
 * around: the native scroll views around el, outermost first, not el's own (analysis/touch-action.ts nativePanner).
 */
function checkOverscrollChaining(el: ResolvedElement, around: readonly NativePanner[], nativeTargets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  if (nativeTargets.length === 0 || around.length === 0) return;
  const kw = (p: Longhand): string => keywordOf(el.props.get(p) as ResolvedValue);
  // Only a scroll container's overscroll-behavior applies: a box with overflow visible or clip on both axes, display: contents and
  // a non-replaced inline are none.
  if (!['overflow-x', 'overflow-y'].some((p) => ['hidden', 'auto', 'scroll'].includes(kw(p as Longhand)))) return;
  const d = kw('display');
  if (d === 'contents' || d === 'none' || (d === 'inline' && el.element.tag !== 'img' && el.element.tag !== 'svg')) return;
  const p = (['overscroll-behavior-x', 'overscroll-behavior-y'] as const).find((q) => kw(q) !== 'auto' && around.some((a) => (q === 'overscroll-behavior-x' ? a.x : a.y)));
  if (p === undefined) return;
  const panner = [...around].reverse().find((a) => (p === 'overscroll-behavior-x' ? a.x : a.y)) as NativePanner;
  const v = el.props.get(p) as ResolvedValue;
  const origin = v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan);
  const message = `${p}: ${kw(p)} on ${el.element.address}, inside the scroll container ${panner.address}: Chrome stops a drag on ${el.element.address} from scrolling ${panner.address} even when its content fits or the axis is hidden, and a native scroll view hands such a drag on, so Dragon compiles contain and none only where no native scroll view around the box scrolls that axis`;
  for (const t of nativeTargets) {
    const id = `${t}|overscroll-chaining|${el.element.address}`;
    if (reported.has(id)) continue;
    reported.add(id);
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message, manual: `Remove ${p} from ${el.element.address}, or set it to auto.`, basis: 'computed-value' }));
  }
}

const hasPercentage = (v: ResolvedValue): boolean => v.value.kind === 'percentage' || (v.value.kind === 'other' && v.value.text.includes('%'));

/** css-overflow-3 §3.3: the element whose overflow the viewport takes (html when not visible, else body), which uses visible. */
export function propagatedFrom(root: ResolvedElement): ResolvedElement | null {
  const visible = (el: ResolvedElement): boolean => keywordOf(el.props.get('overflow-x') as ResolvedValue) === 'visible' && keywordOf(el.props.get('overflow-y') as ResolvedValue) === 'visible';
  if (!visible(root)) return root;
  const body = root.children.find((c): c is ResolvedElement => c.kind === 'element' && c.element.tag === 'body');
  return body !== undefined && !visible(body) ? body : null;
}

// OVFL-p: the engine's scrollable overflow (packages/layout/src/overflow.ts) does not decide a relative offset with a percentage
// top or bottom inside a scroll container or on the root, so it is refused here, on every target as the other overflow refusals are.
function checkPercentRelative(el: ResolvedElement, where: string | null, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  if (where === null || keywordOf(el.props.get('position') as ResolvedValue) !== 'relative') return;
  for (const p of ['top', 'bottom'] as const) {
    const v = el.props.get(p) as ResolvedValue;
    if (!hasPercentage(v)) continue;
    const origin = v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan);
    const message = `position: relative with a percentage ${p} on ${el.element.address} ${where}: the scrollable overflow does not decide its basis yet (OVFL-p)`;
    for (const t of targets) {
      const id = `${t}|ovfl-p|${JSON.stringify(origin)}|${el.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNPROVEN_CONTEXT', { origin, target: t, message, manual: `Use a length for ${p} here, or move the offset outside the scroll container.` }));
    }
  }
}

const displayKeyword = (el: ResolvedElement): string => keywordOf(el.props.get('display') as ResolvedValue);
/** CSS2 §9.2.2: an inline box; display: inline on a replaced element makes an atomic inline instead (css-display-3 §2.4). */
const isInlineBox = (el: ResolvedElement): boolean => displayKeyword(el) === 'inline' && !isReplacedTag(el.element.tag);
/** css-display-3 §2.5: a display: contents element generates no box; its children take its place in its parent's. */
const isContents = (el: ResolvedElement): boolean => displayKeyword(el) === 'contents';
/** The children that take part in el's box: el's children, with each display: contents child replaced by its own (recursively). */
const boxKids = (el: ResolvedElement): (ResolvedElement | ResolvedText)[] => el.children.flatMap((c) => (c.kind === 'element' && isContents(c) ? boxKids(c) : [c]));
/** CSS2 §9.2.4: an atomic inline, an inline-block, inline-flex or inline-grid box (INL2a, G-INL) or an inline-level replaced element (RF-INL). */
const isAtomic = (el: ResolvedElement): boolean => {
  const d = displayKeyword(el);
  if (isReplacedTag(el.element.tag)) return d === 'inline' || d === 'inline-block';
  return d === 'inline-block' || d === 'inline-flex' || d === 'inline-grid';
};

/**
 * One item of an inline formatting context in tree order: a text, the open or close of an inline box, a <br> (CSS2 §9.2.2), or an
 * atomic inline (§9.2.4).
 */
type IfcItem = { readonly kind: 'text'; readonly text: ResolvedText } | { readonly kind: 'open' | 'close' | 'br' | 'atomic'; readonly el: ResolvedElement };

/**
 * The inline formatting contexts whose block container is el (el is not itself an inline box): its maximal runs of inline-level
 * children, flattened through inline boxes. A block-level child ends a run (CSS2 §9.2.1.1); display: none children generate no box.
 * blockInInline receives each block-level box inside an inline box, which Dragon does not lay out, and each atomic inline there
 * (INL2c), which is also an atomic item of the run.
 */
function inlineContexts(el: ResolvedElement, blockInInline: (child: ResolvedElement, box: ResolvedElement) => void): IfcItem[][] {
  const runs: IfcItem[][] = [[]];
  const flatten = (box: ResolvedElement, out: IfcItem[]): void => {
    for (const c of boxKids(box)) {
      if (c.kind === 'text') out.push({ kind: 'text', text: c });
      else if (displayKeyword(c) === 'none') continue;
      else if (isAtomic(c)) {
        out.push({ kind: 'atomic', el: c });
        blockInInline(c, box);
      } else if (!isInlineBox(c)) blockInInline(c, box);
      else if (c.element.tag === 'br') out.push({ kind: 'br', el: c });
      else {
        out.push({ kind: 'open', el: c });
        flatten(c, out);
        out.push({ kind: 'close', el: c });
      }
    }
  };
  for (const c of boxKids(el)) {
    const run = runs[runs.length - 1] as IfcItem[];
    if (c.kind === 'text') run.push({ kind: 'text', text: c });
    else if (displayKeyword(c) === 'none') continue;
    else if (isAtomic(c)) run.push({ kind: 'atomic', el: c });
    else if (!isInlineBox(c)) runs.push([]);
    else if (c.element.tag === 'br') run.push({ kind: 'br', el: c });
    else {
      run.push({ kind: 'open', el: c });
      flatten(c, run);
      run.push({ kind: 'close', el: c });
    }
  }
  return runs.filter((r) => r.length > 0);
}

/**
 * Whether el itself (not an anonymous box) is the block container of an atomic inline's line: an atomic inline is among its box
 * children and no block-level box is, so the compiler wraps none of its inline content in an anonymous block (CSS2 §9.2.1.1).
 */
export function holdsAtomicLine(el: ResolvedElement): boolean {
  if (isInlineBox(el) || isContents(el)) return false;
  let atomic = false;
  for (const c of boxKids(el)) {
    if (c.kind === 'text' || displayKeyword(c) === 'none') continue;
    if (isAtomic(c)) atomic = true;
    else if (!isInlineBox(c)) return false;
  }
  return atomic;
}

/** The atomic inlines on the lines of a block container holdsAtomicLine accepts, in tree order (through display: contents). */
export function atomicLineChildren(el: ResolvedElement): ResolvedElement[] {
  if (!holdsAtomicLine(el)) return [];
  const out: ResolvedElement[] = [];
  for (const c of boxKids(el)) if (c.kind === 'element' && isAtomic(c)) out.push(c);
  return out;
}

/** Every atomic inline on a line of el's inline formatting contexts, the anonymous blocks the compiler wraps inline content in included, in tree order. */
export function lineAtomics(el: ResolvedElement): ResolvedElement[] {
  if (isInlineBox(el) || isContents(el)) return [];
  const out: ResolvedElement[] = [];
  for (const run of inlineContexts(el, () => {})) for (const it of run) if (it.kind === 'atomic') out.push(it.el);
  return out;
}

/** Whether el is a block container whose inline formatting context lays out a line: an atomic inline, or text other than collapsible white space. */
function holdsInlineContent(el: ResolvedElement): boolean {
  if (isInlineBox(el)) return false;
  return inlineContexts(el, () => {}).some((run) => run.some((it) => it.kind === 'atomic' || (it.kind === 'text' && (!/^[ \t\n\r\f]*$/.test(it.text.text) || keywordOf(it.text.props.get('white-space-collapse') as ResolvedValue) !== 'collapse'))));
}

/**
 * What gives a block container its last baseline, as the engine's block flow takes it (block_layout_algorithm.cc:3622-3647): a line
 * of its own, a block-level flex or grid container (whose last baseline the engine does not model), or nothing. The last in-flow
 * child that decides one wins, and a scroll container child decides with its margin box.
 */
function lastBaselineSource(el: ResolvedElement): 'line' | 'flex' | null {
  const d = displayKeyword(el);
  if (d === 'flex' || d === 'grid' || el.element.tag === 'select' || rangePartOf(el)?.part === null) return 'flex';
  const inked = (n: ResolvedElement | ResolvedText): boolean => (n.kind === 'text' ? !/^[ \t\n\r\f]*$/.test(n.text) : displayKeyword(n) !== 'none' && boxKids(n).some(inked));
  let source: 'line' | 'flex' | null = null;
  for (const c of boxKids(el)) {
    if (c.kind === 'text') {
      if (inked(c)) source = 'line';
      continue;
    }
    if (displayKeyword(c) === 'none' || ['absolute', 'fixed'].includes(keywordOf(c.props.get('position') as ResolvedValue)) || keywordOf(c.props.get('float') as ResolvedValue) !== 'none') continue;
    if (isAtomic(c)) source = 'line';
    else if (isInlineBox(c)) {
      if (inked(c)) source = 'line';
    } else {
      const scroll = (['overflow-x', 'overflow-y'] as const).some((p) => ['hidden', 'auto', 'scroll'].includes(keywordOf(c.props.get(p) as ResolvedValue)));
      const own = scroll ? 'line' : lastBaselineSource(c);
      if (own !== null) source = own;
    }
  }
  return source;
}

// UAX #9 and css-writing-modes-4 §2.4: the text of an rtl inline formatting context may hold only strong-L letters, spaces and
// U+200B, and U+200B may not be in the white space that ends a paragraph (at a <br>, bidi class B, or at the end, L1); anything else
// would be reordered, and it is refused for every target. The text of an inline box belongs to its block container's context.
function checkBidi(el: ResolvedElement, diagnostics: Diagnostic[], reported: Set<string>): void {
  if (isInlineBox(el) || isContents(el) || keywordOf(el.props.get('direction') as ResolvedValue) !== 'rtl') return;
  const report = (t: ResolvedText, message: string): void => {
    const origin = t.node.node.origin;
    const id = `${t.node.address}|${JSON.stringify(origin)}`;
    if (reported.has(id)) return;
    reported.add(id);
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_BIDI', { origin, message }));
  };
  for (const run of inlineContexts(el, () => {})) {
    // The texts of each paragraph: the context split at its <br>s.
    const paragraphs: ResolvedText[][] = [[]];
    for (const it of run) {
      if (it.kind === 'br') paragraphs.push([]);
      else if (it.kind === 'text') (paragraphs[paragraphs.length - 1] as ResolvedText[]).push(it.text);
    }
    for (const texts of paragraphs) {
      // TXT2-c: Chrome splits preserved spaces and line feeds into fragments of their own at the paragraph level (UAX #9 L1).
      for (const t of texts) {
        const mode = keywordOf(t.props.get('white-space-collapse') as ResolvedValue);
        if (mode !== 'collapse') report(t, `${t.node.address} keeps its white space (white-space-collapse: ${mode}) in the rtl block ${el.element.address}, whose preserved spaces and line feeds take the paragraph direction (UAX #9 L1)`);
      }
      for (const t of texts) if (!RTL_SAFE.test(t.text)) report(t, `text ${JSON.stringify(t.text)} of ${t.node.address} holds a character other than A-Z, a-z, space and U+200B in the rtl block ${el.element.address}`);
      // The white space (spaces and U+200B) that ends the paragraph, walked back across its texts.
      let zwsp: ResolvedText | null = null;
      end: for (let i = texts.length - 1; i >= 0; i--) {
        const t = texts[i] as ResolvedText;
        for (let k = t.text.length - 1; k >= 0; k--) {
          const ch = t.text[k] as string;
          if (ch === '\u200b') zwsp = t;
          else if (ch !== ' ') break end;
        }
      }
      if (zwsp !== null) report(zwsp, `U+200B ends the rtl inline content of ${el.element.address} (${zwsp.node.address}) and would take the paragraph direction (UAX #9 L1)`);
    }
    checkRtlAtomics(el, run, diagnostics, reported);
  }
}

// UAX #9 N1-N2 (the engine's checkRtlAtomics): an atomic inline is U+FFFC, a neutral; it keeps logical order between letters of its
// paragraph, or alone in a paragraph without letters. Anywhere else in an rtl context it would be reordered, which is refused.
function checkRtlAtomics(el: ResolvedElement, run: readonly IfcItem[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const paragraphs: IfcItem[][] = [[]];
  for (const it of run) {
    if (it.kind === 'br') paragraphs.push([]);
    else (paragraphs[paragraphs.length - 1] as IfcItem[]).push(it);
  }
  const letter = /[A-Za-z]/u;
  for (const items of paragraphs) {
    const atomics = items.filter((it) => it.kind === 'atomic');
    const letters = items.some((it) => it.kind === 'text' && letter.test(it.text.text));
    if (atomics.length === 0 || (!letters && atomics.length === 1)) continue;
    items.forEach((it, i) => {
      if (it.kind !== 'atomic') return;
      const before = items.slice(0, i).some((x) => x.kind === 'text' && letter.test(x.text.text));
      const after = items.slice(i + 1).some((x) => x.kind === 'text' && letter.test(x.text.text));
      if (before && after) return;
      const origin = it.el.element.node.origin;
      const id = `${it.el.element.address}|rtl-atomic`;
      if (reported.has(id)) return;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_BIDI', { origin, message: `atomic inline ${it.el.element.address} in the rtl block ${el.element.address} has no letter on ${before ? 'its end' : 'its start'} side in its paragraph, so it would take the paragraph direction and be reordered (UAX #9 N1-N2)` }));
    });
  }
}

/**
 * The inherited values that shape the lines a text lays out on: its font and strut, and how its block container aligns, breaks and
 * spaces it. Blink wraps the text of a display: contents element in an anonymous inline box in the element's style, whose strut the
 * line takes (LayoutObjectFactory; probed: line-height: 40px on the contents element makes the line 40px tall).
 */
const LINE_SHAPING: readonly Longhand[] = ['font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'line-height', 'text-align', 'direction', 'white-space-collapse', 'text-wrap-mode', 'word-break', 'overflow-wrap', 'letter-spacing', 'word-spacing', 'text-transform'];

/**
 * css-display-3 §2.5: the native lowering lays the text of a display: contents element out as its layout parent's own, which matches
 * Chrome only while the element's line-shaping values are its layout parent's (the nearest ancestor with a box). Otherwise it is
 * refused on the native targets; the web keeps display: contents, which Chrome lays out itself.
 */
function checkContentsText(el: ResolvedElement, layoutParent: ResolvedElement | null, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  if (!isContents(el) || layoutParent === null) return;
  if (!el.children.some((c) => c.kind === 'text')) return;
  const differs = LINE_SHAPING.find((p) => valueToString((el.props.get(p) as ResolvedValue).value) !== valueToString((layoutParent.props.get(p) as ResolvedValue).value));
  if (differs === undefined) return;
  for (const t of targets.filter((x) => x === 'ios' || x === 'android')) {
    const id = `${t}|contents-text|${el.element.address}`;
    if (reported.has(id)) continue;
    reported.add(id);
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
      origin: el.element.node.origin,
      target: t,
      message: `display: contents on ${el.element.address} holds text whose ${differs} (${valueToString((el.props.get(differs) as ResolvedValue).value)}) differs from its layout parent ${layoutParent.element.address}'s (${valueToString((layoutParent.props.get(differs) as ResolvedValue).value)}): Chrome lays that text out in an anonymous inline box in ${el.element.address}'s style, which the native targets do not build yet`,
      manual: `Wrap the text of ${el.element.address} in a span, or set ${differs} on ${layoutParent.element.address} instead.`,
      basis: 'computed-value',
    }));
  }
}

// CSS2 §9.2.1.1, §9.4.2 and css-text-4 §5.1: what the inline formatting core does not lay out, refused for every target at the
// element: a block-level box inside an inline box (block-in-inline), an inline box on the empty line after a context's last <br>,
// and runs with different text-wrap-mode in one formatting context.
function checkInline(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, realFaceAt: (address: string) => boolean, ua: UaDataset): void {
  if (isInlineBox(el) || isContents(el)) return;
  const refuse = (at: ResolvedElement, what: string, message: string, manual: string): void => refuseFor(targets, at, what, message, manual);
  const refuseFor = (on: readonly string[], at: ResolvedElement, what: string, message: string, manual: string, origin: Origin = at.element.node.origin): void => {
    for (const t of on) {
      const id = `${t}|inline-${what}|${at.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message, manual, basis: 'computed-value' }));
    }
  };
  const refuseNative = (at: ResolvedElement, what: string, message: string, manual: string, origin?: Origin): void => refuseFor(targets.filter((t) => t === 'ios' || t === 'android'), at, what, message, manual, origin);
  // BII: the engine places an inline box laid out as its blocks' block box with empty lines of its own, which a line of text or
  // inline content beside it would hold instead (block-in-inline.ts).
  const besideInline = el.children.some((c) => (c.kind === 'text' && c.text.trim() !== '') || (c.kind === 'element' && displayKeyword(c) !== 'none' && (isInlineBox(c) || isAtomic(c))));
  for (const c of el.children) {
    if (c.kind !== 'element' || !isBlockInInline(c) || !besideInline) continue;
    refuse(c, 'block-in-inline-beside', `the inline box <${c.element.tag}> ${c.element.address} holds block-level boxes beside the text or inline content of ${el.element.address} (CSS2 §9.2.1.1 block-in-inline), which Dragon does not lay out yet (package BII)`, `Wrap the text beside ${c.element.address} in its own block, or make ${c.element.address} a block.`);
  }
  // INL2c: an atomic inline inside an inline box, or beside text in a real face (Blink's LineBreaker for it is not ported).
  const unproven = (at: ResolvedElement, what: string, message: string, manual: string): void => {
    for (const t of targets) {
      const id = `${t}|atomic-${what}|${at.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNPROVEN_CONTEXT', { origin: at.element.node.origin, target: t, message, manual }));
    }
  };
  const runs = inlineContexts(el, (child, box) => {
    if (isAtomic(child)) {
      unproven(child, 'in-inline-box', `${displayKeyword(child)} <${child.element.tag}> ${child.element.address} is an atomic inline inside the inline box <${box.element.tag}> ${box.element.address}; atomic inlines are proven only directly in their block container (INL2c)`, `Move <${child.element.tag}> ${child.element.address} out of <${box.element.tag}> ${box.element.address}.`);
      return;
    }
    // BII: the resolver already made an inline box with no box of its own around only blocks a block (block-in-inline.ts).
    const why = blockInInlineBlocker(box.props, box.children.map(blockInInlineChild), ua);
    refuse(child, 'block-in-inline', `<${child.element.tag}> ${child.element.address} is block-level inside the inline box <${box.element.tag}> ${box.element.address} (CSS2 §9.2.1.1 block-in-inline), which Dragon lays out only when the inline box holds nothing but block-level boxes and has no box of its own (here ${why ?? 'it does'}; package BII)`, `Move <${child.element.tag}> ${child.element.address} out of <${box.element.tag}> ${box.element.address}, or make ${box.element.address} a block.`);
  });
  for (const run of runs) {
    const realText = run.find((it) => it.kind === 'text' && realFaceAt(it.text.node.address));
    if (realText !== undefined && realText.kind === 'text') {
      for (const it of run) {
        if (it.kind !== 'atomic') continue;
        unproven(it.el, 'beside-shaped-text', `${displayKeyword(it.el)} <${it.el.element.tag}> ${it.el.element.address} shares an inline formatting context of ${el.element.address} with text ${realText.text.node.address} in a real face; atomic inlines are proven only beside Ahem text (INL2c)`, `Put the text beside ${it.el.element.address} in its own block, or make ${it.el.element.address} a block.`);
      }
    }
    const lastBr = run.map((it) => it.kind).lastIndexOf('br');
    if (lastBr >= 0) {
      const after = run.slice(lastBr + 1);
      const open = after.find((it) => it.kind === 'open');
      if (open !== undefined && open.kind === 'open' && !after.some((it) => it.kind === 'text' && it.text.text.trim() !== '')) {
        refuse(open.el, 'empty-line', `inline box <${open.el.element.tag}> ${open.el.element.address} starts the empty line after the last <br> of ${el.element.address} (CSS2 §9.4.2), which Dragon does not lay out`, `Remove the empty <${open.el.element.tag}> ${open.el.element.address} after the last <br>, or give it text.`);
      }
    }
    // resolve.ts collapses the white space of a context with inline boxes or <br>s across them (collapseInlineContext), which is
    // right only for white-space-collapse: collapse (css-text-4 §4.1.1).
    for (const it of run) {
      if (it.kind !== 'open' && it.kind !== 'br') continue;
      // The native runtime places inline box views unpainted (their decorations are INL1b), so a paint an inline box would draw
      // is refused on native rather than dropped. Of the paint longhands, only background-color paints an inline box without a
      // border width (which the inline/ltr context refuses); transform, overflow and will-change do not apply to inline boxes.
      if (it.kind === 'open' && usedColors(it.el)['background-color'].alpha !== 0 && !emptyInlineBox(it.el)) {
        const bg = valueToString((it.el.props.get('background-color') as ResolvedValue).value);
        refuseNative(it.el, 'background', `background-color: ${bg} on the inline box <${it.el.element.tag}> ${it.el.element.address}: the native runtime does not paint inline boxes until INL1b (inline box decorations), so the background would be dropped`, `Move the background to a block, or remove it from <${it.el.element.tag}> ${it.el.element.address}, until INL1b.`);
      }
      // PNT1: opacity below 1 (or will-change: opacity) makes an inline box a stacking context whose group would hold its content,
      // which the native runtime places as flat siblings of the inline box view, so the group would be dropped.
      const opacity = it.kind === 'open' ? opacityOf((it.el.props.get('opacity') as ResolvedValue).value) : 1;
      if (opacity === null && it.kind === 'open') throw new Error(`${it.el.element.address}: opacity did not compute to a number`);
      if (it.kind === 'open' && ((opacity as number) < 1 || elementWillChange(it.el).includes('opacity'))) {
        const what = (opacity as number) < 1 ? ['opacity', `opacity: ${opacity}`] : ['will-change', 'will-change: opacity'];
        refuseNative(it.el, 'stacking-context', `${what[1]} on the inline box <${it.el.element.tag}> ${it.el.element.address} makes it a stacking context: the native runtime places an inline box's content beside its view, not in it, until INL1b, so the group would be dropped`, `Move the ${what[0]} to a block, or remove it from <${it.el.element.tag}> ${it.el.element.address}, until INL1b.`);
      }
      // isolation: isolate makes an inline box a stacking context too (lower/paint/stacking.ts transformedForStacking), refused alike.
      if (it.kind === 'open' && isolates(it.el)) {
        const v = it.el.props.get('isolation') as ResolvedValue;
        refuseNative(it.el, 'stacking-context', `isolation: isolate on the inline box <${it.el.element.tag}> ${it.el.element.address} makes it a stacking context: the native runtime places an inline box's content beside its view, not in it, until INL1b, so the group would be dropped`, `Move the isolation to a block, or remove it from <${it.el.element.tag}> ${it.el.element.address}, until INL1b.`, v.declaration !== null ? authored(v.declaration.valueSpan) : v.span !== null ? authored(v.span) : undefined);
      }
      const collapse = keywordOf(it.el.props.get('white-space-collapse') as ResolvedValue);
      if (collapse !== 'collapse') refuse(it.el, 'white-space', `white-space-collapse: ${collapse} on the inline box <${it.el.element.tag}> ${it.el.element.address} (css-text-4 §4.1.1), which Dragon does not lay out`, `Remove the white-space declaration of ${it.el.element.address}, or make ${it.el.element.address} a block.`);
    }
    const preserved = run.some((it) => it.kind !== 'text') ? run.find((it) => it.kind === 'text' && keywordOf(it.text.props.get('white-space-collapse') as ResolvedValue) !== 'collapse') : undefined;
    if (preserved !== undefined && preserved.kind === 'text') {
      refuse(el, 'white-space', `white-space-collapse: ${keywordOf(preserved.text.props.get('white-space-collapse') as ResolvedValue)} on ${preserved.text.node.address} in an inline formatting context of ${el.element.address} with inline boxes or <br>s (css-text-4 §4.1.1), which Dragon does not lay out`, `Remove the white-space declaration of ${el.element.address}.`);
    }
    const texts = run.flatMap((it) => (it.kind === 'text' ? [it.text] : []));
    for (const t of texts) checkPreservedText(el, t, refuse);
    // TXT2 with TXT2-b and TXT2-c: Blink justifies with letter and word spacing in one ShapeResultSpacing pass, and justifies a wrapped preserved
    // line around its preserved spaces; no Chrome case covers either yet.
    if (keywordOf(el.props.get('text-align') as ResolvedValue) === 'justify') {
      const spaced = texts.find((t) => keywordOf(t.props.get('letter-spacing') as ResolvedValue) !== 'normal');
      if (spaced !== undefined) refuse(el, 'justify-letter-spacing', `text-align: justify on ${el.element.address} with letter-spacing on ${spaced.node.address} is not laid out yet`, `Remove the letter-spacing that reaches ${spaced.node.address}, or use another text-align on ${el.element.address}.`);
      const wordSpacedText = texts.find((t) => wordSpaced(t.props.get('word-spacing') as ResolvedValue));
      if (wordSpacedText !== undefined) refuse(el, 'justify-word-spacing', `text-align: justify on ${el.element.address} with word-spacing on ${wordSpacedText.node.address} is not laid out yet`, `Remove the word-spacing that reaches ${wordSpacedText.node.address}, or use another text-align on ${el.element.address}.`);
      const preserved = texts.find((t) => keywordOf(t.props.get('white-space-collapse') as ResolvedValue) !== 'collapse' && keywordOf(t.props.get('text-wrap-mode') as ResolvedValue) === 'wrap');
      if (preserved !== undefined) refuse(el, 'justify-white-space', `text-align: justify on ${el.element.address} with wrapping preserved white space in ${preserved.node.address} is not laid out yet`, `Remove the white-space declaration that reaches ${preserved.node.address}, or use another text-align on ${el.element.address}.`);
      // INL2a with TXT2: how Blink justifies a line around an atomic inline has no Chrome comparison yet (inline.ts checkAtomicContext).
      const atom = run.find((it) => it.kind === 'atomic');
      if (atom !== undefined && atom.kind === 'atomic') refuse(el, 'justify-atomic', `text-align: justify on ${el.element.address} with the atomic inline ${atom.el.element.address} is not laid out yet`, `Use another text-align on ${el.element.address}, or make ${atom.el.element.address} a block.`);
    }
    const wrapOf = (t: ResolvedText): string => keywordOf(t.props.get('text-wrap-mode') as ResolvedValue);
    const first = texts[0];
    const other = first === undefined ? undefined : texts.find((t) => wrapOf(t) !== wrapOf(first));
    if (first !== undefined && other !== undefined) {
      refuse(el, 'mixed-wrap', `text-wrap-mode ${wrapOf(first)} (${first.node.address}) and ${wrapOf(other)} (${other.node.address}) in one inline formatting context of ${el.element.address} (css-text-4 §5.1), which Dragon does not lay out`, `Give all the text of ${el.element.address} the same white-space.`);
    }
    // TXT2-a: the engine applies one overflow-wrap and word-break per inline formatting context (inline.ts buildIfc).
    const breakOf = (t: ResolvedText): string => `overflow-wrap: ${keywordOf(t.props.get('overflow-wrap') as ResolvedValue)}; word-break: ${keywordOf(t.props.get('word-break') as ResolvedValue)}`;
    const otherBreak = first === undefined ? undefined : texts.find((t) => breakOf(t) !== breakOf(first));
    if (first !== undefined && otherBreak !== undefined) {
      refuse(el, 'mixed-break', `${breakOf(first)} (${first.node.address}) and ${breakOf(otherBreak)} (${otherBreak.node.address}) in one inline formatting context of ${el.element.address} (css-text-3 §5.2, §5.5), which Dragon does not lay out`, `Give all the text of ${el.element.address} the same overflow-wrap and word-break.`);
    }
  }
}

// TXT2-h (css-text-3 §8.1): a nonzero text-indent indents the first formatted line of each block container, which the engine
// does in the container's own inline formatting context. Refused for every target where no Chrome case proves it yet: text in
// anonymous boxes (beside a block child, or directly in a flex or grid container), preserved white space, text-align: justify,
// text-overflow: ellipsis, and atomic inlines.
function checkTextIndent(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const value = el.props.get('text-indent') as ResolvedValue;
  if (isInlineBox(el) || isContents(el) || isZeroLength(value.value)) return;
  const runs = inlineContexts(el, () => {});
  if (runs.length === 0) return;
  const at = `text-indent: ${valueToString(value.value)} on ${el.element.address}`;
  const blockChild = boxKids(el).find((c): c is ResolvedElement => c.kind === 'element' && displayKeyword(c) !== 'none' && !isInlineBox(c) && !isAtomic(c));
  const display = displayKeyword(el);
  const texts = runs.flat().filter((it): it is { readonly kind: 'text'; readonly text: ResolvedText } => it.kind === 'text');
  let beside = '';
  if (['flex', 'grid', 'inline-flex', 'inline-grid'].includes(display)) beside = `with text directly in the ${display} container, which Chrome wraps in an anonymous item`;
  else if (blockChild !== undefined) beside = `with text beside the block <${blockChild.element.tag}> ${blockChild.element.address}, which Chrome wraps in anonymous blocks`;
  else if (texts.some((it) => keywordOf(it.text.props.get('white-space-collapse') as ResolvedValue) !== 'collapse')) beside = 'with preserved white space';
  else if (keywordOf(el.props.get('text-align') as ResolvedValue) === 'justify') beside = 'with text-align: justify';
  else if (keywordOf(el.props.get('text-overflow') as ResolvedValue) === 'ellipsis' && clipsOverflow(el)) beside = 'with text-overflow: ellipsis';
  else if (runs.some((r) => r.some((it) => it.kind === 'atomic'))) beside = 'beside an atomic inline';
  if (beside === '') return;
  const id = `text-indent|${el.element.address}`;
  if (reported.has(id)) return;
  reported.add(id);
  const origin = value.declaration !== null ? authored(value.declaration.valueSpan) : el.element.node.origin;
  for (const t of targets) {
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message: `${at} ${beside} is not proven against Chrome yet`, manual: `Remove the text-indent from ${el.element.address}, or put its text in a block of its own with text-indent.`, basis: 'computed-value' }));
  }
}

// TXT-TW (css-text-4 §5.1): text-wrap-style balance and pretty, which Chrome reads from the block container's own style, are laid out
// by the engine's port of Chrome's passes (layout inline.ts wrapStyleLines) only where fixture group text-wrap proves them: one Ahem
// text run of whole-px font size directly in a block container (no inline box, <br>, atomic inline, block sibling or list marker),
// collapsed white space that wraps at normal opportunities, no letter- or word-spacing, soft hyphen or small caps, and no
// text-indent, text-align: justify, line clamp or truncation; the block static, unfloated, with visible overflow, in a block or a
// flex row, under no line-clamp container, at effective zoom 1, with no containment and not a multi-column container. Every
// target refuses the rest at the declaration, once per container.
function checkTextWrapStyle(el: ResolvedElement, parent: ResolvedElement | null, ancestors: readonly ResolvedElement[], zoom: number, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, shapedAt: (address: string) => boolean): void {
  const value = el.props.get('text-wrap-style') as ResolvedValue;
  const kind = keywordOf(value);
  if ((kind !== 'balance' && kind !== 'pretty') || isInlineBox(el) || isContents(el) || !holdsInlineContent(el)) return;
  const runs = inlineContexts(el, () => {});
  const items = runs.flat();
  const texts = items.filter((it): it is { readonly kind: 'text'; readonly text: ResolvedText } => it.kind === 'text');
  const text = texts.length === 1 ? (texts[0] as { readonly text: ResolvedText }).text : null;
  const display = displayKeyword(el);
  const blockChild = boxKids(el).find((c): c is ResolvedElement => c.kind === 'element' && displayKeyword(c) !== 'none' && !isInlineBox(c) && !isAtomic(c));
  type TextProp = Parameters<ResolvedText['props']['get']>[0];
  const textKeyword = (p: TextProp): string => (text === null ? '' : keywordOf(text.props.get(p) as ResolvedValue));
  const size = (el.props.get('font-size') as ResolvedValue).value;
  const spacing = (p: TextProp): boolean => {
    const v = text === null ? null : (text.props.get(p) as ResolvedValue).value;
    return v !== null && !(v.kind === 'keyword' && v.value === 'normal') && !isZeroLength(v);
  };
  const clamp = ancestors.find(isLineClampContainer);
  const parentDisplay = parent === null ? null : displayKeyword(parent);
  const own = (p: string): string => keywordOf(el.props.get(p as Longhand) as ResolvedValue);
  let beside = '';
  // Chrome ends the paragraph at the clamp (ScoreLineBreaker reads lines_until_clamp) and balances a clamped block on its own branch.
  if (clamp !== undefined) beside = `inside the line-clamp container <${clamp.element.tag}> ${clamp.element.address}`;
  else if (['flex', 'grid', 'inline-flex', 'inline-grid'].includes(display)) beside = `with text directly in the ${display} container, which Chrome wraps in an anonymous item`;
  else if (display === 'list-item') beside = 'on a list item';
  else if (blockChild !== undefined) beside = `with text beside the block <${blockChild.element.tag}> ${blockChild.element.address}, which Chrome wraps in anonymous blocks`;
  else if (text === null || items.some((it) => it.kind !== 'text')) beside = 'beside an inline box, a <br>, an atomic inline or another text run';
  else if (shapedAt(text.node.address)) beside = 'in a real face';
  else if (!(size.kind === 'length' && size.unit === 'px' && Number.isInteger(size.value))) beside = 'at a font size other than whole px';
  else if (textKeyword('white-space-collapse') !== 'collapse' || textKeyword('text-wrap-mode') !== 'wrap') beside = 'with preserved white space or without wrapping';
  else if (textKeyword('overflow-wrap') !== 'normal' || textKeyword('word-break') !== 'normal' || keywordOf(el.props.get('line-break') as ResolvedValue) !== 'auto') beside = 'with overflow-wrap, word-break or line-break';
  else if (spacing('letter-spacing') || spacing('word-spacing')) beside = 'with letter-spacing or word-spacing';
  else if (keywordOf(el.props.get('font-variant-caps') as ResolvedValue) !== 'normal') beside = 'with font-variant-caps';
  else if (text.text.includes('\u00ad')) beside = 'with a soft hyphen';
  else if (!isZeroLength((el.props.get('text-indent') as ResolvedValue).value)) beside = 'with text-indent';
  else if (keywordOf(el.props.get('text-align') as ResolvedValue) === 'justify') beside = 'with text-align: justify';
  else if (lineClampOf(el) > 0) beside = 'with -webkit-line-clamp';
  else if (keywordOf(el.props.get('text-overflow') as ResolvedValue) === 'ellipsis' && !['overflow-x', 'overflow-y'].every((p) => keywordOf(el.props.get(p as Longhand) as ResolvedValue) === 'visible')) beside = 'with text-overflow: ellipsis';
  // The contexts text-wrap-balance-ahem proves: a static, unfloated block with visible overflow, in a block or a flex row.
  else if (display !== 'block') beside = `with display: ${display}`;
  else if (own('float') !== 'none') beside = 'as a float';
  else if (own('position') !== 'static') beside = `with position: ${own('position')}`;
  else if (own('overflow-x') !== 'visible' || own('overflow-y') !== 'visible') beside = 'with overflow other than visible';
  // ZOOM: the passes' penalties read the effective zoom (layout input.ts TextWrapStyle), which no case proves past the device scale.
  else if (zoom !== 1) beside = `under zoom (effective zoom ${zoom})`;
  else if (own('contain') !== 'none' || own('container-type') !== 'normal') beside = 'with contain or container-type';
  else if (own('column-count') !== 'auto' || own('column-width') !== 'auto') beside = 'as a multi-column container';
  else if (parentDisplay === 'grid' || parentDisplay === 'inline-grid') beside = 'as a grid item';
  else if (parentDisplay === 'flex' && keywordOf((parent as ResolvedElement).props.get('flex-direction') as ResolvedValue) !== 'row') beside = `as a flex item of a ${keywordOf((parent as ResolvedElement).props.get('flex-direction') as ResolvedValue)} flex container`;
  else if (parentDisplay !== null && parentDisplay !== 'block' && parentDisplay !== 'flex') beside = `in a box with display: ${parentDisplay}`;
  if (beside === '') return;
  const id = `text-wrap-style|${el.element.address}`;
  if (reported.has(id)) return;
  reported.add(id);
  const origin = value.declaration !== null ? authored(value.declaration.valueSpan) : el.element.node.origin;
  for (const t of targets) {
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message: `text-wrap-style: ${kind} on ${el.element.address} ${beside} is not proven against Chrome yet`, manual: `Use text-wrap-style: auto on ${el.element.address}, or put its text in a block of its own as one run of Ahem text.`, basis: 'computed-value' }));
  }
}

// TXT2-i (css-text-3 §6.1): the engine always breaks as hyphens: manual, after a soft hyphen with a hyphen shown. auto is the same
// in Chrome without a content language (notes/T149-txt2-spec.md R14), and none is the same on text without a soft hyphen; none on
// text that holds one is refused for every target until the engine honours it. Planted fault noneSoftHyphenAccepted accepts it.
function checkHyphens(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, faults: Txt2IFaults): void {
  const value = el.props.get('hyphens') as ResolvedValue;
  if (faults.noneSoftHyphenAccepted || keywordOf(value) !== 'none') return;
  for (const c of el.children) {
    if (c.kind !== 'text' || !c.text.includes('\u00ad')) continue;
    const id = `hyphens|${c.node.address}`;
    if (reported.has(id)) continue;
    reported.add(id);
    for (const t of targets) {
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin: value.declaration !== null ? authored(value.declaration.valueSpan) : c.node.node.origin,
        target: t,
        message: `hyphens: none on text ${c.node.address}, which holds a soft hyphen (U+00AD): the engine breaks after it and shows a hyphen, which none forbids (TXT2-i)`,
        manual: `Remove the soft hyphen from ${c.node.address}, or use hyphens: manual.`,
        basis: 'computed-value',
      }));
    }
  }
}

// FX (filter-effects-1 §5): a filter can hide or recolour text, so a filter other than none is refused for every target where it
// applies (filter is not inherited) unless it is a list of the colour-matrix functions Dragon draws (PNT1-filter, css/properties
// filter.ts colorMatrixFilters), on an element that is not an SVG shape. On native such a list is drawn only on a group the overlay
// pre-composites, which analysis/paint-values/effects.ts checkTranslucent decides. Planted fault filterListAccepted accepts any list.
function checkFilter(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, faults: FxFaults): void {
  const v = el.props.get('filter') as ResolvedValue;
  if (faults.filterListAccepted) return;
  const read = colorMatrixFilters(v.value);
  if (read.kind === 'none') return;
  const shape = isSvgShapeTag(el.element.tag);
  if (read.kind === 'list' && !shape) return;
  const id = `filter|${el.element.address}`;
  if (reported.has(id)) return;
  reported.add(id);
  const origin = v.declaration !== null ? authored(v.declaration.valueSpan) : el.element.node.origin;
  const why = shape || read.kind === 'list' ? 'Dragon draws no filter on an SVG shape (FX)' : `Dragon draws only lists of the colour-matrix functions grayscale, sepia, saturate, invert, opacity, brightness and contrast (FX), and ${read.reason}`;
  for (const t of targets) {
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
      origin,
      target: t,
      message: `filter: ${valueToString(v.value)} on <${el.element.tag}> ${el.element.address} is unsupported: ${why}`,
      manual: `Remove the filter from ${el.element.address}, set filter: none, or use only grayscale(), sepia(), saturate(), invert(), opacity(), brightness() and contrast() with number or percentage amounts.`,
      basis: 'computed-value',
    }));
  }
}

/**
 * TXT2-f: whether text-overflow on el applies to its own lines: el is a block container (not an inline box, where text-overflow does
 * nothing, and not a flex or grid container, whose text is an anonymous item Chrome does not truncate, its parent being no block
 * container) that clips its overflow and is not the element whose overflow the viewport takes.
 */
function truncatesOwnLines(el: ResolvedElement, propagated: ResolvedElement | null): boolean {
  if (el === propagated || isInlineBox(el) || isContents(el) || ['flex', 'grid', 'inline-grid'].includes(displayKeyword(el))) return false;
  return clipsOverflow(el);
}

/** Whether a box clips its overflow: an overflow other than visible, or paint containment, which clips as overflow: clip does (css-contain-2 §3.4). */
function clipsOverflow(el: ResolvedElement): boolean {
  return !['overflow-x', 'overflow-y'].every((p) => keywordOf(el.props.get(p as Longhand) as ResolvedValue) === 'visible') || paintContained(el);
}

// TXT2-f (css-overflow-4 §3.1): an ellipsis truncates the lines of a block container whose overflow is not visible
// (LayoutBlockFlow::ShouldTruncateOverflowingText), which the engine does left to right in the block's own inline formatting
// context. Refused for every target: rtl, and inline content beside block children (Chrome truncates the anonymous blocks'
// lines, which the engine lays out with initial styles). Refused on native: an inline box whose colour, visibility or face differs
// from the block's, since the native view draws the ellipsis with the text it follows while Chrome paints it in the block's style.
function checkTextOverflow(el: ResolvedElement, propagated: ResolvedElement | null, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const value = el.props.get('text-overflow') as ResolvedValue;
  if (keywordOf(value) !== 'ellipsis' || !truncatesOwnLines(el, propagated)) return;
  const runs = inlineContexts(el, () => {});
  if (runs.length === 0) return;
  const origin = value.declaration !== null ? authored(value.declaration.valueSpan) : el.element.node.origin;
  const refuse = (on: readonly string[], what: string, message: string, manual: string): void => {
    for (const t of on) {
      const id = `${t}|text-overflow-${what}|${el.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message, manual, basis: 'computed-value' }));
    }
  };
  const at = `text-overflow: ellipsis on ${el.element.address}`;
  if (keywordOf(el.props.get('direction') as ResolvedValue) === 'rtl') {
    refuse(targets, 'rtl', `${at} truncates rtl lines, which Dragon lays out left to right only`, `Remove text-overflow: ellipsis from ${el.element.address}, or make it ltr.`);
  }
  // TXT2-b with TXT2-f: how Chrome spaces the ellipsis and cuts spaced text (OffsetToFit) has no Chrome comparison yet.
  const spaced = keywordOf(el.props.get('letter-spacing') as ResolvedValue) !== 'normal' || runs.some((run) => run.some((it) => it.kind === 'text' && keywordOf(it.text.props.get('letter-spacing') as ResolvedValue) !== 'normal'));
  if (spaced) {
    refuse(targets, 'letter-spacing', `${at} truncates text with letter-spacing, which Dragon does not lay out yet`, `Remove letter-spacing from ${el.element.address} and its text, or remove text-overflow: ellipsis.`);
  }
  const wordSpacedRun = wordSpaced(el.props.get('word-spacing') as ResolvedValue) || runs.some((run) => run.some((it) => it.kind === 'text' && wordSpaced(it.text.props.get('word-spacing') as ResolvedValue)));
  if (wordSpacedRun) {
    refuse(targets, 'word-spacing', `${at} truncates text with word-spacing, which Dragon does not lay out yet`, `Remove word-spacing from ${el.element.address} and its text, or remove text-overflow: ellipsis.`);
  }
  // TXT2-c with TXT2-f: Blink truncates preserved text by its own items (control items, hanging spaces), which no Chrome case covers yet.
  if (runs.some((run) => run.some((it) => it.kind === 'text' && keywordOf(it.text.props.get('white-space-collapse') as ResolvedValue) !== 'collapse'))) {
    refuse(targets, 'white-space', `${at} truncates text whose white space is preserved, which Dragon does not lay out yet`, `Remove the white-space declaration (keep nowrap) from ${el.element.address} and its text, or remove text-overflow: ellipsis.`);
  }
  const blockChild = boxKids(el).find((c): c is ResolvedElement => c.kind === 'element' && displayKeyword(c) !== 'none' && !isInlineBox(c));
  if (blockChild !== undefined) {
    refuse(targets, 'anonymous-block', `${at} holds text beside the block <${blockChild.element.tag}> ${blockChild.element.address}, whose anonymous block lines Chrome truncates and Dragon does not`, `Wrap the text of ${el.element.address} in its own block, and give that block the text-overflow.`);
  }
  // The style the ellipsis takes from its block and the native view from its text: font size is drawn per run, the rest is not.
  const styleOf = (e: ResolvedElement): string => JSON.stringify([glyphFill(e), ...(['visibility', 'font-family', 'font-weight', 'font-style'] as const).map((p) => valueToString((e.props.get(p) as ResolvedValue).value))]);
  const own = styleOf(el);
  const native = targets.filter((t) => t === 'ios' || t === 'android');
  for (const run of runs) {
    for (const it of run) {
      if (it.kind !== 'open') continue;
      // The engine reports an inline box on a truncated line as Chrome reports a culled one (inline.ts boxLineRects); padding or an
      // inline margin gives the box a fragment of its own, whose rects that model does not cover.
      const edges = (['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-left', 'margin-right'] as const).filter((p) => !isZeroLength((it.el.props.get(p) as ResolvedValue).value));
      if (edges.length > 0) {
        refuse(native, 'box-fragment', `${at}: the inline box <${it.el.element.tag}> ${it.el.element.address} has ${edges.join(', ')}, so Chrome gives it a box fragment of its own on a truncated line, which Dragon does not lay out`, `Remove ${edges.join(', ')} from <${it.el.element.tag}> ${it.el.element.address}.`);
      }
      if (styleOf(it.el) === own) continue;
      refuse(native, 'paint', `${at}: the inline box <${it.el.element.tag}> ${it.el.element.address} has a colour, visibility or font face other than the block's, and the native runtime draws the ellipsis with the text it follows, not in the block's style`, `Give <${it.el.element.tag}> ${it.el.element.address} the colour, visibility and font face of ${el.element.address}.`);
    }
  }
}

// TXT2-c (notes/T149-txt2-spec.md R3, R16): text whose white-space-collapse is not collapse keeps its white space, and the engine
// lays out spaces and U+000A only. A tab needs tab stops (tab-size, TXT2-c3), and CR, FF and the other C0 controls become control
// items Dragon does not model. Preserved text that is only white space beside block boxes would make an anonymous line box Chrome
// keeps and Dragon's capture labels apart, so all-white-space preserved text is refused until Chrome cases cover it.
function checkPreservedText(el: ResolvedElement, t: ResolvedText, refuse: (at: ResolvedElement, what: string, message: string, manual: string) => void): void {
  const mode = keywordOf(t.props.get('white-space-collapse') as ResolvedValue);
  if (mode === 'collapse') return;
  const manual = `Remove the white-space declaration that reaches ${t.node.address}, or remove the character.`;
  // preserve-breaks collapses a tab like a space (phase I), so only the modes that keep it need tab stops.
  if (mode !== 'preserve-breaks' && t.text.includes('\t')) refuse(el, 'tab-stop', `a tab in ${t.node.address}, whose white-space-collapse is ${mode}: tab stops (tab-size, css-text-3 §4.2) are not laid out yet`, manual);
  for (const ch of t.text) {
    const cp = ch.codePointAt(0) as number;
    if (cp === 0x0a || cp === 0x09 || !((cp < 0x20) || cp === 0x7f)) continue;
    refuse(el, 'preserved-control', `U+${cp.toString(16).toUpperCase().padStart(4, '0')} in ${t.node.address}, whose white-space-collapse is ${mode}: preserved control characters (css-text-3 §4.1.2) are not laid out`, manual);
    break;
  }
  // TXT2-b with TXT2-c: spacing after preserved spaces, hanging spaces and segment breaks has no Chrome comparison yet.
  if (keywordOf(t.props.get('letter-spacing') as ResolvedValue) !== 'normal') refuse(el, 'letter-spacing', `letter-spacing on ${t.node.address}, whose white-space-collapse is ${mode}: spaced preserved white space is not laid out yet`, `Remove the letter-spacing or the white-space declaration that reaches ${t.node.address}.`);
  // Blink adds word spacing to every preserved space, the first included (WordSpacingWhiteSpacePre), which no Chrome case covers yet.
  if (wordSpaced(t.props.get('word-spacing') as ResolvedValue)) refuse(el, 'word-spacing', `word-spacing on ${t.node.address}, whose white-space-collapse is ${mode}: spaced preserved white space is not laid out yet`, `Remove the word-spacing or the white-space declaration that reaches ${t.node.address}.`);
  // TXT2-a with TXT2-c: how Blink breaks preserved spaces at grapheme boundaries has no Chrome comparison yet (inline.ts buildIfc),
  // but for overflow-wrap: break-word with word-break: normal over preserve, a textarea's (FORM-b, the controls-textarea fixture).
  const breakWord = mode === 'preserve' && keywordOf(t.props.get('overflow-wrap') as ResolvedValue) === 'break-word' && keywordOf(t.props.get('word-break') as ResolvedValue) === 'normal';
  const breaks = breakWord ? [] : (['overflow-wrap', 'word-break'] as const).filter((p) => keywordOf(t.props.get(p) as ResolvedValue) !== 'normal');
  if (breaks.length > 0) refuse(el, 'preserved-break', `${breaks.map((p) => `${p}: ${keywordOf(t.props.get(p) as ResolvedValue)}`).join(' and ')} on ${t.node.address}, whose white-space-collapse is ${mode}: breaking preserved white space inside words is not laid out yet`, `Remove the ${breaks.join(' and ')} or the white-space declaration that reaches ${t.node.address}.`);
  if (t.text !== '' && /^[ \t\n]*$/.test(t.text)) refuse(el, 'preserved-blank', `${t.node.address} is only white space kept by white-space-collapse: ${mode} (css-text-4 §4.1.1), which Dragon does not lay out yet`, `Remove the white space of ${t.node.address}, or the white-space declaration that reaches it.`);
}

// CSS2 §9.2.1.1 and §10.3.7: an absolutely positioned box beside text in a block container would take its static position inside
// the text's inline formatting context, which milestone 1 does not lay out (the engine's abspos-in-inline). In a flex or grid
// container the text is an anonymous item (css-flexbox-1 §4, css-grid-2 §6) and the box takes its static position alone (flexbox
// §4.1, grid §9.2), so the text never moves it. An absolutely positioned root has no in-flow box for the initial containing block.
// The refusals hold on every target at the position declaration.
function checkPosition(el: ResolvedElement, isRoot: boolean, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const refuse = (target: ResolvedElement, message: string): void => {
    const v = target.props.get('position') as ResolvedValue;
    const origin = v.declaration === null ? target.element.node.origin : authored(v.declaration.valueSpan);
    for (const t of targets) {
      const id = `${t}|position|${JSON.stringify(origin)}|${target.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message, manual: 'Wrap the text beside the absolutely positioned element in its own element, or position a descendant of the root instead.', basis: 'computed-value' }));
    }
  };
  const own = keywordOf(el.props.get('position') as ResolvedValue);
  if (isRoot && (own === 'absolute' || own === 'fixed')) refuse(el, `position: ${own} on the root element ${el.element.address} is not supported in milestone 1`);
  const display = keywordOf(el.props.get('display') as ResolvedValue);
  if (display === 'flex' || display === 'grid') return;
  // Blink (LayoutBlockFlow::AddChild, GetInlineRun) puts an out-of-flow box in an inline run only beside inline-level content, which
  // side depending on insertion order, so either side is refused; between block-level siblings it keeps its block-flow static position.
  const kids = boxKids(el);
  const outOfFlow = (c: ResolvedElement | ResolvedText): boolean => c.kind === 'element' && (displayKeyword(c) === 'none' || ['absolute', 'fixed'].includes(keywordOf(c.props.get('position') as ResolvedValue)) || keywordOf(c.props.get('float') as ResolvedValue) !== 'none');
  const inlineBeside = (from: number, step: number): boolean => {
    for (let i = from + step; i >= 0 && i < kids.length; i += step) {
      const k = kids[i] as ResolvedElement | ResolvedText;
      if (outOfFlow(k)) continue;
      return k.kind === 'text' || isInlineBox(k) || isAtomic(k);
    }
    return false;
  };
  kids.forEach((c, i) => {
    if (c.kind !== 'element' || displayKeyword(c) === 'none') return;
    const pos = keywordOf(c.props.get('position') as ResolvedValue);
    if (pos !== 'absolute' && pos !== 'fixed') return;
    // A box left unblockified (CSS Display §2.7) is itself inline-level, so it is in the inline run whatever its siblings are.
    if (!isInlineBox(c) && !isAtomic(c) && !inlineBeside(i, -1) && !inlineBeside(i, 1)) return;
    refuse(c, `position: ${pos} on ${c.element.address} beside text in ${el.element.address} would place it in the text's inline formatting context (CSS2 §9.2.1.1), which milestone 1 does not lay out (POSX-IFC)`);
  });
}

// FLT (CSS2 §9.5): the engine places a float beside the floats before it in its container and counts it in its block formatting
// context root's height, but moves no in-flow box and shortens no line box for it (packages/layout/src/float.ts). So a float in
// block flow compiles only where nothing in flow is beside it: its parent is a block container with no inline content, every in-flow
// sibling before it, every float after it, and nothing in flow after it in its formatting context (the ancestors up to the context's
// root have nothing in flow after it either). Its formatting context's plain blocks stay static (a relative offset would move the
// float out of the root's area). float: inline-start and inline-end, clear on a float, a positioned float and a negative margin
// have no case yet. The engine refuses all of these; each is refused here on every target at the float declaration, since a
// refusal on the device is a crash.
function checkFloats(root: ResolvedElement, propagated: ResolvedElement | null, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const refuse = (el: ResolvedElement, message: string, manual: string): void => {
    const v = el.props.get('float') as ResolvedValue;
    const origin = v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan);
    for (const t of targets) {
      const id = `${t}|float|${JSON.stringify(origin)}|${el.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message, manual, basis: 'computed-value' }));
    }
  };
  const floats = (el: ResolvedElement): boolean => keywordOf(el.props.get('float') as ResolvedValue) !== 'none';
  const position = (el: ResolvedElement): string => keywordOf(el.props.get('position') as ResolvedValue);
  const container = (el: ResolvedElement): boolean => ['flex', 'inline-flex', 'grid', 'inline-grid'].includes(displayKeyword(el));
  const scrolls = (el: ResolvedElement): boolean => el !== propagated && isScrollKeyword(keywordOf(el.props.get('overflow-x') as ResolvedValue));
  // A block box that takes part in its parent's block formatting context (block.ts newFormattingContext, float.ts sharesFormattingContext).
  const shares = (el: ResolvedElement, parent: ResolvedElement): boolean => displayKeyword(el) === 'block' && !isReplacedTag(el.element.tag) && !scrolls(el) && !floats(el) && position(el) !== 'absolute' && position(el) !== 'fixed' && !container(parent);
  const inFlow = (c: ResolvedElement): boolean => displayKeyword(c) !== 'none' && position(c) !== 'absolute' && position(c) !== 'fixed';
  const negative = (v: ResolvedValue): boolean => ((v.value.kind === 'length' || v.value.kind === 'percentage') && v.value.value < 0) || (v.value.kind === 'other' && v.value.text.includes('-'));
  // The first float of each formatting context, once seen: everything in flow after it is refused.
  const walk = (el: ResolvedElement, chain: readonly ResolvedElement[], first: { at: ResolvedElement | null; parent: ResolvedElement | null }): void => {
    const inline = el.children.some((c) => (c.kind === 'text' && c.text.length > 0) || (c.kind === 'element' && inFlow(c) && (isInlineBox(c) || isAtomic(c))));
    for (const c of el.children) {
      if (c.kind === 'text' && c.text.length > 0 && first.at !== null) refuse(first.at, `float: ${keywordOf(first.at.props.get('float') as ResolvedValue)} on ${first.at.element.address} is followed in its formatting context by text in ${el.element.address}: Dragon does not shorten line boxes around a float yet (FLT)`, `Wrap the text in an element before ${first.at.element.address}.`);
      if (c.kind !== 'element' || displayKeyword(c) === 'none') continue;
      const floating = floats(c) && !container(el);
      if (floating) {
        const f = keywordOf(c.props.get('float') as ResolvedValue);
        const clear = keywordOf(c.props.get('clear') as ResolvedValue);
        const margin = (['margin-top', 'margin-right', 'margin-bottom', 'margin-left'] as const).find((p) => negative(c.props.get(p) as ResolvedValue));
        const plain = chain.find((a) => position(a) !== 'static');
        if (f !== 'left' && f !== 'right') refuse(c, `float: ${f} on ${c.element.address} is not laid out yet (FLT: only left and right)`, `Use float: left or float: right on ${c.element.address}.`);
        else if (displayKeyword(el) !== 'block' || isReplacedTag(el.element.tag)) refuse(c, `float: ${f} on ${c.element.address} in ${el.element.address}, whose display is ${displayKeyword(el)}: Dragon lays out a float only in a block container (FLT)`, `Wrap ${c.element.address} in a display: block element.`);
        else if (inline) refuse(c, `float: ${f} on ${c.element.address} beside the text or inline content of ${el.element.address}: Dragon does not shorten line boxes around a float yet (FLT)`, `Wrap the text beside ${c.element.address} in its own element before the float, or use flex layout.`);
        else if (first.at !== null && first.parent !== el) refuse(c, `float: ${f} on ${c.element.address} follows the float ${first.at.element.address} of another container in its formatting context: Dragon places floats beside each other only within one container (FLT)`, `Make ${c.element.address} a sibling of ${first.at.element.address}.`);
        else if (clear !== 'none') refuse(c, `float: ${f} with clear: ${clear} on ${c.element.address}: clearance between floats is not laid out yet (FLT)`, `Remove clear from ${c.element.address}.`);
        else if (position(c) !== 'static') refuse(c, `float: ${f} on the ${position(c)}ly positioned ${c.element.address} is not laid out yet (FLT)`, `Position a wrapper inside ${c.element.address} instead.`);
        else if (margin !== undefined) refuse(c, `float: ${f} with a negative ${margin} on ${c.element.address}: a float that overlaps other boxes is not laid out yet (FLT)`, `Use a margin of 0 or more on ${c.element.address}.`);
        else if (plain !== undefined) refuse(c, `float: ${f} on ${c.element.address} inside the ${position(plain)}ly positioned ${plain.element.address}, which shares its formatting context: its offset is not applied to the float yet (FLT)`, `Make ${plain.element.address} a formatting context root (overflow: hidden, display: flow-root is not supported) or keep it static.`);
        else if (!isReplacedTag(c.element.tag) && (c.props.get('aspect-ratio') as ResolvedValue).value.kind === 'ratio' && keywordOf(c.props.get('width') as ResolvedValue) === 'auto') refuse(c, `float: ${f} with aspect-ratio and an auto width on ${c.element.address}: a float's shrink-to-fit width through a ratio is not laid out yet (FLT)`, `Give ${c.element.address} a width, or float a wrapper around it.`);
        // The engine sizes a float shrink-to-fit and takes its width, min-width and max-width as lengths (float.ts floatWidth).
        if (!isReplacedTag(c.element.tag)) refuseSizeKeywords(c, `on a float (FLT)`, `Use a length, a percentage or auto on ${c.element.address}, or put the keyword on a block inside the float.`, targets, diagnostics, reported);
        if (first.at === null) {
          first.at = c;
          first.parent = el;
        }
        // A float is the root of its own block formatting context.
        walk(c, [], { at: null, parent: null });
        continue;
      }
      if (inFlow(c) && first.at !== null) refuse(first.at, `float: ${keywordOf(first.at.props.get('float') as ResolvedValue)} on ${first.at.element.address} is followed in its formatting context by ${c.element.address}, which is in flow: Dragon does not move boxes or lines around a float yet (FLT)`, `Put ${c.element.address} before ${first.at.element.address}, or make the floats' parent a formatting context root (overflow: hidden) with nothing after the floats in it.`);
      if (inFlow(c) && shares(c, el)) walk(c, [...chain, c], first);
      else walk(c, [], { at: null, parent: null });
    }
  };
  walk(root, [], { at: null, parent: null });
}

// POSX-f2 (css-position-3 §2.1, filter-effects-1 §5, css-will-change-1 §3): a filter, or will-change naming filter or perspective,
// makes an element the containing block of its fixed descendants, which the engine places against the viewport: refused on every
// target (transforms are refused in paint-values/transform.ts). POSX-f: a native fixed box is a view of its parent's host, so in an
// auto or scroll container it would scroll with the container's content (the native viewport itself does not scroll yet): refused on
// ios and android. Both at the fixed box's position declaration.
function checkFixedContainingBlocks(root: ResolvedElement, propagated: ResolvedElement | null, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const refuse = (el: ResolvedElement, on: readonly string[], what: string, message: string, manual: string): void => {
    const v = el.props.get('position') as ResolvedValue;
    const origin = v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan);
    for (const t of on) {
      const id = `${t}|fixed-${what}|${JSON.stringify(origin)}|${el.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message, manual, basis: 'computed-value' }));
    }
  };
  const native = targets.filter((t) => t === 'ios' || t === 'android');
  const holderWhat = (h: ResolvedElement): string => (keywordOf(h.props.get('filter') as ResolvedValue) !== 'none' ? 'a filter' : `will-change: ${elementWillChange(h).join(', ')}`);
  const walk = (el: ResolvedElement, holder: ResolvedElement | null, scroller: ResolvedElement | null): void => {
    if (displayKeyword(el) === 'none') return;
    if (keywordOf(el.props.get('position') as ResolvedValue) === 'fixed') {
      const address = el.element.address;
      if (holder !== null) refuse(el, targets, 'cb', `${holderWhat(holder)} on ${holder.element.address} makes it the containing block of the fixed ${address} (filter-effects-1 §5, css-will-change-1 §3; package POSX-f2)`, `Move ${address} outside ${holder.element.address}.`);
      else if (scroller !== null) refuse(el, native, 'scroller', `the fixed ${address} inside the scroll container ${scroller.element.address} would scroll with its content on native, where Chrome keeps it in place (package POSX-f)`, `Move ${address} outside ${scroller.element.address}.`);
    }
    const filtered = keywordOf(el.props.get('filter') as ResolvedValue) !== 'none' || elementWillChange(el).some((p) => p === 'filter' || p === 'perspective');
    const scrolls = el !== propagated && (['overflow-x', 'overflow-y'] as const).some((p) => ['auto', 'scroll'].includes(keywordOf(el.props.get(p) as ResolvedValue)));
    for (const c of el.children) if (c.kind === 'element') walk(c, filtered ? el : holder, scrolls ? el : scroller);
  };
  walk(root, null, null);
}

// css-position-4 §3: the engine has no initial containing block for a top-layer box, which Chrome places against it.
function checkTopLayer(root: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const native = targets.filter((t) => t === 'ios' || t === 'android');
  const positioned = keywordOf(root.props.get('position') as ResolvedValue) !== 'static' || containsDescendants(root);
  for (const el of root.children) {
    if (el.kind !== 'element' || !isTopLayer(el) || displayKeyword(el) === 'none') continue;
    const v = el.props.get('position') as ResolvedValue;
    const pos = keywordOf(v);
    const auto = (p: Longhand): boolean => keywordOf(el.props.get(p) as ResolvedValue) === 'auto';
    const axes = [auto('left') && auto('right') ? 'left and right' : null, auto('top') && auto('bottom') ? 'top and bottom' : null].filter((a) => a !== null);
    const area = keywordOf(el.props.get('position-area') as ResolvedValue) !== 'none';
    const messages = [
      ...(pos === 'absolute' && positioned ? [`the top-layer box ${el.element.address} is position: absolute while the root ${root.element.address} is positioned or contained: Chrome places it against the initial containing block, Dragon would place it against the root's padding box`] : []),
      ...(axes.length > 0 && !area ? [`${axes.join(', and ')} are auto on the top-layer box ${el.element.address}: Chrome places it at the initial containing block's start corner, Dragon would place it after the root's contents`] : []),
    ];
    const origin = v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan);
    for (const message of messages) {
      for (const t of native) {
        const id = `${t}|top-layer|${message}`;
        if (reported.has(id)) continue;
        reported.add(id);
        diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message, manual: 'Give the top-layer box position: fixed and insets that are not auto, as the UA style does.', basis: 'computed-value' }));
      }
    }
  }
}

// POSX-s (css-position-3 §3.4): the engine offsets a sticky box after layout against the viewport at scroll offset 0, inside its
// parent's content box (packages/layout/src/layout.ts stickyOffset). It refuses a sticky root, an inline-level sticky box (placed by
// a line box), a sticky box inside another, and a percentage padding on the parent (its containing block): refused here on every
// target. A sticky box inside a hidden, auto or scroll container follows that container's scroll
// offset, which the engine does not model: refused on ios and android (Chrome sticks it on the web). All at the position declaration.
function checkSticky(root: ResolvedElement, propagated: ResolvedElement | null, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const refuse = (el: ResolvedElement, on: readonly string[], what: string, message: string, manual: string): void => {
    const v = el.props.get('position') as ResolvedValue;
    const origin = v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan);
    for (const t of on) {
      const id = `${t}|sticky-${what}|${JSON.stringify(origin)}|${el.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message, manual, basis: 'computed-value' }));
    }
  };
  const native = targets.filter((t) => t === 'ios' || t === 'android');
  const isSticky = (el: ResolvedElement): boolean => keywordOf(el.props.get('position') as ResolvedValue) === 'sticky';
  if (displayKeyword(root) !== 'none' && isSticky(root)) refuse(root, targets, 'root', `position: sticky on the root element ${root.element.address} is not supported (css-position-3 §3.4; package POSX-s)`, `Make a descendant of ${root.element.address} sticky instead.`);
  const walk = (el: ResolvedElement, sticky: ResolvedElement | null, scroller: ResolvedElement | null): void => {
    const percentPadding = (['padding-top', 'padding-right', 'padding-bottom', 'padding-left'] as const).find((p) => hasPercentage(el.props.get(p) as ResolvedValue));
    for (const c of el.children) {
      if (c.kind !== 'element' || displayKeyword(c) === 'none') continue;
      let within = sticky;
      if (isSticky(c)) {
        const address = c.element.address;
        const d = displayKeyword(c);
        if (d !== 'block' && d !== 'flex' && d !== 'grid' && d !== 'list-item') refuse(c, targets, 'inline', `position: sticky on the ${d} box ${address} is not supported yet: Dragon sticks only block-level boxes (css-position-3 §3.4; package POSX-s)`, `Set display: block on ${address}, or make a block wrapper sticky.`);
        if (sticky !== null) refuse(c, targets, 'nested', `position: sticky on ${address} inside the sticky ${sticky.element.address} is not supported yet (css-position-3 §3.4; package POSX-s)`, `Make only one of ${sticky.element.address} and ${address} sticky.`);
        if (percentPadding !== undefined) refuse(c, targets, 'padding', `a percentage ${percentPadding} on ${el.element.address}, the containing block of the sticky ${address}, is not supported yet (css-position-3 §3.4; package POSX-s)`, `Use a length for ${percentPadding} on ${el.element.address}.`);
        if (scroller !== null) refuse(c, native, 'scroller', `the sticky ${address} inside the scroll container ${scroller.element.address} would not follow its scroll offset on native, where Chrome keeps it stuck (package POSX-s)`, `Move ${address} outside ${scroller.element.address}, or make it static there.`);
        within = c;
      }
      const scrolls = c !== propagated && (['overflow-x', 'overflow-y'] as const).some((p) => ['hidden', 'auto', 'scroll'].includes(keywordOf(c.props.get(p) as ResolvedValue)));
      walk(c, within, scrolls ? c : scroller);
    }
  };
  walk(root, null, null);
}

const RATIO_BLOCK_SIZES: readonly Longhand[] = ['height', 'min-height', 'max-height'];

/**
 * css-sizing-4 §3.1: a height, min-height or max-height of stretch fills the containing block's height as a percentage resolves
 * against it (box.ts stretchBlockSize). It is refused on every target on the root, whose containing block the engine does not
 * stretch into, and inside a flex item, whose flexed or stretched height the engine does not take as definite for it.
 */
function checkStretchHeights(root: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const refuse = (el: ResolvedElement, what: string, message: string, manual: string): void => {
    for (const p of RATIO_BLOCK_SIZES) {
      const v = el.props.get(p) as ResolvedValue;
      if (keywordOf(v) !== 'stretch') continue;
      const origin = v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan);
      for (const t of targets) {
        const id = `${t}|stretch-${what}-${p}|${JSON.stringify(origin)}|${el.element.address}`;
        if (reported.has(id)) continue;
        reported.add(id);
        diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message: `${p}: stretch on ${el.element.address} ${message} is not supported yet (css-sizing-4 §3.1)`, manual, basis: 'computed-value' }));
      }
    }
  };
  if (displayKeyword(root) !== 'none') refuse(root, 'root', 'on the root element', `Use a percentage or a viewport length for the root's size, or stretch a descendant of ${root.element.address}.`);
  const isFlex = (el: ResolvedElement): boolean => ['flex', 'inline-flex'].includes(displayKeyword(el));
  const outOfFlow = (el: ResolvedElement): boolean => ['absolute', 'fixed'].includes(keywordOf(el.props.get('position') as ResolvedValue));
  // flexItem: whether the containing block of el's in-flow children is a flex item; items: whether they are flex items.
  const walk = (el: ResolvedElement, flexItem: boolean, items: boolean): void => {
    for (const c of el.children) {
      if (c.kind !== 'element' || displayKeyword(c) === 'none') continue;
      // css-display-3 §2.5: display: contents puts c's children in its place, as el's children.
      if (displayKeyword(c) === 'contents') {
        walk(c, flexItem, items);
        continue;
      }
      if (flexItem) refuse(c, 'flex-item', `inside a flex item (its containing block's height is flexed or stretched)`, `Use a percentage, or set the height on ${c.element.address} itself.`);
      // A block inside an inline box (BII) has the inline box's containing block as its own.
      walk(c, isBlockInInline(c) ? flexItem : items && !outOfFlow(c), isFlex(c));
    }
  };
  walk(root, false, isFlex(root));
}

/** css-sizing-3 §3.2 and css-sizing-4 §3.1: the inline-size keywords the engine resolves only on a block-level box without a ratio. */
const SIZE_KEYWORDS: ReadonlySet<string> = new Set(['min-content', 'max-content', 'fit-content', 'stretch']);
const INLINE_SIZES: readonly Longhand[] = ['width', 'min-width', 'max-width'];

/**
 * The width, min-width or max-width of el whose computed value is a sizing keyword, or the height, min-height or max-height whose
 * computed value is stretch, refused on every target as where says: the engine resolves them only for a block-level box with no
 * aspect-ratio (block.ts blockLevelInlineSize, intrinsic.ts inlineContribution, box.ts specifiedBlockSizeWith) and never on a
 * replaced box (replaced.ts replacedSize through box.ts lengthWidth and lengthHeight).
 */
function refuseSizeKeywords(el: ResolvedElement, where: string, manual: string, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  for (const p of [...INLINE_SIZES, ...RATIO_BLOCK_SIZES]) {
    const v = el.props.get(p) as ResolvedValue;
    const k = keywordOf(v);
    if (INLINE_SIZES.includes(p) ? !SIZE_KEYWORDS.has(k) : k !== 'stretch') continue;
    const origin = v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan);
    for (const t of targets) {
      const id = `${t}|size-keyword-${p}|${JSON.stringify(origin)}|${el.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message: `${p}: ${k} on ${el.element.address} ${where} is not supported yet (css-sizing-3 §3.2, css-sizing-4 §5.1)`, manual, basis: 'computed-value' }));
    }
  }
}

// css-sizing-4 §5.1: a percentage block size beside a ratio has no percentage basis in the engine (packages/layout/src/validate.ts),
// so it is refused on every target at the declaration beside a ratio whose parts are both non-zero, tiny parts included.
function checkAspectRatio(el: ResolvedElement, layoutParent: ResolvedElement | null, parentDisplay: string | null, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const ratio = el.props.get('aspect-ratio') as ResolvedValue;
  if (ratio.value.kind !== 'ratio') return;
  const refuse = (source: ResolvedValue, what: string, message: string, manual: string, on: readonly string[] = targets): void => {
    const origin = source.declaration === null ? el.element.node.origin : authored(source.declaration.valueSpan);
    for (const t of on) {
      const id = `${t}|aspect-ratio-${what}|${JSON.stringify(origin)}|${el.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message, manual, basis: 'computed-value' }));
    }
  };
  const shown = valueToString(ratio.value);
  if (!isReplacedTag(el.element.tag)) refuseSizeKeywords(el, `beside aspect-ratio: ${shown}`, `Use a length or auto beside aspect-ratio on ${el.element.address}.`, targets, diagnostics, reported);
  // A replaced box resolves a percentage block size against its basis itself (packages/layout/src/replaced.ts).
  if (ratio.value.width === 0 || ratio.value.height === 0 || isReplacedTag(el.element.tag)) return;
  if (layoutParent !== null) refuseGridRatioItem(el, layoutParent, parentDisplay, shown, (v, what, message, manual) => refuse(v, what, message, manual, targets.filter((t) => t !== 'web')));
  for (const p of RATIO_BLOCK_SIZES) {
    const v = el.props.get(p) as ResolvedValue;
    const percent = v.value.kind === 'percentage' || (v.value.kind === 'other' && v.value.text.includes('%'));
    if (!percent) continue;
    refuse(v, p, `${p}: ${valueToString(v.value)} beside aspect-ratio: ${shown} on ${el.element.address} is unsupported: the layout engine has no percentage basis for a block size it transfers through a ratio`, `Use a px ${p} beside aspect-ratio, or remove ${p}.`);
  }
}

/** Native: grid.ts never transfers a size through a non-replaced item's ratio, so these auto-width shapes differ from Chrome 145. */
function refuseGridRatioItem(el: ResolvedElement, parent: ResolvedElement, parentDisplay: string | null, shown: string, refuse: (v: ResolvedValue, what: string, message: string, manual: string) => void): void {
  if (parentDisplay !== 'grid' && parentDisplay !== 'inline-grid') return;
  const v = (p: Longhand): ResolvedValue => el.props.get(p) as ResolvedValue;
  if (keywordOf(v('position')) === 'absolute' || keywordOf(v('position')) === 'fixed' || keywordOf(v('width')) !== 'auto') return;
  const ratio = v('aspect-ratio');
  const address = el.element.address;
  const self = (own: Longhand, items: Longhand): string => {
    const s = valueToString(v(own).value);
    return s === 'auto' ? valueToString((parent.props.get(items) as ResolvedValue).value) : s;
  };
  const justify = self('justify-self', 'justify-items');
  const minHeight = v('min-height');
  const block = keywordOf(v('height')) !== 'auto' ? `height: ${valueToString(v('height').value)}` : keywordOf(minHeight) !== 'auto' && !isZeroLength(minHeight.value) ? `min-height: ${valueToString(minHeight.value)}` : self('align-self', 'align-items') === 'stretch' ? 'align-self: stretch' : null;
  if (justify !== 'stretch' && block !== null) refuse(ratio, 'grid-transfer', `aspect-ratio: ${shown} on ${address}, a grid item with an auto width, ${block} and justify-self: ${justify}, is not laid out yet: the engine does not transfer a grid item's block size through its ratio to its width`, `Give ${address} a width, or justify-self: stretch.`);
  const sides = (['top', 'bottom'] as const).filter((side) => !isZeroLength(v(`padding-${side}`).value) || (!isZeroLength(v(`border-${side}-width`).value) && !['none', 'hidden'].includes(keywordOf(v(`border-${side}-style`)))));
  const wrap = `Give ${address} a width, or put the vertical border and padding on a box inside it.`;
  if (keywordOf(v('box-sizing')) === 'border-box' && sides.length > 0) refuse(ratio, 'grid-border-box', `aspect-ratio: ${shown} on ${address}, a border-box grid item with an auto width and a ${sides.join(' and ')} border or padding, is not laid out yet: the engine does not widen a grid item past its column when its vertical border and padding exceed the height its ratio gives`, wrap);
  else if (sides.length > 0) refuse(ratio, 'grid-content-box', `aspect-ratio: ${shown} on ${address}, a content-box grid item with an auto width and a ${sides.join(' and ')} border or padding, is not laid out yet: the engine does not size the grid's columns by the contribution that border and padding add through the ratio`, wrap);
  const maxHeight = v('max-height');
  if (justify !== 'stretch' && keywordOf(maxHeight) !== 'none') refuse(ratio, 'grid-max-height', `aspect-ratio: ${shown} on ${address}, a grid item with an auto width, max-height: ${valueToString(maxHeight.value)} and justify-self: ${justify}, is not laid out yet: the engine does not transfer a grid item's max-height through its ratio to its width`, `Give ${address} a width, or justify-self: stretch.`);
}

const BORDER_STYLES: readonly Longhand[] = ['border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style'];

/**
 * css-lists-3 §3: the marker a list item generates, named by its list-style-type (or its image), or null when list-style-type and
 * list-style-image are both none, so no ::marker box exists (Blink ListStyleCategory kNone, list_marker.cc; probe family5
 * none-and-empty). Such an item is a block (layout_list_item.h: LayoutListItem is a LayoutBlockFlow).
 */
function listMarkerOf(el: ResolvedElement): string | null {
  const type = (el.props.get('list-style-type') as ResolvedValue).value;
  const image = (el.props.get('list-style-image') as ResolvedValue).value;
  if (image.kind !== 'keyword' || image.value !== 'none') return valueToString(image);
  return type.kind === 'keyword' && type.value === 'none' ? null : valueToString(type);
}

/**
 * T151 R14: why GEN-c does not draw a list item's marker for a target, or null when it does. The web keeps Chrome's own marker for
 * every R14 type; iOS and Android draw outside disc and square symbols (paint-aa's oval and rect fills, proven pixel-exact by the
 * GEN-P oracle) and text markers as a text view in the marker box. Email keeps the GEN-b refusal.
 */
function markerRefusal(el: ResolvedElement, ancestors: readonly ResolvedElement[], target: string): string | null {
  const type = markerTypeOf((el.props.get('list-style-type') as ResolvedValue).value);
  if (type.kind === 'refused') return type.reason;
  if (target === 'email') return 'Dragon draws markers from the GEN-c package on the web, iOS and Android only';
  if (keywordOf(el.props.get('list-style-position') as ResolvedValue) !== 'outside') return 'an inside marker is not supported yet (::marker and inside markers, GEN-d6)';
  if (target === 'web' || type.kind !== 'type') return null;
  if (type.type.kind === 'style' && type.type.name === 'circle') return 'a circle marker is a 1 device px hairline (Skia SkScan_Antihair), which Dragon does not draw on iOS and Android yet';
  if (type.type.kind !== 'style' || (type.type.name !== 'disc' && type.type.name !== 'square')) {
    const why = textMarkerRefusal(el, ancestors);
    if (why !== null) return why;
  }
  const ox = keywordOf(el.props.get('overflow-x') as ResolvedValue);
  const oy = keywordOf(el.props.get('overflow-y') as ResolvedValue);
  if (ox !== 'visible' || oy !== 'visible') return `overflow: ${ox} ${oy} on a list item clips its outside marker in a way Dragon has not proven on iOS and Android`;
  const first = el.children.find((c): c is ResolvedElement => c.kind === 'element' && keywordOf(c.props.get('display') as ResolvedValue) !== 'none' && keywordOf(c.props.get('position') as ResolvedValue) !== 'absolute');
  if (first !== undefined && ['grid', 'inline-grid'].includes(keywordOf(first.props.get('display') as ResolvedValue))) return `its first child ${first.element.address} is a grid container, whose first baseline the marker would align with (GEN-c2 after G1)`;
  return null;
}

/**
 * Why iOS and Android do not draw a list item's text marker ("1. ", "a. ", a string) as an Ahem text view in its marker box
 * (native-program.ts), or null. The marker text inherits the item's text properties; those the view would not draw are refused.
 */
function textMarkerRefusal(el: ResolvedElement, ancestors: readonly ResolvedElement[]): string | null {
  const v = (p: Longhand): ResolvedValue => el.props.get(p) as ResolvedValue;
  if (keywordOf(v('direction')) === 'rtl') return 'a text marker in a right-to-left list item is reordered by the bidi algorithm (UAX #9), which Dragon does not draw on iOS and Android yet';
  const family = v('font-family').value;
  if (!(family.kind === 'family' && family.value === 'Ahem')) return `its text marker is in font-family: ${valueToString(family)}, and iOS and Android draw marker text in Ahem only`;
  for (const p of ['letter-spacing', 'word-spacing'] as const) if (wordSpaced(v(p))) return `${p}: ${valueToString(v(p).value)} reaches its text marker, which the engine lays out without spacing`;
  if (valueToString(v('text-shadow').value) !== 'none') return `text-shadow: ${valueToString(v('text-shadow').value)} reaches its text marker, which Dragon does not draw on iOS and Android`;
  if (keywordOf(v('-webkit-text-fill-color')) !== 'currentcolor') return `-webkit-text-fill-color: ${valueToString(v('-webkit-text-fill-color').value)} reaches its text marker, which Dragon paints in color`;
  if (!isZeroLength(v('-webkit-text-stroke-width').value)) return `-webkit-text-stroke-width: ${valueToString(v('-webkit-text-stroke-width').value)} reaches its text marker, which Dragon does not stroke`;
  const decorated = [...ancestors, el].find((a) => valueToString((a.props.get('text-decoration-line') as ResolvedValue).value) !== 'none');
  if (decorated !== undefined) return `text-decoration-line on ${decorated.element.address} may decorate its text marker, which no Chrome case proves on iOS and Android`;
  return null;
}

/** A font-size calculation whose type reduces to a percentage, which Chrome's ConvertFontSize treats as a percentage. */
function isPercentFontSizeMath(v: CssValue): boolean {
  if (!isMathValue(v) || v.kind !== 'other') return false;
  const context = mathContextFor('font-size');
  if ('refused' in context) return false;
  const parsed = parseMath(v.text, context);
  return parsed.ok && isPercentMath(parsed.node);
}

/** Chrome's font-relative length units but rem (CSSPrimitiveValue::IsFontRelativeLength): a font-size in them keeps the parent's absoluteness. */
const PARENT_RELATIVE_FONT_UNITS: ReadonlySet<string> = new Set(['em', 'ex', 'rex', 'ch', 'rch', 'ic', 'ric', 'lh', 'rlh', 'cap', 'rcap']);

// css-cascade-5 §6.3: Chrome's UA defaults that the captured tables do not model. A tag inside an ancestor a UA rule keys on
// (nested lists), display: list-item (its ::marker box), UA border styles without a proof (hr's inset), a UA font size Chrome's
// minimum logical font size clamps, and text without a real bundled face that Chrome draws in synthetic bold and oblique together
// (Ahem under b in em, or an author weight of 600 and up with italic), or whose synthetic bold sits in a line that may end in an ellipsis.
function checkUserAgentDefaults(root: ResolvedElement, targets: readonly string[], ua: UaDataset, diagnostics: Diagnostic[], reported: Set<string>, realFaceAt: (address: string) => boolean, faults: GenBFaults & TxtWFaults & TxtFsFaults): void {
  const propagated = propagatedFrom(root);
  const once = (id: string, push: () => void): void => {
    if (reported.has(id)) return;
    reported.add(id);
    push();
  };
  const perTarget = (el: ResolvedElement, what: string, message: string, manual: string): void => {
    const origin = el.element.node.origin;
    for (const t of targets) once(`${t}|ua-${what}|${el.element.address}`, () => diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message, manual, basis: 'computed-value' })));
  };
  // Chrome's FontSize::GetComputedSizeFromSpecifiedSize: the clamp applies unless an authored px size is in the chain.
  const walk = (el: ResolvedElement, ancestors: readonly ResolvedElement[], parentAbsolute: boolean, hidden: boolean): void => {
    const tag = el.element.tag;
    const here = hidden || keywordOf(el.props.get('display') as ResolvedValue) === 'none';
    const size = el.props.get('font-size') as ResolvedValue;
    // A percentage (a calculation whose type is a percentage alone among them), smaller, larger and a font-relative length other
    // than rem (em, ex, ch, ic, lh, cap and their root forms) keep the parent's absoluteness; any other length and math function are absolute (style_builder_converter.cc ConvertFontSize,
    // 928-974); an <absolute-size> keyword is never absolute.
    const declared = size.origin === 'author' ? size.declared : null;
    const relative = declared !== null && (declared.kind === 'percentage' || isPercentFontSizeMath(declared) || (declared.kind === 'keyword' && (declared.value === 'smaller' || declared.value === 'larger')) || (declared.kind === 'length' && PARENT_RELATIVE_FONT_UNITS.has(declared.unit.toLowerCase())));
    const absolute = relative || size.origin === 'inherited' || size.origin === 'user-agent' ? parentAbsolute : declared !== null && (declared.kind === 'length' || isMathValue(declared));
    const keyed = uaRows(ua, uaTagOf(tag, el.element.attributes.get('type'), isDisabled([...ancestors.map((a) => a.element), el.element]))).contexts;
    const ancestor = [...ancestors].reverse().find((a) => keyed.includes(a.element.tag));
    // resolve.ts applyNestedLists models html.css's nested-list rules.
    const modelled = nestedListContext(tag, ancestors.map((a) => a.element)) !== '';
    if (ancestor !== undefined && !modelled) {
      once(`ua-context|${el.element.address}`, () => diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ELEMENT', {
        origin: el.element.node.origin,
        message: `<${tag}> ${el.element.address} inside <${ancestor.element.tag}> ${ancestor.element.address}: Chrome's user-agent stylesheet has a rule for <${tag}> inside <${keyed.join('>, <')}> (for example nested lists lose their block margins) that Dragon's captured defaults do not model`,
        manual: `Use a div in place of <${tag}> ${el.element.address}, or move it out of <${ancestor.element.tag}> ${ancestor.element.address}.`,
      })));
    }
    if (!here) {
      const display = keywordOf(el.props.get('display') as ResolvedValue);
      if (display === 'list-item') {
        const marker = listMarkerOf(el);
        if (marker === null && faults.listItemNoneMarkerRefused) {
          perTarget(el, 'list-item', `display: list-item on <${tag}> ${el.element.address} generates a none marker (::marker, css-lists-3 §3), which Dragon draws from the GEN-c package`, `Set list-style: none on ${el.element.address} or its list, or set display: block.`);
        }
        if (marker !== null && !faults.listItemDiscAccepted) {
          for (const t of targets) {
            const why = markerRefusal(el, ancestors, t);
            if (why === null) continue;
            once(`${t}|ua-list-item|${el.element.address}`, () => diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: el.element.node.origin, target: t, message: `display: list-item on <${tag}> ${el.element.address} generates a ${marker} marker (::marker, css-lists-3 §3): ${why}`, manual: `Set list-style: none on ${el.element.address} or its list, or set display: block.`, basis: 'computed-value' })));
          }
        }
      }
      const inset = BORDER_STYLES.filter((p) => {
        const v = el.props.get(p) as ResolvedValue;
        return v.origin === 'user-agent' && !['none', 'hidden', 'solid'].includes(keywordOf(v));
      });
      if (inset.length > 0) {
        const style = keywordOf(el.props.get(inset[0] as Longhand) as ResolvedValue);
        perTarget(el, 'border-style', `${inset.join(', ')}: ${style} on <${tag}> ${el.element.address} comes from Chrome's user-agent stylesheet, and no fixture proves how a target draws border-style: ${style}`, `Set border-style: solid (or none) on <${tag}> ${el.element.address}.`);
      }
      if (size.origin === 'user-agent' && size.value.kind === 'length' && size.value.unit === 'px' && size.value.value < ua.minimumLogicalFontSize && !parentAbsolute) {
        perTarget(el, 'font-size', `font-size: ${valueToString(size.value)} on <${tag}> ${el.element.address} comes from Chrome's user-agent stylesheet and is below Chrome's minimum logical font size (${ua.minimumLogicalFontSize}px), which Chrome clamps depending on the device pixel ratio`, `Set a px font-size on <${tag}> ${el.element.address} or one of its ancestors.`);
      }
      if (relative && !faults.keywordMinimumUnchecked && size.value.kind === 'length' && size.value.unit === 'px' && size.value.value < ua.minimumLogicalFontSize && !parentAbsolute) {
        perTarget(el, 'font-size', `font-size: ${valueToString(size.value)} on <${tag}> ${el.element.address} is below Chrome's minimum logical font size (${ua.minimumLogicalFontSize}px) and has no px size above it, which Chrome clamps depending on the device pixel ratio`, `Set a px font-size on <${tag}> ${el.element.address} or one of its ancestors.`);
      }
    }
    if (!here) {
      for (const property of ['font-weight', 'font-style'] as const) {
        const v = el.props.get(property) as ResolvedValue;
        if (v.origin === 'inherited' || !isRefusedMath(v.value)) continue;
        // Web hands the calculation to Chrome; native targets need its computed value to pick and measure the face.
        for (const t of targets.filter((x) => x === 'ios' || x === 'android')) {
          once(`${t}|font-math|${property}|${el.element.address}`, () => diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
            origin: el.element.node.origin,
            target: t,
            message: `${property}: ${valueToString(v.value)} on <${tag}> ${el.element.address} is a calculation Dragon does not compute, and ${t} needs the computed ${property} to choose and measure the face`,
            manual: `Write ${property} on <${tag}> ${el.element.address} as a keyword or a number.`,
            basis: 'computed-value',
          })));
        }
      }
    }
    const synthetic = here ? [] : syntheticTextFont(el);
    // TXT-W: native draws Ahem's synthetic bold (native-program.ts synthetic-bold) but for a line-ending ellipsis, which Chrome draws in
    // the block container's font while native draws it in the text's own paint.
    const ellipsisBlock = here || synthetic.length > 0 ? undefined : ellipsisBlockOf([...ancestors, el], propagated);
    if (ellipsisBlock !== undefined && (synthesizesBold(el.props) || synthesizesBold(ellipsisBlock.props))) {
      for (const c of el.children) {
        if (c.kind !== 'text' || realFaceAt(c.node.address)) continue;
        for (const t of targets.filter((x) => x === 'ios' || x === 'android')) {
          once(`${t}|ua-font|${c.node.address}`, () => diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_FONT', {
            origin: c.node.node.origin,
            target: t,
            message: `text ${c.node.address} (font-weight ${serializeFontWeight(textFontOfProps(el.props).weight)}) is inside <${ellipsisBlock.element.tag}> ${ellipsisBlock.element.address} (font-weight ${serializeFontWeight(textFontOfProps(ellipsisBlock.props).weight)}), whose lines may end in an ellipsis, and Chrome draws one of them in synthetic bold; Chrome draws the ellipsis in the block's own font, ${t} in the text's paint, and no fixture proves a synthetic-bold ellipsis`,
            manual: `Give ${c.node.address} and ${ellipsisBlock.element.address} a font-weight below 600, or remove text-overflow: ellipsis and -webkit-line-clamp from ${ellipsisBlock.element.address}.`,
          })));
        }
      }
    }
    // TXT-W: Chrome composites each fake-bold glyph on its own (Skia draws a glyph mask per glyph), so where a translucent colour's
    // emboldened glyphs overlap the overlap is darker; the iOS view composites the whole run in one transparency layer, and no fixture
    // proves a translucent synthetic bold on either target.
    if (!here && synthetic.length === 0 && synthesizesBold(el.props)) {
      for (const c of el.children) {
        if (c.kind !== 'text' || realFaceAt(c.node.address)) continue;
        const fill = glyphFill(el);
        if (fill.alpha === 0 || fill.alpha === 255) continue;
        for (const t of targets.filter((x) => x === 'ios' || x === 'android')) {
          once(`${t}|ua-font|${c.node.address}`, () => diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_FONT', {
            origin: c.node.node.origin,
            target: t,
            message: `text ${c.node.address} (font-weight ${serializeFontWeight(textFontOfProps(el.props).weight)}) is drawn in synthetic bold in the translucent colour ${serializeColor(fill)}; Chrome composites each emboldened glyph on its own, so overlapping glyphs blend darker, and no fixture proves a translucent synthetic bold on ${t}`,
            manual: `Give ${c.node.address} an opaque colour, or a font-weight below 600.`,
          })));
        }
      }
    }
    if (synthetic.length > 0) {
      const chain = [...ancestors, el];
      const sources = synthetic.map(({ property, text }) => {
        const setter = [...chain].reverse().find((a) => (a.props.get(property) as ResolvedValue).origin !== 'inherited') ?? (chain[0] as ResolvedElement);
        const origin = (setter.props.get(property) as ResolvedValue).origin;
        const where = origin === 'user-agent' ? "Chrome's user-agent stylesheet" : origin === 'author' ? 'the author\'s style' : `its ${origin} value`;
        return `${property}: ${text} from ${where} on <${setter.element.tag}> ${setter.element.address}`;
      });
      for (const c of el.children) {
        // TXT1a-2: a real bundled face at the computed weight and style draws it (synthesis is refused as DRAGON_SYNTHETIC_FONT_STYLE).
        if (c.kind !== 'text' || realFaceAt(c.node.address)) continue;
        // Web synthesizes both itself; native draws each alone, and Skia strokes the sheared outline when both apply.
        for (const t of targets.filter((x) => x === 'ios' || x === 'android')) {
          once(`${t}|ua-font|${c.node.address}`, () => diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_FONT', {
            origin: c.node.node.origin,
            target: t,
            message: `text ${c.node.address} inherits ${sources.join(', and ')}; ${t} cannot draw this text, where Chrome synthesizes the bold and the oblique together, stroking the sheared outline, which no fixture proves on ${t}`,
            manual: `Give ${c.node.address} a font-weight below 600 or a font-style below oblique 14deg, or a font family with a bundled face of that weight and style.`,
          })));
        }
      }
    }
    for (const c of el.children) if (c.kind === 'element') walk(c, [...ancestors, el], absolute, here);
  };
  walk(root, [], false, false);
}

/**
 * The computed font-weight and font-style when Chrome synthesizes both the bold (600 and up) and the oblique (slope 14 and up) over a
 * single regular face, where font-synthesis allows them. Each alone is drawn natively (native-program.ts synthetic-bold and
 * synthetic-oblique); Skia strokes the sheared outline, which no fixture proves yet.
 */
function syntheticTextFont(el: ResolvedElement): { readonly property: 'font-weight' | 'font-style'; readonly text: string }[] {
  const font = textFontOfProps(el.props);
  const allowed = synthesisAllowedOf(el.props);
  const slope = font.style.kind === 'italic' ? 14 : font.style.kind === 'oblique' ? font.style.degrees : 0;
  if (!allowed.style || slope < 14 || !synthesizesBold(el.props)) return [];
  return [{ property: 'font-weight', text: serializeFontWeight(font.weight) }, { property: 'font-style', text: serializeFontStyle(font.style) }];
}

/**
 * The block whose ellipsis may end a line of el's own text, given [...ancestors, el]: the block container whose inline formatting
 * context lays the text out (el, or its nearest ancestor that is no inline box or display: contents) when its text-overflow is not
 * clip and it truncates its own lines (truncatesOwnLines, checkTextOverflow's rule), or under a -webkit-line-clamp container, which
 * may clamp a line of that block. Chrome draws the ellipsis in that block's font.
 */
function ellipsisBlockOf(chain: readonly ResolvedElement[], propagated: ResolvedElement | null): ResolvedElement | undefined {
  const outward = [...chain].reverse();
  const container = outward.find((e) => !isInlineBox(e) && displayKeyword(e) !== 'contents');
  if (container !== undefined && valueToString((container.props.get('text-overflow') as ResolvedValue).value) !== 'clip' && truncatesOwnLines(container, propagated)) return container;
  // A line-clamp ellipsis ends a line of whichever block holds it, in that block's font.
  return outward.some((e) => lineClampOf(e) > 0) ? container : undefined;
}

/** The support profile each target is checked against, or null when the profiles are not enforced. */
export type ProfileOf = ((target: string) => SupportProfile) | null;

// css-properties-values-api-1 §2: a typed registered property holding var() is computed on each element after substitution; a
// value Dragon cannot compute there (registered.ts refuses one without var() at parse time) is refused once per declaration.
function checkRegisteredSubstitution(el: ResolvedElement, diagnostics: Diagnostic[], reported: Set<string>): void {
  for (const [d, message] of customRefusalsOf(el)) {
    const span = d.valueSpan;
    const id = `registered|${span.source.uri}|${span.start}|${message}`;
    if (reported.has(id)) continue;
    reported.add(id);
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(span), message, manual: 'Give the custom properties it reads values Dragon supports for its registered syntax.', basis: 'computed-value' }));
  }
}

// css-variables-1 §3.1: a value that only exists after var() substitution was never seen by the declared-value check. A grammar-valid
// result Dragon cannot express is refused for every target, and a result whose feature no row of the target's profile proves in any
// context is refused for that target (the contextual check reports the proven-elsewhere case).
function checkSubstitution(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, profileOf: ProfileOf, fonts: FamilyKeyContext): void {
  for (const p of LONGHANDS) {
    const v = el.props.get(p) as ResolvedValue;
    const sub = v.substitution;
    if (sub === undefined) continue;
    const span = sub.source.valueSpan;
    if (sub.refusal !== null) {
      const id = `substitution|${span.source.uri}|${span.start}|${sub.refusal}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin: authored(span), message: sub.refusal, manual: 'Give the custom properties it reads values Dragon supports for this property.', basis: 'computed-value' }));
      continue;
    }
    if (v.declared === null || profileOf === null) continue;
    const feature = featureOf(p, v.declared, fonts);
    // project.ts checkCaseFonts reports an unmapped family once, as DRAGON_FONT_UNMAPPED_FAMILY (as checkValues leaves it to checkFamilies).
    if (feature === 'font-family:<unmapped>') continue;
    for (const t of targets) {
      const profile = profileOf(t);
      if (provenContexts(profile, feature).length > 0) continue;
      // BROWSER-ONLY: analysis/scroll-containment.ts reports the computed value on native as browser-only.
      if (t !== 'web' && browserOnlyEntry(p) !== null) continue;
      const id = `${t}|substitution|${span.source.uri}|${span.start}|${feature}`;
      if (reported.has(id)) continue;
      reported.add(id);
      const shown = sub.invalid ? 'is invalid at computed-value time, so it behaves as unset' : `substitutes to ${valueToString(v.declared)}`;
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin: authored(span),
        target: t,
        message: `${p}: ${sub.source.text} ${shown} on ${el.element.address}; ${feature} is unsupported (support profile ${profile.revision})`,
        manual: `Give the custom properties it reads values ${t} supports for ${p}.`,
        basis: 'computed-value',
      }));
    }
  }
}

/** Walks one resolved case and records the refusals above; reported deduplicates them across cases. Text in a display: none
 * subtree is never laid out (CSS2 §9.2.4), so only the overflow check reaches it. fonts keys a substituted font-family as usedKeys does. */
/**
 * REPL-a: a replaced element is laid out as a block-level box in normal flow or as a flex item, and (RF-INL) as an atomic inline
 * with display inline or inline-block. An absolutely positioned one waits for the CSS 2.2 §10.3.8 / §10.6.5 sizing the engine does
 * not run yet.
 */
function checkReplaced(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const display = el.props.get('display') as ResolvedValue;
  const position = el.props.get('position') as ResolvedValue;
  const tag = el.element.tag;
  const refuse = (v: ResolvedValue, what: string, message: string, manual: string): void => {
    const origin = v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan);
    for (const t of targets) {
      const id = `${t}|replaced-${what}|${el.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message, manual, basis: 'computed-value' }));
    }
  };
  const d = keywordOf(display);
  // RF-INL: display inline or inline-block makes an atomic inline, laid out on its block container's lines (checkInline).
  if (d !== 'block' && d !== 'inline' && d !== 'inline-block') {
    refuse(display, 'display', `display: ${valueToString(display.value)} on <${tag}> ${el.element.address} is not supported on a replaced element; only block-level replaced boxes and flex items are laid out`, `Set display: block on <${tag}> ${el.element.address}.`);
  }
  const pos = keywordOf(position);
  if (pos !== 'static' && pos !== 'relative') {
    refuse(position, 'position', `position: ${pos} on <${tag}> ${el.element.address} is not supported on a replaced element yet (CSS 2.2 §10.3.8, §10.6.5)`, `Position a wrapper element and keep <${tag}> ${el.element.address} in its flow.`);
  }
  refuseSizeKeywords(el, `on the replaced <${tag}>`, `Use a length, a percentage or auto on <${tag}> ${el.element.address}, or size a wrapper element with the keyword.`, targets, diagnostics, reported);
}

/**
 * SVG-a1: an <svg> with a viewBox and an auto width or height is sized from the viewBox ratio and the available width, which the
 * engine does not do for a replaced box without a natural size yet (package SVG-ratio). A shape's geometry comes from its
 * attributes only: a CSS width, height or transform on it, which Chrome would apply as a geometry property, is refused, and so is
 * a percentage stroke-width, stroke-dasharray or stroke-dashoffset (relative to the viewport diagonal).
 */
function checkSvg(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const refuse = (what: string, origin: Diagnostic['origin'], message: string, manual: string, on: readonly string[] = targets): void => {
    for (const t of on) {
      const id = `${t}|svg-${what}|${el.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message, manual, basis: 'computed-value' }));
    }
  };
  const tag = el.element.tag;
  const native = targets.filter((t) => t !== 'web');
  for (const p of ['fill', 'stroke'] as const) {
    const v = el.props.get(p) as ResolvedValue;
    const why = svgPaintRefusal(p, v.value);
    if (why !== null) refuse(p, v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan), `${p}: ${valueToString(v.value)} on <${tag}> ${el.element.address} is unsupported: ${why}`, `Give ${p} a colour or none.`);
  }
  // SVG-inert: a shape draws no marker, so only marker none compiles; markers are inherited, so the shape's own value is checked.
  for (const p of ['marker-start', 'marker-mid', 'marker-end'] as const) {
    const v = el.props.get(p) as ResolvedValue;
    const why = svgPaintRefusal(p, v.value);
    if (why !== null) refuse(p, v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan), `${p}: ${valueToString(v.value)} on <${tag}> ${el.element.address} is unsupported: ${why}`, `Give ${p} none.`);
  }
  const sw = el.props.get('stroke-width') as ResolvedValue;
  for (const p of ['stroke-width', 'stroke-dasharray', 'stroke-dashoffset'] as const) {
    const v = el.props.get(p) as ResolvedValue;
    const why = svgPercentageRefusal(p, v.value);
    if (why !== null) refuse(p, v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan), `${p}: ${valueToString(v.value)} on <${tag}> ${el.element.address} is unsupported: ${why}`, `Give ${p} in px or as numbers.`);
  }
  if (tag === 'svg') {
    const auto = (['width', 'height'] as const).filter((p) => keywordOf(el.props.get(p) as ResolvedValue) === 'auto');
    if (el.element.attributes.has('viewBox') && auto.length > 0) {
      refuse('ratio', el.element.node.origin, `<svg> ${el.element.address} has a viewBox and ${auto.join(' and ')} auto: sizing from the viewBox ratio is not built yet (package SVG-ratio)`, `Give <svg> ${el.element.address} a width and a height, as attributes or in CSS.`);
    }
    // SVG-a2: native clips the shapes to the svg's box (emit/paint/image.ts), as Chrome does at the UA's overflow: hidden only.
    for (const p of ['overflow-x', 'overflow-y'] as const) {
      const v = el.props.get(p) as ResolvedValue;
      if (keywordOf(v) === 'hidden') continue;
      refuse('overflow', v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan), `${p}: ${valueToString(v.value)} on <svg> ${el.element.address} is not supported on native: Chrome paints its shapes past the box, and native clips them to it until the SVG structure package SVG-b`, `Leave overflow on <svg> ${el.element.address} at hidden.`, native);
    }
    // Native paints the shapes as the <svg>'s own paint, which its visibility gates (lower/paint/visibility.ts), so a shape Chrome
    // paints inside a hidden <svg> is refused there.
    const visibility = el.props.get('visibility') as ResolvedValue;
    if (keywordOf(visibility) !== 'visible') {
      for (const c of el.children) {
        if (c.kind !== 'element' || !isSvgShapeTag(c.element.tag) || keywordOf(c.props.get('display') as ResolvedValue) === 'none' || !svgShapePainted(c)) continue;
        const v = c.props.get('visibility') as ResolvedValue;
        refuse(`visible-${c.element.address}`, v.declaration === null ? c.element.node.origin : authored(v.declaration.valueSpan), `<${c.element.tag}> ${c.element.address} is visible inside <svg> ${el.element.address}, whose visibility is ${valueToString(visibility.value)}: Chrome paints the shape, and native hides it with the <svg> until the SVG structure package SVG-b`, `Give <svg> ${el.element.address} visibility: visible, and hide the shapes that should not show.`, native);
      }
    }
    return;
  }
  // SVG-a2: native draws a shape opaque (lower/paint/image.ts carries geometry and paints only), or not at all where Chrome paints
  // nothing (svgShapePainted: hidden, or opacity 0), so a shape Chrome fades is refused there.
  const opacity = el.props.get('opacity') as ResolvedValue;
  const alpha = opacityOf(opacity.value);
  if (alpha !== 0 && alpha !== 1 && keywordOf(el.props.get('visibility') as ResolvedValue) === 'visible') {
    refuse('opacity', opacity.declaration === null ? el.element.node.origin : authored(opacity.declaration.valueSpan), `opacity: ${valueToString(opacity.value)} on <${tag}> ${el.element.address} is not supported on native: a shape is drawn opaque or not at all there until the SVG structure package SVG-b`, `Set opacity on the <svg>, or give <${tag}> ${el.element.address} opacity 0 or 1.`, native);
  }
  // SVG-stroke: a calculation Dragon cannot fold to a number (typed division) keeps its refused text, which the shape cannot draw.
  const miter = el.props.get('stroke-miterlimit') as ResolvedValue;
  if (isRefusedMath(miter.value)) {
    refuse('stroke-miterlimit', miter.declaration === null ? el.element.node.origin : authored(miter.declaration.valueSpan), `stroke-miterlimit: ${valueToString(miter.value)} on <${tag}> ${el.element.address} is unsupported`, 'Write stroke-miterlimit as a number, or a calculation of numbers.');
  }
  // SVG-stroke: a round or square cap on a zero-length subpath (svgZeroLengthSubpath) is a dot or square in Chrome, oriented as
  // SVG 2 §13.6.6 says; native orients it by its own rules, so a stroked shape with one is refused there.
  const cap = el.props.get('stroke-linecap') as ResolvedValue;
  const stroked = keywordOf(el.props.get('stroke') as ResolvedValue) !== 'none' && !((sw.value.kind === 'length' || sw.value.kind === 'number') && sw.value.value === 0);
  const shape = shapeOf(el);
  if (keywordOf(cap) !== 'butt' && stroked && shape !== null && svgZeroLengthSubpath(shape)) {
    refuse('zero-length-cap', cap.declaration === null ? el.element.node.origin : authored(cap.declaration.valueSpan), `stroke-linecap: ${valueToString(cap.value)} on <${tag}> ${el.element.address}, whose path has a zero-length subpath, is not supported on native: Chrome draws its cap as a dot or square that native does not orient the same way yet`, `Give <${tag}> ${el.element.address} stroke-linecap: butt, or draw the dot as a <circle>.`, native);
  }
  // SVG-dash: a calculated stroke-dashoffset keeps its text (values.ts), which the shape's dash phase cannot use yet.
  const dashOffset = el.props.get('stroke-dashoffset') as ResolvedValue;
  if (dashOffset.value.kind === 'other') {
    refuse('dashoffset-calc', dashOffset.declaration === null ? el.element.node.origin : authored(dashOffset.declaration.valueSpan), `stroke-dashoffset: ${valueToString(dashOffset.value)} on <${tag}> ${el.element.address} is unsupported: a calculated stroke-dashoffset is not resolved yet (package SVG-units)`, 'Give stroke-dashoffset in px or as a number.');
  }
  // SVG-dash: a dashed stroke starts at the shape's first point and runs in its direction. A circle's is Skia's oval start in
  // Chrome and the platform's ellipse start on native, which nothing proves the same yet; and a zero-length dash with a round or
  // square cap is a dot or square, which native orients by its own rules (as a zero-length subpath's, above).
  const dashValue = el.props.get('stroke-dasharray') as ResolvedValue;
  const dashes = dashArrayOf(dashValue.value);
  const dashed = stroked && dashes !== 'percentage' && dashes.reduce((a, b) => a + b, 0) > 0;
  const dashOrigin = dashValue.declaration === null ? el.element.node.origin : authored(dashValue.declaration.valueSpan);
  if (dashed && tag === 'circle') {
    refuse('dash-circle', dashOrigin, `stroke-dasharray: ${valueToString(dashValue.value)} on <circle> ${el.element.address} is not supported on native: where the dashes of a circle start is not proven against Chrome yet`, `Draw the circle as a <path> to dash it, or remove stroke-dasharray from <circle> ${el.element.address}.`, native);
  }
  if (dashed && keywordOf(cap) !== 'butt' && (dashes as readonly number[]).includes(0)) {
    refuse('dash-zero-cap', dashOrigin, `stroke-dasharray: ${valueToString(dashValue.value)} with stroke-linecap: ${valueToString(cap.value)} on <${tag}> ${el.element.address} is not supported on native: a zero-length dash is a dot or square that native does not orient the same way yet`, `Give every dash a length, or give <${tag}> ${el.element.address} stroke-linecap: butt.`, native);
  }
  // SVG-geometry: a rect's x and y and a circle's cx, cy and r draw the shape (elements/svg.ts shapeOf) when they are user units; a
  // percentage of the viewport and a calculation (whose text values.ts keeps) are not resolved yet; nor are they for SVG-rrect's rx and ry.
  const geometry: readonly SvgGeometryProperty[] = tag === 'rect' ? ['x', 'y', 'rx', 'ry'] : tag === 'circle' ? ['cx', 'cy', 'r'] : [];
  for (const p of geometry) {
    const v = el.props.get(p) as ResolvedValue;
    if (svgGeometryOf(el, p) !== null) continue;
    const of = p === 'cx' || p === 'x' || p === 'rx' ? 'the viewport width' : p === 'cy' || p === 'y' || p === 'ry' ? 'the viewport height' : 'the normalized viewport diagonal';
    const why = v.value.kind === 'percentage' ? `a percentage ${p} is relative to ${of}, which is not built yet (package SVG-units)` : `a calculated ${p} is not resolved yet (package SVG-units)`;
    refuse(p, v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan), `${p}: ${valueToString(v.value)} on <${tag}> ${el.element.address} is unsupported: ${why}`, `Give ${p} in px or as a number.`);
  }
  for (const p of ['width', 'height', 'transform', 'translate', 'rotate', 'scale'] as const) {
    const v = el.props.get(p) as ResolvedValue;
    if (v.declaration === null) continue;
    refuse(p, authored(v.declaration.valueSpan), `${p}: ${v.declaration.text} on <${tag}> ${el.element.address} is not supported: a shape's geometry comes from its attributes until the SVG structure package SVG-b`, `Remove the declaration, or set the ${p === 'width' || p === 'height' ? p : 'geometry'} attribute.`);
  }
}

// MASK-CLIP (css-masking-1 §7): Dragon draws a gradient mask-image with every other mask longhand initial or accepted (-webkit-mask-composite's
// source-over, css/properties/mask.ts); any other value is refused for every target where it applies (none is inherited), once per element. With every longhand initial,
// mask-image is none and Chrome applies no mask. A drawn gradient mask is refused on the native targets where the device mask would
// differ from Chrome's (analysis/mask.ts maskRefusal), and inside a box whose transform or composited layer moves its raster
// (masksInside). Planted fault maskLayerAccepted accepts every value.
function checkMask(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, faults: MaskFaults, propagated: ResolvedElement | null, svg: boolean): void {
  if (faults.maskLayerAccepted) return;
  // No target draws a mask on an SVG shape, which has no box view (its <svg> draws it), so a shape takes initial values only.
  const p = MASK_LONGHANDS.find((q) => !(svg ? isAcceptedMask : isDrawnMask)(q, (el.props.get(q) as ResolvedValue).value));
  if (p !== undefined) {
    const id = `mask|${el.element.address}`;
    if (reported.has(id)) return;
    reported.add(id);
    const v = el.props.get(p) as ResolvedValue;
    const origin = v.declaration !== null ? authored(v.declaration.valueSpan) : el.element.node.origin;
    for (const t of targets) {
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin,
        target: t,
        message: svg
          ? `${p}: ${valueToString(v.value)} on <${el.element.tag}> ${el.element.address} is unsupported: Dragon draws no mask on an SVG shape (MASK-CLIP); only the initial value is accepted`
          : `${p}: ${valueToString(v.value)} on <${el.element.tag}> ${el.element.address} is unsupported: Dragon draws only a mask-image of one linear or radial gradient with lengths in px or absolute units (MASK-CLIP), with every other mask longhand at its initial value`,
        manual: `Remove the mask from ${el.element.address}, or set mask-image to one gradient and leave the other mask longhands initial.`,
        basis: 'computed-value',
      }));
    }
    return;
  }
  const g = elementMaskGradient(el);
  if (g === null) return;
  const refusal = maskRefusal(el, g, propagated);
  if (refusal !== null) refuseMask(el, targets, diagnostics, reported, refusal);
}

/** A native refusal of the gradient mask of el, once per target. */
function refuseMask(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, refusal: { readonly fact: string; readonly manual: string }): void {
  const v = el.props.get('mask-image') as ResolvedValue;
  const origin = v.declaration !== null ? authored(v.declaration.valueSpan) : el.element.node.origin;
  for (const t of targets) {
    if (t === 'web') continue;
    const id = `${t}|mask-gradient|${el.element.address}`;
    if (reported.has(id)) continue;
    reported.add(id);
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
      origin,
      target: t,
      message: `mask-image: ${valueToString(v.value)} on <${el.element.tag}> ${el.element.address} is unsupported on ${t}: ${refusal.fact}; ${t} masks the box view and the views inside it with a raster of the gradient`,
      manual: refusal.manual,
      basis: 'computed-value',
    }));
  }
}

/** The masked boxes inside a box whose transform or composited layer moves the raster origin of every mask under it (R4, R13). */
function checkMasksInside(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, faults: MaskFaults, propagated: ResolvedElement | null): void {
  if (faults.maskLayerAccepted) return;
  const transformed = transformsSubtree(el);
  if (!transformed && !compositesSubtree(el, propagated)) return;
  for (const m of masksInside(el)) {
    refuseMask(m, targets, diagnostics, reported, transformed
      ? { fact: `it is inside ${el.element.address}, whose transform is not the identity; Chrome rasterises the mask with the transform in the shader matrix, and the native targets would resample the raster`, manual: `Remove the transform from ${el.element.address}, or move the masked box out of it.` }
      : { fact: `it rasters in the composited layer of ${el.element.address} (will-change, or a scroll container), whose origin starts the dither, which Dragon does not model`, manual: `Remove will-change: transform and opacity, and overflow auto and scroll, from ${el.element.address}, or move the masked box out of it.` });
  }
}

/** One refusal per target, keyed so a cascade of cases reports it once. */
function refuseOn(el: ResolvedElement, v: ResolvedValue | null, what: string, code: 'DRAGON_UNSUPPORTED_VALUE' | 'DRAGON_UNSUPPORTED_FONT', targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, message: string, manual: string): void {
  const origin = v === null || v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan);
  for (const t of targets) {
    const id = `${t}|button-${what}|${el.element.address}`;
    if (reported.has(id)) continue;
    reported.add(id);
    diagnostics.push(code === 'DRAGON_UNSUPPORTED_FONT' ? diagnostic(code, { origin, target: t, message, manual }) : diagnostic(code, { origin, target: t, message, manual, basis: 'computed-value' }));
  }
}

/** FORM-a: on a native target a button, select, checkbox, radio or range is drawn but not interactive, and its view has no control accessibility role yet. */
function noteStaticOnNative(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const tag = el.element.tag;
  const what = tag === 'button' ? `<button> ${el.element.address} needs the app to handle its activation, and screen readers read its label as static text` : tag === 'select' ? `<select> ${el.element.address} shows its compiled option with no picker, and screen readers read its label as static text` : isCheckboxType(el.element.attributes.get('type')) ? `<input type=checkbox> ${el.element.address} needs the app to toggle it (dragonSetCheckboxChecked), and screen readers do not see a checkbox` : isRadioType(el.element.attributes.get('type')) ? `<input type=radio> ${el.element.address} needs the app to keep its checkedness, and screen readers do not see a radio` : `<input type=range> ${el.element.address} shows its compiled value with no thumb drag, and screen readers do not see an adjustable control`;
  for (const t of targets.filter((x) => x === 'ios' || x === 'android')) {
    const id = `${t}|control-static|${el.element.address}`;
    if (reported.has(id)) continue;
    reported.add(id);
    diagnostics.push(diagnostic('DRAGON_CONTROL_STATIC_NATIVE', { origin: el.element.node.origin, target: t, message: `${what} on ${t}: Dragon emits no control behaviour or accessibility role yet` }));
  }
}

/** A range or fieldset as a grid item: the engine places a block or flex button, a select, a text field and a textarea in a grid (grid-control). */
function refuseGridItem(el: ResolvedElement, parentDisplay: string | null, refuse: (v: ResolvedValue | null, what: string, message: string, manual: string) => void): void {
  if (parentDisplay !== 'grid' && parentDisplay !== 'inline-grid') return;
  const tag = el.element.tag;
  refuse(null, 'grid-item', `<${tag}> ${el.element.address} is a grid item, and a form control as a grid item is not supported yet`, `Wrap <${tag}> ${el.element.address} in a div, which becomes the grid item.`);
}

/** The text longhands Chrome's UA button rule resets (html.css), with whether a computed value equals the reset; color's is ButtonText. */
const BUTTON_RESETS: readonly (readonly [Longhand, (v: CssValue, buttonText: Rgba8) => boolean])[] = [
  ['color', (v, t) => v.kind === 'color' && v.value.r === t.r && v.value.g === t.g && v.value.b === t.b && v.value.alpha === t.alpha],
  ['line-height', (v) => v.kind === 'keyword' && v.value === 'normal'],
  ['font-weight', (v) => (v.kind === 'number' && v.value === 400) || (v.kind === 'keyword' && v.value === 'normal')],
  ['letter-spacing', (v) => (v.kind === 'keyword' && v.value === 'normal') || (v.kind === 'length' && v.value === 0)],
  ['word-spacing', (v) => (v.kind === 'keyword' && v.value === 'normal') || (v.kind === 'length' && v.value === 0)],
  ['text-indent', (v) => (v.kind === 'length' || v.kind === 'percentage') && v.value === 0],
  ['text-transform', (v) => v.kind === 'keyword' && v.value === 'none'],
  ['text-shadow', (v) => v.kind === 'keyword' && v.value === 'none'],
  // html.css `font: -webkit-small-control` resets every font longhand the shorthand covers (font-feature-settings and font-variation-settings it does not).
  ['font-style', (v) => v.kind === 'keyword' && v.value === 'normal'],
  ...(['font-variant-caps', 'font-variant-ligatures', 'font-variant-numeric', 'font-variant-east-asian', 'font-variant-alternates', 'font-variant-position', 'font-variant-emoji', 'font-language-override'] as const).map((p): readonly [Longhand, (v: CssValue) => boolean] => [p, (v) => v.kind === 'keyword' && v.value === 'normal']),
  ['font-stretch', (v) => (v.kind === 'percentage' && v.value === 100) || (v.kind === 'keyword' && v.value === 'normal')],
  ['font-kerning', (v) => v.kind === 'keyword' && v.value === 'auto'],
  ['font-optical-sizing', (v) => v.kind === 'keyword' && v.value === 'auto'],
];

/**
 * FORM-a A3: a button is laid out as a block container that centres its contents, or as the flex container its display says,
 * and painted as CSS boxes. RF-INL: an inline-block or inline-flex button is the same box as an atomic inline (Chrome's UA
 * display for a button is inline-block). Refused: a button the platform theme paints (R11, FORM-b); an inline or inline-grid one;
 * an empty inline-flex one; any other display; an absolutely positioned one (the engine's control-out-of-flow); and one whose font
 * is Chrome's UA control font (R13).
 */
function checkButton(el: ResolvedElement, parentDisplay: string | null, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, ua: UaDataset): void {
  const tag = el.element.tag;
  const address = el.element.address;
  const refuse = (v: ResolvedValue | null, what: string, message: string, manual: string, code: 'DRAGON_UNSUPPORTED_VALUE' | 'DRAGON_UNSUPPORTED_FONT' = 'DRAGON_UNSUPPORTED_VALUE'): void =>
    refuseOn(el, v, what, code, targets, diagnostics, reported, message, manual);
  const appearance = el.props.get('appearance') as ResolvedValue;
  if (buttonAppearance(el.props) === 'theme') {
    refuse(appearance, 'theme', `<${tag}> ${address} with appearance: ${valueToString(appearance.value)} and no author background or border is painted by the platform theme (Blink LayoutTheme::IsControlStyled), which waits for the FORM-b package`, `Set appearance: none, or a background or border, on <${tag}> ${address}.`);
  }
  const display = el.props.get('display') as ResolvedValue;
  const d = valueToString(display.value);
  if (d === 'inline-grid' || d === 'inline') {
    refuse(display, 'inline', `display: ${d} on <${tag}> ${address} makes it an inline-level control that RF-INL does not lay out yet (only inline-block and inline-flex buttons are)`, `Set display: inline-block (or block or flex) on <${tag}> ${address}.`);
  } else if (d === 'inline-flex' && !boxKids(el).some((c) => (c.kind === 'element' ? displayKeyword(c) !== 'none' && !['absolute', 'fixed'].includes(keywordOf(c.props.get('position') as ResolvedValue)) : !/^[ \t\n\r\f]*$/.test(c.text)))) {
    // An itemless flex button (css-flexbox-1 §4: no in-flow child, white space only) has Chrome's content-box baseline (html_button_element.cc:76-80), not the engine's margin box.
    refuse(display, 'inline', `display: inline-flex on the empty <${tag}> ${address} synthesizes its baseline at its content box, which Dragon does not lay out for a flex button`, `Use display: inline-block on <${tag}> ${address}, or give it content.`);
  } else if (d === 'inline-block' && lastBaselineSource(el) === 'flex') {
    refuse(display, 'inline', `<${tag}> ${address} is an inline-block button whose last baseline would come from a flex or grid container inside it, which Dragon does not lay out (CSS2 §10.8.1)`, `Use display: inline-flex (or block or flex) on <${tag}> ${address}, or end it with text.`);
  } else if (d !== 'block' && d !== 'flex' && d !== 'inline-block' && d !== 'inline-flex') {
    refuse(display, 'display', `display: ${d} on <${tag}> ${address} is not supported on a button; only block, flex, inline-block and inline-flex buttons are laid out`, `Set display: block (or flex) on <${tag}> ${address}.`);
  }
  const position = el.props.get('position') as ResolvedValue;
  const pos = keywordOf(position);
  // Chrome sizes a block-level flex button in block flow to its content, as it does a block one (Dragon's button-block), but
  // the engine lays out a flex button as a plain flex container, which would stretch.
  const width = el.props.get('width') as ResolvedValue;
  const inBlockFlow = parentDisplay !== null && parentDisplay !== 'flex' && parentDisplay !== 'inline-flex' && parentDisplay !== 'grid' && parentDisplay !== 'inline-grid';
  if (d === 'flex' && inBlockFlow && keywordOf(width) === 'auto') {
    refuse(width, 'flex-width', `<${tag}> ${address} is a flex button with an auto width in block flow, which Chrome sizes to its content; Dragon lays out a flex button as a plain flex container, which would stretch`, `Set a width on <${tag}> ${address}, use display: block, or make it a flex item.`);
  }
  if (pos === 'absolute' || pos === 'fixed') {
    refuse(position, 'position', `position: ${pos} on <${tag}> ${address} is not supported on a form control yet`, `Position a wrapper element and keep <${tag}> ${address} in its flow.`);
  }
  noteStaticOnNative(el, targets, diagnostics, reported);
  refuseScrollInControl(el, el, targets, diagnostics, reported);
  // The UA reset rows are not captured yet (#78's inherited-reset capture), so a button inheriting anything but the reset is refused.
  const buttonText = parseComputedColor(ua.systemColors['ButtonText'] ?? '');
  if (buttonText === null) throw new Error(`the ${ua.platform} UA dataset has no ButtonText colour`);
  for (const [p, isReset] of BUTTON_RESETS) {
    const v = el.props.get(p) as ResolvedValue;
    // revert and revert-layer roll back to the UA rule Dragon lacks, so Dragon resolves them to the inherited value too.
    const reverted = v.declared !== null && v.declared.kind === 'keyword' && (v.declared.value === 'revert' || v.declared.value === 'revert-layer');
    if ((v.origin !== 'inherited' || v.declaration !== null) && !reverted) continue;
    if (isReset(v.value, buttonText)) continue;
    const how = reverted ? `resolves ${p}: ${valueToString(v.declared as CssValue)} to ${valueToString(v.value)}` : `inherits ${p}: ${valueToString(v.value)}`;
    refuse(v, `reset-${p}`, `<${tag}> ${address} ${how}, which Chrome's user-agent button rule resets; Dragon does not model that reset yet`, `Set ${p} on <${tag}> ${address} to a value (inherit is fine).`);
  }
  const family = el.props.get('font-family') as ResolvedValue;
  if (family.origin === 'user-agent') {
    refuse(family, 'font', `<${tag}> ${address} uses Chrome's user-agent control font (${valueToString(family.value)}), which the font map does not pin`, `Set font: inherit (or a font-family) on <${tag}> ${address}.`, 'DRAGON_UNSUPPORTED_FONT');
  }
}

/**
 * FORM-b: a single-line text field (text, email, url, tel and an unknown or missing type) is laid out as its UA shadow tree, the
 * inner editor and placeholder (resolve.ts), and painted as CSS boxes once its used appearance is none (the devolve probe:
 * appearance: none, or an author background or border). Refused: a themed field; a password field (Chrome masks its text with
 * the font's bullet, which no fixture proves); any display but block or inline-block; an inline-block field off the baseline
 * or right to left (checkInlineTextField); an absolutely positioned one or a grid item; one whose font is Chrome's UA control
 * font; on iOS and Android an input (a search field among them) or textarea outside Ahem whose used width may read its intrinsic
 * width (checkFieldWidth); on iOS and Android a right-to-left search field; and on iOS and Android an
 * editable field, as Dragon has no caret or keyboard input there yet (the FORM-b editing slice), unless the host edits a
 * single-line field (hostEdits: the compile's textEditing 'host'). A readonly field shows its value as drawn text.
 */
function checkTextField(el: ResolvedElement, layoutParent: ResolvedElement | null, parentDisplay: string | null, chain: readonly ResolvedElement[], targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, hostEdits: boolean, faults: FieldFontWidthFaults): void {
  const address = el.element.address;
  const tag = el.element.tag;
  const state = inputTypeState(el.element.attributes.get('type'));
  const refuse = (v: ResolvedValue | null, what: string, message: string, manual: string, code: 'DRAGON_UNSUPPORTED_VALUE' | 'DRAGON_UNSUPPORTED_FONT' = 'DRAGON_UNSUPPORTED_VALUE', on: readonly string[] = targets): void =>
    refuseOn(el, v, what, code, on, diagnostics, reported, message, manual);
  if (state === 'password') {
    const id = `input-type|${address}`;
    if (!reported.has(id)) {
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ELEMENT', { origin: el.element.node.origin, message: `<input type=password> ${address} is not supported: Chrome masks its value with the font's bullet glyph, which no fixture proves yet`, manual: `Use a text input, or a div in place of <${tag}> ${address}.` }));
    }
    return;
  }
  const appearance = el.props.get('appearance') as ResolvedValue;
  if ((tag === 'textarea' ? textAreaAppearance(el.props) : textFieldAppearance(el.props)) === 'theme') {
    refuse(appearance, 'theme', `<${tag}> ${address} with appearance: ${valueToString(appearance.value)} and no author background or border is painted by the platform theme (Blink LayoutTheme::IsControlStyled), which Dragon does not draw`, `Set appearance: none, or a background or border, on <${tag}> ${address}.`);
  }
  const display = el.props.get('display') as ResolvedValue;
  const d = valueToString(display.value);
  if (tag === 'textarea' && (d === 'inline-block' || d === 'inline-flex' || d === 'inline-grid' || d === 'inline')) {
    refuse(display, 'inline', `display: ${d} on <${tag}> ${address} makes it an inline-level control, which waits for the RF-INL package (atomic inlines)`, `Set display: block on <${tag}> ${address}, or make it a flex item.`);
  } else if (tag === 'textarea' && d !== 'block') {
    refuse(display, 'display', `display: ${d} on <${tag}> ${address} is not supported on a text control; only a block-level field is laid out`, `Set display: block on <${tag}> ${address}.`);
  } else if (d === 'inline-flex' || d === 'inline-grid' || d === 'inline') {
    refuse(display, 'inline', `display: ${d} on <input> ${address} is not supported on a text field: an inline-level field is laid out only as inline-block, its default`, `Remove display from <input> ${address}, or set display: block.`);
  } else if (d !== 'block' && d !== 'inline-block') {
    refuse(display, 'display', `display: ${d} on <input> ${address} is not supported on a text field; only a block-level or inline-block field is laid out`, `Set display: block on <input> ${address}.`);
  }
  if (tag === 'input' && d === 'inline-block') checkInlineTextField(el, layoutParent, refuse);
  const position = el.props.get('position') as ResolvedValue;
  const pos = keywordOf(position);
  if (pos === 'absolute' || pos === 'fixed') {
    refuse(position, 'position', `position: ${pos} on <${tag}> ${address} is not supported on a form control yet`, `Position a wrapper element and keep <${tag}> ${address} in its flow.`);
  }
  const float = el.props.get('float') as ResolvedValue;
  if (keywordOf(float) !== 'none') {
    refuse(float, 'float', `float: ${valueToString(float.value)} on <${tag}> ${address} is not supported on a text control: the engine lays out only an in-flow field`, `Float a wrapper element and keep <${tag}> ${address} in its flow.`);
  }
  const family = el.props.get('font-family') as ResolvedValue;
  if (family.origin === 'user-agent') {
    refuse(family, 'font', `<${tag}> ${address} uses Chrome's user-agent control font (${valueToString(family.value)}), which the font map does not pin`, `Set font: inherit (or a font-family) on <${tag}> ${address}.`, 'DRAGON_UNSUPPORTED_FONT');
  }
  const native = targets.filter((t) => t === 'ios' || t === 'android');
  if (family.origin !== 'user-agent' && native.length > 0 && textFieldAvgChar(family.value) === 'unmeasured') {
    // A search field's cancel button is sized from the font size alone; controls-text-font matches Chrome at its ::cancel box in Roboto and Inter.
    if (!faults.fieldWidthAnyContext) {
      checkFieldWidth(el, parentDisplay, chain, (v, what, message, manual) => refuse(v, what, message, manual, 'DRAGON_UNSUPPORTED_FONT', native));
    }
  }
  const direction = el.props.get('direction') as ResolvedValue;
  if (state === 'search' && keywordOf(direction) === 'rtl') {
    refuse(direction, 'search-rtl', `direction: rtl on <input type=search> ${address} is not supported: Chrome puts its cancel button at the inline end, which the engine lays out only for ltr`, `Set direction: ltr on <input> ${address}, or use type="text".`, 'DRAGON_UNSUPPORTED_VALUE', targets.filter((t) => t === 'ios' || t === 'android'));
  }
  if (state === 'search') checkSearchField(el, (v, what, message, manual) => refuse(v, what, message, manual, 'DRAGON_UNSUPPORTED_VALUE', targets.filter((t) => t === 'ios' || t === 'android')));
  if (hostEdits && !el.element.attributes.has('readonly')) checkHostEditedText(el, (v, what, message, manual) => refuse(v, what, message, manual, 'DRAGON_UNSUPPORTED_VALUE', targets.filter((t) => t === 'ios' || t === 'android')));
  if (!hostEdits && !el.element.attributes.has('readonly')) {
    refuse(null, 'editing', `<${tag}> ${address} is an editable text control: Dragon draws its value but has no caret, selection or keyboard input on iOS and Android yet (the FORM-b editing slice)`, `Add readonly to <${tag}> ${address}, or target web only, until native text editing lands.`, 'DRAGON_UNSUPPORTED_VALUE', targets.filter((t) => t === 'ios' || t === 'android'));
  }
  if (tag === 'textarea') checkTextAreaChrome(el, targets, refuse);
}

/** The text longhands Chrome's UA form-control rule resets on a textarea, which Dragon's UA dataset does not capture yet. */
const FORM_CONTROL_RESETS: ReadonlySet<string> = new Set(['letter-spacing', 'word-spacing', 'text-indent', 'text-align', 'text-transform']);

/** The wrapping longhands that do nothing to a single-line field's editor. */
const SINGLE_LINE_IGNORES: ReadonlySet<string> = new Set(['white-space-collapse', 'text-wrap-mode', 'overflow-wrap', 'word-break']);

/** The text longhands a host-edited text control must leave at the textarea's defaults: the host's own text view lays its text out from the exported font, colour, pitch and baseline only. */
const HOST_EDITED_TEXT: readonly (readonly [Longhand, (v: CssValue) => boolean])[] = [
  ['letter-spacing', (v) => (v.kind === 'keyword' && v.value === 'normal') || (v.kind === 'length' && v.value === 0)],
  ['word-spacing', (v) => (v.kind === 'keyword' && v.value === 'normal') || (v.kind === 'length' && v.value === 0)],
  ['text-indent', (v) => (v.kind === 'length' || v.kind === 'percentage') && v.value === 0],
  ['text-align', (v) => v.kind === 'keyword' && (v.value === 'start' || v.value === 'left')],
  ['text-transform', (v) => v.kind === 'keyword' && v.value === 'none'],
  ['text-decoration-line', (v) => v.kind === 'keyword' && v.value === 'none'],
  ['white-space-collapse', (v) => v.kind === 'keyword' && v.value === 'preserve'],
  ['text-wrap-mode', (v) => v.kind === 'keyword' && v.value === 'wrap'],
  ['overflow-wrap', (v) => v.kind === 'keyword' && v.value === 'break-word'],
  ['word-break', (v) => v.kind === 'keyword' && v.value === 'normal'],
  ['unicode-bidi', (v) => v.kind === 'keyword' && (v.value === 'normal' || v.value === 'isolate' || v.value === 'embed')],
  ['direction', (v) => v.kind === 'keyword' && v.value === 'ltr'],
  ['font-kerning', (v) => v.kind === 'keyword' && (v.value === 'auto' || v.value === 'normal')],
  ['font-variation-settings', (v) => v.kind === 'keyword' && v.value === 'normal'],
  ['font-optical-sizing', (v) => v.kind === 'keyword' && v.value === 'auto'],
  ['font-synthesis-weight', (v) => v.kind === 'keyword' && v.value === 'auto'],
  ['font-synthesis-style', (v) => v.kind === 'keyword' && v.value === 'auto'],
  ['-webkit-text-stroke-width', (v) => v.kind === 'length' && v.value === 0],
  ['tab-size', (v) => v.kind === 'number' && v.value === 8],
  ['font-feature-settings', (v) => v.kind === 'keyword' && v.value === 'normal'],
  ...(['font-variant-caps', 'font-variant-ligatures', 'font-variant-numeric', 'font-variant-east-asian', 'font-variant-alternates', 'font-variant-position'] as const).map((p): readonly [Longhand, (v: CssValue) => boolean] => [p, (v) => v.kind === 'keyword' && v.value === 'normal']),
];

/**
 * A textarea the host edits: every text longhand HOST_EDITED_TEXT names at its default, and padding as lengths, the text insets
 * the host view takes; otherwise the host's lines would differ from Chrome's, and move when editing starts.
 */
function checkHostEditedText(el: ResolvedElement, refuse: (v: ResolvedValue | null, what: string, message: string, manual: string) => void): void {
  const address = el.element.address;
  const tag = el.element.tag;
  for (const [p, isDefault] of HOST_EDITED_TEXT) {
    // A single-line field's editor lays its value out on one line whatever these say (html.css: white-space: pre on the editor).
    if (tag === 'input' && SINGLE_LINE_IGNORES.has(p)) continue;
    const v = el.props.get(p);
    if (v === undefined || isDefault(v.value)) continue;
    if (v.origin === 'inherited' && FORM_CONTROL_RESETS.has(p)) refuse(v, `edit-${p}`, `<${tag}> ${address} inherits ${p}: ${valueToString(v.value)}, which Chrome resets on a form control and Dragon does not model; the host edits it in its own text view`, `Set ${p} back to its initial value on <${tag}> ${address}, or move it off the ancestor.`);
    else refuse(v, `edit-${p}`, `${p}: ${valueToString(v.value)} on <${tag}> ${address}, which the host edits in its own text view, laid out from the exported font, pitch and baseline only`, `Remove ${p} from <${tag}> ${address}.`);
  }
  // The host draws the placeholder too, in its box's font and colour only, so a rule on ::placeholder itself is held to the same list.
  for (const c of el.children) {
    if (c.kind !== 'element' || textFieldPartOf(c as ResolvedElement)?.part !== 'placeholder') continue;
    for (const [p, isDefault] of HOST_EDITED_TEXT) {
      if (tag === 'input' && SINGLE_LINE_IGNORES.has(p)) continue;
      const v = (c as ResolvedElement).props.get(p);
      if (v === undefined || v.origin === 'inherited' || isDefault(v.value)) continue;
      refuse(v, `edit-placeholder-${p}`, `${p}: ${valueToString(v.value)} on the ::placeholder of <${tag}> ${address}, which the host draws in its own text view from the exported font and colour only`, `Remove ${p} from the ::placeholder rule of <${tag}> ${address}.`);
    }
  }
  // A textarea's padding is the host view's text insets; a field's host view sits on the editor box Dragon lays out.
  if (tag === 'textarea') for (const side of ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'] as const) {
    const pad = el.props.get(side) as ResolvedValue;
    if (pad.value.kind !== 'length') refuse(pad, `edit-${side}`, `${side}: ${valueToString(pad.value)} on <${tag}> ${address}, which the host edits with its padding as text insets in px`, `Give <${tag}> ${address} a ${side} in px.`);
  }
}

/**
 * FORM-b: what a textarea adds to a text control's refusals, on iOS and Android, where the engine lays it out (an element child
 * everywhere):
 * - an element child (HTML parses a textarea's content as text, so only a producer could write one);
 * - overflow: visible, which Chrome turns into auto on a textarea and Dragon does not model.
 * At rest a textarea scrolls from offset 0 with hidden scrollbars, which the native lowering clips; overflowing text cannot be
 * scrolled natively until FORM-b2. The scrollbar thickness Chrome adds to its default size compiles: the lowering gives the
 * engine the reference platform's (ios-layout.ts textAreaScrollbarOf), and its resize compiles (a phone has no resizer).
 */
function checkTextAreaChrome(el: ResolvedElement, targets: readonly string[], refuse: (v: ResolvedValue | null, what: string, message: string, manual: string, code?: 'DRAGON_UNSUPPORTED_VALUE' | 'DRAGON_UNSUPPORTED_FONT', on?: readonly string[]) => void): void {
  const address = el.element.address;
  const native = targets.filter((t) => t === 'ios' || t === 'android');
  if (el.element.children.some((c) => c.kind !== 'text')) {
    refuse(null, 'textarea-child', `<textarea> ${address} has an element child; a textarea's content is its text`, `Write only text inside <textarea> ${address}.`, 'DRAGON_UNSUPPORTED_VALUE', targets);
  }
  // resize: both (html.css) compiles: a phone has no resizer, and Dragon accepts resize there and does nothing (css/properties/resize.ts).
  const ox = keywordOf(el.props.get('overflow-x') as ResolvedValue);
  const oy = keywordOf(el.props.get('overflow-y') as ResolvedValue);
  if (ox === 'visible' || oy === 'visible') {
    refuse(el.props.get(ox === 'visible' ? 'overflow-x' : 'overflow-y') as ResolvedValue, 'overflow', `overflow: visible on <textarea> ${address}, which Chrome makes auto, is not modelled`, `Leave overflow at auto, or set hidden, on <textarea> ${address}.`, 'DRAGON_UNSUPPORTED_VALUE', native);
  }
}

/**
 * FIELD-font-width FW1: Chrome sizes a field's intrinsic inline size from its primary face's average character width (on macOS
 * the advance of x, plus the ascent's excess), which the engine measures only for Ahem. So a field in another face is accepted
 * natively only where its used width never reads that size: a length or percentage width (or, on a row flex item, a definite
 * length basis with min-width set and no intrinsic max-width), no intrinsic min-width or max-width, no row flex item with
 * min-width: auto, no grid item with min-width: auto unless a percentage width in a singleStretchColumn grid, no content-sized row
 * flex basis, and no percentage width or basis under a content-sized ancestor.
 */
function checkFieldWidth(el: ResolvedElement, parentDisplay: string | null, chain: readonly ResolvedElement[], refuse: (v: ResolvedValue, what: string, message: string, manual: string) => void): void {
  const address = el.element.address;
  const tag = el.element.tag;
  const family = valueToString((el.props.get('font-family') as ResolvedValue).value);
  const why = `Chrome sizes a text field in font-family: ${family} from the face's average character width, which Dragon measures only for Ahem`;
  const width = el.props.get('width') as ResolvedValue;
  const minWidth = el.props.get('min-width') as ResolvedValue;
  const maxWidth = el.props.get('max-width') as ResolvedValue;
  const basis = el.props.get('flex-basis') as ResolvedValue;
  const b = keywordOf(basis);
  const rowItem = (parentDisplay === 'flex' || parentDisplay === 'inline-flex') && !keywordOf((chain.filter((a) => !isContents(a)).at(-1) as ResolvedElement).props.get('flex-direction') as ResolvedValue).startsWith('column');
  const sized = contentSizedAncestor(chain);
  // A row item's main size is its definite basis, clamped by a min-width and max-width that read no content, so its width is never used.
  const basisSized = rowItem && b === '' && !hasPercentage(basis) && keywordOf(minWidth) !== 'auto' && ['', 'none'].includes(keywordOf(maxWidth)) && sized === null;
  if (width.value.kind === 'keyword' && !basisSized) refuse(width, 'width-font', `width: ${valueToString(width.value)} on <${tag}> ${address} is not supported here: ${why}`, `Give <${tag}> ${address} a width (a length or percentage), or draw it in Ahem.`);
  for (const [p, v] of [['min-width', minWidth], ['max-width', maxWidth]] as const) {
    if (INTRINSIC_SIZES.has(keywordOf(v))) refuse(v, `${p}-font`, `${p}: ${keywordOf(v)} on <${tag}> ${address} is not supported here: ${why}`, `Give <${tag}> ${address} a ${p} in px or %, or remove it.`);
  }
  // Chrome compresses only a percentage width's min-content contribution; a length width with a percentage min-width or max-width
  // contributes the length (measured: a 120px field with max-width: 100% in a 100px-wide float is 128px with its border and padding).
  const relative = width.value.kind !== 'keyword' && hasPercentage(width) ? 'width' : rowItem && b === '' && hasPercentage(basis) ? 'flex-basis' : null;
  const grid = chain.filter((a) => !isContents(a)).at(-1);
  const gridItem = grid !== undefined && (parentDisplay === 'grid' || parentDisplay === 'inline-grid');
  // A column flex item's automatic minimum is on the main axis, its height; a compressed field's in a stretched column is its border and padding.
  const item = rowItem || (gridItem && !(relative === 'width' && singleStretchColumn(grid as ResolvedElement)));
  if (item && keywordOf(minWidth) === 'auto') refuse(minWidth, 'min-width-font', `<${tag}> ${address} is a ${parentDisplay} item with min-width: auto, whose automatic minimum Chrome takes from the field's intrinsic width: ${why}`, `Set min-width (0 is fine) on <${tag}> ${address}.`);
  if (rowItem && (b === 'content' || INTRINSIC_SIZES.has(b))) refuse(basis, 'flex-basis-font', `flex-basis: ${b} on <${tag}> ${address} is not supported: Chrome takes it from the field's intrinsic width, and ${why}`, `Give <${tag}> ${address} a flex-basis in px, or a width and flex-basis: auto.`);
  if (relative === 'width' && gridItem && !singleStretchColumn(grid as ResolvedElement)) {
    refuse(width, 'width-grid-font', `width: ${valueToString(width.value)} on <${tag}> ${address} is not supported here: it is a grid item of <${grid.element.tag}> ${grid.element.address}, whose column is not its whole content box, so Chrome sizes the column with the field's intrinsic width, and ${why}`, `Give <${grid.element.tag}> ${grid.element.address} one auto-placed column (no grid-template-columns), or give <${tag}> ${address} a width in px.`);
  }
  const through = relative === 'width' ? contentSizedAncestor(chain, true) : sized;
  if (relative === null || through === null) return;
  const v = relative === 'width' ? width : basis;
  const at = `<${through.box.element.tag}> ${through.box.element.address}`;
  refuse(v, 'width-content-font', `${relative}: ${valueToString(v.value)} on <${tag}> ${address} is not supported here: ${at} takes its width from its content (${through.why}), which Chrome measures with the field's intrinsic width, and ${why}`, `${contentSizedFix(at, through.why)} Or give <${tag}> ${address} a ${relative} in px.`);
}

/**
 * FORM-search (notes/FORM-search-spec.md R5): the cancel button narrows a search field's editor and placeholder at their inline
 * end, which no fixture measures under a text-align that moves text off the inline start, or under an author ::placeholder margin.
 * refuse refuses on the native targets only: on the web Chrome lays the field out itself.
 */
function checkSearchField(el: ResolvedElement, refuse: (v: ResolvedValue | null, what: string, message: string, manual: string) => void): void {
  const address = el.element.address;
  const align = el.props.get('text-align') as ResolvedValue;
  const rtl = keywordOf(el.props.get('direction') as ResolvedValue) === 'rtl';
  // controls-search measures start alignment and controls-text-field-search end alignment in ltr (an rtl search field is refused).
  const startAligned = (v: ResolvedValue): boolean => {
    const a = keywordOf(v);
    return a === 'start' || (a === 'left' && !rtl) || (a === 'right' && rtl) || (!rtl && (a === 'end' || a === 'right'));
  };
  if (!startAligned(align)) {
    refuse(align, 'search-align', `text-align: ${valueToString(align.value)} on the search field ${address} is not supported: its cancel button narrows the editor, which moves centred text in a way no fixture measures yet`, `Keep text-align: start on <input type=search> ${address}.`);
  }
  for (const c of el.children) {
    if (c.kind !== 'element') continue;
    const part = textFieldPartOf(c as ResolvedElement);
    if (part === undefined || part.part !== 'placeholder') continue;
    const own = (c as ResolvedElement).props.get('text-align') as ResolvedValue;
    if (startAligned(align) && !startAligned(own)) refuse(own, 'search-placeholder-align', `text-align: ${valueToString(own.value)} on the placeholder of the search field ${address} is not supported: the cancel button narrows the placeholder's box, which moves centred text in a way no fixture measures yet`, `Keep text-align: start on the ::placeholder of <input type=search> ${address}.`);
    for (const side of ['margin-left', 'margin-right'] as const) {
      const m = (c as ResolvedElement).props.get(side) as ResolvedValue;
      if (valueToString(m.value) !== '0px') refuse(m, `search-placeholder-${side}`, `${side}: ${valueToString(m.value)} on the placeholder of the search field ${address} is not supported: the cancel button takes the placeholder's inline end, which no fixture measures with an author margin`, `Remove the ::placeholder ${side} for <input type=search> ${address}.`);
    }
  }
}

/**
 * An inline-block text field sits on its line as an atomic inline whose baseline is its editor line's (Blink
 * TextFieldInputType::AdjustStyle, BlockLayoutAlgorithm::PropagateBaselineFromBlockChild), proven only on the baseline of a
 * left-to-right line. Inside an inline box, or beside text in a real face, checkInline's atomic rules refuse it (INL2c).
 */
function checkInlineTextField(el: ResolvedElement, layoutParent: ResolvedElement | null, refuse: (v: ResolvedValue | null, what: string, message: string, manual: string) => void): void {
  const address = el.element.address;
  const va = el.props.get('vertical-align') as ResolvedValue;
  if (keywordOf(va) !== 'baseline') {
    refuse(va, 'inline-vertical-align', `vertical-align: ${valueToString(va.value)} on the inline-block <input> ${address} is not supported: an inline-level text field is laid out only on its line's baseline`, `Remove vertical-align from <input> ${address}, or set display: block on it.`);
  }
  const own = el.props.get('direction') as ResolvedValue;
  const line = layoutParent === null ? null : (layoutParent.props.get('direction') as ResolvedValue);
  if (layoutParent !== null && line !== null && keywordOf(line) === 'rtl') {
    refuse(line, 'inline-rtl-line', `the inline-block <input> ${address} is on a right-to-left line of ${layoutParent.element.address}: an inline-level text field is laid out only in a left-to-right line`, `Set display: block on <input> ${address}, or wrap it in a block with direction: ltr.`);
  } else if (keywordOf(own) === 'rtl') {
    refuse(own, 'inline-rtl', `direction: rtl on the inline-block <input> ${address} is not supported: an inline-level text field is laid out only left to right`, `Set display: block on <input> ${address}, or remove its direction.`);
  }
}

/** css-sizing-3 §3.2: the keywords that size a box from its content. */
const INTRINSIC_SIZES: ReadonlySet<string> = new Set(['min-content', 'max-content', 'fit-content']);

/** A width's shape for intrinsic sizing: an intrinsic keyword, auto (or stretch), a percentage of the containing block, or a fixed length. */
function widthShape(v: ResolvedValue): 'intrinsic' | 'auto' | 'percent' | 'fixed' {
  if (v.value.kind === 'keyword') return INTRINSIC_SIZES.has(v.value.value) ? 'intrinsic' : 'auto';
  return hasPercentage(v) ? 'percent' : 'fixed';
}

/**
 * Where box's used width comes from, for a descendant whose min-content and max-content contributions it may read: fixed (its own
 * width, or a containing block its content cannot widen), parent (its layout parent's width), or why Chrome sizes it from its content.
 * compressed: the descendant is a percentage-width field, whose min-content contribution is its border and padding.
 */
function widthSource(box: ResolvedElement, parent: ResolvedElement | null, compressed = false): 'fixed' | 'parent' | string {
  if (parent === null) return 'fixed';
  const kw = (p: Longhand): string => keywordOf(box.props.get(p) as ResolvedValue);
  const width = widthShape(box.props.get('width') as ResolvedValue);
  for (const p of ['width', 'min-width', 'max-width'] as const) if (INTRINSIC_SIZES.has(kw(p))) return `${p}: ${kw(p)}`;
  const pos = kw('position');
  if (pos === 'absolute' || pos === 'fixed') return width === 'auto' && (kw('left') === 'auto' || kw('right') === 'auto') ? `position: ${pos} with an auto width` : 'fixed';
  const step = (auto: string): 'fixed' | 'parent' | string => (width === 'fixed' ? 'fixed' : width === 'percent' ? 'parent' : auto);
  if (kw('float') !== 'none') return step(`float: ${kw('float')} with an auto width`);
  const d = kw('display');
  if (d === 'table' || d === 'inline-table' || d.startsWith('table-')) return `display: ${d}`;
  if (d === 'inline-block' || d === 'inline-flex' || d === 'inline-grid') return step(`display: ${d} with an auto width`);
  const tag = box.element.tag;
  if (tag === 'button' || (tag === 'legend' && parent.element.tag === 'fieldset')) return step(tag === 'button' ? 'a button with an auto width' : 'a fieldset legend with an auto width');
  const pd = keywordOf(parent.props.get('display') as ResolvedValue);
  if (pd === 'grid' || pd === 'inline-grid') {
    // A stretched column sized at least by its items' min-content contributions, which read no intrinsic width when the field compresses.
    if (width === 'fixed') return 'fixed';
    if (!compressed) return 'a grid item';
    const margin = (['margin-left', 'margin-right'] as const).find((m) => kw(m) === 'auto');
    if (!singleStretchColumn(parent)) return 'a grid item in a grid whose column is not its whole content box';
    if (!stretchesInline(box, parent)) return `a grid item with justify-self: ${kw('justify-self') === 'auto' ? `auto (justify-items: ${keywordOf(parent.props.get('justify-items') as ResolvedValue)})` : kw('justify-self')}`;
    return margin === undefined ? step('parent') : `a grid item with ${margin}: auto`;
  }
  if (pd === 'flex' || pd === 'inline-flex') {
    if (keywordOf(parent.props.get('flex-direction') as ResolvedValue).startsWith('column')) {
      const self = kw('align-self') === 'auto' ? keywordOf(parent.props.get('align-items') as ResolvedValue) : kw('align-self');
      const margin = (['margin-left', 'margin-right'] as const).find((m) => kw(m) === 'auto');
      const stretched = (self === 'stretch' || self === 'normal') && margin === undefined;
      // css-flexbox-1 §9.4: a multi-line container's line is as wide as its items' contributions, which a stretched item fills.
      const wrap = keywordOf(parent.props.get('flex-wrap') as ResolvedValue);
      if (stretched && wrap !== 'nowrap') return step(`a stretched column flex item in a flex-wrap: ${wrap} container`);
      const by = kw('align-self') === 'auto' ? (['align-items', parent] as const) : (['align-self', box] as const);
      return step(stretched ? 'parent' : margin !== undefined ? `a column flex item with ${margin}: auto and an auto width` : `a column flex item with ${by[0]}: ${valueToString((by[1].props.get(by[0]) as ResolvedValue).value)} and an auto width`);
    }
    const scroller = !['visible', 'clip'].includes(kw('overflow-x'));
    if (kw('min-width') === 'auto' && !scroller) return 'a row flex item with min-width: auto';
    const basis = box.props.get('flex-basis') as ResolvedValue;
    const b = keywordOf(basis);
    if (b === 'content' || INTRINSIC_SIZES.has(b)) return `a flex item with flex-basis: ${b}`;
    if (b === 'auto' && width === 'auto') return 'a flex item with an auto flex basis and width';
    return 'parent';
  }
  // css-align-3 §6.1: a block aligned to the start, center or end of its block container takes its fit-content width.
  if (width === 'auto' && !stretchesInline(box, parent)) return `justify-self: ${keywordOr(box, 'justify-self', 'auto') === 'auto' ? keywordOr(parent, 'justify-items', 'legacy') : keywordOr(box, 'justify-self', 'auto')} with an auto width`;
  return step('parent');
}

/** A computed keyword, or the initial keyword where the longhand is missing; '' for any other value. */
const keywordOr = (el: ResolvedElement, p: Longhand, initial: string): string => {
  const v = el.props.get(p) as ResolvedValue | undefined;
  return v === undefined ? initial : keywordOf(v);
};

/** An item's inline-axis self-alignment that stretches it to its slot (css-align-3 §6.1: auto takes the parent's justify-items). */
const stretchesInline = (item: ResolvedElement, parent: ResolvedElement): boolean => {
  const self = keywordOr(item, 'justify-self', 'auto');
  const own = self === 'auto' ? keywordOr(parent, 'justify-items', 'legacy') : self;
  return own === 'normal' || own === 'stretch' || own === 'legacy';
};

/**
 * A grid container whose one column is its whole content box: no column template or areas, an auto implicit column, row
 * auto-flow, stretched content distribution, and every item auto-placed. Chrome 145 sizes the column by the items' content in each
 * other shape (two auto columns, justify-content: start, grid-auto-columns: max-content, two areas, grid-column: 2, column flow).
 */
function singleStretchColumn(grid: ResolvedElement): boolean {
  if (keywordOf(grid.props.get('grid-template-columns') as ResolvedValue) !== 'none') return false;
  if (keywordOr(grid, 'grid-template-areas', 'none') !== 'none') return false;
  if (keywordOr(grid, 'grid-auto-columns', 'auto') !== 'auto') return false;
  if (keywordOr(grid, 'grid-auto-flow', 'row') !== 'row') return false;
  const distribution = keywordOr(grid, 'justify-content', 'normal');
  if (distribution !== 'normal' && distribution !== 'stretch') return false;
  // A row-locked item adds an implicit column beside another (Chrome 145: 232.48, 242.03 and 284px in Roboto, Inter and Ahem).
  const autoPlaced = (c: ResolvedElement): boolean => (['grid-column-start', 'grid-column-end', 'grid-row-start', 'grid-row-end'] as const).every((p) => keywordOr(c, p, 'auto') === 'auto');
  const items = (box: ResolvedElement): ResolvedElement[] => box.children.flatMap((c) => (c.kind !== 'element' ? [] : isContents(c as ResolvedElement) ? items(c as ResolvedElement) : [c as ResolvedElement]));
  return items(grid).every(autoPlaced);
}

/** How to clear a refusal whose content-sized box is at, by why widthSource named it. */
function contentSizedFix(at: string, why: string): string {
  if (why === 'a row flex item with min-width: auto' || why.startsWith('a flex item with')) return `Set min-width: 0 and a flex-basis in px on ${at} (flex: 1 1 0px; min-width: 0).`;
  if (why.startsWith('a stretched column flex item')) return `Give ${at} a width in px, or set flex-wrap: nowrap on its flex container.`;
  if (why.startsWith('min-width') || why.startsWith('max-width')) return `Give ${at} a ${why.slice(0, why.indexOf(':'))} in px, or remove it.`;
  return `Give ${at} a width in px.`;
}

/** The first box from the select's layout parent outward whose width Chrome takes from its content, with why, or null. */
function contentSizedAncestor(chain: readonly ResolvedElement[], compressed = false): { readonly box: ResolvedElement; readonly why: string } | null {
  const boxes = chain.filter((a) => !isContents(a));
  for (let i = boxes.length - 1; i >= 0; i--) {
    const box = boxes[i] as ResolvedElement;
    const source = widthSource(box, boxes[i - 1] ?? null, compressed);
    if (source === 'fixed') return null;
    if (source !== 'parent') return { box, why: source };
  }
  return null;
}

/** The text longhands html.css resets on a select as on a button (color to FieldText), and its text-align: start and text-shadow: none. */
const SELECT_RESETS: readonly (readonly [Longhand, (v: CssValue, fieldText: Rgba8) => boolean])[] = [
  ...BUTTON_RESETS,
  ['text-align', (v) => v.kind === 'keyword' && v.value === 'start'],
  ['text-shadow', (v) => v.kind === 'keyword' && v.value === 'none'],
];

// Neither the closed menulist (the shown label in the select's style) nor Chrome's picker item (internal_popup_menu.cc reads an option's
// colour, background, font, text-transform, direction, visibility and display) reads an option's box-sizing, as an app's * rule sets it.
const OPTION_UNDRAWN: ReadonlySet<Longhand> = new Set<Longhand>(['box-sizing']);

/**
 * FORM-b: a single select with appearance: none, or auto devolved to menulist-button (Chrome's menulist, resolve.ts); everything
 * else about one is refused by name.
 */
function checkSelect(el: ResolvedElement, parentDisplay: string | null, chain: readonly ResolvedElement[], targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, ua: UaDataset): void {
  const address = el.element.address;
  const refuse = (v: ResolvedValue | null, what: string, message: string, manual: string, code: 'DRAGON_UNSUPPORTED_VALUE' | 'DRAGON_UNSUPPORTED_FONT' = 'DRAGON_UNSUPPORTED_VALUE'): void =>
    refuseOn(el, v, what, code, targets, diagnostics, reported, message, manual);
  const element = (what: string, origin: Origin, message: string, manual: string): void => {
    const id = `select-${what}|${address}`;
    if (reported.has(id)) return;
    reported.add(id);
    diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ELEMENT', { origin, message, manual }));
  };
  const attrs = el.element.attributes;
  if (attrs.has('multiple') || selectDisplaySize(attrs.get('size')) > 1) {
    element('listbox', el.element.node.origin, `<select${attrs.has('multiple') ? ' multiple' : ` size=${attrs.get('size') ?? ''}`}> ${address} is a list box, which waits for the FORM-b listbox package; only a single select (no multiple, a size of 1) is laid out`, `Remove ${attrs.has('multiple') ? 'multiple' : 'size'} from <select> ${address}.`);
  }
  for (const c of el.element.children) {
    if (c.kind === 'text') {
      if (c.text.trim() !== '') element('text', c.node.origin, `text directly in <select> ${address} is not supported: only option elements are laid out`, `Put the text in an <option> of <select> ${address}.`);
    } else if (c.tag !== 'option' && c.tag !== 'optgroup') {
      element(`child-${c.address}`, c.node.origin, `<${c.tag}> ${c.address} in <select> ${address} is not supported: only option elements are laid out`, `Remove <${c.tag}> ${c.address} from <select> ${address}.`);
    } else if (c.children.some((k) => k.kind === 'element')) {
      element(`option-${c.address}`, c.node.origin, `<option> ${c.address} holds elements, which is not supported: only an option of text is laid out`, `Write the label of <option> ${c.address} as text.`);
    }
  }
  for (const o of selectOptionsOf(el)) {
    const styled = LONGHANDS.map((p) => [p, o.props.get(p) as ResolvedValue] as const).find(([p, v]) => v.declaration !== null && !OPTION_UNDRAWN.has(p));
    if (styled !== undefined) refuseOn(o, styled[1], 'option-style', 'DRAGON_UNSUPPORTED_VALUE', targets, diagnostics, reported, `${styled[0]} on <option> ${o.element.address} is not supported: Chrome draws only its label in the closed select, and Dragon writes no rule for an option`, `Style <select> ${address} instead of <option> ${o.element.address}.`);
  }
  const appearance = el.props.get('appearance') as ResolvedValue;
  const used = selectAppearance(el.props);
  if (used === 'theme' && keywordOf(appearance) === 'auto') {
    refuse(appearance, 'appearance', `<select> ${address} with appearance: auto and no author background, border or box-shadow is Chrome's themed menulist, which the platform theme paints; only appearance: none or a select styled with one of them (menulist-button) is laid out`, `Give <select> ${address} a background or border, or set appearance: none.`);
  } else if (used === 'theme') {
    refuse(appearance, 'appearance', `<select> ${address} with appearance: ${valueToString(appearance.value)} is not supported; only appearance: none or auto is laid out`, `Set appearance: none (or remove appearance) on <select> ${address}.`);
  } else if (used === 'menulist-button') {
    if (ua.menuListArrowWidth === null) refuse(appearance, 'arrow-width', `<select> ${address} draws Chrome's drop-down arrow, whose width no capture holds for ${ua.platform} (scripts/capture-form-data.ts)`, `Set appearance: none on <select> ${address}.`);
  }
  const display = el.props.get('display') as ResolvedValue;
  const d = valueToString(display.value);
  if (d === 'inline-block' || d === 'inline-flex' || d === 'inline-grid' || d === 'inline') {
    refuse(display, 'inline', `display: ${d} on <select> ${address} makes it an inline-level control, which waits for the RF-INL package (atomic inlines)`, `Set display: block on <select> ${address}, or make it a flex item.`);
  } else if (d !== 'block' && d !== 'flex') {
    refuse(display, 'display', `display: ${d} on <select> ${address} is not supported; only a block-level select is laid out`, `Set display: block on <select> ${address}.`);
  }
  const position = el.props.get('position') as ResolvedValue;
  const pos = keywordOf(position);
  if (pos === 'absolute' || pos === 'fixed') refuse(position, 'position', `position: ${pos} on <select> ${address} is not supported on a form control yet`, `Position a wrapper element and keep <select> ${address} in its flow.`);
  const float = el.props.get('float') as ResolvedValue;
  if (keywordOf(float) !== 'none') refuse(float, 'float', `float: ${valueToString(float.value)} on <select> ${address} is not supported: the engine lays out only an in-flow select`, `Float a wrapper element and keep <select> ${address} in its flow.`);
  const width = el.props.get('width') as ResolvedValue;
  // FORM-b S4: a menulist's min- and max-content widths are its widest option's (Blink MenuListIntrinsicInlineSize), which the engine
  // measures from every option's label; a select whose options are a list's rows (LISTED_OPTIONS_ATTRIBUTE) has labels Dragon cannot
  // read, so every width that reads them is refused for it.
  if (el.element.attributes.has(LISTED_OPTIONS_ATTRIBUTE)) {
    if (width.value.kind === 'keyword') refuse(width, 'width', `width: ${valueToString(width.value)} on <select> ${address} is not supported: Chrome sizes a select to its widest option, whose labels Dragon cannot read, as its options are rows of a list`, `Give <select> ${address} a width (a length or percentage).`);
    const item = parentDisplay === 'flex' || parentDisplay === 'inline-flex' || parentDisplay === 'grid' || parentDisplay === 'inline-grid';
    const minWidth = el.props.get('min-width') as ResolvedValue;
    if (item && keywordOf(minWidth) === 'auto') refuse(minWidth, 'min-width', `<select> ${address} is a ${parentDisplay} item with min-width: auto, whose automatic minimum Chrome takes from its widest option, whose labels Dragon cannot read, as its options are rows of a list`, `Set min-width (0 is fine) on <select> ${address}.`);
    for (const p of ['min-width', 'max-width'] as const) {
      const v = el.props.get(p) as ResolvedValue;
      if (INTRINSIC_SIZES.has(keywordOf(v))) refuse(v, p, `${p}: ${keywordOf(v)} on <select> ${address} is not supported: Chrome sizes a select's content to its widest option, whose labels Dragon cannot read, as its options are rows of a list`, `Give <select> ${address} a ${p} in px or %, or remove it.`);
    }
    const rowItem = (parentDisplay === 'flex' || parentDisplay === 'inline-flex') && !keywordOf((chain.filter((a) => !isContents(a)).at(-1) as ResolvedElement).props.get('flex-direction') as ResolvedValue).startsWith('column');
    const basis = el.props.get('flex-basis') as ResolvedValue;
    const b = keywordOf(basis);
    if (rowItem && (b === 'content' || INTRINSIC_SIZES.has(b))) refuse(basis, 'flex-basis', `flex-basis: ${b} on <select> ${address} is not supported: Chrome takes it from the select's widest option, whose labels Dragon cannot read, as its options are rows of a list`, `Give <select> ${address} a flex-basis in px, or a width and flex-basis: auto.`);
    // Blink FlexLayoutAlgorithm::ComputeMinMaxSizeOfRowContainer: a row item's contribution is its content-based one (a percentage
    // width is indefinite there) unless it cannot flex, so a length basis keeps a percentage width out of the walk only then.
    const number = (p: Longhand): number => { const v = (el.props.get(p) as ResolvedValue).value; return v.kind === 'number' ? v.value : 1; };
    const rigid = rowItem && b === '' && !hasPercentage(basis) && number('flex-grow') === 0 && number('flex-shrink') === 0;
    const percentWidth = width.value.kind !== 'keyword' && hasPercentage(width) ? width : null;
    const relative = rowItem && hasPercentage(basis) ? basis : rigid ? null : percentWidth;
    if (relative !== null) {
      const what = relative === basis ? 'flex-basis' : 'width';
      const said = `${what}: ${valueToString(relative.value)} on <select> ${address} is not supported`;
      const sized = contentSizedAncestor(chain);
      if (parentDisplay === 'grid' || parentDisplay === 'inline-grid') {
        refuse(relative, 'width-content', `${said} on a grid item: Chrome resolves it against the grid area, whose tracks can be sized from the select's widest option, whose labels Dragon cannot read, as its options are rows of a list`, `Give <select> ${address} a ${what} in px.`);
      } else if (sized !== null) {
        const at = `<${sized.box.element.tag}> ${sized.box.element.address}`;
        const own = relative === basis || !rowItem || b === 'auto' ? `give <select> ${address} a ${what} in px` : `give <select> ${address} a width in px, or flex-grow: 0 and flex-shrink: 0`;
        refuse(relative, 'width-content', `${said} here: ${at} takes its width from its content (${sized.why}), which Chrome measures with the select's widest option, whose labels Dragon cannot read, as its options are rows of a list`, `${contentSizedFix(at, sized.why)} Or ${own}.`);
      }
    }
  }
  const align = el.props.get('align-items') as ResolvedValue;
  if (valueToString(align.value) !== 'center') refuse(align, 'align-items', `align-items: ${valueToString(align.value)} on <select> ${address} is not supported: only Chrome's center, which centres the label safely, is laid out`, `Remove align-items from <select> ${address}.`);
  const direction = el.props.get('flex-direction') as ResolvedValue;
  if (keywordOf(direction) !== 'row') refuse(direction, 'flex-direction', `flex-direction: ${valueToString(direction.value)} on <select> ${address} is not supported: Chrome's menulist is a row`, `Remove flex-direction from <select> ${address}.`);
  for (const p of ['overflow-x', 'overflow-y'] as const) {
    const v = el.props.get(p) as ResolvedValue;
    if (keywordOf(v) !== 'visible') refuse(v, 'overflow', `${p}: ${valueToString(v.value)} on <select> ${address} is not supported: Chrome forces a select's overflow to visible`, `Remove overflow from <select> ${address}.`);
  }
  // Blink LayoutBox::OverflowClipRect: a menulist clips the inner element to its content box, and Dragon's clip view is the padding
  // box, so a vertical padding is refused wherever the select can be shorter than its inner element.
  const padded = (['padding-top', 'padding-bottom'] as const).find((p) => !isZeroLength((el.props.get(p) as ResolvedValue).value));
  // Any flex item: a column item's main size and a stretched row item's cross size both come from its container.
  const flexItem = parentDisplay === 'flex' || parentDisplay === 'inline-flex';
  // A grid item in implicit auto rows with min-height: auto is at least its content's height (the row's base size is its automatic
  // minimum); with min-height: 0 a definite-height grid shrinks it below its label (Chrome 145: 10px in a 10px grid, not 20px).
  const container = chain.filter((a) => !isContents(a)).at(-1);
  const autoRows = container !== undefined && keywordOf(container.props.get('grid-template-rows') as ResolvedValue) === 'none' && keywordOf(container.props.get('grid-auto-rows') as ResolvedValue) === 'auto' && keywordOf(el.props.get('min-height') as ResolvedValue) === 'auto';
  const gridItem = (parentDisplay === 'grid' || parentDisplay === 'inline-grid') && !autoRows;
  const capped = keywordOf(el.props.get('height') as ResolvedValue) !== 'auto' || keywordOf(el.props.get('max-height') as ResolvedValue) !== 'none' || gridItem || flexItem;
  if (padded !== undefined && capped) {
    const v = el.props.get(padded) as ResolvedValue;
    refuse(v, 'padding-clip', `${padded}: ${valueToString(v.value)} on <select> ${address} is not supported where its height can be less than its label's line: Chrome clips the label to the select's content box, and Dragon clips it to the padding box`, `Remove the vertical padding from <select> ${address}, or leave its height auto outside a grid or flex container.`);
  }
  noteStaticOnNative(el, targets, diagnostics, reported);
  const fieldText = parseComputedColor(ua.systemColors['FieldText'] ?? '');
  if (fieldText === null) throw new Error(`the ${ua.platform} UA dataset has no FieldText colour`);
  for (const [p, isReset] of SELECT_RESETS) {
    const v = el.props.get(p) as ResolvedValue;
    const reverted = v.declared !== null && v.declared.kind === 'keyword' && (v.declared.value === 'revert' || v.declared.value === 'revert-layer');
    if ((v.origin !== 'inherited' || v.declaration !== null) && !reverted) continue;
    if (isReset(v.value, fieldText)) continue;
    const how = reverted ? `resolves ${p}: ${valueToString(v.declared as CssValue)} to ${valueToString(v.value)}` : `inherits ${p}: ${valueToString(v.value)}`;
    refuse(v, `reset-${p}`, `<select> ${address} ${how}, which Chrome's user-agent select rule resets; Dragon does not model that reset yet`, `Set ${p} on <select> ${address} to a value (inherit is fine).`);
  }
  const family = el.props.get('font-family') as ResolvedValue;
  if (family.origin === 'user-agent') {
    refuse(family, 'font', `<select> ${address} uses Chrome's user-agent control font (${valueToString(family.value)}), which the font map does not pin`, `Set font: inherit (or a font-family) on <select> ${address}.`, 'DRAGON_UNSUPPORTED_FONT');
  }
}

/** The container-role longhands of a range input, which Chrome's range layout (a flex container) would read. */
const RANGE_FLEX_LONGHANDS: readonly Longhand[] = ['flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-content', 'row-gap', 'column-gap'];

/**
 * FORM-a A4: an input[type=range] is laid out as its UA shadow tree and painted as CSS boxes when the input and its thumb are both
 * appearance: none (R11, FORM-0 ruling F3). Refused: any other input type (FORM-b), a themed range or thumb (FORM-b), an
 * inline-level range (RF-INL), any display but block or flex, an absolutely positioned range, and a flex container longhand
 * on the input other than its initial value (the shadow tree's flex layout would read it).
 */
function checkRange(el: ResolvedElement, parentDisplay: string | null, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const address = el.element.address;
  const refuse = (v: ResolvedValue | null, what: string, message: string, manual: string): void => refuseOn(el, v, what, 'DRAGON_UNSUPPORTED_VALUE', targets, diagnostics, reported, message, manual);
  const type = el.element.attributes.get('type');
  if (!isRangeType(type)) {
    const id = `input-type|${address}`;
    if (!reported.has(id)) {
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_ELEMENT', { origin: el.element.node.origin, message: `<input> ${address} of type ${type === undefined ? 'text (no type)' : type} is not supported: only type=range is laid out; other inputs wait for the FORM-b package`, manual: `Use type="range", or a div in place of <input> ${address}.` }));
    }
    return;
  }
  const appearance = el.props.get('appearance') as ResolvedValue;
  const thumb = rangePart(el, 'thumb');
  const thumbAppearance = thumb === null ? null : (thumb.props.get('appearance') as ResolvedValue);
  if (keywordOf(appearance) !== 'none' || thumbAppearance === null || keywordOf(thumbAppearance) !== 'none') {
    const v = keywordOf(appearance) !== 'none' ? appearance : thumbAppearance;
    refuse(v, 'theme', `<input type=range> ${address} is painted by the platform theme unless it and its ::-webkit-slider-thumb are both appearance: none (Blink LayoutTheme; FORM-0 ruling F3), which waits for the FORM-b package`, `Set appearance: none on <input> ${address} and on its ::-webkit-slider-thumb.`);
  }
  const display = el.props.get('display') as ResolvedValue;
  const d = valueToString(display.value);
  if (d === 'inline-block' || d === 'inline-flex' || d === 'inline-grid' || d === 'inline') {
    refuse(display, 'inline', `display: ${d} on <input> ${address} makes it an inline-level control, which waits for the RF-INL package (atomic inlines)`, `Set display: block on <input> ${address}, or make it a flex item.`);
  } else if (d !== 'block' && d !== 'flex') {
    refuse(display, 'display', `display: ${d} on <input> ${address} is not supported on a range; only block-level ranges are laid out`, `Set display: block on <input> ${address}.`);
  }
  const position = el.props.get('position') as ResolvedValue;
  const pos = keywordOf(position);
  if (pos === 'absolute' || pos === 'fixed') {
    refuse(position, 'position', `position: ${pos} on <input> ${address} is not supported on a form control yet`, `Position a wrapper element and keep <input> ${address} in its flow.`);
  }
  refuseGridItem(el, parentDisplay, refuse);
  noteStaticOnNative(el, targets, diagnostics, reported);
  refuseScrollInControl(el, el, targets, diagnostics, reported);
  for (const p of RANGE_FLEX_LONGHANDS) {
    const v = el.props.get(p) as ResolvedValue;
    if (v.declaration === null || isInitialByProvenance(v, p)) continue;
    refuse(v, `flex-${p}`, `${p}: ${valueToString(v.value)} on <input type=range> ${address} is not supported: the range's shadow tree is laid out as a flex container, which no fixture proves under it`, `Remove ${p} from <input> ${address}.`);
  }
}

/** The box longhands a themed checkbox's theme overrides (spec item 2), with whether a computed value is the one Chrome uses. */
const CHECKBOX_THEMED_BOX: readonly (readonly [Longhand, (v: CssValue) => boolean])[] = [
  ['box-sizing', (v) => v.kind === 'keyword' && v.value === 'border-box'],
  ...(['padding-top', 'padding-right', 'padding-bottom', 'padding-left'] as const).map((p) => [p, (v: CssValue) => (v.kind === 'length' || v.kind === 'percentage') && v.value === 0] as const),
  ...(['border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style'] as const).map((p) => [p, (v: CssValue) => v.kind === 'keyword' && (v.value === 'none' || v.value === 'hidden')] as const),
];

/**
 * FORM-checkbox: an input[type=checkbox] with appearance: auto is laid out as a box 13px square unless its width or height is set,
 * and drawn as Chrome's light theme draws it (forms/checkbox.ts, layout controls.ts checkboxMarks). A block-level one is a block
 * box; an inline-block one (the UA display) is an atomic inline whose baseline is its border box's block-end edge, as Chrome 145
 * places a leaf theme part on its line (controls-checkbox-inline). An input[type=radio] is laid out the same way, and Dragon draws no themed radio, so
 * one is accepted only inside a box an empty clip or clip-path hides (MASK-CLIP-path-hidden), where Chrome paints nothing of it.
 * Refused: any other appearance, an inline-flex or inline-grid one, a positioned one, a grid item, author padding, border
 * or content-box sizing (which Chrome's theme discards), and a zoom on it or an ancestor; for a drawn checkbox also a translucent
 * accent-color, a disabled one and one of 2px or less.
 */
function checkCheckable(el: ResolvedElement, parentDisplay: string | null, chain: readonly ResolvedElement[], targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const address = el.element.address;
  const type = isRadioType(el.element.attributes.get('type')) ? 'radio' : 'checkbox';
  const refuse = (v: ResolvedValue | null, what: string, message: string, manual: string): void => refuseOn(el, v, what, 'DRAGON_UNSUPPORTED_VALUE', targets, diagnostics, reported, message, manual);
  const appearance = el.props.get('appearance') as ResolvedValue;
  if (keywordOf(appearance) !== 'auto') {
    refuse(appearance, `${type}-appearance`, `appearance: ${valueToString(appearance.value)} on <input type=${type}> ${address} is not supported: only the themed ${type} (appearance: auto) is laid out`, `Remove appearance from <input> ${address}.`);
  }
  const hidden = [...chain, el].some((a) => clipHidesWhole(a));
  if (type === 'radio' && !hidden) {
    refuse(null, 'radio-theme', `<input type=radio> ${address} is drawn by Chrome's theme, which Dragon does not draw yet; a radio is laid out only inside a box an empty clip or clip-path hides (the visually-hidden pattern)`, `Hide <input> ${address} visually (clip-path: inset(50%) on a 1px wrapper) and draw the choice with a styled element, or target web only.`);
  }
  const display = el.props.get('display') as ResolvedValue;
  const d = valueToString(display.value);
  // A themed control's display: inline computes to inline-block (analysis/computed.ts's appearance adjustment).
  if (d === 'inline-flex' || d === 'inline-grid') {
    refuse(display, 'inline', `display: ${d} on <input type=${type}> ${address} is not supported: only a block-level or inline-block ${type} is laid out`, `Remove display from <input> ${address}, or set display: block on it.`);
  } else if (d !== 'block' && d !== 'inline-block') {
    refuse(display, 'display', `display: ${d} on <input type=${type}> ${address} is not supported; only a block-level or inline-block ${type} is laid out`, `Set display: block on <input> ${address}.`);
  }
  const position = el.props.get('position') as ResolvedValue;
  const pos = keywordOf(position);
  if (pos === 'absolute' || pos === 'fixed') {
    refuse(position, 'position', `position: ${pos} on <input> ${address} is not supported on a form control yet`, `Position a wrapper element and keep <input> ${address} in its flow.`);
  }
  refuseGridItem(el, parentDisplay, refuse);
  // The engine gives an auto size the 13px part size, but Chrome 145 stretches it as a natural size: an auto-width checkbox in a
  // 100px column flex is 93px wide (controls-checkbox, refused case p).
  const container = chain.filter((a) => !isContents(a)).at(-1);
  if (container !== undefined && (parentDisplay === 'flex' || parentDisplay === 'inline-flex')) {
    const column = (keywordOf(container.props.get('flex-direction') as ResolvedValue) ?? 'row').startsWith('column');
    const self = keywordOf(el.props.get('align-self') as ResolvedValue);
    const align = self === 'auto' || self === null ? keywordOf(container.props.get('align-items') as ResolvedValue) : self;
    const cross = column ? 'width' : 'height';
    const size = el.props.get(cross) as ResolvedValue;
    if ((align === 'normal' || align === 'stretch') && keywordOf(size) === 'auto') {
      refuse(size, `${type}-stretch`, `<input type=${type}> ${address} with ${cross}: auto is stretched by its flex container, as Chrome stretches a ${type}'s natural size, which Dragon does not lay out yet`, `Give <input> ${address} a ${cross}, or set align-self: center on it.`);
    }
  }
  for (const [p, used] of CHECKBOX_THEMED_BOX) {
    const v = el.props.get(p) as ResolvedValue;
    if (used(v.value)) continue;
    refuse(v, `${type}-${p}`, `${p}: ${valueToString(v.value)} on <input type=${type}> ${address} is not supported: Chrome's theme discards a themed ${type}'s padding and border, which no fixture pins`, `Remove ${p} from <input> ${address}.`);
  }
  if (type === 'checkbox') checkCheckboxPaint(el, targets, diagnostics, reported);
  for (const a of [...chain, el]) {
    const z = a.props.get('zoom') as ResolvedValue | undefined;
    if (z === undefined || (z.value.kind === 'number' && z.value.value === 1) || keywordOf(z) === 'normal') continue;
    refuse(z, `${type}-zoom`, `zoom: ${valueToString(z.value)} on ${a.element.address} zooms <input type=${type}> ${address}, ${type === 'checkbox' ? 'whose themed drawing Dragon draws' : 'whose themed part Dragon lays out'} at zoom 1 only`, `Remove zoom from ${a.element.address}.`);
    break;
  }
  noteStaticOnNative(el, targets, diagnostics, reported);
}

/** What Dragon's drawing of a themed checkbox does not cover: a translucent or unresolved accent, a checkbox of 2px or less, a disabled one. */
function checkCheckboxPaint(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const address = el.element.address;
  const refuse = (v: ResolvedValue | null, what: string, message: string, manual: string): void => refuseOn(el, v, what, 'DRAGON_UNSUPPORTED_VALUE', targets, diagnostics, reported, message, manual);
  const accent = el.props.get('accent-color') as ResolvedValue;
  if (accent.value.kind === 'color' && accent.value.value.alpha !== 255) {
    refuse(accent, 'checkbox-accent', `a translucent accent-color on <input type=checkbox> ${address} is not supported: Chrome blends it with the page, not with the checkbox, which no fixture pins`, `Use an opaque accent-color on <input> ${address}.`);
  } else if (accent.value.kind !== 'color' && keywordOf(accent) !== 'auto') {
    refuse(accent, 'checkbox-accent', `accent-color: ${valueToString(accent.value)} on <input type=checkbox> ${address} did not resolve to a colour`, `Use a colour for accent-color on <input> ${address}.`);
  }
  for (const p of ['width', 'height'] as const) {
    const v = el.props.get(p) as ResolvedValue;
    // Chrome draws a checkbox of 2 CSS px or less as a plain square without antialiasing, which the native draws do not match.
    if (v.value.kind === 'length' && v.value.unit === 'px' && v.value.value <= 2) {
      refuse(v, 'checkbox-tiny', `${p}: ${valueToString(v.value)} on <input type=checkbox> ${address} is not supported: Chrome draws a checkbox of 2px or less as a plain square without antialiasing, which Dragon does not draw yet`, `Give <input> ${address} a ${p} above 2px.`);
    }
  }
  if (el.element.attributes.has('disabled')) {
    refuse(null, 'checkbox-disabled', `a disabled <input type=checkbox> ${address} is not supported: its theme colours are not captured`, `Remove disabled from <input> ${address}, or draw a disabled state with a div.`);
  }
}

/** A range shadow part of input el (resolve.ts), or null. */
function rangePart(el: ResolvedElement, part: 'container' | 'track' | 'thumb'): ResolvedElement | null {
  let at: ResolvedElement | undefined = el;
  while (at !== undefined) {
    const next: ResolvedElement | undefined = at.children.find((c): c is ResolvedElement => c.kind === 'element' && rangePartOf(c)?.part !== undefined && rangePartOf(c)?.part !== null);
    if (next === undefined) return null;
    if (rangePartOf(next)?.part === part) return next;
    at = next;
  }
  return null;
}

/** A range part inherits its direction from the input: a direction set in a part rule is refused (cascade.ts maps flow-relative sides by the input's). */
function checkRangePart(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const info = rangePartOf(el);
  if (info === undefined || info.part === null) return;
  const host = info.host.address;
  const refuse = (v: ResolvedValue, what: string, message: string, manual: string): void => refuseOn(el, v, what, 'DRAGON_UNSUPPORTED_VALUE', targets, diagnostics, reported, message, manual);
  const direction = el.props.get('direction') as ResolvedValue;
  if (direction.declaration !== null) refuse(direction, 'part-direction', `direction on the ${info.part} of <input> ${host} is not supported: a range part takes its input's direction`, `Set direction on <input> ${host} instead.`);
  if (info.part === 'container') return;
  // The engine lays out the track as a block container holding the thumb, and moves the thumb as an in-flow block (controls.ts).
  const display = el.props.get('display') as ResolvedValue;
  const d = valueToString(display.value);
  if (d !== 'block') refuse(display, 'part-display', `display: ${d} on the ${info.part} of <input> ${host} is not supported: only a block ${info.part} is laid out`, `Remove display from the ::-webkit-slider-${info.part === 'thumb' ? 'thumb' : 'runnable-track'} rule of <input> ${host}.`);
  const float = el.props.get('float') as ResolvedValue;
  if (info.part === 'thumb' && keywordOf(float) !== 'none') refuse(float, 'part-float', `float: ${valueToString(float.value)} on the thumb of <input> ${host} is not supported: the value moves only an in-flow thumb`, `Remove float from the ::-webkit-slider-thumb rule of <input> ${host}.`);
}

/** An absolutely positioned box inside a form control: the engine does not look up its containing block there (control-out-of-flow). */
/** A control, or a box inside one, that scrolls: the engine decides no scroll range inside a control, and the native scroll view needs one. */
function refuseScrollInControl(el: ResolvedElement, control: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const native = targets.filter((t) => t === 'ios' || t === 'android');
  for (const p of ['overflow-x', 'overflow-y'] as const) {
    const v = el.props.get(p) as ResolvedValue;
    const k = keywordOf(v);
    if (k !== 'auto' && k !== 'scroll') continue;
    const where = el === control ? `on <${el.element.tag}> ${el.element.address}` : `on <${el.element.tag}> ${el.element.address} inside <${control.element.tag}> ${control.element.address}`;
    refuseOn(el, v, 'scroll', 'DRAGON_UNSUPPORTED_VALUE', native, diagnostics, reported, `${p}: ${k} ${where} is not supported on native: the engine decides no scroll range inside a form control`, `Use overflow: hidden or visible ${where}, or move the scrolling box outside the control.`);
    return;
  }
}

/**
 * LayoutFieldset::FindInFlowLegend: a fieldset's first legend among its layout children (display: none skipped, display: contents
 * looked through, as ios-layout.ts boxChildren lowers them) that is neither floated nor out of flow, or null.
 */
export function renderedLegendOf(fieldset: ResolvedElement): ResolvedElement | null {
  for (const c of fieldset.children) {
    if (c.kind !== 'element') continue;
    const display = keywordOf(c.props.get('display') as ResolvedValue);
    if (display === 'none') continue;
    if (display === 'contents') {
      const inner = renderedLegendOf(c);
      if (inner !== null) return inner;
      continue;
    }
    if (c.element.tag !== 'legend') continue;
    const pos = keywordOf(c.props.get('position') as ResolvedValue);
    if (keywordOf(c.props.get('float') as ResolvedValue) === 'none' && pos !== 'absolute' && pos !== 'fixed') return c;
  }
  return null;
}

/**
 * HTML §15.3.13: a block fieldset is laid out as Blink's FieldsetLayoutAlgorithm does (block.ts layoutFieldset), its rendered legend
 * a block. Refused: any other display, a floated or out-of-flow fieldset, overflow (Chrome moves it to the anonymous contents box,
 * leaving the legend outside the clip), multi-column and size containment on it (the contents box's, which is not modelled), and,
 * with a rendered legend, a painted border, background or box shadow (FieldsetPainter cuts the legend out of the top border and
 * moves the border box to the legend's middle, which no target draws yet).
 */
function checkFieldset(el: ResolvedElement, parentDisplay: string | null, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const address = el.element.address;
  const refuse = (on: ResolvedElement, v: ResolvedValue, what: string, message: string, manual: string): void => refuseOn(on, v, what, 'DRAGON_UNSUPPORTED_VALUE', targets, diagnostics, reported, message, manual);
  refuseGridItem(el, parentDisplay, (v, what, message, manual) => refuseOn(el, v, what, 'DRAGON_UNSUPPORTED_VALUE', targets, diagnostics, reported, message, manual));
  const prop = (on: ResolvedElement, p: Longhand): ResolvedValue => on.props.get(p) as ResolvedValue;
  const display = keywordOf(prop(el, 'display'));
  if (display !== 'block') {
    refuse(el, prop(el, 'display'), 'fieldset-display', `display: ${valueToString(prop(el, 'display').value)} on <fieldset> ${address} is not laid out yet; only a block fieldset is`, `Set display: block on <fieldset> ${address}, or use a div.`);
    return;
  }
  const pos = keywordOf(prop(el, 'position'));
  if (pos === 'absolute' || pos === 'fixed') refuse(el, prop(el, 'position'), 'fieldset-position', `position: ${pos} on <fieldset> ${address} is not supported yet`, `Position a wrapper element and keep <fieldset> ${address} in its flow.`);
  if (keywordOf(prop(el, 'float')) !== 'none') refuse(el, prop(el, 'float'), 'fieldset-float', `float: ${keywordOf(prop(el, 'float'))} on <fieldset> ${address} is not supported yet`, `Float a wrapper element instead of <fieldset> ${address}.`);
  for (const p of ['overflow-x', 'overflow-y'] as const) {
    const k = keywordOf(prop(el, p));
    if (k === 'visible') continue;
    refuse(el, prop(el, p), 'fieldset-overflow', `${p}: ${k} on <fieldset> ${address}: Chrome clips or scrolls the fieldset's anonymous contents box and not its legend, which Dragon does not model`, `Put the overflow on a wrapper inside <fieldset> ${address}.`);
    break;
  }
  if (keywordOf(prop(el, 'column-count')) !== 'auto' || keywordOf(prop(el, 'column-width')) !== 'auto') refuse(el, prop(el, 'column-count'), 'fieldset-columns', `columns on <fieldset> ${address} lay out its anonymous contents box, which Dragon does not model`, `Put the columns on a wrapper inside <fieldset> ${address}.`);
  if (keywordOf(prop(el, 'contain')) !== 'none') refuse(el, prop(el, 'contain'), 'fieldset-contain', `contain on <fieldset> ${address} is not laid out yet`, `Put the containment on a wrapper inside <fieldset> ${address}.`);
  const legend = renderedLegendOf(el);
  if (legend === null) return;
  const legendAddress = legend.element.address;
  const ld = prop(legend, 'display');
  if (keywordOf(ld) !== 'block') refuse(legend, ld, 'legend-display', `display: ${valueToString(ld.value)} on <legend> ${legendAddress}, the rendered legend of <fieldset> ${address}, is not laid out yet; only a block legend is`, `Set display: block on <legend> ${legendAddress}.`);
  if (keywordOf(prop(legend, 'position')) === 'sticky') refuse(legend, prop(legend, 'position'), 'legend-sticky', `position: sticky on <legend> ${legendAddress}, the rendered legend of <fieldset> ${address}, is not supported yet`, `Remove position: sticky from <legend> ${legendAddress}.`);
  refuseScrollInControl(legend, el, targets, diagnostics, reported);
  const paint = `with the rendered legend <legend> ${legendAddress}, Chrome cuts the legend out of the fieldset's top border and moves the border box down to the legend's middle (FieldsetPainter), which no target draws yet`;
  const colors = usedColors(el);
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    const width = prop(el, `border-${side}-width`);
    if (width.value.kind !== 'length' || width.value.value === 0 || ['none', 'hidden'].includes(keywordOf(prop(el, `border-${side}-style`))) || colors[`border-${side}-color`].alpha === 0) continue;
    refuse(el, width, 'fieldset-legend-border', `the ${side} border of <fieldset> ${address} ${paint}`, `Set border: none (or a transparent border colour) on <fieldset> ${address}, or draw the frame on a wrapper.`);
    break;
  }
  if (colors['background-color'].alpha !== 0 || keywordOf(prop(el, 'background-image')) !== 'none') {
    refuse(el, prop(el, 'background-color'), 'fieldset-legend-background', `the background of <fieldset> ${address} ${paint}`, `Put the background on a wrapper around <fieldset> ${address}.`);
  }
  if (keywordOf(prop(el, 'box-shadow')) !== 'none') refuse(el, prop(el, 'box-shadow'), 'fieldset-legend-shadow', `the box shadow of <fieldset> ${address} ${paint}`, `Put the shadow on a wrapper around <fieldset> ${address}.`);
}

/**
 * An absolutely positioned box whose containing block is a fieldset: Chrome's containing block there is the fieldset's anonymous
 * contents box (LayoutObject::ComputeIsAbsoluteContainer), below the rendered legend and only as tall as the contents when the
 * fieldset's height is not definite (min-height stretches the fieldset, not that box), which Dragon does not model. So what reads
 * that box's top or height is refused: a top, bottom or percentage size with a rendered legend, else a bottom, a percentage top
 * or a percentage size. A px top without a legend reads the padding box's top, which the contents box shares.
 */
function checkInsideFieldset(el: ResolvedElement, chain: readonly ResolvedElement[], targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  if (keywordOf(el.props.get('position') as ResolvedValue) !== 'absolute') return;
  const cb = [...chain].reverse().find((a) => keywordOf(a.props.get('position') as ResolvedValue) !== 'static');
  if (cb === undefined || cb.element.tag !== 'fieldset' || keywordOf(cb.props.get('display') as ResolvedValue) !== 'block') return;
  const legend = renderedLegendOf(cb);
  const read = (['top', 'bottom', 'height', 'min-height', 'max-height'] as const).find((p) => {
    const v = el.props.get(p) as ResolvedValue;
    if (p === 'top') return legend !== null ? keywordOf(v) !== 'auto' : hasPercentage(v);
    if (p === 'bottom') return keywordOf(v) !== 'auto';
    return hasPercentage(v);
  });
  if (read === undefined) return;
  const box = legend === null ? `the anonymous contents box of <fieldset> ${cb.element.address}, only as tall as its contents` : `the contents of <fieldset> ${cb.element.address} below its rendered legend <legend> ${legend.element.address}`;
  refuseOn(el, el.props.get(read) as ResolvedValue, 'fieldset-contents-cb', 'DRAGON_UNSUPPORTED_VALUE', targets, diagnostics, reported, `${read} on the absolutely positioned ${el.element.address} reads its containing block, ${box}, which Dragon does not model yet`, `Position ${el.element.address} against a wrapper inside <fieldset> ${cb.element.address} (position: relative on the wrapper).`);
}

function checkInsideButton(el: ResolvedElement, button: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  // FORM-b: a text field's inner editor scrolls in Chrome only once the user edits; at rest it is lowered as a clip (ios-layout.ts).
  if (textFieldPartOf(el)?.part !== 'editor') refuseScrollInControl(el, button, targets, diagnostics, reported);
  const position = el.props.get('position') as ResolvedValue;
  const pos = keywordOf(position);
  if (pos !== 'absolute' && pos !== 'fixed') return;
  // A block button lays out its out-of-flow boxes as any block container does (controls-button-abspos), but Chrome gives one with
  // both insets of an axis auto the static position of an inline in the button's centred line, which Dragon does not.
  if (pos === 'absolute' && button.element.tag === 'button' && keywordOf(button.props.get('display') as ResolvedValue) === 'block') {
    const auto = (p: Longhand): boolean => keywordOf(el.props.get(p) as ResolvedValue) === 'auto';
    const axis = auto('left') && auto('right') ? 'left' : auto('top') && auto('bottom') ? 'top' : null;
    if (axis === null) return;
    refuseOn(el, el.props.get(axis) as ResolvedValue, 'inside-static', 'DRAGON_UNSUPPORTED_VALUE', targets.filter((t) => t === 'ios' || t === 'android'), diagnostics, reported, `${axis}: auto on the absolutely positioned <${el.element.tag}> ${el.element.address} inside <button> ${button.element.address}, with its opposite inset auto too, places it at its static position, which Chrome takes from the button's centred line and Dragon does not lay out`, `Set ${axis} (or ${axis === 'left' ? 'right' : 'bottom'}) on ${el.element.address}.`);
    return;
  }
  refuseOn(el, position, 'inside', 'DRAGON_UNSUPPORTED_VALUE', targets, diagnostics, reported, `position: ${pos} on <${el.element.tag}> ${el.element.address} inside <${button.element.tag}> ${button.element.address} is not supported yet: an absolutely positioned box inside a form control`, `Position the box outside <${button.element.tag}> ${button.element.address}.`);
}

/** The computed-value refusals of a resolved tree. region: when given, only its elements' own checks run; null checks every element. */
export function checkComputed(root: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, profileOf: ProfileOf, fonts: FamilyKeyContext, realFaceAt: (address: string) => boolean, shapedAt: (address: string) => boolean, faults: GenBFaults & TxtWFaults & TxtFvFaults & TxtFtFaults & TxtFstretchFaults & TxtFfFaults & TxtFsFaults & TxtFillFaults & TxtFxFaults & FxFaults & MaskFaults & TransformExtraFaults & BorderImageFaults & ScrollContainmentFaults & Txt2IFaults & Txt2dFaults & Txt2lbFaults & Txt2talFaults & TextBoxFaults & BoxDecorationFaults & BackgroundBlendFaults & MulticolFaults & ContainIntrinsicFaults & MotionFaults & FieldSizingFaults & FieldFontWidthFaults = { ...GEN_B_FAULTS, ...TXT_W_FAULTS, ...TXT_FV_FAULTS, ...TXT_FT_FAULTS, ...TXT_FSTRETCH_FAULTS, ...TXT_FF_FAULTS, ...TXT_FS_FAULTS, ...TXT_FILL_FAULTS, ...TXT_FX_FAULTS, ...FX_FAULTS, ...MASK_FAULTS, ...TRANSFORM_EXTRA_FAULTS, ...BORDER_IMAGE_FAULTS, ...SCROLL_CONTAINMENT_FAULTS, ...TXT2_I_FAULTS, ...TXT2_D_FAULTS, ...TXT2_LB_FAULTS, ...TXT2_TAL_FAULTS, ...TEXT_BOX_FAULTS, ...BOX_DECORATION_FAULTS, ...BACKGROUND_BLEND_FAULTS, ...MULTICOL_FAULTS, ...CONTAIN_INTRINSIC_FAULTS, ...MOTION_FAULTS, ...FIELD_SIZING_FAULTS, ...FIELD_FONT_WIDTH_FAULTS }, region: ReadonlySet<ResolvedElement> | null = null, regionFaults: Pick<SeldR2Faults, 'stateRegionReadsIgnored' | 'stateWalkReadersSkipped'> = { stateRegionReadsIgnored: false, stateWalkReadersSkipped: false }): void {
  const propagated = propagatedFrom(root);
  if (!faults.maskLayerAccepted) for (const m of [...maskBackdropRefusals(root), ...maskDecorationRefusals(root, analyzeDecorations(root).applied)]) refuseMask(m.el, targets, diagnostics, reported, m.refusal);
  const parents = parentsOf(root);
  const ancestorsOf = (el: ResolvedElement): ResolvedElement[] => {
    const out: ResolvedElement[] = [];
    for (let a = parents.get(el); a !== undefined; a = parents.get(a)) out.push(a);
    return out;
  };
  // scroller: the nearest ancestor scroll container's address (the viewport's, "the viewport", for the root), or null.
  // around: the native scroll views around el, outermost first (analysis/touch-action.ts).
  // layoutParent: the nearest ancestor that is not display: contents (the one whose box el's boxes sit in), or null for the root.
  // staleLh: the inherited em or % lengths an ancestor inherits over its own font size (checkViewportFont).
  // button: the form control el is inside, or null; parentDisplay: the display of el's layout parent, or null for the root.
  // parentZoom: the parent's effective zoom (analysis/zoom.ts).
  // chain: el's ancestors, outermost first.
  // Every element's own checks read only it, its ancestors and its descendants, except a text field's (the grid items around it and
  // its grid ancestors), an absolute box's (its fieldset's legend) and any check in a tree with a top-layer box (its DOM ancestors).
  const reads = !regionFaults.stateRegionReadsIgnored;
  const whole = region === null || (reads && [...parents.keys()].some((el) => topLayerAncestorsOf(el) !== undefined));
  const checked = (el: ResolvedElement): boolean =>
    whole || region.has(el) || (reads && ((el.element.tag === 'input' && isTextFieldType(el.element.attributes.get('type'))) || el.element.tag === 'textarea' || keywordOf(el.props.get('position') as ResolvedValue) === 'absolute'));
  // A state's walk enters only subtrees holding a box it checks; the facts it carries down are read by nothing else.
  const enters = whole ? null : new Set<ResolvedElement>();
  if (enters !== null) {
    const skipReaders = regionFaults.stateWalkReadersSkipped;
    const mark = (el: ResolvedElement): boolean => {
      let any = skipReaders ? region?.has(el) === true : checked(el);
      for (const c of el.children) if (c.kind === 'element') any = mark(c) || any;
      if (any) enters.add(el);
      return any;
    };
    mark(root);
  }
  const walk = (el: ResolvedElement, hidden: boolean, scroller: string | null, around: readonly NativePanner[], layoutParent: ResolvedElement | null, staleLh: ReadonlySet<Longhand>, button: ResolvedElement | null, parentDisplay: string | null, parentZoom: number, chain: readonly ResolvedElement[]): void => {
    if (enters !== null && !enters.has(el)) return;
    const zoom = effectiveZoom(el, parentZoom);
    const inheritedZoom = parentZoomOf(el, parentZoom);
    const run = checked(el);
    // SVG-a1: a shape is the content of its <svg>, never a box (elements/svg.ts), so it takes the SVG checks and the effect
    // refusals that hold on any element Chrome paints (no target draws a shape's filter or mask either, nor a non-initial 3D transform property).
    if (isSvgShapeTag(el.element.tag)) {
      if (!run) return;
      checkSvg(el, targets, diagnostics, reported);
      checkFilter(el, targets, diagnostics, reported, faults);
      checkMask(el, targets, diagnostics, reported, faults, propagated, true);
      checkTransformExtra(el, targets, diagnostics, reported, faults);
      checkZoom(el, zoom, inheritedZoom, true, targets, diagnostics, reported);
      checkScrollContainment(el, targets, diagnostics, reported, faults);
      checkIntrinsicSize(el, targets, diagnostics, reported, faults);
      checkMulticol(el, chain, true, targets, diagnostics, reported, faults);
      checkMotion(el, targets, diagnostics, reported, faults);
      checkColorScheme(el, root, targets, diagnostics, reported);
      // A refusal reached through var() (an arc in d, say) is reported on shapes too; the profile pass stays with boxes.
      checkSubstitution(el, targets, diagnostics, reported, null, fonts);
      checkRegisteredSubstitution(el, diagnostics, reported);
      return;
    }
    const here = hidden || keywordOf(el.props.get('display') as ResolvedValue) === 'none';
    // A top-layer box inherits from its DOM ancestors, not from the root its box sits in.
    const up = topLayerAncestorsOf(el);
    const stale = staleInherited(el, up === undefined ? staleLh : up.reduce<ReadonlySet<Longhand>>((s, a) => staleInherited(a, s), new Set()));
    const self = nativePanner(el, propagated);
    const panners = self === null ? around : [...around, self];
    const descend = (): void => {
      const inside = button ?? (isControlTag(el.element.tag) ? el : null);
      const display = keywordOf(el.props.get('display') as ResolvedValue);
      const own = el !== propagated && isScrollKeyword(keywordOf(el.props.get('overflow-x') as ResolvedValue)) ? el.element.address : null;
      const inner = el === root ? own : (own ?? scroller);
      const boxParent = isContents(el) ? layoutParent : el;
      for (const c of el.children) if (c.kind === 'element') walk(c, here, inner, panners, boxParent, stale, inside, display === 'contents' ? parentDisplay : display, zoom, [...chain, el]);
    };
    if (!run) return descend();
    if (el.element.tag === 'svg') checkSvg(el, targets, diagnostics, reported);
    checkOverflow(el, targets, diagnostics, reported);
    checkLineClamp(el, here, targets, diagnostics, reported);
    if (!here) checkStartOverflowBackground(el, propagated, targets.filter((t) => t === 'ios' || t === 'android'), diagnostics, reported);
    if (!here) checkOverscrollChaining(el, around, targets.filter((t) => t === 'ios' || t === 'android'), diagnostics, reported);
    if (!here) checkTouchAction(el, panners, targets.filter((t) => t === 'ios' || t === 'android'), diagnostics, reported);
    if (!here) checkPercentRelative(el, scroller === null ? null : el === root ? 'on the root (the viewport is its scroll container)' : `inside the scroll container ${scroller}`, targets, diagnostics, reported);
    checkSubstitution(el, targets, diagnostics, reported, profileOf, fonts);
    checkRegisteredSubstitution(el, diagnostics, reported);
    checkFilter(el, targets, diagnostics, reported, faults);
    checkTransformExtra(el, targets, diagnostics, reported, faults);
    checkZoom(el, zoom, inheritedZoom, isReplacedTag(el.element.tag) || el.element.tag === 'svg', targets, diagnostics, reported);
    // Font-metric lengths taken from the parent (analysis/font-units.ts).
    checkFontUnits(el, targets, diagnostics, reported);
    // The containment family, initial values only, and container-type (analysis/scroll-containment.ts).
    checkScrollContainment(el, targets, diagnostics, reported, faults);
    checkIntrinsicSize(el, targets, diagnostics, reported, faults);
    // The multicol family: the multi-column containers the engine lays out, and the rest at initial values only (analysis/multicol.ts).
    checkMulticol(el, chain, here, targets, diagnostics, reported, faults);
    if (!here) checkImageRendering(el, targets, diagnostics, reported, faults);
    // The motion path family, initial values only (analysis/motion.ts).
    checkMotion(el, targets, diagnostics, reported, faults);
    // field-sizing: content on a replaced element (analysis/field-sizing.ts).
    checkFieldSizing(el, targets, diagnostics, reported, faults);
    if (!here) checkColorScheme(el, root, targets, diagnostics, reported);
    if (!here) checkBidi(el, diagnostics, reported);
    if (!here) checkContentsText(el, layoutParent, targets, diagnostics, reported);
    if (!here) checkPosition(el, el === root, targets, diagnostics, reported);
    if (!here) checkAspectRatio(el, layoutParent, parentDisplay, targets, diagnostics, reported);
    if (!here && el.element.tag === 'fieldset') checkFieldset(el, parentDisplay, targets, diagnostics, reported);
    if (!here) checkInsideFieldset(el, chain, targets, diagnostics, reported);
    if (!here && isReplacedTag(el.element.tag)) checkReplaced(el, targets, diagnostics, reported);
    else if (!here && el.element.tag === 'button') {
      checkButton(el, parentDisplay, targets, diagnostics, reported, environmentOf(root).ua);
      checkInline(el, targets, diagnostics, reported, shapedAt, environmentOf(root).ua);
    } else if (!here && el.element.tag === 'select') {
      checkSelect(el, parentDisplay, chain, targets, diagnostics, reported, environmentOf(root).ua);
      checkInline(el, targets, diagnostics, reported, shapedAt, environmentOf(root).ua);
    } else if (!here && ((el.element.tag === 'input' && isTextFieldType(el.element.attributes.get('type'))) || el.element.tag === 'textarea')) {
      checkTextField(el, layoutParent, parentDisplay, chain, targets, diagnostics, reported, environmentOf(root).hostTextEditing === true, faults);
      checkInline(el, targets, diagnostics, reported, shapedAt, environmentOf(root).ua);
    } else if (!here && el.element.tag === 'input' && (isCheckboxType(el.element.attributes.get('type')) || isRadioType(el.element.attributes.get('type')))) {
      checkCheckable(el, parentDisplay, chain, targets, diagnostics, reported);
      checkInline(el, targets, diagnostics, reported, shapedAt, environmentOf(root).ua);
    } else if (!here && el.element.tag === 'input') {
      checkRange(el, parentDisplay, targets, diagnostics, reported);
      checkInline(el, targets, diagnostics, reported, shapedAt, environmentOf(root).ua);
    } else if (!here && rangePartOf(el) !== undefined) {
      checkRangePart(el, targets, diagnostics, reported);
      checkInline(el, targets, diagnostics, reported, shapedAt, environmentOf(root).ua);
    } else if (!here) {
      checkInlineLevel(el, targets, diagnostics, reported);
      checkViewportFont(el, stale, targets.filter((t) => t === 'ios' || t === 'android'), diagnostics, reported);
      checkInline(el, targets, diagnostics, reported, shapedAt, environmentOf(root).ua);
      checkTextOverflow(el, propagated, targets, diagnostics, reported);
      checkTextIndent(el, targets, diagnostics, reported);
      checkTextWrapStyle(el, layoutParent, ancestorsOf(el), zoom, targets, diagnostics, reported, shapedAt);
      // TXT2-d: word-break values no Chrome case proves (analysis/break-all.ts).
      checkWordBreak(el, targets, diagnostics, reported, faults);
      // NA-NATIVE: ::-webkit-scrollbar rules that draw a custom scrollbar (analysis/webkit-scrollbar.ts).
      checkWebkitScrollbar(el, diagnostics, reported);
      // TXT2-lb: line-break strictness over text no Chrome case proves (analysis/line-break.ts).
      checkLineBreak(el, targets, diagnostics, reported, shapedAt, faults);
      checkHyphens(el, targets, diagnostics, reported, faults);
      // TXT2-tal: text-align-last values the engine does not lay out (analysis/text-align-last.ts).
      checkTextAlignLast(el, holdsInlineContent(el), targets, diagnostics, reported, faults);
      // text-box-trim where the engine does not trim (analysis/text-box.ts).
      checkTextBox(el, layoutParent, root, targets, diagnostics, reported, faults);
      // TXT-FONTFEAT: font-variant features over real faces (analysis/font-variant.ts).
      checkFontVariant(el, targets, diagnostics, reported, shapedAt, faults);
      // TXT-FONTFEAT: kerning, optical sizing and language override over real faces (analysis/font-tuning.ts).
      checkFontTuning(el, targets, diagnostics, reported, shapedAt, faults);
      checkFontStretch(el, targets, diagnostics, reported, shapedAt, faults);
      checkFontFeatures(el, targets, diagnostics, reported, shapedAt, faults);
    }
    checkMask(el, targets, diagnostics, reported, faults, propagated, false);
    if (!here) checkMasksInside(el, targets, diagnostics, reported, faults, propagated);
    checkBorderImage(el, targets, diagnostics, reported, faults);
    checkBoxDecoration(el, targets, diagnostics, reported, faults);
    checkBackgroundBlend(el, targets, diagnostics, reported, faults);
    // Paint modules' computed-value refusals (analysis/paint-values), in registry order.
    if (!here) for (const m of PAINT_VALUES) m.check?.(el, targets, diagnostics, reported, propagated);
    if (!here && button !== null) checkInsideButton(el, button, targets, diagnostics, reported);
    checkGeneratedContent(el, targets, diagnostics, reported);
    descend();
  };
  walk(root, false, 'viewport', [], null, new Set(), null, null, 1, []);
  checkPixelatedTransformed(root, targets, diagnostics, reported, faults);
  // SCROLL-SNAP: a scroll container that snaps to a snap area, which native does not yet (analysis/scroll-containment.ts).
  checkScrollSnap(root, propagated, targets.filter((t) => t === 'ios' || t === 'android'), diagnostics, reported, faults);
  // FLT: floats beside what the engine does not move (checkFloats).
  checkFloats(root, propagated, targets, diagnostics, reported);
  // POSX-f2: fixed boxes whose containing block a filter would make (checkFixedContainingBlocks).
  checkFixedContainingBlocks(root, propagated, targets, diagnostics, reported);
  // POSX-s: sticky boxes the engine does not offset (checkSticky).
  checkSticky(root, propagated, targets, diagnostics, reported);
  checkTopLayer(root, targets, diagnostics, reported);
  // SIZE-KW: stretch heights the engine does not fill (checkStretchHeights).
  checkStretchHeights(root, targets, diagnostics, reported);
  checkUserAgentDefaults(root, targets, environmentOf(root).ua, diagnostics, reported, realFaceAt, faults);
  // PNT2: transforms where they would change layout or paint beyond the box (analysis/paint-values/transform.ts).
  checkTransformContexts(root, targets, diagnostics, reported);
  // FX-0: backdrop-filter and mix-blend-mode on native only where Chrome changes no pixel (analysis/fx.ts).
  checkFx(root, propagated, targets, diagnostics, reported);
  // css-contain-2: containment Dragon does not lay out (analysis/containment-checks.ts).
  checkContainment(root, targets, diagnostics, reported);
  // PNT1: outlines the native root view would paint out of Chrome's order (analysis/paint-values/outline.ts).
  const opacityGroups = new Set([...opacityGroupPlans(root)].flatMap(([id, plan]) => (plan.kind === 'group' && plan.filter.length === 0 ? [id] : [])));
  checkOutlinePlacement(root, propagated, targets, diagnostics, reported, opacityGroups);
  checkDecorations(root, targets, diagnostics, reported, realFaceAt);
  // TXT-FONTFEAT: synthesized small caps beside what no Chrome case proves (analysis/small-caps.ts).
  checkSmallCaps(root, targets, diagnostics, reported, shapedAt);
  // TXT-FX: text shadows a target does not draw as Chrome does (analysis/text-shadow.ts).
  checkTextShadows(root, targets, diagnostics, reported, realFaceAt, faults);
  // TXT-FX: text strokes a target does not draw as Chrome does (analysis/text-stroke.ts).
  checkTextStrokes(root, targets, diagnostics, reported, realFaceAt, faults);
  // TXT2-e: transformed text native targets refuse (analysis/text-transform.ts).
  checkTextTransform(root, targets, diagnostics, reported);
}

const GENERATED_DISPLAY_OWNER: readonly (readonly [RegExp, string])[] = [
  [/list-item/, 'the ::marker package GEN-d6'],
  [/^table|^inline-table$/, 'the table package TBL'],
  [/^contents$/, 'the generated-content package GEN-d'],
  [/^ruby/, 'the generated-content package GEN-d'],
];

// GEN-a (notes/T151-gen-spec.md R4, R6, R8): the ::before and ::after boxes resolve.ts refused on their host (a replaced element, a
// form control or the root), a generated box whose display is a list item, a table part, contents or ruby, and a direction declared
// on a generated box, which takes its host's direction. Each is refused on every target at the declaration.
function checkGeneratedContent(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  const refuse = (v: ResolvedValue, at: string, what: string, message: string, manual: string): void => {
    const origin = v.declaration === null ? el.element.node.origin : authored(v.declaration.valueSpan);
    for (const t of targets) {
      const id = `${t}|gen-${what}|${JSON.stringify(origin)}|${at}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', { origin, target: t, message, manual, basis: 'computed-value' }));
    }
  };
  for (const r of refusedGenerationOf(el)) {
    const at = `${el.element.address}::${r.pseudo}`;
    refuse(r.content, at, 'host', `content: ${valueToString(r.content.value)} on ${at} is not supported yet: ${r.reason}`, `Remove the ::${r.pseudo} rule's content for <${el.element.tag}> ${el.element.address}, or put the content in a real element beside it.`);
  }
  const info = generatedPseudoOf(el);
  if (info === undefined) return;
  const at = el.element.address;
  const display = el.props.get('display') as ResolvedValue;
  const shown = valueToString(display.value);
  const owner = GENERATED_DISPLAY_OWNER.find(([re]) => re.test(shown));
  if (owner !== undefined) refuse(display, at, 'display', `display: ${shown} on ${at} is not supported yet on a generated box (${owner[1]})`, `Give ${at} display: inline or block.`);
  const direction = el.props.get('direction') as ResolvedValue;
  if (direction.origin === 'author') refuse(direction, at, 'direction', `direction on ${at} is not supported: a generated box takes its host ${info.host.element.address}'s direction (notes/T151-gen-spec.md R6)`, `Set direction on ${info.host.element.address} instead.`);
}

// TXT-FONTFEAT (css-fonts-4 §2.4): font-stretch selects a face by width and is never synthesized, so it leaves Chrome's glyphs alone
// in a one-face family at 100% (Ahem). Dragon matches no face by width, so a width other than 100% over text in a real face is
// refused for every target, once per text. Planted fault fontStretchOnRealFaceAccepted accepts it.
function checkFontStretch(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, shapedAt: (address: string) => boolean, faults: TxtFstretchFaults): void {
  if (faults.fontStretchOnRealFaceAccepted) return;
  const v = el.props.get('font-stretch') as ResolvedValue;
  if (stretchPercent(v.value) === 100) return;
  for (const c of el.children) {
    if (c.kind !== 'text' || !shapedAt(c.node.address)) continue;
    const id = `font-stretch|${c.node.address}`;
    if (reported.has(id)) continue;
    reported.add(id);
    for (const t of targets) {
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin: c.node.node.origin,
        target: t,
        message: `font-stretch: ${valueToString(v.value)} reaches text ${c.node.address}, which is drawn in a real face: Dragon matches no face by width yet (TXT-FONTFEAT)`,
        manual: `Set font-stretch to normal on the text of ${el.element.address}, or draw it in a one-face family such as Ahem.`,
        basis: 'computed-value',
      }));
    }
  }
}

/** The largest device scale a native proof spans; every device lane's DPR (1, 2, 2.625 and 3) lies below it. */
const NATIVE_DPR_MAX = 4;
/** The largest skip-ink dilation the decoration capture proves: every captured skip-ink auto line is at most this thick. */
const SKIP_INK_PROVEN_THICKNESS = 13;

/**
 * TDEC-d: whether a skip-ink auto line's thickness stays within SKIP_INK_PROVEN_THICKNESS zoomed px at every device scale up to
 * NATIVE_DPR_MAX, so the device's dilation by the thickness (text_painter.cc:555-563, layout text-decoration.ts skipInkClips) is
 * the one the captures prove. auto is size / 10 of the decorating box's font; a px length or a percentage rounds half up after zoom (roundf, +0.5 at
 * most). boxSize is css px. A device above NATIVE_DPR_MAX still dilates as Chrome does: skipInkClips clamps the dilation at
 * kDecorationClipMaxDilation (13 px, text_painter.cc:44), which text-decoration-ahem-skip's 6px line captures at DPR 3.
 */
export function skipInkThicknessProven(thickness: CssValue, boxSize: number): boolean {
  const auto = thickness.kind === 'keyword' && thickness.value === 'auto';
  const perPx = auto ? boxSize / 10 : thickness.kind === 'length' && thickness.unit === 'px' ? thickness.value : thickness.kind === 'percentage' ? (thickness.value * boxSize) / 100 : Number.NaN;
  if (!Number.isFinite(perPx)) return false;
  return perPx * NATIVE_DPR_MAX + (auto ? 0 : 0.5) <= SKIP_INK_PROVEN_THICKNESS;
}

/** Whether the device takes a thickness or underline offset: auto, a px length or a percentage (lower/paint/text-decoration.ts). */
const nativeDecorationLength = (v: CssValue): boolean => (v.kind === 'keyword' && v.value === 'auto') || (v.kind === 'length' && v.unit === 'px' && Number.isFinite(v.value)) || (v.kind === 'percentage' && Number.isFinite(v.value));

/** The text-decoration-style values every target draws (TDEC-c: double as two snapped rects); a drawn dotted, dashed or wavy line is refused. */
export const DRAWN_DECORATION_STYLES: readonly string[] = ['solid', 'double'];

/**
 * TDEC-a: web draws every accepted decoration. A decorated text whose line is dotted, dashed or wavy is refused on every target
 * (TDEC-c draws solid and double only); the style itself is accepted wherever it draws nothing. TDEC-b: ios and android draw solid
 * and double decorations and refuse, per decorated text, what the device does not reproduce: a thickness or offset that is not
 * auto, px or a percentage; a decorated text that is not visible; an overline or a double line with skip-ink auto, or an underline with skip-ink auto
 * on a real face, in synthetic bold, or thicker than skipInkThicknessProven allows (skip-ink-intercepts: TDEC-d clips Ahem glyphs within that bound). A child of a
 * decorated element in a formatting context no Chrome case proves propagation for is refused on every target.
 */
function checkDecorations(root: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, realFaceAt: (address: string) => boolean): void {
  const { applied, unproven } = analyzeDecorations(root);
  const byAddress = new Map<string, { readonly text: ResolvedText; readonly owner: ResolvedElement; readonly containerSize: number; readonly visibility: string }>();
  const sizeOf = (props: ReadonlyMap<Longhand, ResolvedValue>): number => {
    const v = props.get('font-size')?.value;
    return v !== undefined && v.kind === 'length' && v.unit === 'px' ? v.value : Number.NaN;
  };
  // A block decorating box draws with its text's container strut: the nearest ancestor that is not an inline box.
  const index = (el: ResolvedElement, containerSize: number): void => {
    const inline = el !== root && valueToString((el.props.get('display') as ResolvedValue).value) === 'inline';
    const here = inline ? containerSize : sizeOf(el.props);
    for (const c of el.children) {
      // A text's visibility is its parent element's (an inherited property).
      if (c.kind === 'text') byAddress.set(c.node.address, { text: c, owner: el, containerSize: here, visibility: valueToString((el.props.get('visibility') as ResolvedValue).value) });
      else index(c, here);
    }
  };
  index(root, sizeOf(root.props));
  const inlineAt = new Set<string>();
  const inlines = (el: ResolvedElement): void => {
    if (el !== root && valueToString((el.props.get('display') as ResolvedValue).value) === 'inline') inlineAt.add(el.element.address);
    for (const c of el.children) if (c.kind === 'element') inlines(c);
  };
  inlines(root);
  const elements = new Map<string, ResolvedElement>();
  const collect = (el: ResolvedElement): void => {
    elements.set(el.element.address, el);
    for (const c of el.children) if (c.kind === 'element') collect(c);
  };
  collect(root);
  for (const [address, list] of applied) {
    const hit = byAddress.get(address);
    if (hit === undefined) throw new Error(`${address}: a decorated text leaf that is not in the tree`);
    const { text, owner, containerSize, visibility } = hit;
    // TDEC-c: a line drawn in a style no target draws is refused on every target, at the decorating box's style declaration.
    for (const d of list.filter((x) => !DRAWN_DECORATION_STYLES.includes(x.style))) {
      const style = elements.get(d.box)?.props.get('text-decoration-style');
      if (style === undefined) throw new Error(`${address}: the decorating box ${d.box} is not in the tree`);
      for (const t of targets) {
        const id = `${t}|decoration-style|${address}|${d.box}`;
        if (reported.has(id)) continue;
        reported.add(id);
        diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
          origin: style.origin !== 'inherited' && style.declaration !== null ? authored(style.declaration.valueSpan) : text.node.node.origin,
          target: t,
          message: `text-decoration-style: ${d.style} draws the ${d.lines.join(' ')} of ${d.box} over text ${address}, and TDEC-c draws solid and double lines only`,
          manual: `Set text-decoration-style to solid or double on ${d.box}, or text-decoration-line: none.`,
          basis: 'computed-value',
        }));
      }
    }
    const reasons: string[] = [];
    let intercepts = false;
    if (visibility !== 'visible') reasons.push(`it is ${visibility}, and its decoration views do not follow visibility`);
    for (const d of list.filter((x) => DRAWN_DECORATION_STYLES.includes(x.style))) {
      if (!nativeDecorationLength(d.thickness)) reasons.push(`the text-decoration-thickness of ${d.box} is ${valueToString(d.thickness)}, not auto, a px length or a percentage`);
      if (!nativeDecorationLength(d.underlineOffset)) reasons.push(`the text-underline-offset of ${d.box} is ${valueToString(d.underlineOffset)}, not auto, a px length or a percentage`);
      // text-decoration-skip-ink is inherited, and Chrome may read it from the painted text's own style while the native views take
      // the decorating box's; no Chrome case proves which, so a text whose value differs from its box's is refused.
      const ownSkipInk = valueToString((owner.props.get('text-decoration-skip-ink') as ResolvedValue).value);
      if ((d.lines.includes('underline') || d.lines.includes('overline')) && ownSkipInk !== d.skipInk) reasons.push(`its text-decoration-skip-ink is ${ownSkipInk} and that of ${d.box}, which draws its ${d.lines.join(' ')}, is ${d.skipInk}, and no Chrome case proves which of the two clips the line`);
      if (d.skipInk !== 'auto') continue;
      // TDEC-d clips Ahem glyphs only, for a solid underline (the capture's skip-ink probe), as thick as a capture proves. TXT-W: Skia
      // takes the intercepts of a synthetic-bold glyph from its emboldened outline, which the native views' upright Ahem boxes miss.
      if (d.lines.includes('overline') || (d.style === 'double' && d.lines.includes('underline')) || (d.lines.includes('underline') && (realFaceAt(address) || synthesizesBold(owner.props) || !skipInkThicknessProven(d.thickness, inlineAt.has(d.box) ? d.font.size : containerSize)))) intercepts = true;
    }
    if (intercepts) reasons.push('skip-ink-intercepts: glyph ink may cross the skip-ink band of an under or overline from ' + list.filter((d) => d.skipInk === 'auto').map((d) => d.box).join(', ') + ', which the intercepts of TDEC-d clip');
    if (reasons.length === 0) continue;
    const what = list.map((d) => `${d.lines.join(' ')} from ${d.box}`).join(', ');
    for (const t of targets.filter((x) => x === 'ios' || x === 'android')) {
      const id = `${t}|decoration|${address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin: text.node.node.origin,
        target: t,
        message: `text ${address} draws text-decoration (${what}) that ${t} does not draw: ${reasons.join('; ')}`,
        manual: intercepts ? 'Set text-decoration-skip-ink: none on the decorating box, or build for web; skip-ink intercepts on overlines, real faces and synthetic bold come with later TDEC-d slices.' : 'Set text-decoration: none on the decorating box, or build for web.',
        basis: 'computed-value',
      }));
    }
  }
  for (const u of unproven) {
    for (const t of targets) {
      const id = `${t}|decoration-context|${u.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNPROVEN_CONTEXT', {
        origin: originOfElement(root, u.address),
        target: t,
        message: `${u.address} sits inside the decorated box ${u.box} in a formatting context for which no Chrome case proves how text-decoration propagates (css-text-decor-3 §2.1)`,
        manual: `Set text-decoration: none on ${u.box}, or move ${u.address} out of it.`,
      }));
    }
  }
}

/** The origin of the element at an address in a resolved tree. */
function originOfElement(root: ResolvedElement, address: string): ResolvedElement['element']['node']['origin'] {
  const find = (el: ResolvedElement): ResolvedElement | null => {
    if (el.element.address === address) return el;
    for (const c of el.children) if (c.kind === 'element') {
      const hit = find(c);
      if (hit !== null) return hit;
    }
    return null;
  };
  const hit = find(root);
  if (hit === null) throw new Error(`no element ${address}`);
  return hit.element.node.origin;
}

// TXT-FONTFEAT (css-fonts-4 §6.12, §7.2): Dragon applies no OpenType feature or variation axis, which leaves Chrome's glyphs alone only
// in a face that has none (Ahem). A non-normal font-feature-settings or font-variation-settings over text in a real face is refused
// for every target, once per text. Planted fault fontFeaturesOnRealFaceAccepted accepts it.
function checkFontFeatures(el: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, shapedAt: (address: string) => boolean, faults: TxtFfFaults): void {
  if (faults.fontFeaturesOnRealFaceAccepted) return;
  const set = (['font-feature-settings', 'font-variation-settings'] as const).filter((p) => keywordOf(el.props.get(p) as ResolvedValue) !== 'normal');
  if (set.length === 0) return;
  for (const c of el.children) {
    if (c.kind !== 'text' || !shapedAt(c.node.address)) continue;
    const id = `font-features|${c.node.address}`;
    if (reported.has(id)) continue;
    reported.add(id);
    const what = set.map((p) => `${p}: ${valueToString((el.props.get(p) as ResolvedValue).value)}`).join(' and ');
    for (const t of targets) {
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin: c.node.node.origin,
        target: t,
        message: `${what} reaches text ${c.node.address}, which is drawn in a real face: Dragon applies no OpenType feature or variation axis yet (TXT-FONTFEAT)`,
        manual: `Set ${set.join(' and ')} to normal on the text of ${el.element.address}, or draw it in a face without features.`,
        basis: 'computed-value',
      }));
    }
  }
}
