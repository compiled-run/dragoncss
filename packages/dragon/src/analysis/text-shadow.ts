// TXT-FX (css-text-decor-4 §4): text-shadow. Every target takes a shadow list of px lengths and explicit colours; the web target
// leaves the drawing to Chrome. The native targets draw it with the translated paint-shadow.ts textShadowLayerOver in a view
// beneath the text view (lower/paint/text-shadow.ts), which is Chrome's drawing only where checkTextShadows finds nothing below:
// upright regular Ahem text (the glyph masks are Ahem's ink boxes; no synthetic bold or oblique), on one line or on wrapped lines far
// enough apart that no line's shadow reaches the line above (wrapRefusal: Chrome paints each line fragment's shadows and then its
// text, the device each line's layer beneath the whole text view), kept apart from every other text's ink and shadows where it is
// blurred or translucent (analysis/text-shadow-apart.ts) unless the device composites the later layer over the earlier texts'
// shadows and opaque glyphs (MeetCheck.composes, nativeTextUnders; their glyph colour may not animate), with no decoration (Chrome shadows
// decorations too), visible, without ellipsis (on the block container: text-overflow is not inherited) or line clamp, within the work bound
// (textShadowWork), outside
// a compositing group, and with no box after it in tree order painting a background, border or box shadow (Chrome paints a
// stacking context's text shadows over all of its block backgrounds; the native views of later boxes are above the text's).
// Planted fault textShadowListAccepted accepts every list on every target.
import type { Rgba8 } from '../css/color.ts';
import { opacityOf } from '../css/properties/effects.ts';
import { synthesisAllowedOf, synthesizesOblique, weightOf } from './computed.ts';
import type { Shadow } from '../css/properties/shadow.ts';
import { shadowsOf } from '../css/properties/shadow.ts';
import type { Longhand } from '../css/properties.ts';
import { authored, diagnostic } from '../diagnostics/catalogue.ts';
import type { TxtFxFaults } from '../faults/txt-fx.ts';
import type { Diagnostic } from '../types.ts';
import type { AnimationAnalysis } from './animations.ts';
import { elementTransform, elementWillChange } from './paint-values/transform.ts';
import type { ResolvedElement, ResolvedText, ResolvedValue } from './resolve.ts';
import { valueToString } from './resolve.ts';
import { lineClampOf } from './line-clamp.ts';
import { analyzeDecorations } from './text-decoration.ts';
import type { DrawnShadow, InkText } from './text-shadow-apart.ts';
import { GENERIC, MeetCheck, parentsOf, reachOf } from './text-shadow-apart.ts';

/** One text shadow as the native targets draw it: css px lengths at zoom 1 and an sRGB RGBA8 colour. */
export type TextShadowValue = { readonly x: number; readonly y: number; readonly blur: number; readonly color: Rgba8; readonly wide: boolean };

const NATIVE = ['ios', 'android'];

const keyword = (props: ReadonlyMap<Longhand, ResolvedValue> | ReadonlyMap<string, ResolvedValue>, p: string): string => {
  const v = (props as ReadonlyMap<string, ResolvedValue>).get(p);
  if (v === undefined) throw new Error(`${p} did not resolve`);
  return valueToString(v.value);
};

/** The shadows of an element's computed text-shadow (empty for none). */
function shadowList(el: ResolvedElement): readonly Shadow[] {
  const v = el.props.get('text-shadow') as ResolvedValue | undefined;
  if (v === undefined) throw new Error(`${el.element.address}: text-shadow did not resolve`);
  const shadows = shadowsOf(v.value);
  if (shadows === null) throw new Error(`${el.element.address}: text-shadow is not a shadow list (${v.value.kind})`);
  return shadows;
}

/** Why a shadow list is refused on every target, or null: a length other than px, or currentcolor (resolved against each text's color). */
function listRefusal(shadows: readonly Shadow[]): string | null {
  for (const s of shadows) {
    for (const l of [s.x, s.y, s.blur]) if (l.unit !== 'px') return `the length ${l.value}${l.unit} is not in px`;
    if (s.color === 'currentcolor') return 'a shadow without a colour takes currentcolor, which each text resolves against its own color';
  }
  return null;
}

/**
 * The native work bound (TXT-FX): the device rasters a shadowed line's layer and each glyph's blurred mask in memory, so iOS and
 * Android refuse a list with a blur over TEXT_SHADOW_MAX_BLUR_PX or more than TEXT_SHADOW_MAX_SHADOWS shadows, a line whose layer
 * and glyph masks would pass TEXT_SHADOW_MAX_DEVICE_PX pixels at the largest device scale (textShadowWork), and the lists after the
 * document's total passes TEXT_SHADOW_MAX_DOCUMENT_DEVICE_PX.
 */
export const TEXT_SHADOW_MAX_BLUR_PX = 16;
export const TEXT_SHADOW_MAX_SHADOWS = 4;
export const TEXT_SHADOW_MAX_DEVICE_PX = 800_000;
export const TEXT_SHADOW_MAX_DOCUMENT_DEVICE_PX = 3_000_000;
/** The largest device scale a native target runs at (an Android density reaches 4). */
const MAX_DEVICE_SCALE = 4;

/**
 * An upper estimate, in device px at MAX_DEVICE_SCALE, of the pixels the device rasters for a line of n Ahem glyphs of a css size
 * (each at most size + letterSpacing wide, and each of its spaces wordSpacing wider): the layer (the line's box grown by the span of the shadows' offsets and the largest blur
 * margin, 3 sigma + 2, unrounded) plus every shadow's glyph masks. A text that may wrap is laid on up to lines lines, each its own
 * layer grown by the margins and offsets.
 */
export function textShadowWork(
  n: number,
  spaces: number,
  size: number,
  letterSpacing: number,
  wordSpacing: number,
  shadows: readonly { readonly x: number; readonly y: number; readonly blur: number }[],
  lines = 1): number {
  if (shadows.length === 0) return 0;
  const s = MAX_DEVICE_SCALE;
  const margin = (blur: number): number => (3 * blur * s) / 2 + 2;
  const m = Math.max(...shadows.map((x) => margin(x.blur)));
  const span = (v: readonly number[]): number => (Math.max(...v) - Math.min(...v)) * s;
  const dx = span(shadows.map((x) => x.x));
  const dy = span(shadows.map((x) => x.y));
  const advance = (size + Math.max(0, letterSpacing)) * s;
  const width = n * advance + spaces * Math.max(0, wordSpacing) * s;
  const layer = (width + lines * (2 * m + dx + 2)) * (size * s + 2 * m + dy + 2);
  const masks = shadows.reduce((sum, x) => sum + glyphMasksWork(n, size, x.blur), 0);
  return layer + masks;
}

/** The device px of n glyph masks of one shadow at the largest device scale, each grown by the blur's margin (textShadowWork). */
function glyphMasksWork(n: number, size: number, blur: number): number {
  const s = MAX_DEVICE_SCALE;
  return n * (size * s + 2 * ((3 * blur * s) / 2 + 2) + 2) ** 2;
}

/** The word-separator characters word-spacing widens (css-text-3 § word-spacing). */
const WORD_SEPARATORS = new Set([' ', '\u00a0', '\u1361', '\u{10100}', '\u{10101}', '\u{1039f}', '\u{1091f}']);

/** A px length keyword's number, or null for any other value. */
const pxOf = (v: string): number | null => (/^-?[0-9.]+px$/.test(v) ? Number(v.slice(0, -2)) : v === 'normal' ? 0 : null);

/** The native work of a list on one text (textShadowWork), or why the native targets refuse it for its work. */
function workOf(shadows: readonly Shadow[], text: ResolvedText): number | string {
  const at = `text ${text.node.address}`;
  if (shadows.length > TEXT_SHADOW_MAX_SHADOWS) return `${shadows.length} shadows are more than the ${TEXT_SHADOW_MAX_SHADOWS} the native shadow draws`;
  const big = shadows.find((x) => x.blur.value > TEXT_SHADOW_MAX_BLUR_PX);
  if (big !== undefined) return `a blur of ${big.blur.value}px is over the ${TEXT_SHADOW_MAX_BLUR_PX}px the native shadow draws`;
  const size = pxOf(keyword(text.props, 'font-size'));
  const spacing = pxOf(keyword(text.props, 'letter-spacing'));
  const wordSpacing = pxOf(keyword(text.props, 'word-spacing'));
  if (size === null || spacing === null || wordSpacing === null) return `${at} has a font size, letter spacing or word spacing that is not in px`;
  const cps = [...text.text];
  const spaces = cps.filter((c) => WORD_SEPARATORS.has(c)).length;
  // A text that may wrap takes at most one line per code point.
  const work = textShadowWork(cps.length, spaces, size, spacing, wordSpacing, shadows.map((x) => ({ x: x.x.value, y: x.y.value, blur: x.blur.value })), singleLine(text) ? 1 : cps.length);
  if (work > TEXT_SHADOW_MAX_DEVICE_PX) return `${at} would raster about ${work} device px of shadow, over the ${TEXT_SHADOW_MAX_DEVICE_PX} the native shadow draws`;
  return work;
}

/**
 * The device px an earlier text adds to a later text's layer: the masks of its glyphs, blurred for each of its shadows and plain
 * for its glyphs (shadows, the zero shadow last), composited into the layer's backdrop (textShadowLayerOverTexts); the layer itself
 * is the later text's.
 */
function maskWork(shadows: readonly Shadow[], text: ResolvedText): number | string {
  const big = shadows.find((x) => x.blur.value > TEXT_SHADOW_MAX_BLUR_PX);
  if (big !== undefined) return `has a blur of ${big.blur.value}px, over the ${TEXT_SHADOW_MAX_BLUR_PX}px the native shadow draws`;
  const size = pxOf(keyword(text.props, 'font-size'));
  if (size === null) return 'has a font size that is not in px';
  const n = [...text.text].length;
  return shadows.reduce((sum, x) => sum + glyphMasksWork(n, size, x.blur.value), 0);
}

/** The native drawing of an accepted list. */
export function textShadowValues(shadows: readonly Shadow[], address: string): TextShadowValue[] {
  return shadows.map((s) => {
    if (s.color === 'currentcolor' || s.x.unit !== 'px' || s.y.unit !== 'px' || s.blur.unit !== 'px') throw new Error(`${address}: a text shadow the checks refuse reached the native program`);
    return { x: s.x.value, y: s.y.value, blur: s.blur.value, color: s.color, wide: s.wide === true };
  });
}

/** Whether a text can only ever take one line: no wrapping, or nothing to wrap at (ASCII letters and digits, no break-anywhere rule). */
function singleLine(t: ResolvedText): boolean {
  if (keyword(t.props, 'white-space-collapse') !== 'collapse' && /[\n\r]/.test(t.text)) return false;
  if (keyword(t.props, 'text-wrap-mode') === 'nowrap') return true;
  return /^[A-Za-z0-9]*$/.test(t.text) && keyword(t.props, 'overflow-wrap') === 'normal' && ['normal', 'keep-all'].includes(keyword(t.props, 'word-break'));
}

/**
 * The smallest device scale a native target runs at (Android's ldpi bucket); a wrapped text's shadow bound holds at every larger one.
 */
export const TEXT_SHADOW_MIN_DEVICE_SCALE = 0.75;
/**
 * Device px the wrap bound keeps between a line's shadow and the ink of the lines above it: the shadow's baseline rounding (0.5), its
 * mask's whole first row (1), the two lines' baselines rounded apart (1), the platform's glyph edge fringe (1), and for a blurred
 * shadow the blur margin over 3 sigma (boxBlurMargin(sigma) - 1.5 * blur, under 1 at every blur up to 16px and scale from 0.75 to 4).
 */
export const TEXT_SHADOW_WRAP_SLACK_DEVICE_PX = 3.5;
export const TEXT_SHADOW_WRAP_BLUR_SLACK_DEVICE_PX = 1;

/** The least css px between the glyph ink of two lines of an Ahem text (its line-height less its em box), or null when unknown. */
export function wrapGap(t: ResolvedText): number | null {
  const size = pxOf(keyword(t.props, 'font-size'));
  const lh = t.props.get('line-height');
  if (size === null || lh === undefined) return null;
  const v = lh.value;
  // Chrome rounds Ahem's ascent and descent apart for normal, so its line height may fall short of the em box by up to 1px.
  if (v.kind === 'keyword' && v.value === 'normal') return -1;
  if (v.kind === 'number') return v.value * size - size;
  if (v.kind === 'length' && v.unit === 'px') return v.value - size;
  return null;
}

/**
 * Why the native targets refuse shadows on text that may wrap, or null. The device draws each line's shadow as its own layer, the
 * lines' layers in line order beneath the text view (emit/paint/text-shadow.ts), and Chrome paints each line's shadows and then its
 * text, so the two agree unless a later line's shadow reaches the ink of a line above it, which Chrome paints over and the device
 * under, or two lines' shadows meet (each layer is encoded over the backdrop alone). Dragon lays out horizontal-tb only, so lines
 * stack downward. Any inline box holding the text lies inside its line box, so two of its lines' ink are at least wrapGap apart; a shadow
 * reaches up by its blur's 3 sigma (1.5 * blur) less its y offset, and the bound keeps the slack above at every device scale.
 */
function wrapRefusal(shadows: readonly Shadow[], text: ResolvedText): string | null {
  const gap = wrapGap(text);
  if (gap === null) return 'its line height is not normal, a number or a px length';
  for (const sh of shadows) {
    if (sh.color !== 'currentcolor' && sh.color.alpha === 0) continue;
    const blurred = sh.blur.value > 0;
    const reach = gap + sh.y.value - (blurred ? 1.5 * sh.blur.value : 0);
    const need = (TEXT_SHADOW_WRAP_SLACK_DEVICE_PX + (blurred ? TEXT_SHADOW_WRAP_BLUR_SLACK_DEVICE_PX : 0)) / TEXT_SHADOW_MIN_DEVICE_SCALE;
    if (reach < need) return `the shadow at ${sh.x.value}px ${sh.y.value}px blurred ${sh.blur.value}px of a line may reach the glyphs of the line above, which Chrome paints the shadow over (line-height less font-size, plus the y offset, less 1.5 times the blur, is ${reach}px, under ${need}px)`;
  }
  // Each line's layer is encoded over the backdrop alone (textShadowLayerOver), so no two lines' shadows may meet: a line's shadows
  // reach below its ink by y plus 1.5 blur, and the next line's above its ink by 1.5 blur less y.
  const painted = shadows.filter((sh) => sh.color === 'currentcolor' || sh.color.alpha !== 0);
  if (painted.length === 0) return null;
  // Every shadow below one line against every shadow above the next, each with its own blur slack.
  const extent = (sh: Shadow, sign: 1 | -1): { readonly v: number; readonly blurred: boolean } => ({ v: sign * sh.y.value + 1.5 * sh.blur.value, blurred: sh.blur.value > 0 });
  for (const d of painted.map((sh) => extent(sh, 1))) {
    for (const u of painted.map((sh) => extent(sh, -1))) {
      const apart = gap - d.v - u.v;
      const need = (TEXT_SHADOW_WRAP_SLACK_DEVICE_PX + (d.blurred ? TEXT_SHADOW_WRAP_BLUR_SLACK_DEVICE_PX : 0) + (u.blurred ? TEXT_SHADOW_WRAP_BLUR_SLACK_DEVICE_PX : 0)) / TEXT_SHADOW_MIN_DEVICE_SCALE;
      if (apart < need) return `the shadows of one line may meet the next line's, whose layer the device composites over the first instead of over the backdrop it is encoded against (line-height less font-size, less how far a shadow reaches below a line, ${d.v}px, and one above the next, ${u.v}px, is ${apart}px, under ${need}px)`;
    }
  }
  return null;
}

/** Whether an element paints a background, a border or a box shadow (the paints Chrome puts beneath every text shadow of its stacking context). */
export function paintsBox(el: ResolvedElement): boolean {
  const bg = el.props.get('background-color') as ResolvedValue;
  if (!(bg.value.kind === 'keyword' && bg.value.value === 'transparent') && !(bg.value.kind === 'color' && bg.value.value.alpha === 0)) return true;
  if (keyword(el.props, 'background-image') !== 'none' || keyword(el.props, 'box-shadow') !== 'none') return true;
  return ['top', 'right', 'bottom', 'left'].some((s) => !['none', 'hidden'].includes(keyword(el.props, `border-${s}-style`)) && keyword(el.props, `border-${s}-width`) !== '0px');
}

/** Why an element makes a compositing group in Chrome, or null. */
function groupOf(el: ResolvedElement): string | null {
  if (elementTransform(el).length > 0) return 'a transform';
  const w = elementWillChange(el).find((f) => f === 'transform' || f === 'opacity');
  if (w !== undefined) return `will-change: ${w}`;
  const o = opacityOf((el.props.get('opacity') as ResolvedValue).value);
  return o !== null && o < 1 ? `opacity: ${o}` : null;
}

/** A longhand's resolved value as written, or null where Dragon resolves no such longhand. */
const valueOf = (el: ResolvedElement, p: string): string | null => {
  const v = (el.props as ReadonlyMap<string, ResolvedValue>).get(p);
  return v === undefined ? null : valueToString(v.value);
};

/** will-change values that make a box a stacking context (css-will-change-1 §2.1: any property whose non-initial value would). */
const STACKING_WILL_CHANGE = ['opacity', 'transform', 'translate', 'rotate', 'scale', 'perspective', 'filter', 'backdrop-filter', 'clip-path', 'mask', 'mask-image', 'isolation', 'mix-blend-mode', 'contain'];

/**
 * Why a box creates a stacking context without positioning (CSS 2.1 Appendix E, css-position-4 §stacking contexts), or null: opacity
 * under 1, a transform or an individual transform, perspective, a filter or backdrop filter, a clip path, a mask, isolation: isolate,
 * a blend mode, will-change naming one of them, or layout or paint containment (contain, a size container, content-visibility).
 */
export function stackingContextOf(el: ResolvedElement): string | null {
  return stackingContextsOf(el)[0]?.text ?? null;
}

/** A reason a box creates a stacking context: the property that makes it (group for a compositing group) and its wording. */
export type StackingReason = { readonly property: string; readonly text: string };

/** Every reason stackingContextOf finds, in its order: empty where the box creates no stacking context without positioning. */
export function stackingContextsOf(el: ResolvedElement): StackingReason[] {
  const out: StackingReason[] = [];
  const group = groupOf(el);
  if (group !== null) out.push({ property: 'group', text: group });
  for (const [p, initial] of [['translate', 'none'], ['rotate', 'none'], ['scale', 'none'], ['perspective', 'none'], ['filter', 'none'], ['backdrop-filter', 'none'], ['clip-path', 'none'], ['mask-image', 'none'], ['isolation', 'auto'], ['mix-blend-mode', 'normal']] as const) {
    const v = valueOf(el, p);
    if (v !== null && v !== initial) out.push({ property: p, text: `${p}: ${v}` });
  }
  const will = elementWillChange(el).find((w) => STACKING_WILL_CHANGE.includes(w));
  if (will !== undefined) out.push({ property: 'will-change', text: `will-change: ${will}` });
  const contain = valueOf(el, 'contain') ?? 'none';
  if (/\b(layout|paint|strict|content)\b/.test(contain)) out.push({ property: 'contain', text: `contain: ${contain}` });
  const container = valueOf(el, 'container-type') ?? 'normal';
  if (container !== 'normal') out.push({ property: 'container-type', text: `container-type: ${container}` });
  const visibility = valueOf(el, 'content-visibility') ?? 'visible';
  if (visibility !== 'visible') out.push({ property: 'content-visibility', text: `content-visibility: ${visibility}` });
  return out;
}

/** Every text's ink and reach, and the parents of the tree's elements, for the check that no two texts' shadows meet. */
type Others = { readonly inks: ReadonlyMap<ResolvedText, InkText>; readonly facts: ReadonlyMap<ResolvedText, Shadowed>; readonly meet: MeetCheck };

/** The alpha of the colour an element's glyphs fill in: -webkit-text-fill-color, or color where it is currentcolor. */
function glyphAlpha(el: ResolvedElement): number {
  const fill = (el.props.get('-webkit-text-fill-color') as ResolvedValue | undefined)?.value;
  const v = fill !== undefined && fill.kind === 'color' ? fill : (el.props.get('color') as ResolvedValue).value;
  return v.kind === 'color' ? v.value.alpha : 0;
}

/** A list's drawn shadows for the meeting check: a length other than px (refused on every target) reaches without bound. */
function drawnShadows(shadows: readonly Shadow[]): DrawnShadow[] {
  return shadows.map((sh) => {
    const px = sh.x.unit === 'px' && sh.y.unit === 'px' && sh.blur.unit === 'px';
    return { x: px ? sh.x.value : 0, y: px ? sh.y.value : 0, blur: px ? sh.blur.value : Infinity, alpha: sh.color === 'currentcolor' ? null : sh.color.alpha };
  });
}

/** container: the block container whose inline formatting context holds the text (the parent, or the parent's nearest non-inline ancestor). */
type Shadowed = { readonly text: ResolvedText; readonly parent: ResolvedElement; readonly container: ResolvedElement; readonly clamped: boolean; readonly order: number; readonly group: string | null };

/** The text leaves that draw each declared text-shadow list (declaring element first), and every box-painting element's tree order. */
function survey(root: ResolvedElement): { readonly declared: Map<ResolvedElement, Shadowed[]>; readonly painters: number[]; readonly inks: Map<ResolvedText, InkText>; readonly facts: Map<ResolvedText, Shadowed>; readonly reordering: Set<ResolvedElement> } {
  const declared = new Map<ResolvedElement, Shadowed[]>();
  const painters: number[] = [];
  const inks = new Map<ResolvedText, InkText>();
  const facts = new Map<ResolvedText, Shadowed>();
  const reordering = new Set<ResolvedElement>();
  let order = 0;
  const walk = (el: ResolvedElement, owner: ResolvedElement | null, group: string | null, outer: ResolvedElement, clampedAbove: boolean, movedAbove: string | null, itemReordered: boolean): void => {
    if (keyword(el.props, 'display') === 'none') return;
    // A box that may paint out of tree order against its siblings' subtrees: positioned, floated, a flex or grid item that is
    // z-indexed or among siblings with an order other than 0 (itemReordered), or a static box that creates a stacking context, which
    // Chrome paints in the z-index 0 layer, after the in-flow inline content of its later siblings (stackingContextOf). MeetCheck
    // reads these below a pair's common ancestor.
    if (itemReordered || keyword(el.props, 'position') !== 'static' || keyword(el.props, 'float') !== 'none' || stackingContextOf(el) !== null) reordering.add(el);
    const itemsOf = /^(inline-)?(flex|grid)$/.test(keyword(el.props, 'display'));
    const reordered = itemsOf && el.children.some((c) => c.kind === 'element' && keyword(c.props, 'order') !== '0');
    const childReordered = (c: ResolvedElement): boolean => itemsOf && (reordered || keyword(c.props, 'z-index') !== 'auto');
    // A relatively positioned (or sticky) inline box between a text and its block container moves the text off its line box.
    const inline = keyword(el.props, 'display') === 'inline';
    const position = keyword(el.props, 'position');
    const moved = !inline ? null : movedAbove ?? (position === 'static' ? null : `the inline box ${el.element.address} is position: ${position}, which may move its text off its line`);
    // A line-clamp container clamps (and may end in an ellipsis) its own inline content and its child blocks', at any depth here.
    const clamped = clampedAbove || lineClampOf(el) !== 0;
    // text-overflow is not inherited: it is the block container's, through any depth of inline boxes.
    const container = keyword(el.props, 'display') === 'inline' ? outer : el;
    order++;
    if (el !== root && paintsBox(el)) painters.push(order);
    const v = el.props.get('text-shadow') as ResolvedValue;
    const own = v.origin === 'inherited' ? owner : shadowList(el).length === 0 ? null : el;
    if (own !== null && !declared.has(own)) declared.set(own, []);
    const g = group ?? groupOf(el);
    for (const c of el.children) {
      if (c.kind === 'element') walk(c, own, g, container, clamped, moved, childReordered(c));
      else {
        order++;
        const fact: Shadowed = { text: c, parent: el, container, clamped, order, group: g };
        if (own !== null) (declared.get(own) as Shadowed[]).push(fact);
        if (c.text.trim() === '') continue;
        inks.set(c, { text: c, parent: el, container, reach: reachOf(drawnShadows(shadowList(el)), glyphAlpha(el)), order, moved });
        facts.set(c, fact);
      }
    }
  };
  walk(root, null, null, root, false, null, false);
  return { declared, painters, inks, facts, reordering };
}

/** A glyph drawn as a shadow of no offset or blur (its work in a layer that composites it, as textShadowLayerOverTexts draws it). */
const ZERO_SHADOW: Shadow = { inset: false, x: { value: 0, unit: 'px' }, y: { value: 0, unit: 'px' }, blur: { value: 0, unit: 'px' }, spread: { value: 0, unit: 'px' }, color: { r: 0, g: 0, b: 0, alpha: 255 } };

/**
 * Why the device does not draw an earlier text's glyphs into a later text's layer as Chrome draws them, or null: as for its own
 * shadows (glyphRefusal), and a stroke or small capitals, which the layer's plain Ahem fills leave out.
 */
function underGlyphRefusal(t: Shadowed, decorated: ReadonlySet<string>): string | null {
  const own = glyphRefusal(t, decorated);
  if (own !== null) return own;
  const at = `text ${t.text.node.address}`;
  if (keyword(t.parent.props, '-webkit-text-stroke-width') !== '0px') return `${at} is stroked, which the device does not draw under a later text's shadow`;
  if (keyword(t.parent.props, 'font-variant-caps') !== 'normal') return `${at} has small capitals, which the device does not draw under a later text's shadow`;
  return null;
}

/**
 * Why the native shadow model does not draw a text's glyphs as Chrome does, or null: Chrome draws Ahem past 600 in synthetic bold
 * and at an italic or oblique slope in synthetic oblique (the model takes the upright regular glyph boxes), shadows its decorations
 * too, and may end a line in an ellipsis; a hidden text paints nothing, and a compositing group composites apart.
 */
function glyphRefusal(t: Shadowed, decorated: ReadonlySet<string>): string | null {
  const { text, parent, container, clamped, group } = t;
  const at = `text ${text.node.address}`;
  if (synthesisAllowedOf(parent.props).weight && weightOf(parent.props.get('font-weight') as ResolvedValue) >= 600) return `${at} is drawn in synthetic bold, which the native shadow does not embolden`;
  if (synthesizesOblique(parent.props)) return `${at} is drawn in synthetic oblique, which the native shadow does not shear`;
  if (decorated.has(text.node.address)) return `${at} is decorated, and Chrome shadows its decorations too`;
  if (keyword(parent.props, 'visibility') !== 'visible') return `${at} is not visible`;
  if (keyword(container.props, 'text-overflow') !== 'clip') return `${at} may end in an ellipsis, which the native shadow does not draw`;
  if (clamped) return `${at} is inside a -webkit-line-clamp container, whose clamp may end its line in an ellipsis the native shadow does not draw`;
  if (group !== null) return `${at} is inside an element with ${group}, a compositing group in Chrome`;
  return null;
}

/** Why the native targets refuse a list on its texts, or null when they draw it as Chrome does. */
function nativeRefusal(shadows: readonly Shadow[], texts: readonly Shadowed[], painters: readonly number[], decorated: ReadonlySet<string>, realFaceAt: (address: string) => boolean, budget: { used: number }, others: Others): string | null {
  let pending = 0;
  for (const { text, parent, container, clamped, order, group } of texts) {
    const at = `text ${text.node.address}`;
    if (realFaceAt(text.node.address)) return `${at} is in a real face; the native shadow is drawn from Ahem's glyph boxes only`;
    if (!singleLine(text)) {
      const why = wrapRefusal(shadows, text);
      if (why !== null) return `${at} may wrap onto several lines, and ${why}`;
    }
    const own = glyphRefusal({ text, parent, container, clamped, order, group }, decorated);
    if (own !== null) return own;
    // Where this text and another meet, the later-painted one's blurred or translucent paint must land on the earlier's as the
    // device composites it: its layer encoded over Chrome's paint of the earlier text (MeetCheck.composes).
    const self = others.inks.get(text);
    // The earlier texts this one composites over, and their work in one line's layer.
    let unders = 0;
    let underWork = 0;
    if (self !== undefined) {
      for (const u of others.inks.values()) {
        if (u === self) continue;
        const why = others.meet.refusal(self, u);
        if (why === null) continue;
        const fact = others.facts.get(u.text) as Shadowed;
        const not = others.meet.compositeRefusal(self, u);
        const under = not === GENERIC ? why : not !== null ? not : realFaceAt(u.text.node.address) ? `text ${u.text.node.address} is in a real face, whose glyphs the device does not model under a shadow` : underGlyphRefusal(fact, decorated);
        if (under === null) {
          // The later of the two encodes over the earlier's shadows and glyphs: its layer's work grows by theirs.
          if (u.order < self.order) {
            const w = maskWork([...shadowList(fact.parent), ZERO_SHADOW], u.text);
            if (typeof w === 'string') return `${at} meets text ${u.text.node.address}, which ${w}`;
            unders++;
            underWork += w;
          }
          continue;
        }
        return `${at}: ${why}${under === why ? '' : `, and the device cannot composite them: ${under}`}`;
      }
    }
    // The device rasters every earlier text's lines again for each line of this one, and places this text again after each
    // earlier text's own text pass (emit/paint/text-shadow.ts).
    if (unders > 0) pending += (unders + 1) * (singleLine(text) ? 1 : [...text.text].length) * underWork;
    const work = workOf(shadows, text);
    if (typeof work === 'string') return work;
    if (budget.used + pending + work > TEXT_SHADOW_MAX_DOCUMENT_DEVICE_PX) return `the document's text shadows would raster over the ${TEXT_SHADOW_MAX_DOCUMENT_DEVICE_PX} device px the native targets draw`;
    pending += work;
    if (painters.some((p) => p > order)) return `a box after ${at} paints a background, border or box shadow, which Chrome paints beneath the text shadow and the native views paint over it`;
  }
  budget.used += pending;
  return null;
}

/** Refuses each text-shadow list that a target does not draw as Chrome does, once per target at its declaration. */
export function checkTextShadows(root: ResolvedElement, targets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>, realFaceAt: (address: string) => boolean, faults: TxtFxFaults): void {
  if (faults.textShadowListAccepted) return;
  const { declared, painters, inks, facts, reordering } = survey(root);
  const others: Others = { inks, facts, meet: new MeetCheck(parentsOf(root), reordering, TEXT_SHADOW_WRAP_SLACK_DEVICE_PX, TEXT_SHADOW_WRAP_BLUR_SLACK_DEVICE_PX, TEXT_SHADOW_MIN_DEVICE_SCALE) };
  if (declared.size === 0) return;
  // The native work of the lists accepted so far, in declaration order (the document budget).
  const budget = { used: 0 };
  const decorated = new Set([...analyzeDecorations(root).applied].filter(([, l]) => l.length > 0).map(([a]) => a));
  for (const [el, texts] of declared) {
    const v = el.props.get('text-shadow') as ResolvedValue;
    const value = valueToString(v.value);
    const all = listRefusal(shadowList(el));
    const native = all === null ? nativeRefusal(shadowList(el), texts, painters, decorated, realFaceAt, budget, others) : null;
    const origin = v.declaration !== null ? authored(v.declaration.valueSpan) : el.element.node.origin;
    for (const t of targets) {
      const why = all ?? (NATIVE.includes(t) ? native : null);
      if (why === null) continue;
      const id = `${t}|text-shadow|${el.element.address}`;
      if (reported.has(id)) continue;
      reported.add(id);
      diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
        origin,
        target: t,
        message: `text-shadow: ${value} on <${el.element.tag}> ${el.element.address} is unsupported on ${t}: ${why}`,
        manual: all !== null ? 'Write each shadow with px lengths and a colour.' : `Remove the text-shadow from ${el.element.address}, or build for web.`,
        basis: 'computed-value',
      }));
    }
  }
}

/** The text leaves the native targets shadow, by text address, with their element's computed list (a list every target refuses has none). */
export function nativeTextShadows(root: ResolvedElement): ReadonlyMap<string, readonly TextShadowValue[]> {
  const out = new Map<string, readonly TextShadowValue[]>();
  const walk = (el: ResolvedElement): void => {
    if (keyword(el.props, 'display') === 'none') return;
    const shadows = shadowList(el);
    for (const c of el.children) {
      if (c.kind === 'element') walk(c);
      else if (shadows.length > 0 && listRefusal(shadows) === null) out.set(c.node.address, textShadowValues(shadows, c.node.address));
    }
  };
  walk(root);
  return out;
}

/** An earlier text a shadowed text's layer composites over: its glyph colour and its shadows, as the device draws them. */
export type TextShadowUnder = { readonly text: string; readonly color: Rgba8; readonly wide: boolean; readonly shadows: readonly TextShadowValue[] };

/** The colour an element's glyphs fill in: -webkit-text-fill-color, or color where it is currentcolor; wide outside sRGB. */
function glyphColor(el: ResolvedElement): { readonly color: Rgba8; readonly wide: boolean } {
  const fill = (el.props.get('-webkit-text-fill-color') as ResolvedValue | undefined)?.value;
  const v = fill !== undefined && fill.kind === 'color' ? fill : (el.props.get('color') as ResolvedValue).value;
  if (v.kind !== 'color') throw new Error(`${el.element.address}: color is not a colour (${v.kind})`);
  return { color: v.value, wide: v.wide === true };
}

/**
 * Per natively shadowed text, by address, the earlier texts in tree order its shadows may meet (MeetCheck.refusal), whose shadows
 * and glyphs the device composites beneath its layer (paint-shadow.ts textShadowLayerOverTexts). checkTextShadows has accepted each
 * such pair only where MeetCheck.composes, so the list is complete wherever the program compiles.
 */
export function nativeTextUnders(root: ResolvedElement): ReadonlyMap<string, readonly TextShadowUnder[]> {
  return composites(root).unders;
}

/**
 * nativeTextUnders, the elements whose text lies under another's layer, and the elements on either text's path below a composited
 * pair's common ancestor (whose motion moves one text against the other's layer).
 */
function composites(root: ResolvedElement): { readonly unders: ReadonlyMap<string, readonly TextShadowUnder[]>; readonly beneath: ReadonlySet<ResolvedElement>; readonly apart: ReadonlySet<ResolvedElement> } {
  const out = new Map<string, readonly TextShadowUnder[]>();
  const beneath = new Set<ResolvedElement>();
  const apart = new Set<ResolvedElement>();
  const { inks, facts, reordering } = survey(root);
  const meet = new MeetCheck(parentsOf(root), reordering, TEXT_SHADOW_WRAP_SLACK_DEVICE_PX, TEXT_SHADOW_WRAP_BLUR_SLACK_DEVICE_PX, TEXT_SHADOW_MIN_DEVICE_SCALE);
  const all = [...inks.values()].sort((a, b) => a.order - b.order);
  for (let i = 0; i < all.length; i++) {
    const self = all[i] as InkText;
    const own = shadowList((facts.get(self.text) as Shadowed).parent);
    if (own.length === 0 || listRefusal(own) !== null) continue;
    const unders: TextShadowUnder[] = [];
    for (let j = 0; j < i; j++) {
      const u = all[j] as InkText;
      if (meet.refusal(self, u) === null) continue;
      const parent = (facts.get(u.text) as Shadowed).parent;
      beneath.add(parent);
      for (const path of meet.below(u, self)) for (const e of path) apart.add(e);
      const shadows = shadowList(parent);
      unders.push({ text: u.text.node.address, ...glyphColor(parent), shadows: listRefusal(shadows) === null ? textShadowValues(shadows, u.text.node.address) : [] });
    }
    if (unders.length > 0) out.set(self.text.node.address, unders);
  }
  return { unders: out, beneath, apart };
}

const GLYPH_COLOR = ['color', '-webkit-text-fill-color'];
const MOTION = ['transform', 'translate', 'rotate', 'scale', 'opacity'];

/**
 * Refuses, on the native targets, an animation or a listed transition that a composited layer does not follow, since the layer
 * holds the earlier text at rest (nativeTextUnders): of color or -webkit-text-fill-color on an element holding text another text's
 * layer composites over, or on any of its ancestors (which it may inherit the colour from); and of transform, translate, rotate,
 * scale or opacity on either text's path below the pair's common ancestor, which moves or fades one text against the other's layer
 * without a text pass. roots are the resolved roots of the analysed cases; the caller runs it per @media band, with one reported set.
 */
export function refuseAnimatedShadowUnders(analysis: AnimationAnalysis, roots: readonly ResolvedElement[], nativeTargets: readonly string[], diagnostics: Diagnostic[], reported: Set<string>): void {
  if (nativeTargets.length === 0) return;
  // The elements whose glyph colour or motion a layer holds at rest, by address, with what it holds.
  const colours = new Map<string, { readonly el: ResolvedElement; readonly what: string }>();
  const motions = new Map<string, { readonly el: ResolvedElement; readonly what: string }>();
  for (const root of roots) {
    const parents = parentsOf(root);
    const c = composites(root);
    for (const el of c.beneath) {
      let at: ResolvedElement | undefined = el;
      while (at !== undefined) {
        if (!colours.has(at.element.address)) colours.set(at.element.address, { el: at, what: `another text's shadow composites over the text of ${el.element.address}, which the device draws into the shadow in its resting colour` });
        at = parents.get(at);
      }
    }
    for (const el of c.apart) {
      if (!motions.has(el.element.address)) motions.set(el.element.address, { el, what: `it holds a text that another text's shadow composites over or under, and the device composites them at rest` });
    }
  }
  if (colours.size === 0 && motions.size === 0) return;
  for (const c of analysis.cases) {
    for (const ea of c.elements.values()) {
      for (const [held, props, label] of [[colours, GLYPH_COLOR, 'the glyph colour'], [motions, MOTION, 'its motion or opacity']] as const) {
        const reach = held.get(ea.address);
        if (reach === undefined) continue;
        const animated = ea.animations.some((a) => a.name !== 'none' && (analysis.keyframes.get(a.name)?.blocks ?? []).some((b) => b.values.some((v) => (props as readonly string[]).includes(v.property))));
        const transitioned = props.some((p) => ea.listings.get(p as Longhand)?.mode === 'listed');
        if (!animated && !transitioned) continue;
        const longhand = animated ? 'animation-name' : 'transition-property';
        const d = ea.declarations.find((x) => x.animation?.longhands.has(longhand) === true) ?? ea.declarations[0];
        for (const t of nativeTargets) {
          const id = `${t}|${ea.address}|text-shadow-under|${label}`;
          if (reported.has(id)) continue;
          reported.add(id);
          diagnostics.push(diagnostic('DRAGON_UNSUPPORTED_VALUE', {
            origin: d === undefined ? reach.el.element.node.origin : authored(d.valueSpan),
            target: t,
            message: `${animated ? 'an animation' : 'a transition'} of ${label} on ${ea.address}: ${reach.what} (TXT-FX, ${t})`,
            manual: `Remove the ${animated ? 'animation' : 'transition'} from ${ea.address}, or the text-shadow that meets its text, or build for web.`,
            basis: 'computed-value',
          }));
        }
      }
    }
  }
}
