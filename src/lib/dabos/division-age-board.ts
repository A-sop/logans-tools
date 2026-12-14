import {
  DIVISIONS,
  UNASSIGNED,
  normaliseDivision,
  type DivisionId,
  type DivisionKey,
} from '@/lib/dabos/status-digest';

/** Unfinished = not terminal. Matches founder Neon age SQL (not the open-loops basket slice). */
export const UNFINISHED_STATUS_EXCLUDE = ['done', 'cancelled', 'canceled'] as const;

export type DivisionAgeRow = {
  division: DivisionKey;
  unfinished: number;
  todo: number;
  open: number;
  blocked: number;
  doing: number;
  /** Other non-terminal statuses (e.g. review / reassess), included in unfinished. */
  other: number;
  avg_age_days: number | null;
  max_age_days: number | null;
};

export type DivisionAgeTotals = Omit<DivisionAgeRow, 'division'> & { division: 'TOTAL' };

export type DivisionAgeBoard = {
  live: boolean;
  generated_at: string;
  rows: DivisionAgeRow[];
  totals: DivisionAgeTotals;
};

export type DivisionAgeRawBucket = {
  division_id: string | null;
  department_id: string | null;
  status: string;
  n: number;
  age_days_sum: number;
  max_age_days: number;
};

function emptyRow(division: DivisionKey): DivisionAgeRow {
  return {
    division,
    unfinished: 0,
    todo: 0,
    open: 0,
    blocked: 0,
    doing: 0,
    other: 0,
    avg_age_days: null,
    max_age_days: null,
  };
}

function statusBucket(
  status: string
): keyof Pick<DivisionAgeRow, 'todo' | 'open' | 'blocked' | 'doing' | 'other'> {
  const s = status.trim().toLowerCase();
  if (s === 'todo') return 'todo';
  if (s === 'open') return 'open';
  if (s === 'blocked') return 'blocked';
  if (s === 'doing') return 'doing';
  return 'other';
}

function resolveDivision(divisionId: string | null, departmentId: string | null): DivisionKey {
  let division = normaliseDivision(divisionId);
  if (division === UNASSIGNED) division = normaliseDivision(departmentId);
  return division;
}

/** Pure merge: normalise Div ids, roll status counts + weighted avg / max age. */
export function mergeDivisionAgeBuckets(raw: DivisionAgeRawBucket[]): {
  rows: DivisionAgeRow[];
  totals: DivisionAgeTotals;
} {
  const byDiv = new Map<DivisionKey, { row: DivisionAgeRow; ageSum: number }>();
  for (const id of DIVISIONS) byDiv.set(id, { row: emptyRow(id), ageSum: 0 });

  for (const bucket of raw) {
    const division = resolveDivision(bucket.division_id, bucket.department_id);
    let entry = byDiv.get(division);
    if (!entry) {
      entry = { row: emptyRow(division), ageSum: 0 };
      byDiv.set(division, entry);
    }
    const n = Number(bucket.n) || 0;
    if (n <= 0) continue;
    const key = statusBucket(bucket.status);
    entry.row[key] += n;
    entry.row.unfinished += n;
    entry.ageSum += Number(bucket.age_days_sum) || 0;
    const maxAge = Number(bucket.max_age_days);
    if (Number.isFinite(maxAge)) {
      entry.row.max_age_days =
        entry.row.max_age_days == null ? maxAge : Math.max(entry.row.max_age_days, maxAge);
    }
  }

  for (const entry of byDiv.values()) {
    if (entry.row.unfinished > 0) {
      entry.row.avg_age_days = entry.ageSum / entry.row.unfinished;
    }
  }

  const order: DivisionKey[] = [...DIVISIONS, UNASSIGNED];
  const rows = order
    .filter((id) => byDiv.has(id))
    .map((id) => byDiv.get(id)!.row)
    .filter((r) => r.division !== UNASSIGNED || r.unfinished > 0);

  for (const [id, entry] of byDiv) {
    if (!order.includes(id) && entry.row.unfinished > 0) rows.push(entry.row);
  }

  const totals: DivisionAgeTotals = {
    division: 'TOTAL',
    unfinished: 0,
    todo: 0,
    open: 0,
    blocked: 0,
    doing: 0,
    other: 0,
    avg_age_days: null,
    max_age_days: null,
  };
  let ageSum = 0;
  for (const r of rows) {
    totals.unfinished += r.unfinished;
    totals.todo += r.todo;
    totals.open += r.open;
    totals.blocked += r.blocked;
    totals.doing += r.doing;
    totals.other += r.other;
    if (r.avg_age_days != null) ageSum += r.avg_age_days * r.unfinished;
    if (r.max_age_days != null) {
      totals.max_age_days =
        totals.max_age_days == null ? r.max_age_days : Math.max(totals.max_age_days, r.max_age_days);
    }
  }
  totals.avg_age_days = totals.unfinished > 0 ? ageSum / totals.unfinished : null;

  return { rows, totals };
}

export function roundAgeDays(n: number | null, digits = 1): number | null {
  if (n == null || !Number.isFinite(n)) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

export function isBoardDivisionId(id: string): id is DivisionId {
  return (DIVISIONS as readonly string[]).includes(id);
}

export function emptyDivisionAgeBoard(generated_at = new Date().toISOString()): DivisionAgeBoard {
  const { rows, totals } = mergeDivisionAgeBuckets([]);
  return { live: false, generated_at, rows, totals };
}
