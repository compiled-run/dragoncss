// Runtime validator for LayoutInput. The schema's inferred type must equal the declared input types exactly.
import type { CalcExpr, ControlKind, LayoutBox, LayoutInput, LayoutStyle, LineBreak, LineStrut, ListMarker, ReplacedLeaf, TextLeaf } from './input.ts';

type NumberRule = { readonly t: 'number'; readonly min: number; readonly exclusiveMin: boolean; readonly integer: boolean };
type StringRule = { readonly t: 'string' };
type LiteralRule<V extends string> = { readonly t: 'literal'; readonly values: readonly V[] };
type ObjectRule = { readonly t: 'object'; readonly fields: { readonly [k: string]: Rule } };
type TaggedRule = { readonly t: 'tagged'; readonly variants: { readonly [kind: string]: { readonly [k: string]: Rule } } };
/**
 * The recursive CalcExpr tree, which Infer cannot derive: it is checked by hand (checkCalc). fontSize marks a specified font size
 * expression, whose root may be a font-percent or font-calc node and must be a length.
 */
type CalcRule = { readonly t: 'calc'; readonly fontSize: boolean };
type BooleanRule = { readonly t: 'boolean' };
type ArrayRule = { readonly t: 'array'; readonly item: Rule; readonly minItems: number };
type NullableRule = { readonly t: 'nullable'; readonly rule: Rule };
type Rule = NumberRule | StringRule | LiteralRule<string> | ObjectRule | TaggedRule | CalcRule | BooleanRule | ArrayRule | NullableRule;

type Simplify<T> = { [K in keyof T]: T[K] } & {};

type Infer<R> = R extends CalcRule
  ? CalcExpr
  : R extends BooleanRule
  ? boolean
  : R extends { readonly t: 'array'; readonly item: infer I }
  ? readonly Infer<I>[]
  : R extends { readonly t: 'nullable'; readonly rule: infer N }
  ? Infer<N> | null
  : R extends NumberRule
  ? number
  : R extends StringRule
    ? string
    : R extends LiteralRule<infer V>
      ? V
      : R extends { readonly t: 'object'; readonly fields: infer F }
        ? { readonly [K in keyof F]: Infer<F[K]> }
        : R extends { readonly t: 'tagged'; readonly variants: infer V }
          ? { [K in keyof V]: Simplify<{ readonly kind: K } & { readonly [P in keyof V[K]]: Infer<V[K][P]> }> }[keyof V]
          : never;

const num = (minimum: number): NumberRule => ({ t: 'number', min: minimum, exclusiveMin: false, integer: false });
const positive: NumberRule = { t: 'number', min: 0, exclusiveMin: true, integer: false };
const anyNum: NumberRule = { t: 'number', min: -Infinity, exclusiveMin: false, integer: false };
const str: StringRule = { t: 'string' };
const int: NumberRule = { t: 'number', min: -Infinity, exclusiveMin: false, integer: true };
const count: NumberRule = { t: 'number', min: 1, exclusiveMin: false, integer: true };
const count0: NumberRule = { t: 'number', min: 0, exclusiveMin: false, integer: true };
function arr<const I extends Rule>(item: I, minItems: number): { readonly t: 'array'; readonly item: I; readonly minItems: number } {
  return { t: 'array', item, minItems };
}
function nullable<const N extends Rule>(rule: N): { readonly t: 'nullable'; readonly rule: N } {
  return { t: 'nullable', rule };
}
function lit<const V extends string>(...values: V[]): LiteralRule<V> {
  return { t: 'literal', values };
}
function obj<const F extends { readonly [k: string]: Rule }>(fields: F): { readonly t: 'object'; readonly fields: F } {
  return { t: 'object', fields };
}
function tagged<const V extends { readonly [kind: string]: { readonly [k: string]: Rule } }>(
  variants: V,
): { readonly t: 'tagged'; readonly variants: V } {
  return { t: 'tagged', variants };
}

const px = (minimum: number) => ({ px: { value: num(minimum) } }) as const;
const percent = (minimum: number) => ({ percent: { value: num(minimum) } }) as const;
const auto = { auto: {} } as const;

const calcExpr: CalcRule = { t: 'calc', fontSize: false };
const fontSizeExpr: CalcRule = { t: 'calc', fontSize: true };
const bool: BooleanRule = { t: 'boolean' };
const calc = { calc: { expr: calcExpr, range: lit('all', 'non-negative') } } as const;

const size = tagged({ ...px(0), ...percent(0), ...auto, ...calc });
const maxSize = tagged({ ...px(0), ...percent(0), none: {}, ...calc });
const intrinsic = { 'min-content': {}, 'max-content': {}, 'fit-content': {}, stretch: {} } as const;
const minBlockSize = tagged({ ...px(0), ...percent(0), ...auto, ...calc, stretch: {} });
const blockSize = tagged({ ...px(0), ...percent(0), ...auto, ...calc, ...intrinsic });
const maxBlockSize = tagged({ ...px(0), ...percent(0), none: {}, ...calc, stretch: {} });
const inlineSize = tagged({ ...px(0), ...percent(0), ...auto, ...calc, ...intrinsic });
const maxInlineSize = tagged({ ...px(0), ...percent(0), none: {}, ...calc, ...intrinsic });
const margin = tagged({ px: { value: anyNum }, percent: { value: anyNum }, ...auto, ...calc });
const inset = tagged({ px: { value: anyNum }, percent: { value: anyNum }, ...auto, ...calc });
const padding = tagged({ ...px(0), ...percent(0), ...calc });
// R5: an initial line width is typed in device px by the compiler (Chrome stores it unzoomed); only the four border widths take it.
const border = tagged({ ...px(0), 'device-px': { value: num(0) }, ...calc });
const gap = tagged({ ...px(0), ...percent(0), normal: {}, ...calc });
// The authored <ratio> parts, each finite and non-negative; the engine converts them (units.ts layoutRatio).
const ratioParts = { width: num(0), height: num(0) };
const aspectRatio = tagged({ ...auto, ratio: ratioParts, 'auto-ratio': ratioParts });

const justify = lit(
  'normal', 'flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly',
  'stretch', 'start', 'end', 'left', 'right',
);
const alignItemsValues = [
  'normal', 'stretch', 'flex-start', 'flex-end', 'center', 'baseline', 'last baseline', 'start', 'end', 'self-start', 'self-end',
] as const;

// css-grid-2 §7: track sizes, repeaters, placements and the grid self-alignment keywords.
const breadth = tagged({ ...px(0), ...percent(0), fr: { value: num(0) }, ...auto, 'min-content': {}, 'max-content': {}, ...calc });
const trackSize = tagged({ breadth: { breadth }, minmax: { min: breadth, max: breadth }, 'fit-content': { limit: tagged({ ...px(0), ...percent(0), ...calc }) } });
const repeater = obj({ count, sizes: arr(trackSize, 1) });
const gridLine = tagged({ auto: {}, line: { n: int }, 'named-line': { n: int, name: count0 }, span: { n: count }, 'named-span': { n: count, name: count0 }, area: { implicitName: count0, name: count0 } });
const gridSpan = tagged({ definite: { start: int, end: int }, auto: { span: count }, lines: { start: gridLine, end: gridLine }, 'start-line': { line: int }, 'end-line': { line: int } });
const lineList = arr(count0, 0);
const gridAutoRepeat = obj({ type: lit('auto-fill', 'auto-fit'), index: count0, sizes: arr(trackSize, 1), lineNames: arr(obj({ explicit: lineList, repeat: lineList, implicit: lineList }), 0) });
const gridSelfAlignValues = ['normal', 'stretch', 'start', 'end', 'center', 'self-start', 'self-end', 'flex-start', 'flex-end', 'left', 'right', 'baseline', 'last baseline'] as const;
const gridContainer = obj({
  templateColumns: arr(repeater, 0),
  templateRows: arr(repeater, 0),
  autoColumns: arr(trackSize, 1),
  autoRows: arr(trackSize, 1),
  explicitColumnCount: count0,
  explicitRowCount: count0,
  autoRepeatColumns: nullable(gridAutoRepeat),
  autoRepeatRows: nullable(gridAutoRepeat),
  autoFlow: lit('row', 'column'),
  dense: bool,
  justifyItems: lit(...gridSelfAlignValues),
});
const gridItem = obj({ column: gridSpan, row: gridSpan, justifySelf: lit('auto', ...gridSelfAlignValues) });

// css-anchor-position-1: a position option (input.ts AnchorOption) and an anchored box's anchor and options.
const areaTrack = lit('start', 'center', 'end');
const anchorEdge = nullable(obj({ anchor: str, fraction: num(0) }));
const anchorSize = nullable(obj({ anchor: str, axis: lit('width', 'height') }));
const anchorOption = obj({
  area: nullable(obj({ rowStart: areaTrack, rowEnd: areaTrack, columnStart: areaTrack, columnEnd: areaTrack })),
  top: inset,
  right: inset,
  bottom: inset,
  left: inset,
  topAnchor: anchorEdge,
  rightAnchor: anchorEdge,
  bottomAnchor: anchorEdge,
  leftAnchor: anchorEdge,
  marginTop: margin,
  marginRight: margin,
  marginBottom: margin,
  marginLeft: margin,
  width: inlineSize,
  height: blockSize,
  minWidth: inlineSize,
  minHeight: minBlockSize,
  maxWidth: maxInlineSize,
  maxHeight: maxBlockSize,
  widthAnchor: anchorSize,
  heightAnchor: anchorSize,
  minWidthAnchor: anchorSize,
  minHeightAnchor: anchorSize,
  maxWidthAnchor: anchorSize,
  maxHeightAnchor: anchorSize,
  justifySelf: lit('normal', 'anchor-center'),
  alignSelf: lit('normal', 'anchor-center'),
});
const anchorStyle = obj({ anchor: nullable(str), options: arr(anchorOption, 1), order: lit('normal', 'most-width', 'most-height') });

export const styleSchema = obj({
  display: lit('block', 'flex', 'grid', 'inline', 'inline-block', 'inline-flex', 'inline-grid'),
  position: lit('static', 'relative', 'absolute', 'fixed', 'sticky'),
  float: lit('none', 'left', 'right'),
  top: inset,
  right: inset,
  bottom: inset,
  left: inset,
  overflowX: lit('visible', 'hidden', 'clip', 'auto', 'scroll'),
  overflowY: lit('visible', 'hidden', 'clip', 'auto', 'scroll'),
  direction: lit('ltr', 'rtl'),
  boxSizing: lit('content-box', 'border-box'),
  width: inlineSize,
  height: blockSize,
  minWidth: inlineSize,
  minHeight: minBlockSize,
  maxWidth: maxInlineSize,
  maxHeight: maxBlockSize,
  marginTop: margin,
  marginRight: margin,
  marginBottom: margin,
  marginLeft: margin,
  paddingTop: padding,
  paddingRight: padding,
  paddingBottom: padding,
  paddingLeft: padding,
  borderTopWidth: border,
  borderRightWidth: border,
  borderBottomWidth: border,
  borderLeftWidth: border,
  flexDirection: lit('row', 'row-reverse', 'column', 'column-reverse'),
  flexWrap: lit('nowrap', 'wrap', 'wrap-reverse'),
  flexGrow: num(0),
  flexShrink: num(0),
  flexBasis: tagged({ ...px(0), ...percent(0), ...auto, content: {}, ...calc }),
  // A math function's order arrives unrounded; the environment pass rounds and clamps it as Blink's ComputeInteger does.
  order: anyNum,
  justifyContent: justify,
  alignItems: lit(...alignItemsValues),
  alignSelf: lit('auto', ...alignItemsValues),
  alignContent: lit(
    'normal', 'stretch', 'flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly',
    'baseline', 'start', 'end',
  ),
  rowGap: gap,
  columnGap: gap,
  textAlign: lit('start', 'end', 'left', 'right', 'center', 'justify', '-webkit-center'),
  aspectRatio,
  verticalAlign: tagged({
    keyword: { value: lit('baseline', 'sub', 'super', 'text-top', 'text-bottom', 'middle', 'top', 'bottom') },
    px: { value: anyNum },
    percent: { value: anyNum },
    ...calc,
  }),
  textOverflow: lit('clip', 'ellipsis'),
  textIndent: tagged({ px: { value: anyNum }, percent: { value: anyNum }, ...calc }),
  lineClamp: count0,
  containLayout: bool,
  containPaint: bool,
  containSize: lit('none', 'inline-size', 'size'),
  containIntrinsicWidth: tagged({ ...px(0), none: {} }),
  containIntrinsicHeight: tagged({ ...px(0), none: {} }),
  textWrapStyle: tagged({ ...auto, balance: { zoom: positive }, pretty: { zoom: positive } }),
  multicol: nullable(obj({ count: count0, width: tagged({ ...px(0), ...auto }) })),
  textBoxTrim: nullable(obj({ start: bool, end: bool, alphabetic: bool })),
  grid: nullable(gridContainer),
  gridItem: nullable(gridItem),
  anchor: nullable(anchorStyle),
  zoom: arr({ t: 'number', min: 0, exclusiveMin: true, integer: false }, 0),
});

/** css-fonts-4 §2: a font with its specified size expression (input.ts FontSpec). */
export const fontSpecSchema = obj({ family: str, size: num(0), specifiedSize: fontSizeExpr, absoluteSize: bool });

/** CSS2 §10.8.1: line-height is non-negative; a percentage is of the font size, and a calculation, clamped to 0, may hold one. */
export const lineHeightSchema = tagged({ normal: {}, number: { value: num(0) }, px: { value: num(0) }, percent: { value: num(0) }, calc: { expr: calcExpr, range: lit('non-negative') } });

export const textLeafSchema = obj({
  kind: lit('text'),
  id: str,
  text: str,
  font: fontSpecSchema,
  lineHeight: lineHeightSchema,
  whiteSpaceCollapse: lit('collapse', 'preserve', 'preserve-breaks', 'break-spaces'),
  textWrapMode: lit('wrap', 'nowrap'),
  letterSpacing: calcExpr,
  wordSpacing: calcExpr,
  overflowWrap: lit('normal', 'break-word', 'anywhere'),
  wordBreak: lit('normal', 'break-all', 'keep-all', 'break-word', 'auto-phrase'),
  smallCaps: bool,
  variantNumeric: obj({ figure: lit('normal', 'lining-nums', 'oldstyle-nums'), spacing: lit('normal', 'proportional-nums', 'tabular-nums'), fraction: lit('normal', 'diagonal-fractions', 'stacked-fractions'), ordinal: bool, slashedZero: bool }),
});

/** A replaced leaf (input.ts ReplacedLeaf); its style is checked as a box style. */
export const replacedLeafSchema = obj({
  kind: lit('replaced'),
  id: str,
  style: styleSchema,
  natural: tagged({ image: { width: num(0), height: num(0) }, none: {}, runtime: {}, followed: { width: num(0), height: num(0) } }),
  defaultWidth: num(0),
  defaultHeight: num(0),
  objectFit: lit('fill', 'contain', 'cover', 'none', 'scale-down'),
  objectPositionX: tagged({ px: { value: anyNum }, percent: { value: anyNum } }),
  objectPositionY: tagged({ px: { value: anyNum }, percent: { value: anyNum } }),
});

/** A control box's facts (input.ts ControlKind); the ratio is also checked to be at most 1. */
export const controlKindSchema = tagged({ range: { defaultInlineSize: num(0) }, 'slider-thumb': { ratio: num(0) }, 'button-block': {}, 'button-flex': {}, 'text-field': { size: num(1), font: fontSpecSchema, lineHeight: lineHeightSchema, avgChar: lit('ahem', 'unmeasured'), cancelButton: nullable(obj({ marginStart: num(0), marginEnd: num(0) })) }, 'text-area': { cols: num(1), rows: num(1), font: fontSpecSchema, lineHeight: lineHeightSchema, avgChar: lit('ahem', 'unmeasured'), scrollbarInline: num(0), scrollbarBlock: num(0) }, 'text-editor': {}, 'text-placeholder': {}, fieldset: {}, legend: {}, 'theme-leaf': {}, 'select-menulist': { font: fontSpecSchema, lineHeight: lineHeightSchema, arrowWidth: num(0), options: arr(textLeafSchema, 0) }, 'select-inner': {} });

/** A <br> (input.ts LineBreak). */
export const lineBreakSchema = obj({ kind: lit('br'), id: str, font: fontSpecSchema, lineHeight: lineHeightSchema });

/** The strut of a block container with inline content (input.ts LineStrut). */
export const strutSchema = obj({ font: fontSpecSchema, lineHeight: lineHeightSchema });

/** The outside marker of a list item (input.ts ListMarker). */
export const markerSchema = obj({ id: str, kind: lit('symbol', 'text'), symbol: nullable(lit('disc', 'circle', 'square')), text: nullable(str), font: fontSpecSchema, lineHeight: lineHeightSchema });

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;
export type SchemaMatchesStyle = Assert<Equal<Infer<typeof styleSchema>, LayoutStyle>>;
export type SchemaMatchesText = Assert<Equal<Infer<typeof textLeafSchema>, TextLeaf>>;
export type SchemaMatchesReplaced = Assert<Equal<Infer<typeof replacedLeafSchema>, ReplacedLeaf>>;
export type SchemaMatchesControl = Assert<Equal<Infer<typeof controlKindSchema>, ControlKind>>;
export type SchemaMatchesBreak = Assert<Equal<Infer<typeof lineBreakSchema>, LineBreak>>;
export type SchemaMatchesStrut = Assert<Equal<Infer<typeof strutSchema>, LineStrut>>;
export type SchemaMatchesMarker = Assert<Equal<Infer<typeof markerSchema>, ListMarker>>;

export type ValidationErrorCode =
  | 'missing-key'
  | 'extra-key'
  | 'wrong-type'
  | 'unknown-tag'
  | 'bad-value'
  | 'duplicate-id'
  | 'mixed-children'
  | 'text-in-flex'
  | 'grid-shape'
  | 'multicol-shape'
  | 'uncollapsed-text'
  | 'leaf-font'
  | 'anonymous-shape'
  | 'block-in-inline'
  | 'strut'
  | 'atomic-in-inline-box';

export type ValidationError = { readonly path: string; readonly code: ValidationErrorCode; readonly message: string };

export type ValidationResult =
  | { readonly ok: true; readonly input: LayoutInput }
  | { readonly ok: false; readonly errors: readonly ValidationError[] };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkFields(
  value: Record<string, unknown>,
  fields: { readonly [k: string]: Rule },
  path: string,
  errors: ValidationError[],
  allowed: readonly string[],
): void {
  for (const key of Object.keys(fields)) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) {
      errors.push({ path: `${path}.${key}`, code: 'missing-key', message: `missing required key "${key}"` });
      continue;
    }
    const rule = fields[key];
    if (rule !== undefined) checkRule(value[key], rule, `${path}.${key}`, errors);
  }
  for (const key of Object.keys(value)) {
    if (!Object.prototype.hasOwnProperty.call(fields, key) && !allowed.includes(key)) {
      errors.push({ path: `${path}.${key}`, code: 'extra-key', message: `unexpected key "${key}"` });
    }
  }
}

const CALC_FIELDS: { readonly [kind: string]: readonly string[] } = {
  px: ['value'],
  percent: ['value'],
  number: ['value'],
  viewport: ['value', 'axis', 'size'],
  em: ['value', 'fontSize'],
  rem: ['value'],
  'font-metric': ['value', 'metric', 'font'],
  lh: ['value', 'font', 'lineHeight'],
  env: ['value', 'side'],
  'titlebar-area': ['value', 'name', 'fallback'],
  'font-percent': ['value', 'parent'],
  'font-calc': ['expr', 'parent'],
  sum: ['terms'],
  product: ['terms'],
  invert: ['term'],
  min: ['terms'],
  max: ['terms'],
  clamp: ['min', 'value', 'max'],
  'pixels-and-percent': ['pixels', 'percent', 'explicitPixels', 'explicitPercent'],
};

// css-values-4 §10: a calculation tree. Every number is finite, operator lists are non-empty, and every key is present. A
// font-percent or font-calc node stands only at the root of a specified font size (fontSize), and nowhere else.
function checkCalc(value: unknown, path: string, errors: ValidationError[], fontSize: boolean): void {
  if (!isRecord(value)) {
    errors.push({ path, code: 'wrong-type', message: 'expected a calculation node' });
    return;
  }
  const kind = value['kind'];
  const fields = typeof kind === 'string' && Object.prototype.hasOwnProperty.call(CALC_FIELDS, kind) ? CALC_FIELDS[kind] : undefined;
  if (fields === undefined) {
    errors.push({ path: `${path}.kind`, code: 'unknown-tag', message: `expected kind ${Object.keys(CALC_FIELDS).join(' | ')}` });
    return;
  }
  if (!fontSize && (kind === 'font-percent' || kind === 'font-calc')) {
    errors.push({ path: `${path}.kind`, code: 'bad-value', message: `a ${kind} node stands only at the root of a specified font size` });
    return;
  }
  for (const key of Object.keys(value)) {
    if (key !== 'kind' && !fields.includes(key)) errors.push({ path: `${path}.${key}`, code: 'extra-key', message: `unexpected key "${key}"` });
  }
  for (const key of fields) {
    const at = `${path}.${key}`;
    if (!Object.prototype.hasOwnProperty.call(value, key)) {
      errors.push({ path: at, code: 'missing-key', message: `missing required key "${key}"` });
      continue;
    }
    const v = value[key];
    if (key === 'axis') checkRule(v, lit('width', 'height', 'min', 'max'), at, errors);
    else if (key === 'size') checkRule(v, lit('small', 'large', 'dynamic'), at, errors);
    else if (key === 'metric') checkRule(v, lit('ex', 'ch', 'cap'), at, errors);
    else if (key === 'side') checkRule(v, lit('top', 'right', 'bottom', 'left'), at, errors);
    else if (key === 'name') checkRule(v, lit('x', 'y', 'width', 'height'), at, errors);
    else if (key === 'fallback') checkRule(v, num(0), at, errors);
    else if (key === 'font') checkRule(v, fontSpecSchema, at, errors);
    else if (key === 'lineHeight') checkRule(v, lineHeightSchema, at, errors);
    else if (key === 'explicitPixels' || key === 'explicitPercent') {
      if (typeof v !== 'boolean') errors.push({ path: at, code: 'wrong-type', message: 'expected a boolean' });
    } else if (key === 'terms') {
      if (!Array.isArray(v) || v.length === 0) errors.push({ path: at, code: 'wrong-type', message: 'expected a non-empty array of calculation nodes' });
      else v.forEach((t: unknown, i: number) => checkCalc(t, `${at}[${i}]`, errors, false));
    } else if (key === 'fontSize' || key === 'parent') checkCalc(v, at, errors, true);
    else if (key === 'term' || key === 'min' || key === 'max' || key === 'expr' || (key === 'value' && kind === 'clamp')) checkCalc(v, at, errors, false);
    // css-fonts-4 §2.5: a negative font-size percentage is invalid.
    else checkRule(v, kind === 'font-percent' ? num(0) : anyNum, at, errors);
  }
}

type CalcCategory = 'number' | 'length' | 'percent' | 'length-percent';

/** Joins the categories of a sum or comparison's operands; null when a number meets a length or percentage. */
function joinCategories(cs: readonly CalcCategory[]): CalcCategory | null {
  const first = cs[0] as CalcCategory;
  let out: CalcCategory = first;
  for (const c of cs) {
    if ((c === 'number') !== (first === 'number')) return null;
    if (c !== out) out = 'length-percent';
  }
  return out;
}

// css-values-4 §10.9 type checking of a well-formed tree: sums and comparisons do not mix numbers with lengths, a product has at
// most one factor that is not a number, only a number is inverted, and an em leaf's font size is a length without a percentage.
function calcCategory(e: CalcExpr, path: string, errors: ValidationError[]): CalcCategory | null {
  const bad = (message: string): null => {
    errors.push({ path, code: 'bad-value', message });
    return null;
  };
  switch (e.kind) {
    case 'px':
    case 'viewport':
    case 'rem':
    case 'font-metric':
    case 'lh':
    case 'env':
    case 'titlebar-area':
      return 'length';
    case 'font-percent':
      return calcCategory(e.parent, `${path}.parent`, errors) === 'length' ? 'length' : bad('a parent font size must be a length without a percentage');
    case 'font-calc': {
      const parent = calcCategory(e.parent, `${path}.parent`, errors);
      const own = calcCategory(e.expr, `${path}.expr`, errors);
      if (parent !== 'length') return bad('a parent font size must be a length without a percentage');
      return own === 'percent' || own === 'length-percent' ? 'length' : bad('a font-calc holds a percentage of the parent font size');
    }
    case 'percent':
      return 'percent';
    case 'number':
      return 'number';
    case 'pixels-and-percent':
      return e.explicitPercent ? (e.explicitPixels ? 'length-percent' : 'percent') : 'length';
    case 'em':
      return calcCategory(e.fontSize, `${path}.fontSize`, errors) === 'length' ? 'length' : bad('an em font size must be a length without a percentage');
    case 'invert':
      return calcCategory(e.term, `${path}.term`, errors) === 'number' ? 'number' : bad('only a number can be inverted');
    case 'product': {
      const cs = e.terms.map((t, i) => calcCategory(t, `${path}.terms[${i}]`, errors));
      if (cs.includes(null)) return null;
      const dims = cs.filter((c) => c !== 'number') as CalcCategory[];
      if (dims.length > 1) return bad('a product may have only one factor that is not a number');
      return dims.length === 0 ? 'number' : (dims[0] as CalcCategory);
    }
    case 'sum':
    case 'min':
    case 'max':
    case 'clamp': {
      const operands = e.kind === 'clamp' ? [e.min, e.value, e.max] : e.terms;
      const cs = operands.map((t, i) => calcCategory(t, `${path}.${e.kind === 'clamp' ? ['min', 'value', 'max'][i] : `terms[${i}]`}`, errors));
      if (cs.includes(null)) return null;
      const joined = joinCategories(cs as CalcCategory[]);
      return joined === null ? bad(`a ${e.kind} may not mix numbers with lengths or percentages`) : joined;
    }
  }
}

function checkRule(value: unknown, rule: Rule, path: string, errors: ValidationError[]): void {
  switch (rule.t) {
    case 'calc': {
      const before = errors.length;
      checkCalc(value, path, errors, rule.fontSize);
      if (errors.length !== before) return;
      const category = calcCategory(value as CalcExpr, path, errors);
      if (category === 'number') errors.push({ path, code: 'bad-value', message: 'a length calculation must not resolve to a number' });
      else if (rule.fontSize && category !== null && category !== 'length') errors.push({ path, code: 'bad-value', message: 'a specified font size holds a percentage only in a font-percent or font-calc node' });
      return;
    }
    case 'boolean':
      if (typeof value !== 'boolean') errors.push({ path, code: 'wrong-type', message: 'expected a boolean' });
      return;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        errors.push({ path, code: 'wrong-type', message: 'expected a finite number' });
      } else if (value < rule.min || (rule.exclusiveMin && value === rule.min)) {
        errors.push({ path, code: 'bad-value', message: `expected a number ${rule.exclusiveMin ? '>' : '>='} ${rule.min}` });
      } else if (rule.integer && !Number.isInteger(value)) {
        errors.push({ path, code: 'bad-value', message: 'expected an integer' });
      }
      return;
    case 'string':
      if (typeof value !== 'string') errors.push({ path, code: 'wrong-type', message: 'expected a string' });
      return;
    case 'nullable':
      if (value !== null) checkRule(value, rule.rule, path, errors);
      return;
    case 'array':
      if (!Array.isArray(value)) {
        errors.push({ path, code: 'wrong-type', message: 'expected an array' });
        return;
      }
      if (value.length < rule.minItems) errors.push({ path, code: 'bad-value', message: `expected at least ${rule.minItems} items` });
      value.forEach((v: unknown, i: number) => checkRule(v, rule.item, `${path}[${i}]`, errors));
      return;
    case 'literal':
      if (typeof value !== 'string' || !rule.values.includes(value)) {
        errors.push({ path, code: 'bad-value', message: `expected one of ${rule.values.join(', ')}` });
      }
      return;
    case 'object':
      if (!isRecord(value)) {
        errors.push({ path, code: 'wrong-type', message: 'expected an object' });
        return;
      }
      checkFields(value, rule.fields, path, errors, []);
      return;
    case 'tagged': {
      if (!isRecord(value)) {
        errors.push({ path, code: 'wrong-type', message: 'expected a tagged object' });
        return;
      }
      const kind = value['kind'];
      const variant = typeof kind === 'string' && Object.prototype.hasOwnProperty.call(rule.variants, kind)
        ? rule.variants[kind]
        : undefined;
      if (variant === undefined) {
        errors.push({
          path: `${path}.kind`,
          code: 'unknown-tag',
          message: `expected kind ${Object.keys(rule.variants).join(' | ')}`,
        });
        return;
      }
      checkFields(value, variant, path, errors, ['kind']);
      return;
    }
  }
}

function checkNode(value: unknown, path: string, errors: ValidationError[], ids: Set<string>, parentId: string | null, inControl = false, inSearchField = false): void {
  if (!isRecord(value)) {
    errors.push({ path, code: 'wrong-type', message: 'expected a box, replaced leaf, inline box, line break or text object' });
    return;
  }
  const id = value['id'];
  if (typeof id === 'string') {
    if (ids.has(id)) errors.push({ path: `${path}.id`, code: 'duplicate-id', message: `duplicate id "${id}"` });
    ids.add(id);
  }
  const kind = value['kind'];
  if (kind === 'text') {
    checkRule(value, textLeafSchema, path, errors);
    return;
  }
  if (kind === 'br') {
    checkRule(value, lineBreakSchema, path, errors);
    return;
  }
  if (kind === 'inline') {
    checkFields(value, { id: str, style: styleSchema, font: fontSpecSchema, lineHeight: lineHeightSchema }, path, errors, ['kind', 'children']);
    const style = value['style'];
    if (isRecord(style) && style['display'] !== 'inline') errors.push({ path: `${path}.style.display`, code: 'bad-value', message: 'an inline box has display inline' });
    // css-contain-2 §3.1: size containment has no effect on a non-atomic inline box.
    if (isRecord(style) && style['containSize'] !== undefined && style['containSize'] !== 'none') errors.push({ path: `${path}.style.containSize`, code: 'bad-value', message: 'an inline box is never size contained' });
    // CSS2 §9.7: a float is blockified, so it is never an inline box.
    if (isRecord(style) && style['float'] !== 'none') errors.push({ path: `${path}.style.float`, code: 'bad-value', message: 'a float is blockified: it is never an inline box' });
    // css-grid-2 §5 and css-display-3 §2.7: an inline box is no grid container, and a grid item is blockified, so never an inline box.
    if (isRecord(style) && ((style['grid'] !== null && style['grid'] !== undefined) || (style['gridItem'] !== null && style['gridItem'] !== undefined))) errors.push({ path: `${path}.style.grid`, code: 'grid-shape', message: 'an inline box is neither a grid container nor a grid item' });
    if (isRecord(style)) checkMulticol(style, false, path, errors);
    if (isRecord(style)) checkTextBoxTrim(style, false, path, errors);
    const kids = childrenOf(value, path, errors);
    if (kids === null) return;
    kids.forEach((child: unknown, i: number) => {
      checkNode(child, `${path}.children[${i}]`, errors, ids, typeof id === 'string' ? id : null);
      if (isAtomic(child)) errors.push({ path: `${path}.children[${i}]`, code: 'atomic-in-inline-box', message: 'an atomic inline sits directly in its block container; inside an inline box it is not supported (INL2c)' });
      else if (isRecord(child) && !isInlineLevel(child)) errors.push({ path: `${path}.children[${i}]`, code: 'block-in-inline', message: 'an inline box holds only inline-level content (CSS2 §9.2.1.1 block-in-inline is not supported)' });
    });
    checkLeafFonts(kids, value['font'], value['lineHeight'], path, errors);
    return;
  }
  if (kind === 'replaced') {
    checkRule(value, replacedLeafSchema, path, errors);
    const style = value['style'];
    if (isRecord(style)) {
      if (style['overflowX'] !== style['overflowY']) errors.push({ path: `${path}.style.overflowY`, code: 'bad-value', message: 'overflowX and overflowY must be equal: css-overflow-3 §3.1 computes visible beside hidden to auto' });
      // CSS 2.2 §10.3.8 and §10.6.5: absolutely positioned replaced boxes are not supported yet.
      if (style['position'] === 'absolute' || style['position'] === 'fixed') errors.push({ path: `${path}.style.position`, code: 'bad-value', message: 'an absolutely positioned replaced box is not supported' });
      checkFloat(value, style, path, parentId, errors);
      // css-contain-2 §3.2: a size-contained replaced box loses its natural size, which replaced.ts does not model.
      if (style['containSize'] !== undefined && style['containSize'] !== 'none') errors.push({ path: `${path}.style.containSize`, code: 'bad-value', message: 'a size-contained replaced box is not supported' });
      checkRatioBlockLengths(style, path, errors, false);
      // css-grid-2 §5: a replaced box establishes no grid; its placement is checked by its parent (checkGrid).
      if (style['display'] === 'grid' || style['display'] === 'inline-grid' || (style['grid'] !== null && style['grid'] !== undefined)) errors.push({ path: `${path}.style.grid`, code: 'grid-shape', message: 'a replaced box is not a grid container' });
      checkMulticol(style, false, path, errors);
      checkTextBoxTrim(style, false, path, errors);
    }
    return;
  }
  if (kind !== 'box' && kind !== 'control') {
    errors.push({ path: `${path}.kind`, code: 'unknown-tag', message: 'expected kind box | control | replaced | inline | br | text' });
    return;
  }
  const isControl = kind === 'control';
  if (isControl) {
    checkFields(value, { id: str, boxType: lit('element'), style: styleSchema, control: controlKindSchema }, path, errors, ['kind', 'children', 'strut']);
    checkControl(value, path, errors);
  } else {
    checkFields(value, { id: str, boxType: lit('element', 'anonymous', 'block-in-inline'), style: styleSchema, marker: nullable(markerSchema) }, path, errors, ['kind', 'children', 'strut']);
  }
  const ownStyle = value['style'];
  // An absolutely positioned box inside a control is not supported yet (position.ts checkControlSubtree).
  if (inControl && isRecord(ownStyle) && ownStyle['position'] === 'absolute') errors.push({ path: `${path}.style.position`, code: 'bad-value', message: 'an absolutely positioned box inside a form control is not supported' });
  const style = value['style'];
  checkMarker(value, path, errors);
  if (isRecord(style) && style['display'] === 'inline') errors.push({ path: `${path}.style.display`, code: 'bad-value', message: 'a box is block, flex or grid; an inline box has kind inline' });
  // css-display-3 §2.7: the root and an absolutely positioned box are blockified, so an atomic inline is in flow among inline content.
  if (isAtomic(value) && isRecord(style) && (style['position'] === 'absolute' || style['position'] === 'fixed')) errors.push({ path: `${path}.style.display`, code: 'bad-value', message: 'an absolutely positioned box is blockified: it is never inline-block, inline-flex or inline-grid' });
  if (isAtomic(value) && parentId === null) errors.push({ path: `${path}.style.display`, code: 'bad-value', message: 'the root box is blockified: it is never inline-block, inline-flex or inline-grid' });
  if (isRecord(style)) checkFloat(value, style, path, parentId, errors);
  const children = childrenOf(value, path, errors);
  if (children === null) return;
  const controlKind = isControl && isRecord(value['control']) ? value['control']['kind'] : null;
  // A fieldset, its legend and a block or flex button hold positioned descendants as any container does; the other controls fence theirs.
  const fences = isControl && controlKind !== 'fieldset' && controlKind !== 'legend' && controlKind !== 'button-block' && controlKind !== 'button-flex';
  const searchField = controlKind === 'text-field' && isRecord(value['control']) && value['control']['cancelButton'] !== null;
  children.forEach((child: unknown, i: number) => checkNode(child, `${path}.children[${i}]`, errors, ids, typeof id === 'string' ? id : null, inControl || fences, searchField));
  // The rendered legend is the one first in-flow legend of its fieldset (block.ts layoutFieldset).
  let legends = 0;
  children.forEach((child: unknown, i: number) => {
    if (!isRecord(child) || child['kind'] !== 'control' || !isRecord(child['control']) || child['control']['kind'] !== 'legend') return;
    legends++;
    if (controlKind !== 'fieldset') errors.push({ path: `${path}.children[${i}].control`, code: 'bad-value', message: 'a legend control is the rendered legend of a fieldset control: its parent is one' });
    else if (legends > 1) errors.push({ path: `${path}.children[${i}].control`, code: 'bad-value', message: 'a fieldset control has at most one rendered legend' });
  });
  // A text field or textarea holds its inner editor and at most one placeholder, and nothing else (block.ts layoutTextField, layoutTextArea).
  const fieldPart = (c: unknown): unknown => (isRecord(c) && c['kind'] === 'control' && isRecord(c['control']) ? c['control']['kind'] : null);
  if (controlKind === 'text-field' || controlKind === 'text-area') {
    const name = controlKind === 'text-field' ? 'a text field control' : 'a text area control';
    let editors = 0;
    let placeholders = 0;
    let cancels = 0;
    const search = controlKind === 'text-field' && isRecord(value['control']) && value['control']['cancelButton'] !== null;
    children.forEach((child: unknown, i: number) => {
      const part = fieldPart(child);
      // An input's empty editor lays out one empty line in its strut; a textarea's has one only while editable (a null strut: 0 tall).
      const empty = part === 'text-editor' && isRecord(child) && Array.isArray(child['children']) && child['children'].length === 0;
      if (empty && controlKind === 'text-field' && child['strut'] === null) {
        errors.push({ path: `${path}.children[${i}].strut`, code: 'strut', message: 'an empty text-editor control has a strut, whose one empty line it lays out' });
      }
      if (part === 'text-editor') editors++;
      else if (part === 'text-placeholder') placeholders++;
      else if (search && isRecord(child) && child['kind'] === 'box' && child['boxType'] === 'anonymous' && Array.isArray(child['children']) && child['children'].length === 0) cancels++;
      else errors.push({ path: `${path}.children[${i}]`, code: 'bad-value', message: `${name} holds only its text-editor control, at most one text-placeholder control and, for a search field, its empty cancel-button box` });
    });
    if (search && cancels !== 1) errors.push({ path: `${path}.children`, code: 'bad-value', message: 'a search field control holds exactly one cancel-button box' });
    if (editors !== 1) errors.push({ path: `${path}.children`, code: 'bad-value', message: `${name} holds exactly one text-editor control` });
    if (placeholders > 1) errors.push({ path: `${path}.children`, code: 'bad-value', message: `${name} holds at most one text-placeholder control` });
  } else {
    children.forEach((child: unknown, i: number) => {
      const part = fieldPart(child);
      if (part === 'text-editor' || part === 'text-placeholder') errors.push({ path: `${path}.children[${i}].control`, code: 'bad-value', message: `a ${part} control is a part of a text field control: its parent is one` });
    });
  }
  // A single select holds its inner element, and nothing else (resolve.ts builds it; environment.ts sets its line height).
  if (controlKind === 'select-menulist') {
    let inners = 0;
    children.forEach((child: unknown, i: number) => {
      if (fieldPart(child) === 'select-inner') inners++;
      else errors.push({ path: `${path}.children[${i}]`, code: 'bad-value', message: 'a select-menulist control holds only its select-inner control' });
    });
    if (inners !== 1) errors.push({ path: `${path}.children`, code: 'bad-value', message: 'a select-menulist control holds exactly one select-inner control' });
  } else {
    children.forEach((child: unknown, i: number) => {
      if (fieldPart(child) === 'select-inner') errors.push({ path: `${path}.children[${i}].control`, code: 'bad-value', message: 'a select-inner control is the inner element of a select-menulist control: its parent is one' });
    });
  }
  // Only a block container's flow moves a slider thumb by its value (block.ts layoutBlockFlow); in a flex track it would sit at 0.
  children.forEach((child: unknown, i: number) => {
    if (!isRecord(child) || child['kind'] !== 'control' || !isRecord(child['control']) || child['control']['kind'] !== 'slider-thumb') return;
    if (!isRecord(style) || style['display'] !== 'block') {
      errors.push({ path: `${path}.children[${i}].control`, code: 'bad-value', message: 'a slider thumb is a block-flow child: its parent is a block container' });
    }
  });
  checkStrut(value, children, path, errors);
  checkInlineContent(value, children, path, errors);
  if (isRecord(style) && clipsOnly(style['overflowX']) !== clipsOnly(style['overflowY'])) {
    errors.push({ path: `${path}.style.overflowY`, code: 'bad-value', message: 'overflowX and overflowY must be a computed pair: css-overflow-3 §3.1 computes visible beside hidden, auto or scroll to auto, and clip to hidden' });
  }
  // A search field's cancel button is the one anonymous box with no content, named "<field id>::cancel" (block.ts layoutTextField).
  const cancelBox = inSearchField && children.length === 0 && parentId !== null && value['id'] === `${parentId}::cancel`;
  if (value['boxType'] === 'anonymous' && !cancelBox) checkAnonymous(value, children, path, errors, parentId);
  // BII: a block-in-inline box is a static block box of block-level boxes only (block.ts withBlockInInlineLines).
  if (value['boxType'] === 'block-in-inline') {
    if (!isRecord(style) || style['display'] !== 'block' || style['position'] !== 'static' || style['float'] !== 'none') errors.push({ path: `${path}.style`, code: 'bad-value', message: 'a block-in-inline box is a static, unfloated block box' });
    if (children.some((c) => !isRecord(c) || (c['kind'] !== 'box' && c['kind'] !== 'replaced'))) errors.push({ path: `${path}.children`, code: 'bad-value', message: 'a block-in-inline box holds only block-level boxes' });
  }
  if (isRecord(style)) checkRatioBlockLengths(style, path, errors);
  if (isRecord(style)) checkGrid(style, children, path, errors);
  if (isRecord(style)) checkMulticol(style, style['display'] === 'block', path, errors);
  if (isRecord(style)) checkTextBoxTrim(style, style['display'] === 'block', path, errors);
}

/** css-multicol-1 §2: only a block container is a multi-column container, and column-count and column-width are not both auto. */
function checkMulticol(style: Record<string, unknown>, blockContainer: boolean, path: string, errors: ValidationError[]): void {
  const m = style['multicol'];
  if (!isRecord(m)) return;
  if (!blockContainer) errors.push({ path: `${path}.style.multicol`, code: 'multicol-shape', message: 'only a block container (display block) is a multi-column container' });
  const width = m['width'];
  if (m['count'] === 0 && isRecord(width) && width['kind'] === 'auto') errors.push({ path: `${path}.style.multicol`, code: 'multicol-shape', message: 'a multi-column container has a column-count or a column-width; with both auto multicol is null' });
}

/** css-inline-3 §5.1: text-box-trim trims a block container's inline content, at its start, its end or both; null is none. */
function checkTextBoxTrim(style: Record<string, unknown>, blockContainer: boolean, path: string, errors: ValidationError[]): void {
  const t = style['textBoxTrim'];
  if (!isRecord(t)) return;
  if (!blockContainer) errors.push({ path: `${path}.style.textBoxTrim`, code: 'bad-value', message: 'only a block-level block container (display block) trims its text box' });
  if (t['start'] === false && t['end'] === false) errors.push({ path: `${path}.style.textBoxTrim`, code: 'bad-value', message: 'text-box-trim trims the start, the end or both; none is null' });
}

/** Blink kGridMaxTracks (core/style/grid_area.h): the most tracks a grid axis has, and the largest line magnitude. */
const GRID_MAX_TRACKS = 10000000;

// css-grid-2 §7, §8 and §9: a grid style only on a grid container, a placement on each child of one and nowhere else (a single
// line only on an absolutely positioned child), no flexible minimum, lines in order and within Blink's track limit, and explicit
// counts that cover the template.
function checkGrid(style: Record<string, unknown>, children: readonly unknown[], path: string, errors: ValidationError[]): void {
  const bad = (at: string, message: string): void => {
    errors.push({ path: at, code: 'grid-shape', message });
  };
  const isGrid = style['display'] === 'grid' || style['display'] === 'inline-grid';
  const grid = style['grid'];
  if (isGrid !== (grid !== null && grid !== undefined)) bad(`${path}.style.grid`, 'a grid style is written for display: grid or inline-grid and only there');
  if (isRecord(grid)) {
    for (const axis of ['Columns', 'Rows'] as const) {
      const template = grid[`template${axis}`];
      let tracks = 0;
      if (Array.isArray(template)) {
        for (const r of template) {
          if (isRecord(r) && typeof r['count'] === 'number' && Array.isArray(r['sizes'])) tracks += r['count'] * r['sizes'].length;
          if (isRecord(r) && Array.isArray(r['sizes'])) r['sizes'].forEach((t: unknown) => checkTrackSize(t, `${path}.style.grid.template${axis}`, bad));
        }
      }
      const auto = grid[`auto${axis}`];
      if (Array.isArray(auto)) auto.forEach((t: unknown) => checkTrackSize(t, `${path}.style.grid.auto${axis}`, bad));
      const explicit = grid[`explicit${axis === 'Columns' ? 'Column' : 'Row'}Count`];
      const repeat = grid[`autoRepeat${axis}`];
      if (isRecord(repeat)) checkAutoRepeat(repeat, template, `${path}.style.grid.autoRepeat${axis}`, bad);
      const repeated = isRecord(repeat) && Array.isArray(repeat['sizes']) ? repeat['sizes'].length : 0;
      if (tracks + repeated > GRID_MAX_TRACKS) bad(`${path}.style.grid.template${axis}`, `a track list holds at most ${GRID_MAX_TRACKS} tracks`);
      if (typeof explicit === 'number' && (explicit < tracks || explicit > GRID_MAX_TRACKS)) bad(`${path}.style.grid`, `the explicit ${axis.toLowerCase()} count is at least the template's ${tracks} tracks and at most ${GRID_MAX_TRACKS}`);
    }
  }
  children.forEach((child: unknown, i: number) => {
    // A box, a replaced leaf and a form control (FORM-a) are each a grid item of a grid container; text never is (checkInlineContent).
    if (!isRecord(child) || (child['kind'] !== 'box' && child['kind'] !== 'replaced' && child['kind'] !== 'control') || !isRecord(child['style'])) return;
    const cs = child['style'];
    const item = cs['gridItem'];
    const outOfFlow = cs['position'] === 'absolute' || cs['position'] === 'fixed';
    const at = `${path}.children[${i}].style.gridItem`;
    if (isGrid !== (item !== null && item !== undefined)) bad(at, 'a grid placement is written for each child of a grid container and only there');
    if (!isRecord(item)) return;
    for (const axis of ['column', 'row'] as const) {
      const span = item[axis];
      if (!isRecord(span)) continue;
      if (span['kind'] === 'lines') {
        const repeat = isRecord(grid) ? grid[axis === 'column' ? 'autoRepeatColumns' : 'autoRepeatRows'] : null;
        const names = isRecord(repeat) && Array.isArray(repeat['lineNames']) ? repeat['lineNames'].length : 0;
        if (!isRecord(repeat)) bad(`${at}.${axis}`, 'grid lines are resolved by the engine only in an axis with an automatic repeater');
        for (const side of ['start', 'end'] as const) checkGridLine(span[side], names, `${at}.${axis}.${side}`, bad);
        continue;
      }
      const line = span['line'];
      if (span['kind'] === 'start-line' || span['kind'] === 'end-line') {
        if (!outOfFlow) bad(`${at}.${axis}`, `${span['kind']} is written for an absolutely positioned child only`);
        const lo = span['kind'] === 'start-line' ? -GRID_MAX_TRACKS : 1 - GRID_MAX_TRACKS;
        const hi = span['kind'] === 'start-line' ? GRID_MAX_TRACKS - 1 : GRID_MAX_TRACKS;
        if (typeof line === 'number' && (line < lo || line > hi)) bad(`${at}.${axis}`, `a ${span['kind']} is within [${lo}, ${hi}]`);
      } else if (span['kind'] === 'definite') {
        const start = span['start'];
        const end = span['end'];
        if (typeof start === 'number' && typeof end === 'number' && (start >= end || start < -GRID_MAX_TRACKS || end > GRID_MAX_TRACKS)) bad(`${at}.${axis}`, `definite lines need start < end within ±${GRID_MAX_TRACKS}`);
      } else if (span['kind'] === 'auto' && typeof span['span'] === 'number' && span['span'] > GRID_MAX_TRACKS) {
        bad(`${at}.${axis}`, `a span is at most ${GRID_MAX_TRACKS}`);
      }
    }
    if (child['boxType'] === 'anonymous' && !sameValue(item, ANONYMOUS_GRID_ITEM)) bad(at, `an anonymous grid item is auto-placed with justify-self auto (${JSON.stringify(ANONYMOUS_GRID_ITEM)})`);
  });
}

const isFixedBreadth = (b: unknown): boolean => isRecord(b) && (b['kind'] === 'px' || b['kind'] === 'percent' || b['kind'] === 'calc');

/** css-grid-2 §7.2: <fixed-size>, a track size with a length, percentage or calculated minimum or maximum (never fit-content()). */
function isFixedSize(t: unknown): boolean {
  if (!isRecord(t)) return false;
  if (t['kind'] === 'breadth') return isFixedBreadth(t['breadth']);
  return t['kind'] === 'minmax' && (isFixedBreadth(t['min']) || isFixedBreadth(t['max']));
}

const ascending = (v: unknown): boolean => Array.isArray(v) && v.every((x: unknown, k: number) => k === 0 || (typeof x === 'number' && x >= (v[k - 1] as number)));

/**
 * css-grid-2 §7.2 <auto-track-list>: one automatic repeater among the template's repeaters, every track a <fixed-size>, and its
 * line names in ascending lists, the repeated ones within one repetition.
 */
function checkAutoRepeat(repeat: Record<string, unknown>, template: unknown, at: string, bad: (at: string, message: string) => void): void {
  const index = repeat['index'];
  if (Array.isArray(template) && typeof index === 'number' && index > template.length) bad(at, `the automatic repeater stands at most after the template's ${template.length} repeaters`);
  const sizes = repeat['sizes'];
  const all: unknown[] = Array.isArray(sizes) ? [...sizes] : [];
  if (Array.isArray(template)) for (const r of template) if (isRecord(r) && Array.isArray(r['sizes'])) all.push(...r['sizes']);
  if (!all.every(isFixedSize)) bad(at, 'a track list with an automatic repeater holds only fixed sizes (a length or percentage minimum or maximum)');
  const names = repeat['lineNames'];
  if (!Array.isArray(names)) return;
  const length = Array.isArray(sizes) ? sizes.length : 0;
  names.forEach((n: unknown, i: number) => {
    if (!isRecord(n)) return;
    if (!ascending(n['explicit']) || !ascending(n['repeat']) || !ascending(n['implicit'])) bad(`${at}.lineNames[${i}]`, 'line name lists are ascending');
    const r = n['repeat'];
    if (Array.isArray(r) && r.some((x: unknown) => typeof x === 'number' && x > length)) bad(`${at}.lineNames[${i}]`, `a repeated line name is within one repetition (0 to ${length})`);
  });
}

/** A GridLine position the engine resolves: a non-zero line within Blink's track limit, a span within it, and known name ids. */
function checkGridLine(p: unknown, names: number, at: string, bad: (at: string, message: string) => void): void {
  if (!isRecord(p)) return;
  const n = p['n'];
  if ((p['kind'] === 'line' || p['kind'] === 'named-line') && typeof n === 'number' && (n === 0 || n > GRID_MAX_TRACKS || n < -GRID_MAX_TRACKS)) bad(at, `a grid line is a non-zero integer within ±${GRID_MAX_TRACKS}`);
  if ((p['kind'] === 'span' || p['kind'] === 'named-span') && typeof n === 'number' && n > GRID_MAX_TRACKS) bad(at, `a span is at most ${GRID_MAX_TRACKS}`);
  for (const key of ['name', 'implicitName']) {
    const id = p[key];
    if (typeof id === 'number' && id >= names) bad(at, `a line name id is below the axis's ${names} line names`);
  }
}

/** css-grid-2 §7.2.1: a flexible breadth is never a minimum; the compiler writes minmax(auto, <flex>) as the <flex>. */
function checkTrackSize(t: unknown, at: string, bad: (at: string, message: string) => void): void {
  if (isRecord(t) && t['kind'] === 'minmax' && isRecord(t['min']) && t['min']['kind'] === 'fr') bad(at, 'minmax() takes no flexible minimum');
}

/** The placement and justify-self of an anonymous grid item: every non-inherited property is its initial value. */
const ANONYMOUS_GRID_ITEM = { column: { kind: 'auto', span: 1 }, row: { kind: 'auto', span: 1 }, justifySelf: 'auto' };

/** Structural equality of JSON values, so key order never matters. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  if (isRecord(a) && isRecord(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && sameValue(a[k], b[k]));
  }
  return a === b;
}

/**
 * A control box's own rules: a range is a flex container and a block button a block container (controls.ts); a thumb's ratio is
 * at most 1; a control is never absolutely positioned and takes no aspect-ratio.
 */
function checkControl(value: Record<string, unknown>, path: string, errors: ValidationError[]): void {
  const control = value['control'];
  const style = value['style'];
  if (!isRecord(control) || !isRecord(style)) return;
  const bad = (key: string, message: string): void => {
    errors.push({ path: `${path}.${key}`, code: 'bad-value', message });
  };
  if (control['kind'] === 'range' && style['display'] !== 'flex') bad('style.display', 'a range control is a flex container');
  if (control['kind'] === 'button-block' && style['display'] !== 'block' && style['display'] !== 'inline-block') bad('style.display', 'a block button control is a block container, block-level or inline-block');
  if (control['kind'] === 'button-flex' && (style['display'] !== 'flex' || style['float'] !== 'none')) bad('style.display', 'a flex button control is a block-level flex container that does not float');
  if (control['kind'] === 'text-field' && style['display'] !== 'block' && style['display'] !== 'inline-block') bad('style.display', 'a text field is a block container, block-level or inline-block');
  if ((control['kind'] === 'text-editor' || control['kind'] === 'text-placeholder') && style['display'] !== 'block') bad('style.display', 'the parts of a text field are block containers');
  if (control['kind'] === 'text-area' && style['display'] !== 'block') bad('style.display', 'a textarea is a block container');
  if (control['kind'] === 'theme-leaf' && style['display'] !== 'inline-block') bad('style.display', 'a theme leaf is an inline-block checkbox or radio');
  if (control['kind'] === 'theme-leaf' && Array.isArray(value['children']) && value['children'].length > 0) bad('children', 'a theme leaf has no children');
  if (control['kind'] === 'select-menulist' && style['display'] !== 'flex') bad('style.display', 'a select is a flex container');
  if (control['kind'] === 'select-inner' && style['display'] !== 'block') bad('style.display', 'a select inner element is a block container');
  if ((control['kind'] === 'fieldset' || control['kind'] === 'legend') && style['display'] !== 'block') bad('style.display', `a ${control['kind']} control is a block container`);
  if ((control['kind'] === 'fieldset' || control['kind'] === 'legend') && style['float'] !== 'none') bad('style.float', `a ${control['kind']} control is in flow`);
  if (control['kind'] === 'slider-thumb' && typeof control['ratio'] === 'number' && control['ratio'] > 1) bad('control.ratio', 'a slider thumb ratio is at most 1');
  if (style['position'] === 'absolute') bad('style.position', 'an absolutely positioned form control is not supported');
  const ratio = style['aspectRatio'];
  if (isRecord(ratio) && ratio['kind'] !== 'auto') bad('style.aspectRatio', 'a form control takes no aspect-ratio');
}

/** css-overflow-3 §3.1: visible and clip stay as they are only beside visible or clip. */
function clipsOnly(v: unknown): boolean {
  return v === 'visible' || v === 'clip';
}

function childrenOf(value: Record<string, unknown>, path: string, errors: ValidationError[]): readonly unknown[] | null {
  if (!Object.prototype.hasOwnProperty.call(value, 'children')) {
    errors.push({ path: `${path}.children`, code: 'missing-key', message: 'missing required key "children"' });
    return null;
  }
  const children = value['children'];
  if (!Array.isArray(children)) {
    errors.push({ path: `${path}.children`, code: 'wrong-type', message: 'expected an array' });
    return null;
  }
  return children;
}

/**
 * An atomic inline (CSS2 §9.2.4): a box with display inline-block, inline-flex or inline-grid, a replaced leaf with display
 * inline, inline-block or inline-flex (RF-INL; css-display-3 §2.4), or an inline-block text field, button or theme leaf control.
 */
const isAtomic = (c: unknown): boolean => {
  if (!isRecord(c) || !isRecord(c['style'])) return false;
  const d = c['style']['display'];
  if (c['kind'] === 'replaced') return d === 'inline' || d === 'inline-block' || d === 'inline-flex';
  if (c['kind'] === 'control') return isRecord(c['control']) && (c['control']['kind'] === 'text-field' || c['control']['kind'] === 'button-block' || c['control']['kind'] === 'theme-leaf') && d === 'inline-block';
  return c['kind'] === 'box' && (d === 'inline-block' || d === 'inline-flex' || d === 'inline-grid');
};

const isInlineLevel = (c: unknown): boolean => isRecord(c) && (c['kind'] === 'text' || c['kind'] === 'inline' || c['kind'] === 'br' || isAtomic(c));

// CSS2 §9.7: a float is blockified and an absolutely positioned box's float computes to none; the compiler refuses a float on the root.
function checkFloat(node: Record<string, unknown>, style: Record<string, unknown>, path: string, parentId: string | null, errors: ValidationError[]): void {
  if (style['float'] !== 'left' && style['float'] !== 'right') return;
  if (parentId === null) errors.push({ path: `${path}.style.float`, code: 'bad-value', message: 'the root box does not float' });
  if (style['position'] === 'absolute' || style['position'] === 'fixed') errors.push({ path: `${path}.style.float`, code: 'bad-value', message: 'an absolutely positioned box does not float (its float computes to none)' });
  if (isAtomic(node)) errors.push({ path: `${path}.style.float`, code: 'bad-value', message: 'a float is blockified: it is never an atomic inline' });
}

/** A value as JSON with every object's keys sorted, so two fonts compare equal whatever their key order. */
function canonicalOf(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalOf).join(',')}]`;
  if (isRecord(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalOf(v[k])}`).join(',')}}`;
  const json: string | undefined = JSON.stringify(v);
  return json === undefined ? 'undefined' : json;
}

// A text leaf inherits its font and line-height from its parent element (css-cascade-4 §7.2), so they equal its inline box's or
// the container strut's; line metrics come from the strut and inline boxes only, so a leaf that differed would overflow its line
// unnoticed.
function checkLeafFonts(children: readonly unknown[], font: unknown, lineHeight: unknown, path: string, errors: ValidationError[]): void {
  children.forEach((c: unknown, i: number) => {
    if (!isRecord(c) || c['kind'] !== 'text') return;
    if (canonicalOf(c['font']) !== canonicalOf(font) || canonicalOf(c['lineHeight']) !== canonicalOf(lineHeight)) {
      errors.push({ path: `${path}.children[${i}]`, code: 'leaf-font', message: 'a text leaf has the font and line-height of its parent: the strut, or its inline box' });
    }
  });
}

// CSS2 §10.8.1: a block container with inline content has a strut, its own font and line-height; any other box has none.
function checkStrut(box: Record<string, unknown>, children: readonly unknown[], path: string, errors: ValidationError[]): void {
  if (!Object.prototype.hasOwnProperty.call(box, 'strut')) {
    errors.push({ path: `${path}.strut`, code: 'missing-key', message: 'missing required key "strut"' });
    return;
  }
  const strut = box['strut'];
  const inline = children.some(isInlineLevel);
  // FORM-b: an empty inner editor or select inner element keeps its strut, whose one empty line it lays out (block.ts).
  const emptyKind = isRecord(box['control']) && children.length === 0 ? box['control']['kind'] : null;
  const emptyEditor = emptyKind === 'select-inner';
  const editorLine = emptyKind === 'text-editor';
  if (strut === null) {
    if (inline) errors.push({ path: `${path}.strut`, code: 'strut', message: 'a box with inline content has a strut' });
    else if (emptyEditor) errors.push({ path: `${path}.strut`, code: 'strut', message: `an empty ${String(emptyKind)} control has a strut, whose one empty line it lays out` });
    return;
  }
  checkRule(strut, strutSchema, `${path}.strut`, errors);
  if (!inline && !emptyEditor && !editorLine) errors.push({ path: `${path}.strut`, code: 'strut', message: 'a box without inline content has a null strut' });
  else if (isRecord(strut)) checkLeafFonts(children, strut['font'], strut['lineHeight'], path, errors);
}

// T151 R14: an outside marker belongs to a block container element (Blink LayoutListItem is a LayoutBlockFlow), is named after it,
// and holds a symbol or a non-empty text as its kind says.
function checkMarker(box: Record<string, unknown>, path: string, errors: ValidationError[]): void {
  const m = box['marker'];
  if (!isRecord(m)) return;
  const style = box['style'];
  if (box['boxType'] !== 'element') errors.push({ path: `${path}.marker`, code: 'bad-value', message: 'only an element box is a list item' });
  if (isRecord(style) && style['display'] !== 'block') errors.push({ path: `${path}.marker`, code: 'bad-value', message: 'a list item with a marker is a block container (display block)' });
  if (m['id'] !== `${String(box['id'])}::marker`) errors.push({ path: `${path}.marker.id`, code: 'bad-value', message: 'a marker is named "<list item>::marker"' });
  if (m['kind'] === 'symbol' && (m['symbol'] === null || m['text'] !== null)) errors.push({ path: `${path}.marker`, code: 'bad-value', message: 'a symbol marker has a symbol and no text' });
  if (m['kind'] === 'text' && (m['symbol'] !== null || typeof m['text'] !== 'string' || m['text'] === '')) errors.push({ path: `${path}.marker`, code: 'bad-value', message: 'a text marker has a non-empty text and no symbol' });
}

/** The text leaves and atomic inlines of an inline formatting context in tree order, with null marking each line break. */
function inlineTexts(children: readonly unknown[], out: (Record<string, unknown> | null)[]): void {
  for (const c of children) {
    if (!isRecord(c)) continue;
    if (c['kind'] === 'text' || isAtomic(c)) out.push(c);
    else if (c['kind'] === 'br') out.push(null);
    else if (c['kind'] === 'inline' && Array.isArray(c['children'])) inlineTexts(c['children'], out);
  }
}

/** A length that holds a percentage: a percentage, or a calculation with one. */
function holdsPercent(v: unknown): boolean {
  if (!isRecord(v)) return false;
  if (v['kind'] === 'percent') return true;
  return v['kind'] === 'calc' && exprHoldsPercent(v['expr']);
}

/**
 * calc.ts calcHasPercent over an expression not yet known to be well formed: a percentage leaf, a pixels-and-percent leaf with an
 * explicit percentage, or either inside invert, clamp and the term lists; font-size calculations hold no basis percentage.
 */
function exprHoldsPercent(e: unknown): boolean {
  if (!isRecord(e)) return false;
  switch (e['kind']) {
    case 'percent':
      return true;
    case 'pixels-and-percent':
      return e['explicitPercent'] === true;
    case 'invert':
      return exprHoldsPercent(e['term']);
    case 'clamp':
      return exprHoldsPercent(e['min']) || exprHoldsPercent(e['value']) || exprHoldsPercent(e['max']);
    case 'sum':
    case 'product':
    case 'min':
    case 'max':
      return Array.isArray(e['terms']) && e['terms'].some(exprHoldsPercent);
    default:
      return false;
  }
}

// css-sizing-4 §5.1: a ratio transfers the block size before layout knows its percentage basis in every context, so Dragon
// refuses a percentage or stretch height, min-height or max-height beside an aspect-ratio (the compiler reports it).
function checkRatioBlockLengths(style: Record<string, unknown>, path: string, errors: ValidationError[], percentsRefused = true): void {
  const ratio = style['aspectRatio'];
  // Any ratio but auto, a degenerate one included: whether it converts to auto is the engine's to decide, after validation.
  if (!isRecord(ratio) || ratio['kind'] === 'auto') return;
  // A ratio transfers a stretch block size before layout knows what it fills, as with a percentage (ratio.ts noPercentBasis).
  for (const key of ['height', 'minHeight', 'maxHeight']) {
    const v = style[key];
    if (isRecord(v) && v['kind'] === 'stretch') errors.push({ path: `${path}.style.${key}`, code: 'bad-value', message: `a stretch ${key} beside an aspect-ratio is not supported` });
  }
  // A replaced box resolves its block lengths against its percentage basis itself (replaced.ts), so it takes them.
  if (!percentsRefused) return;
  for (const key of ['height', 'minHeight', 'maxHeight']) {
    if (holdsPercent(style[key])) errors.push({ path: `${path}.style.${key}`, code: 'bad-value', message: `a percentage ${key} beside an aspect-ratio is not supported` });
  }
}

/** CSS2 §9.2.1.1 and css-flexbox-1 §4: the initial value of every non-inherited LayoutStyle field an anonymous box must carry. */
const ANONYMOUS_INITIAL: { readonly [K in Exclude<keyof LayoutStyle, 'direction' | 'textAlign' | 'textIndent' | 'textWrapStyle' | 'gridItem' | 'zoom'>]: LayoutStyle[K] } = {
  display: 'block',
  position: 'static',
  float: 'none',
  top: { kind: 'auto' },
  right: { kind: 'auto' },
  bottom: { kind: 'auto' },
  left: { kind: 'auto' },
  overflowX: 'visible',
  overflowY: 'visible',
  boxSizing: 'content-box',
  width: { kind: 'auto' },
  height: { kind: 'auto' },
  minWidth: { kind: 'auto' },
  minHeight: { kind: 'auto' },
  maxWidth: { kind: 'none' },
  maxHeight: { kind: 'none' },
  marginTop: { kind: 'px', value: 0 },
  marginRight: { kind: 'px', value: 0 },
  marginBottom: { kind: 'px', value: 0 },
  marginLeft: { kind: 'px', value: 0 },
  paddingTop: { kind: 'px', value: 0 },
  paddingRight: { kind: 'px', value: 0 },
  paddingBottom: { kind: 'px', value: 0 },
  paddingLeft: { kind: 'px', value: 0 },
  borderTopWidth: { kind: 'px', value: 0 },
  borderRightWidth: { kind: 'px', value: 0 },
  borderBottomWidth: { kind: 'px', value: 0 },
  borderLeftWidth: { kind: 'px', value: 0 },
  flexDirection: 'row',
  flexWrap: 'nowrap',
  flexGrow: 0,
  flexShrink: 1,
  flexBasis: { kind: 'auto' },
  order: 0,
  justifyContent: 'normal',
  alignItems: 'normal',
  alignSelf: 'auto',
  alignContent: 'normal',
  rowGap: { kind: 'normal' },
  columnGap: { kind: 'normal' },
  aspectRatio: { kind: 'auto' },
  verticalAlign: { kind: 'keyword', value: 'baseline' },
  textOverflow: 'clip',
  lineClamp: 0,
  containLayout: false,
  containPaint: false,
  containSize: 'none',
  containIntrinsicWidth: { kind: 'none' },
  containIntrinsicHeight: { kind: 'none' },
  multicol: null,
  textBoxTrim: null,
  grid: null,
  anchor: null,
};

// CSS2 §9.2.1.1 and css-flexbox-1 §4: an anonymous box wraps a run of text only. It holds at least one text leaf and no box, its
// id is "<parent id>:anon<k>", and it inherits direction, text-align, text-indent and text-wrap-style while every other field is
// its initial value.
function checkAnonymous(box: Record<string, unknown>, children: readonly unknown[], path: string, errors: ValidationError[], parentId: string | null): void {
  const bad = (message: string): void => {
    errors.push({ path, code: 'anonymous-shape', message });
  };
  if (children.length === 0 || !children.every(isInlineLevel)) bad('an anonymous box holds inline-level content (text, inline boxes, line breaks) and no boxes');
  const id = box['id'];
  if (parentId === null || typeof id !== 'string' || !new RegExp(`^${escapeRegExp(parentId)}:anon\\d+$`).test(id)) bad('an anonymous box id is "<parent id>:anon<k>"');
  const style = box['style'];
  if (!isRecord(style)) return;
  for (const [key, initial] of Object.entries(ANONYMOUS_INITIAL)) {
    if (!sameValue(style[key], initial)) bad(`an anonymous box takes the initial ${key} (${JSON.stringify(initial)}), not ${JSON.stringify(style[key])}`);
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const UNCOLLAPSED = /[\t\n\r\f]| {2}/;

// CSS2 §9.2.1.1, css-flexbox-1 §4 and css-text-3 §4.1.1: the compiler wraps inline content beside boxes, and inline content in a
// flex container, in anonymous boxes, and applies white-space phase I collapsing; the engine never does either. Collapsing runs
// over the whole formatting context through inline boxes; after a line break a space would collapse, before one it hangs.
function checkInlineContent(box: Record<string, unknown>, children: readonly unknown[], path: string, errors: ValidationError[]): void {
  const inline = children.filter(isInlineLevel);
  if (inline.length === 0) return;
  if (inline.length !== children.length) {
    errors.push({ path: `${path}.children`, code: 'mixed-children', message: 'a box has either inline-level children or box children; wrap the inline content in anonymous boxes' });
  }
  const style = box['style'];
  const display = isRecord(style) ? style['display'] : null;
  if (display === 'flex' || display === 'grid' || display === 'inline-flex' || display === 'inline-grid') {
    errors.push({ path: `${path}.children`, code: 'text-in-flex', message: 'inline content directly in a flex or grid container must be wrapped in an anonymous item' });
  }
  const runs: (Record<string, unknown> | null)[] = [];
  inlineTexts(children, runs);
  const texts = runs.filter((t): t is Record<string, unknown> => t !== null && t['kind'] === 'text');
  const strings = texts.map((t) => t['text']).filter((t): t is string => typeof t === 'string');
  if (strings.length !== texts.length) return;
  // preserve-breaks text arrives collapsed between its preserved U+000A over the whole formatting context, joined across its leaves
  // (resolve.ts phaseOneContext); preserved text is never empty.
  const preserved = texts.filter((t) => t['whiteSpaceCollapse'] !== 'collapse');
  const breaks = preserved.filter((t) => t['whiteSpaceCollapse'] === 'preserve-breaks').map((t) => t['text'] as string).join('');
  const badPreserved = preserved.some((t) => t['text'] === '') || breaks.split('\n').some((g) => /[\t\r\f]| {2}/.test(g) || g.startsWith(' ') || g.endsWith(' '));
  if (badPreserved) {
    errors.push({ path: `${path}.children`, code: 'uncollapsed-text', message: 'preserved text is never empty, and preserve-breaks text must arrive collapsed between its line feeds: no tabs, doubled spaces or spaces at a line feed or an edge' });
  }
  if (preserved.length > 0) return;
  // The text between line breaks, each piece joined across leaves and inline boxes.
  const segments: string[] = [''];
  for (const t of runs) {
    if (t === null) segments.push('');
    // An atomic inline is U+FFFC in the content (css-text-3 §4.1.1: it is not white space).
    else segments[segments.length - 1] += t['kind'] === 'text' ? (t['text'] as string) : '\ufffc';
  }
  const last = segments[segments.length - 1] as string;
  const bad = strings.some((t) => t === '') || segments.some((g) => UNCOLLAPSED.test(g) || g.startsWith(' ')) || last.endsWith(' ');
  if (bad) {
    errors.push({ path: `${path}.children`, code: 'uncollapsed-text', message: 'white-space-collapse: collapse text must arrive collapsed: no empty runs, tabs, segment breaks, doubled spaces, edge spaces or spaces after a line break' });
  }
}

/**
 * An input as a committed vector writes it: titlebarArea is left out when the input has none, which validateLayoutInput reads back
 * as null, so an input without an area keeps the form written before the field existed.
 */
export function layoutInputJson(input: LayoutInput): Omit<LayoutInput, 'titlebarArea'> | LayoutInput {
  if (input.titlebarArea !== null) return input;
  const { titlebarArea: _none, ...rest } = input;
  return rest;
}

/** Rejects missing keys, extra keys, wrong tags, out-of-range numbers and duplicate ids. */
export function validateLayoutInput(json: unknown): ValidationResult {
  const errors: ValidationError[] = [];
  if (!isRecord(json)) {
    return { ok: false, errors: [{ path: '$', code: 'wrong-type', message: 'expected an object' }] };
  }
  const viewport = obj({ width: num(0), height: num(0) });
  checkFields(
    json,
    {
      viewport,
      devicePixelRatio: positive,
      viewportUnits: obj({ small: viewport, large: viewport, dynamic: viewport }),
      safeArea: obj({ top: num(0), right: num(0), bottom: num(0), left: num(0) }),
      rootFontSize: num(0),
    },
    '$',
    errors,
    ['root', 'titlebarArea'],
  );
  // An input without titlebarArea (written before it existed) has none, as null says.
  const titlebar = Object.prototype.hasOwnProperty.call(json, 'titlebarArea') ? json['titlebarArea'] : null;
  if (titlebar !== null) checkRule(titlebar, obj({ x: num(0), y: num(0), width: num(0), height: num(0) }), '$.titlebarArea', errors);
  if (!Object.prototype.hasOwnProperty.call(json, 'root')) {
    errors.push({ path: '$.root', code: 'missing-key', message: 'missing required key "root"' });
  } else {
    checkNode(json['root'], '$.root', errors, new Set(), null);
    const root = json['root'];
    if (isRecord(root) && root['kind'] !== 'box') {
      errors.push({ path: '$.root.kind', code: 'bad-value', message: 'the root must be a box' });
    }
    // css-grid-2 §8: the root has no grid container parent, so it carries no placement.
    if (isRecord(root) && isRecord(root['style']) && root['style']['gridItem'] !== null && root['style']['gridItem'] !== undefined) {
      errors.push({ path: '$.root.style.gridItem', code: 'grid-shape', message: 'the root box is not a grid item' });
    }
    // CSS2 §10.1: the root box is laid out in the initial containing block; the engine places it in flow.
    if (isRecord(root) && isRecord(root['style']) && (root['style']['position'] === 'absolute' || root['style']['position'] === 'fixed')) {
      errors.push({ path: '$.root.style.position', code: 'bad-value', message: 'the root box cannot be absolutely positioned' });
    }
    // css-position-3 §3.4: the root box has no containing block to stick in (POSX-s).
    if (isRecord(root) && isRecord(root['style']) && root['style']['position'] === 'sticky') {
      errors.push({ path: '$.root.style.position', code: 'bad-value', message: 'the root box cannot be sticky' });
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, input: Object.prototype.hasOwnProperty.call(json, 'titlebarArea') ? (json as LayoutInput) : { ...(json as LayoutInput), titlebarArea: null } };
}

export type { LayoutBox };
