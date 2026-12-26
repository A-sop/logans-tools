import 'server-only';

import { getDabosSql, hasDabosDb } from '@/lib/dabos/db';
import {
  UNFINISHED_STATUS_EXCLUDE,
  emptyDivisionAgeBoard,
  mergeDivisionAgeBuckets,
  roundAgeDays,
  type DivisionAgeBoard,
  type DivisionAgeRawBucket,
} from '@/lib/dabos/division-age-board';

/** Live unfinished × age scoreboard from Neon `public.tasks` (same table as /open). */
export async function getLiveDivisionAgeBoard(): Promise<DivisionAgeBoard> {
  const generated_at = new Date().toISOString();
  if (!hasDabosDb()) return emptyDivisionAgeBoard(generated_at);

  const sql = getDabosSql();
  const exclude = [...UNFINISHED_STATUS_EXCLUDE];
  const raw = (await sql`
    SELECT
      division_id,
      department_id,
      status,
      COUNT(*)::int AS n,
      COALESCE(SUM(EXTRACT(EPOCH FROM (NOW() - created_at)) / 86400.0), 0)::float8 AS age_days_sum,
      COALESCE(MAX(EXTRACT(EPOCH FROM (NOW() - created_at)) / 86400.0), 0)::float8 AS max_age_days
    FROM tasks
    WHERE status <> ALL(${exclude})
    GROUP BY division_id, department_id, status
  `) as DivisionAgeRawBucket[];

  const { rows, totals } = mergeDivisionAgeBuckets(
    raw.map((r) => ({
      division_id: r.division_id,
      department_id: r.department_id,
      status: String(r.status),
      n: Number(r.n),
      age_days_sum: Number(r.age_days_sum),
      max_age_days: Number(r.max_age_days),
    }))
  );

  return {
    live: true,
    generated_at,
    rows: rows.map((r) => ({
      ...r,
      avg_age_days: roundAgeDays(r.avg_age_days),
      max_age_days: roundAgeDays(r.max_age_days),
    })),
    totals: {
      ...totals,
      avg_age_days: roundAgeDays(totals.avg_age_days),
      max_age_days: roundAgeDays(totals.max_age_days),
    },
  };
}
