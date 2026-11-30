import { describe, expect, it } from 'vitest';

import {
  detectMultiHatOwnership,
  listDeptMentions,
  resolveUnitKind,
  unitKindFromMeta,
} from './task-unit-kind';

describe('task-unit-kind', () => {
  it('parses slash ownership Dept2/11', () => {
    expect(detectMultiHatOwnership('Dept2/11 — Atom split gate')).toEqual(['Dept2', 'Dept11']);
  });

  it('parses Dept2/Dept11', () => {
    expect(detectMultiHatOwnership('Title Dept2/Dept11 work')).toEqual(['Dept2', 'Dept11']);
  });

  it('does not treat body mention alone as multi-hat ownership', () => {
    expect(detectMultiHatOwnership('despatch: Dept8: pull CSV\nSee Dept9 SSOT later')).toBeNull();
  });

  it('lists mentions', () => {
    expect(listDeptMentions('Dept8 and Dept1')).toEqual(['Dept8', 'Dept1']);
  });

  it('resolveUnitKind defaults atom', () => {
    expect(resolveUnitKind({ text: 'despatch: Dept8: one inch' })).toBe('atom');
  });

  it('resolveUnitKind epic on slash title', () => {
    expect(resolveUnitKind({ text: 'Dept2/11 — gate' })).toBe('epic');
  });

  it('unitKindFromMeta', () => {
    expect(unitKindFromMeta({ unit_kind: 'epic' })).toBe('epic');
    expect(unitKindFromMeta({})).toBe('atom');
  });
});
