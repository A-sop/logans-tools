/**
 * Atom vs epic — countable dept production units.
 * SSOT: DABOS docs/reference/dept02-coordination/neon-task-board-ssot.md
 *
 * atom = one owning dept + one next physical deliverable (stats count done)
 * epic = multi-hat / umbrella (not a dept production unit; children are)
 */

export type TaskUnitKind = 'atom' | 'epic';

const DEPT_TOKEN_RE = /\bDept\s*0*(\d{1,2})\b/gi;
const SLASH_PAIR_RE =
  /\bDept\s*0*(\d{1,2})\s*\/\s*(?:Dept\s*)?0*(\d{1,2})\b/gi;

export function normalizeDeptNum(n: number): string | null {
  if (!Number.isFinite(n) || n < 1 || n > 21) return null;
  return `Dept${n}`;
}

/** Unique DeptN tokens in text (order of first appearance). */
export function listDeptMentions(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const src = text || '';
  for (const m of src.matchAll(SLASH_PAIR_RE)) {
    for (const g of [m[1], m[2]]) {
      const d = normalizeDeptNum(Number(g));
      if (d && !seen.has(d)) {
        seen.add(d);
        out.push(d);
      }
    }
  }
  for (const m of src.matchAll(DEPT_TOKEN_RE)) {
    const d = normalizeDeptNum(Number(m[1]));
    if (d && !seen.has(d)) {
      seen.add(d);
      out.push(d);
    }
  }
  return out;
}

/**
 * Ownership-style multi-hat signal: Dept2/11, Dept2/Dept11, or
 * "despatch: Dept2" body that also names another owning Dept in the title line.
 */
export function detectMultiHatOwnership(text: string): string[] | null {
  const src = text || '';
  const slash: string[] = [];
  const seen = new Set<string>();
  for (const m of src.matchAll(SLASH_PAIR_RE)) {
    for (const g of [m[1], m[2]]) {
      const d = normalizeDeptNum(Number(g));
      if (d && !seen.has(d)) {
        seen.add(d);
        slash.push(d);
      }
    }
  }
  if (slash.length >= 2) return slash;

  const firstLine = src.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';
  if (/Dept\s*0*\d{1,2}\s*\/\s*(?:Dept\s*)?0*\d{1,2}/i.test(firstLine)) {
    const ment = listDeptMentions(firstLine);
    if (ment.length >= 2) return ment;
  }
  return null;
}

export function unitKindFromMeta(meta: Record<string, unknown> | null | undefined): TaskUnitKind {
  const raw = meta?.unit_kind;
  if (raw === 'epic') return 'epic';
  return 'atom';
}

export function isEpicMeta(meta: Record<string, unknown> | null | undefined): boolean {
  return unitKindFromMeta(meta) === 'epic';
}

/** Default atom; epic when multi-hat ownership detected or meta says so. */
export function resolveUnitKind(opts: {
  text: string;
  meta?: Record<string, unknown> | null;
}): TaskUnitKind {
  if (opts.meta?.unit_kind === 'epic' || opts.meta?.unit_kind === 'atom') {
    return opts.meta.unit_kind;
  }
  if (detectMultiHatOwnership(opts.text)) return 'epic';
  return 'atom';
}

export function withUnitKindMeta(
  meta: Record<string, unknown>,
  kind: TaskUnitKind,
  extra?: { parent_id?: string; child_depts?: string[] }
): Record<string, unknown> {
  return {
    ...meta,
    unit_kind: kind,
    ...(extra?.parent_id ? { parent_id: extra.parent_id } : {}),
    ...(extra?.child_depts?.length ? { child_depts: extra.child_depts } : {}),
  };
}
