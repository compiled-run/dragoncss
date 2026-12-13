// node --conditions=dragon-internal packages/parity/src/cli/state-table-page.ts --page home|thread --out <input.json>: a synthetic
// Markless style input (markless.native-style-input/0) the size and shape of an agent-chat page, for measuring the state table
// limit. home (and new thread): 53 elements, 21 texts, 5 two-valued inputs; thread: 84, 31 and 6. The inputs: `disabled` on the send
// button (cursor, background, colour; at 48rem background and a hover scale), `aria-current` on a sidebar link (at 48rem background
// and a ring shadow), on thread `aria-expanded` on the fold button (a group selector darkens its chevron; agent-chat's rotation would also need hit testing through a transform, SELD-R2b, which is not what this measures), and three binary branch
// sites whose arms are structure, not restyles. The @media conditions are the page's three: (hover: hover) in three blocks,
// (width >= 40rem) and (width >= 48rem) in one each, so six bands. The rest of each count is plain filler boxes and lines.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MARKLESS_STYLE_INPUT_VERSION } from '../markless-style-input.ts';
import type { MarklessStyleInput } from '../markless-style-input.ts';

const SIZES = { home: { elements: 53, texts: 21, fold: false }, thread: { elements: 84, texts: 31, fold: true } } as const;

const args = process.argv.slice(2).filter((a) => a !== '--');
const option = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i < 0 ? undefined : args[i + 1];
};
const pageName = option('--page');
const out = option('--out');
if ((pageName !== 'home' && pageName !== 'thread') || out === undefined) {
  console.error('usage: state-table-page.ts --page home|thread --out <input.json>');
  process.exit(2);
}
const size = SIZES[pageName];

type Node = MarklessStyleInput['nodes'][number];
type Element = Extract<Node, { readonly kind: 'element' }>;
const nodes: Node[] = [];
const element = (id: string, tag: string, parent: string | null, cls: string, extra: Partial<Element> = {}): void => {
  nodes.push({ kind: 'element', id, element: tag, parent, attributes: { class: cls }, ...extra });
};
const text = (parent: string, value: string, arm?: Element['arm']): void => {
  nodes.push({ kind: 'text', id: `${parent}:text0`, parent, text: value, ...(arm === undefined ? {} : { arm }) });
};
const cells = ['state:disabled', 'state:current', ...(size.fold ? ['state:expanded'] : [])];
/** Every combination of the states, as the input format takes a by-state value: one entry per combination. */
const combos: Record<string, boolean>[] = cells.reduce<Record<string, boolean>[]>((acc, cell) => acc.flatMap((c) => [{ ...c, [cell]: false }, { ...c, [cell]: true }]), [{}]);
/** An attribute that one two-valued state sets (`on`) or leaves off, whatever the other states are. */
const attribute = (cell: string, name: string, on: string): Element['attributesByState'] => ({ [name]: combos.map((when) => ({ when, value: when[cell] === true ? on : null })) });

element('root', 'main', null, 'page');
element('nav', 'nav', 'root', 'side');
element('link', 'a', 'nav', 'row-link', { attributesByState: attribute('state:current', 'aria-current', 'page') });
text('link', 'Earlier conversation');
if (size.fold) {
  element('fold', 'button', 'root', 'group fold', { attributesByState: attribute('state:expanded', 'aria-expanded', 'true') });
  element('chev', 'span', 'fold', 'chev');
  text('fold', 'Show work');
}
const branches = ['branch-site:0', 'branch-site:1', 'branch-site:2'];
for (const [b, branch] of branches.entries()) {
  for (const index of [0, 1]) {
    const id = `arm${b}x${index}`;
    const arm = { branch, index };
    element(id, 'p', 'root', index === 0 ? 'arm' : 'arm alt', { arm });
    text(id, index === 0 ? `Branch ${b + 1} shown` : `Branch ${b + 1} other arm`, arm);
  }
}
element('composer', 'div', 'root', 'composer');
element('send', 'button', 'composer', 'send', { attributesByState: attribute('state:disabled', 'disabled', '') });
text('send', 'Send');

// Filler up to the page's counts: lines with a text first, then empty boxes.
const elements = () => nodes.filter((n) => n.kind === 'element').length;
const texts = () => nodes.filter((n) => n.kind === 'text').length;
element('timeline', 'section', 'root', 'timeline');
for (let k = 0; elements() < size.elements; k++) {
  if (texts() < size.texts) {
    element(`line${k}`, 'p', 'timeline', 'line');
    text(`line${k}`, `Message ${k + 1}, long enough to wrap onto a second line on a phone screen.`);
  } else element(`box${k}`, 'div', 'timeline', 'box');
}
if (elements() !== size.elements || texts() !== size.texts) throw new Error(`${pageName}: built ${elements()} elements and ${texts()} texts, not ${size.elements} and ${size.texts}`);

const css = [
  'main.page { display: block; font-family: system-ui; font-size: 14px; line-height: 20px; color: #111; padding: 8px; }',
  '.side { display: none; }',
  '.row-link { display: block; padding: 6px 8px; color: #111; text-decoration-line: none; }',
  '.fold { display: block; padding: 4px 8px; border: 0; background-color: #fafafa; color: #111; font: inherit; }',
  '.chev { display: block; width: 8px; height: 8px; margin-bottom: 4px; background-color: #555; }',
  '.group[aria-expanded="true"] .chev { background-color: #111; }',
  '.arm { margin: 0 0 6px; }',
  '.arm.alt { margin: 0 0 10px; color: #555; }',
  '.timeline { display: block; }',
  '.line { margin: 0 0 6px; }',
  '.box { display: block; height: 8px; margin: 0 0 4px; background-color: #f4f4f5; }',
  '.composer { display: block; padding: 8px; background-color: #f4f4f5; }',
  '.send { display: block; padding: 6px 12px; border: 0; background-color: #2563eb; color: #fff; font: inherit; cursor: pointer; }',
  '.send:disabled { cursor: not-allowed; background-color: #93c5fd; color: #eff6ff; }',
  '@media (hover: hover) { .send:hover { background-color: #1d4ed8; } }',
  '@media (hover: hover) { .row-link:hover { background-color: #f4f4f5; } }',
  '@media (hover: hover) { .fold:hover { background-color: #f4f4f5; } }',
  '@media (width >= 40rem) { main.page { padding: 16px; } .composer { padding: 12px; } }',
  '@media (width >= 48rem) { .side { display: block; width: 240px; } .send:disabled { background-color: #bfdbfe; } .send:disabled:hover { scale: 1.05; } .row-link[aria-current="page"] { background-color: #e4e4e7; box-shadow: 0 0 0 1px #a1a1aa; } }',
].join('\n');

const input: MarklessStyleInput = {
  version: MARKLESS_STYLE_INPUT_VERSION,
  component: pageName === 'home' ? 'StateTableHome' : 'StateTableThread',
  nodes,
  css,
  states: cells.map((cell) => ({ cell, domain: [false, true], initial: false })),
  branches: branches.map((id) => ({ id, domain: ['0', '1'], initial: '0' })),
};
const path = resolve(process.env['INIT_CWD'] ?? process.cwd(), out);
writeFileSync(path, `${JSON.stringify(input, null, '\t')}\n`);
const inputs = cells.length + branches.length;
console.log(`${path}: ${elements()} elements, ${texts()} texts, ${inputs} two-valued inputs (${2 ** inputs} assignments), 6 bands, ${2 ** inputs * 6} (assignment, band) pairs`);
