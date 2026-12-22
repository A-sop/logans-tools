import type { LiveDebtDashboard } from '@/lib/dabos-ops/debt/debt-live';
import type { OutPicture } from '@/lib/dabos-ops/debt/debt-out';
import type { DebtSummary } from '@/lib/dabos-ops/debt/debt-types';

export type DebtSnapshotPayload = {
  fingerprint: string;
  picture: OutPicture;
  summary: DebtSummary;
};

export async function upsertDebtSnapshot(live: LiveDebtDashboard): Promise<void> {
  const { hasDabosDb, getDabosSql } = await import('@/lib/dabos/db');
  if (!hasDabosDb()) return;
  const sql = getDabosSql();
  const payload: DebtSnapshotPayload = {
    fingerprint: live.fingerprint,
    picture: live.picture,
    summary: live.summary,
  };
  const latest = (await sql`
    SELECT fingerprint
    FROM debt_dashboard_snapshots
    ORDER BY built_at DESC
    LIMIT 1
  `) as { fingerprint: string }[];
  if (latest[0]?.fingerprint === live.fingerprint) {
    await sql`
      UPDATE debt_dashboard_snapshots
      SET payload = ${JSON.stringify(payload)}::jsonb, synced_at = NOW()
      WHERE id = (
        SELECT id FROM debt_dashboard_snapshots ORDER BY built_at DESC LIMIT 1
      )
    `;
    return;
  }
  await sql`
    INSERT INTO debt_dashboard_snapshots (built_at, fingerprint, payload, synced_at)
    VALUES (NOW(), ${live.fingerprint}, ${JSON.stringify(payload)}::jsonb, NOW())
  `;
  await sql`
    DELETE FROM debt_dashboard_snapshots
    WHERE id NOT IN (
      SELECT id FROM debt_dashboard_snapshots ORDER BY built_at DESC LIMIT 20
    )
  `;
}

export async function loadDebtSnapshotFromNeon(): Promise<DebtSnapshotPayload | null> {
  const { hasDabosDb, getDabosSql } = await import('@/lib/dabos/db');
  if (!hasDabosDb()) return null;
  try {
    const sql = getDabosSql();
    const rows = (await sql`
      SELECT payload
      FROM debt_dashboard_snapshots
      ORDER BY built_at DESC
      LIMIT 1
    `) as { payload: DebtSnapshotPayload }[];
    return rows[0]?.payload ?? null;
  } catch {
    return null;
  }
}
