// Factored states (markless-state-groups-model.ts): what hovers through another group, and the states a shown select option gets.
import { afterEach, describe, expect, it } from 'vitest';
import type { ExportTarget } from '../src/native-style-export.ts';
import { exportOf, variant, byAB, expectCombines } from './markless-state-groups-model.ts';

afterEach(() => {
  delete process.env['DRAGON_STATE_GROUPS'];
});

describe('factored states', { timeout: 600_000 }, () => {
  it("hovers a group's element through a child only another group shows", () => {
    // h6's :hover colour follows state b; its child h7 exists only while branch-site:1 shows it, so b's table has no h7.
    const text = variant((v) => {
      v.branches.push({ id: 'branch-site:1', domain: ['0', '1'], initial: '1' });
      v.nodes.push(
        { kind: 'element', id: 'h6', element: 'div', parent: 'h0', attributes: {}, classByState: byAB((_a, b) => (b ? 'q y mk-g' : 'q mk-g')) },
        { kind: 'element', id: 'h7', element: 'div', parent: 'h6', attributes: { class: 'kid mk-g' }, arm: { branch: 'branch-site:1', index: 0 } },
        { kind: 'text', id: 'h7:text0', parent: 'h7', text: 'Inside', arm: { branch: 'branch-site:1', index: 0 } },
      );
      v.css += '\n.q.mk-g { padding: 4px; }\n.q.y.mk-g:hover { background-color: #ff0000; }\n.kid.mk-g { padding: 2px; }\n';
    });
    expect(expectCombines(text, true)).toBeGreaterThan(200);
  });

  it("lists, in a group's opacity group, the unstable paint another group shows before it", () => {
    // h1's :active opacity is a group over what paints before it; h8 before it, a rounded overflow clip whose capture may differ
    // from the screen, exists only while branch-site:1 shows it, so h1's write names h8 in every state and a host checks it where it is shown.
    const text = variant((v) => {
      v.branches.push({ id: 'branch-site:1', domain: ['0', '1'], initial: '1' });
      v.nodes.splice(1, 0,
        { kind: 'element', id: 'h8', element: 'div', parent: 'h0', attributes: { class: 'clip mk-g' }, arm: { branch: 'branch-site:1', index: 0 } },
        { kind: 'text', id: 'h8:text0', parent: 'h8', text: 'Clipped', arm: { branch: 'branch-site:1', index: 0 } },
      );
      v.css += '\n.clip.mk-g { height: 20px; overflow: hidden; border-radius: 6px; }\n.t.mk-g:active { opacity: 0.85; }\n';
    });
    expect(expectCombines(text, true)).toBeGreaterThan(200);
    for (const grouped of [false, true]) {
      // Its :active opacity is in interaction states: every h1 record in the target, static or interaction state.
      const records: { readonly writes: readonly Record<string, unknown>[] }[] = [];
      const collect = (v: unknown): void => {
        if (Array.isArray(v)) v.forEach(collect);
        else if (v !== null && typeof v === 'object') {
          const o = v as Record<string, unknown>;
          if (o['id'] === 'h1' && Array.isArray(o['writes'])) records.push(o as unknown as (typeof records)[number]);
          else Object.values(o).forEach(collect);
        }
      };
      collect(exportOf(text, grouped, false).targets.ios);
      const groupsOf = records.flatMap((r) => r.writes.filter((w) => w['kind'] === 'opacity-group'));
      expect(groupsOf.length, `${grouped}`).toBeGreaterThan(0);
      for (const w of groupsOf) expect(w['unstable'], `${grouped}`).toEqual(['h8']);
    }
  });

  it("names, as unstable paint another group shows before it, a search field's editor that this state does not show", () => {
    // h8 is a search field shown only while branch-site:1 shows it; its user-agent editor box h8::editor is earlier paint of h1's opacity group.
    const text = variant((v) => {
      v.branches.push({ id: 'branch-site:1', domain: ['0', '1'], initial: '1' });
      v.nodes.splice(1, 0,
        { kind: 'element', id: 'h8', element: 'input', parent: 'h0', attributes: { class: 'note mk-g', type: 'search', placeholder: 'Search notes' }, arm: { branch: 'branch-site:1', index: 0 } },
      );
      v.css += '\n.note.mk-g { width: 200px; height: 40px; border: 1px solid #222222; border-radius: 6px; appearance: none; font-family: inherit; font-size: 16px; }\n.t.mk-g:active { opacity: 0.85; }\n';
    });
    for (const grouped of [false, true]) {
      const unstable = new Set<string>();
      const collect = (v: unknown): void => {
        if (Array.isArray(v)) v.forEach(collect);
        else if (v !== null && typeof v === 'object') {
          const o = v as Record<string, unknown>;
          if (o['kind'] === 'opacity-group' && Array.isArray(o['unstable'])) for (const id of o['unstable'] as string[]) unstable.add(id);
          Object.values(o).forEach(collect);
        }
      };
      collect(exportOf(text, grouped, false).targets.ios);
      expect([...unstable], `${grouped}`).toContain('h8::editor');
    }
  });

  it("gives a select's shown option the states of every option", () => {
    const text = variant((v) => {
      v.nodes.push(
        { kind: 'element', id: 'h6', element: 'select', parent: 'h0', attributes: { class: 'pick mk-g' } },
        { kind: 'element', id: 'h7', element: 'option', parent: 'h6', attributes: {}, attributesByState: { disabled: byAB((a) => (a ? '' : null)) } },
        { kind: 'text', id: 'h7:text0', parent: 'h7', text: 'One' },
        { kind: 'element', id: 'h8', element: 'option', parent: 'h6', attributes: {}, attributesByState: { disabled: byAB((_a, b) => (b ? '' : null)) } },
        { kind: 'text', id: 'h8:text0', parent: 'h8', text: 'Two' },
        { kind: 'element', id: 'h9', element: 'option', parent: 'h6', attributes: {} },
        { kind: 'text', id: 'h9:text0', parent: 'h9', text: 'Three' },
      );
      v.css += '\n.pick.mk-g { appearance: none; font-family: inherit; font-size: 16px; border: 1px solid #222222; background-color: #ffffff; }\n';
    });
    const g = exportOf(text, true, false).targets.ios as ExportTarget;
    expect(g.groups?.some((x) => x.groupStates.includes('state:a') && x.groupStates.includes('state:b'))).toBe(true);
    expect(expectCombines(text, true)).toBeGreaterThan(0);
  });
});
