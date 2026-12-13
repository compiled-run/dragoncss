// FORM-a A3 (T052J): the button package leaves every case that predates it as A2 left it. No earlier fixture holds a form
// control; every earlier element computes appearance: none, so Chrome's appearance display adjustment (analysis/computed.ts)
// leaves its display as it was; every earlier case lowers to its committed vector input with no control box; and its web body is
// the committed emitted CSS. The web body writes every resolved longhand of every element (emit/web-css.ts), so an equal body
// is an equal resolution, and the committed vectors and emitted CSS are byte-identical to A2 (git diff form-a2 in the receipt).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ControlBox, LayoutBox, LayoutNode } from '@dragon/layout';
import { controlAsBox } from '@dragon/layout';
import type { LayoutProjection } from 'dragon';
import { compiledCases, engineLayoutProjection, iosLayoutProjection, NO_FAULTS, WEB_CSS_PATH } from 'dragon';
import { internalRecord } from '../../dragon/src/project.ts';
import type { ResolvedElement, ResolvedValue } from '../../dragon/src/analysis/resolve.ts';
import { rangePartOf, valueToString } from '../../dragon/src/analysis/resolve.ts';
import { appearanceDisplay, parseValueText } from '../../dragon/src/analysis/computed.ts';
import { referenceDataset, uaRows } from '../../dragon/src/ua/datasets.ts';
import type { UaDataset } from '../../dragon/src/ua/datasets.ts';
import { buttonAppearance, isControlTag } from '../../dragon/src/analysis/elements/controls.ts';
import type { Longhand } from '../../dragon/src/css/properties.ts';
import { casesOf, fixtureInput } from '../src/cases.ts';
import { emittedPath } from '../src/committed.ts';
import { CONTROLS } from '../src/fixture-groups/controls.ts';
import { environmentsOf, FIXTURES } from '../src/fixtures.ts';
import { repoPath } from '../src/paths.ts';
import { committedDprCapture, DPRS, layoutCases, runDprCase } from '../src/dpr.ts';
import type { Projection } from '../src/pipeline.ts';
import { compileFixture } from '../src/pipeline.ts';

const controlIds = new Set(CONTROLS.map((f) => f.id));
// Later fixtures that hold controls by design are not earlier cases: OVFL's overflow-controls (buttons in scroll boxes),
// overflow-textarea and overflow-select (a textarea and a select in scroll boxes and on the page), the
// anchor group's anchor-control (a button as an anchor), the Markless ladder's ms-button-disabled (:disabled on a button) and
// FORM-attrs' attr-neutral-form-* pairs (each form attribute on a form, a button and a range) and HIT-atomic-inline's hit-atomic-inline
// (block buttons holding an inline-block and an inline img, for the button content shift), and color-currentcolor-placeholder (a text
// field carrying Tailwind's ::placeholder colour).
const FORM_ATTRIBUTE_PAIRS: readonly string[] = ['none', 'name', 'autocomplete', 'required', 'minlength', 'maxlength'].map((a) => `attr-neutral-form-${a}`);
const LATER_WITH_CONTROLS: readonly string[] = ['overflow-controls', 'overflow-textarea', 'overflow-select', 'anchor-control', 'ms-button-disabled', 'grid-controls', 'grid-controls-fields', 'opacity-group-button', 'hit-atomic-inline', 'controls-text-font', 'controls-text-font-column-flex', 'controls-text-font-grid', 'color-currentcolor-placeholder', ...FORM_ATTRIBUTE_PAIRS];
const notEarlier = new Set([...controlIds, ...LATER_WITH_CONTROLS]);
const earlier = FIXTURES.filter((f) => f.kind === 'layout' && !notEarlier.has(f.id));

function elements(root: ResolvedElement): ResolvedElement[] {
  const out: ResolvedElement[] = [root];
  for (const c of root.children) if (c.kind === 'element') out.push(...elements(c));
  return out;
}

function holdsControl(b: LayoutBox | ControlBox): boolean {
  return b.children.some((c) => c.kind === 'control' || (c.kind === 'box' && holdsControl(c)));
}

/** The emitted CSS without its header line (the compilation digest moves with every compiler change). */
const body = (css: string): string => css.split('\n').slice(1).join('\n');

describe('FORM-a A3 identity: every case that predates the button package is unchanged', () => {
  it('covers every earlier layout fixture, and the controls group adds only its own', () => {
    expect(earlier.length).toBeGreaterThan(200);
    // 28: the A3 buttons and A4 ranges, then fieldset-legend, fieldset-positioned, controls-text-field, FW1's controls-text-field-font-definite, controls-textarea,
    // controls-textarea-scrollbar, controls-text-field-search, OVFL-B's controls-textarea-rounded, controls-text-field-inline,
    // the four FORM-b selects (S4's controls-select-natural-width among them), GRID-items' grid-button-block and -flex, then
    // FORM-checkbox's controls-checkbox and controls-checkbox-inline, FORM-search's controls-search, RF-INL's controls-button-inline,
    // FORM-a's controls-button-abspos, and controls-button-flex-block.
    expect(FIXTURES.filter((f) => f.kind === 'layout' && controlIds.has(f.id)).length).toBe(28);
    expect(FIXTURES.filter((f) => f.kind === 'layout' && notEarlier.has(f.id)).length).toBe(28 + LATER_WITH_CONTROLS.length);
  });

  it('no earlier element is a control, and the display adjustment leaves every one alone (appearance-values sets appearance only on displays Chrome keeps)', () => {
    const off: string[] = [];
    let checked = 0;
    for (const spec of earlier) {
      for (const env of environmentsOf(spec)) {
        const { compiled } = compileFixture(spec, undefined, 'enforce', env.direction);
        const record = internalRecord(compiled);
        if (record === undefined) throw new Error(`${spec.id}: no internal record`);
        for (const c of record.cases) {
          if (c.resolved === null) continue;
          for (const el of elements(c.resolved)) {
            checked++;
            const appearance = el.props.get('appearance') as ResolvedValue;
            const display = el.props.get('display') as ResolvedValue;
            if (isControlTag(el.element.tag)) off.push(`${spec.id} ${env.direction} ${el.element.address}: a <${el.element.tag}>`);
            if (appearanceDisplay(display, appearance) !== display) off.push(`${spec.id} ${env.direction} ${el.element.address}: display adjusted`);
          }
        }
      }
    }
    expect(off).toEqual([]);
    expect(checked).toBeGreaterThan(1000);
  });

  it('lowers every earlier case to its committed vector input, with no control box, and emits its committed web body', () => {
    const off: string[] = [];
    let vectors = 0;
    let bodies = 0;
    for (const spec of earlier) {
      const input = fixtureInput(spec);
      for (const env of environmentsOf(spec)) {
        const { compiled } = compileFixture(spec, undefined, 'enforce', env.direction);
        const web = compiled.outputs.web;
        const css = web.kind === 'ready' ? web.files.find((f) => f.path === WEB_CSS_PATH) : undefined;
        if (css !== undefined && existsSync(emittedPath(spec.id, env.direction))) {
          bodies++;
          if (body(css.text) !== body(readFileSync(emittedPath(spec.id, env.direction), 'utf8'))) off.push(`${spec.id} ${env.direction}: web body differs from the committed emitted CSS`);
        }
        const cases = casesOf(spec, input).filter((c) => c.environment.direction === env.direction);
        expect(cases.length, spec.id).toBe(compiledCases(compiled).length);
        for (const c of cases) {
          const path = repoPath(`packages/layout/vectors/${c.id}.json`);
          if (!existsSync(path)) continue;
          const p = iosLayoutProjection(compiled, c.environment, c.assignment);
          if (p.kind !== 'ready') {
            off.push(`${c.id}: no layout projection (${p.reason})`);
            continue;
          }
          vectors++;
          const committed = (JSON.parse(readFileSync(path, 'utf8')) as { input: unknown }).input;
          if (JSON.stringify(p.input) !== JSON.stringify(committed)) off.push(`${c.id}: layout input differs from the committed vector`);
          if (holdsControl(p.input.root)) off.push(`${c.id}: holds a control box`);
        }
      }
    }
    expect(off).toEqual([]);
    // Every committed vector and emitted file of an earlier fixture was compared: none is left out.
    const own = (name: string): boolean => ![...notEarlier].some((id) => name.startsWith(`${id}.`) || name.startsWith(`${id}-rtl.`) || name.startsWith(`${id}#`));
    expect(vectors).toBe(readdirSync(repoPath('packages/layout/vectors')).filter((f) => f.endsWith('.json') && own(f)).length);
    expect(bodies).toBe(readdirSync(repoPath('packages/parity/emitted')).filter((f) => f.endsWith('.css') && own(f)).length);
  });
});

// FORM-a A4: the range package leaves every case that predates it as A3 left it, the A3 button cases included: none holds a range
// input or part, each lowers to its committed vector input with no range or thumb control box, and emits its committed web body
// (the committed vectors and emitted CSS of these cases are byte-identical to A3, git diff form-a3 in the receipt).
describe('FORM-a A4 identity: every case that predates the range package is unchanged', () => {
  const beforeA4 = FIXTURES.filter((f) => f.kind === 'layout' && !f.id.startsWith('controls-range-') && !FORM_ATTRIBUTE_PAIRS.includes(f.id));
  const rangeBoxes = (b: LayoutBox | ControlBox): number => b.children.reduce((n, c) => n + (c.kind === 'control' && (c.control.kind === 'range' || c.control.kind === 'slider-thumb') ? 1 : 0) + (c.kind === 'box' || c.kind === 'control' ? rangeBoxes(c) : 0), 0);
  it('covers every earlier layout fixture, the A3 controls cases included', () => {
    // 26: the 5 A3 cases, then fieldset-legend, fieldset-positioned, controls-text-field, controls-text-field-font-definite, controls-textarea, controls-textarea-scrollbar,
    // controls-text-field-search, controls-textarea-rounded, controls-text-field-inline, the four FORM-b selects, the two grid-button
    // cases, controls-checkbox, controls-checkbox-inline, controls-search, controls-button-inline, controls-button-abspos and
    // controls-button-flex-block, which hold no range.
    expect(beforeA4.filter((f) => controlIds.has(f.id)).length).toBe(26);
    expect(FIXTURES.filter((f) => f.id.startsWith('controls-range-')).length).toBe(2);
  });
  it('no earlier case resolves a range, lowers a range or thumb box, or changes its vector input or web body', () => {
    const off: string[] = [];
    let vectors = 0;
    for (const spec of beforeA4) {
      const input = fixtureInput(spec);
      for (const env of environmentsOf(spec)) {
        const { compiled } = compileFixture(spec, undefined, 'enforce', env.direction);
        const record = internalRecord(compiled);
        if (record === undefined) throw new Error(`${spec.id}: no internal record`);
        for (const c of record.cases) if (c.resolved !== null) for (const el of elements(c.resolved)) if (rangePartOf(el) !== undefined) off.push(`${spec.id} ${el.element.address}: a range or range part`);
        const web = compiled.outputs.web;
        const css = web.kind === 'ready' ? web.files.find((f) => f.path === WEB_CSS_PATH) : undefined;
        if (css !== undefined && existsSync(emittedPath(spec.id, env.direction)) && body(css.text) !== body(readFileSync(emittedPath(spec.id, env.direction), 'utf8'))) off.push(`${spec.id} ${env.direction}: web body differs`);
        for (const c of casesOf(spec, input).filter((k) => k.environment.direction === env.direction)) {
          const path = repoPath(`packages/layout/vectors/${c.id}.json`);
          if (!existsSync(path)) continue;
          const p = iosLayoutProjection(compiled, c.environment, c.assignment);
          if (p.kind !== 'ready') {
            off.push(`${c.id}: no layout projection`);
            continue;
          }
          vectors++;
          if (JSON.stringify(p.input) !== JSON.stringify((JSON.parse(readFileSync(path, 'utf8')) as { input: unknown }).input)) off.push(`${c.id}: layout input differs`);
          if (rangeBoxes(p.input.root) > 0) off.push(`${c.id}: holds a range or thumb box`);
        }
      }
    }
    expect(off).toEqual([]);
    expect(vectors).toBeGreaterThan(400);
  });
});

// The A3 helpers the fixtures exercise end to end, checked on their edges.
describe('FORM-a A3 helpers', () => {
  const v = (property: 'display' | 'appearance', text: string): ResolvedValue => ({ value: parseValueText(property, text), origin: 'author', span: null, declaration: null, declared: null, losing: [] });
  it('the appearance display adjustment follows the Chrome 145 probe, and appearance: none leaves every display alone', () => {
    const probe: readonly (readonly [string, string])[] = [
      ['inline', 'inline-block'], ['inline-block', 'inline-block'], ['block', 'block'], ['flex', 'flex'], ['inline-flex', 'inline-flex'],
      ['inline-table', 'inline-block'], ['table', 'block'], ['table-row', 'inline-block'], ['table-cell', 'inline-block'],
      ['list-item', 'block'], ['flow-root', 'flow-root'], ['contents', 'contents'], ['none', 'none'], ['inline list-item', 'inline list-item'],
    ];
    for (const [from, to] of probe) {
      expect(valueToString(appearanceDisplay(v('display', from), v('appearance', 'auto')).value), from).toBe(to);
      expect(valueToString(appearanceDisplay(v('display', from), v('appearance', 'button')).value), from).toBe(to);
      expect(appearanceDisplay(v('display', from), v('appearance', 'none')).value, from).toEqual(v('display', from).value);
    }
  });

  it("the control keys read html.css's display: inline-block as a declared UA value, keep their other forced rows, and refuse a key without it", () => {
    const ua = referenceDataset();
    const rows = uaRows(ua, 'button');
    expect(rows.forced).toEqual({ ltr: {}, rtl: {} });
    expect(rows.declared.ltr['display']).toBe('inline-block');
    expect(rows.longhands).toContain('display');
    // A4: the plain input key keeps Chrome's forced overflow: clip; input[type=range] has only the display row.
    expect(uaRows(ua, 'input').forced).toEqual({ ltr: { 'overflow-x': 'clip', 'overflow-y': 'clip' }, rtl: { 'overflow-x': 'clip', 'overflow-y': 'clip' } });
    expect(uaRows(ua, 'input[type=range]').forced).toEqual({ ltr: {}, rtl: {} });
    expect(uaRows(ua, 'input[type=range]').declared.rtl['display']).toBe('inline-block');
    const extra: UaDataset = { ...ua, userAgentForced: { ...ua.userAgentForced, button: { ltr: { 'overflow-x': 'clip' }, rtl: { display: 'inline-block' } } } };
    expect(() => uaRows(extra, 'button')).toThrow("the button key's forced rows");
    const missing: UaDataset = { ...ua, userAgentForced: {} };
    expect(() => uaRows(missing, 'button')).toThrow('no forced rows for the button key');
  });

  it('a button paints as CSS only under appearance: none, or auto with an author background or border (R11)', () => {
    const props = (appearance: string, extra: readonly (readonly [Longhand, ResolvedValue])[] = []): Map<Longhand, ResolvedValue> => new Map<Longhand, ResolvedValue>([['appearance', v('appearance', appearance)], ...extra]);
    const authored = (p: Longhand, text: string): readonly [Longhand, ResolvedValue] => [p, { value: parseValueText(p, text), origin: 'author', span: null, declaration: null, declared: null, losing: [] }];
    const inherited = (p: Longhand, text: string): readonly [Longhand, ResolvedValue] => [p, { value: parseValueText(p, text), origin: 'inherited', span: null, declaration: null, declared: null, losing: [] }];
    expect(buttonAppearance(props('none'))).toBe('css');
    expect(buttonAppearance(props('auto'))).toBe('theme');
    expect(buttonAppearance(props('auto', [authored('background-color', 'transparent')]))).toBe('css');
    expect(buttonAppearance(props('auto', [authored('border-top-width', '0px')]))).toBe('css');
    expect(buttonAppearance(props('auto', [inherited('background-color', 'red')]))).toBe('theme');
    expect(buttonAppearance(props('button', [authored('background-color', 'red')]))).toBe('theme');
  });
});

// GRID-items plants. Each one rewrites the engine input of the grid items it names into what the engine would lay out if it
// had the fault, then lays it out against the committed Chrome captures, which must catch it:
// - replacedGridItemStretches: a replaced grid item aligned normal stretches, as a box does (the engine gives it fit-content);
// - gridButtonContentNotCentred: a block button grid item is laid out as a plain box, so its contents stay at the top.
describe('GRID-items plants against the committed Chrome captures', () => {
  type Plant = (node: LayoutNode, grid: LayoutBox) => LayoutNode;
  const replacedGridItemStretches: Plant = (node, grid) => {
    if (node.kind !== 'replaced' || node.style.gridItem === null) return node;
    const g = grid.style.grid;
    const justify = node.style.gridItem.justifySelf === 'auto' && g !== null ? g.justifyItems : node.style.gridItem.justifySelf;
    const align = node.style.alignSelf === 'auto' ? grid.style.alignItems : node.style.alignSelf;
    return { ...node, style: { ...node.style, gridItem: { ...node.style.gridItem, justifySelf: justify === 'normal' ? 'stretch' : node.style.gridItem.justifySelf }, alignSelf: align === 'normal' ? 'stretch' : node.style.alignSelf } };
  };
  const gridButtonContentNotCentred: Plant = (node) => (node.kind === 'control' && node.control.kind === 'button-block' ? controlAsBox(node) : node);
  const planted = (plant: Plant, b: LayoutBox): LayoutBox => ({
    ...b,
    children: b.children.map((k) => {
      const kid = b.style.display === 'grid' && (k.kind === 'box' || k.kind === 'control' || k.kind === 'replaced') ? plant(k, b) : k;
      if (kid.kind === 'box') return planted(plant, kid);
      if (kid.kind === 'control') return { ...kid, children: planted(plant, controlAsBox(kid)).children };
      return kid;
    }),
  });
  const projection = (plant: Plant | null): Projection => (compiled, env, assignment) => {
    const p: LayoutProjection = engineLayoutProjection(compiled, env, assignment);
    return plant === null || p.kind !== 'ready' ? p : { ...p, input: { ...p.input, root: planted(plant, p.input.root) } };
  };
  const failing = (ids: readonly string[], plant: Plant | null): string[] => {
    const out: string[] = [];
    for (const f of layoutCases().filter((x) => ids.includes(x.spec.id))) {
      const compiled = new Map((['ltr', 'rtl'] as const).map((d) => [d, compileFixture(f.spec, NO_FAULTS, 'enforce', d).compiled]));
      for (const c of f.cases) {
        for (const dpr of [1, ...DPRS]) {
          const o = runDprCase(c, compiled.get(c.environment.direction) as NonNullable<ReturnType<typeof compiled.get>>, dpr, committedDprCapture(c.id, dpr), undefined, projection(plant));
          if (o.status === 'fail') out.push(`${c.id}@${dpr}`);
        }
      }
    }
    return out;
  };
  const REPLACED_IDS = ['grid-replaced-items', 'grid-replaced-media', 'grid-replaced-tracks', 'grid-replaced-markless'];
  const BUTTON_IDS = ['grid-button-block', 'grid-button-flex'];

  it('every GRID-items case passes unplanted at DPR 1, 2, 3 and 2.625, in both directions', () => {
    expect(layoutCases().filter((x) => [...REPLACED_IDS, ...BUTTON_IDS].includes(x.spec.id)).length).toBe(6);
    expect(failing([...REPLACED_IDS, ...BUTTON_IDS], null)).toEqual([]);
  });

  it('replacedGridItemStretches fails grid-replaced-items in every environment', () => {
    const f = failing(REPLACED_IDS, replacedGridItemStretches);
    for (const id of ['grid-replaced-items', 'grid-replaced-items-rtl']) for (const dpr of [1, ...DPRS]) expect(f).toContain(`${id}@${dpr}`);
  });

  it('gridButtonContentNotCentred fails grid-button-block in every environment, and leaves the flex buttons alone', () => {
    const f = failing(BUTTON_IDS, gridButtonContentNotCentred);
    for (const id of ['grid-button-block', 'grid-button-block-rtl']) for (const dpr of [1, ...DPRS]) expect(f).toContain(`${id}@${dpr}`);
    expect(f.filter((x) => x.startsWith('grid-button-flex'))).toEqual([]);
  });
});
