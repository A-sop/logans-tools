import type { BoardDivisionId } from '@/lib/dabos/org-board-config';
import type { OpenLoopDept } from '@/lib/dabos/open-loops';
import type { ReadVentureId } from '@/app/dabos/read/read-live-types';

/**
 * Venture read scope (loops + division cards).
 *
 * Loop departments: open-loops segment lanes (`SEGMENT_TO_DEPT` in open-loops.ts) plus
 * treasury/sales hats that carry DVAG practice work (battle-plans, STATUS-QUO Proviso).
 * Extra divisions: `venture_income_targets.division_id` (migration 015) and gfp-live (Div6).
 * Org production lanes: `ruling-org-production-lanes-2026-11-09.md`.
 */
export type ReadVentureScope = {
  loopDepts: OpenLoopDept[];
  /** Income / funnel divisions shown in full (all depts in that division). */
  incomeDivisions: BoardDivisionId[];
};

export const READ_VENTURE_SCOPE: Record<ReadVentureId, ReadVentureScope> = {
  proviso: {
    loopDepts: ['Dept7', 'Dept8', 'Dept17', 'Dept18', 'Dept20'],
    incomeDivisions: ['Div3', 'Div6', 'Div7'],
  },
  gfp: {
    loopDepts: ['Dept6', 'Dept16', 'Dept17'],
    incomeDivisions: ['Div2', 'Div6'],
  },
  ldw: {
    loopDepts: ['Dept4', 'Dept5'],
    incomeDivisions: ['Div2'],
  },
  consulting: {
    loopDepts: ['Dept21'],
    incomeDivisions: [],
  },
};

export function ventureDivisionIds(
  ventureId: ReadVentureId,
  deptToDiv: Map<string, string>
): BoardDivisionId[] {
  const { loopDepts, incomeDivisions } = READ_VENTURE_SCOPE[ventureId];
  const divs = new Set<BoardDivisionId>(incomeDivisions);
  for (const dept of loopDepts) {
    const div = deptToDiv.get(dept);
    if (div && isBoardDivisionId(div)) divs.add(div);
  }
  return [...divs];
}

function isBoardDivisionId(id: string): id is BoardDivisionId {
  return /^Div[1-7]$/.test(id);
}