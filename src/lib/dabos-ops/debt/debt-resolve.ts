import { loadLiveDebtDashboard, type LiveDebtDashboard } from '@/lib/dabos-ops/debt/debt-live';
import { loadDebtSnapshotFromNeon, upsertDebtSnapshot } from '@/lib/dabos-ops/debt/debt-neon';
import type { OutPicture } from '@/lib/dabos-ops/debt/debt-out';
import type { DebtSummary } from '@/lib/dabos-ops/debt/debt-types';

export type ResolvedDebtDashboard = {
  picture: OutPicture;
  summary: DebtSummary;
  source: 'csv' | 'neon';
  seedDir: string | null;
};

export async function resolveDebtDashboard(): Promise<ResolvedDebtDashboard | null> {
  const live: LiveDebtDashboard | null = loadLiveDebtDashboard();
  if (live) {
    try {
      await upsertDebtSnapshot(live);
    } catch {
      /* Production snapshot is best-effort; local CSV view still renders. */
    }
    return {
      picture: live.picture,
      summary: live.summary,
      source: 'csv',
      seedDir: live.seedDir,
    };
  }
  const snap = await loadDebtSnapshotFromNeon();
  if (!snap) return null;
  return {
    picture: snap.picture,
    summary: snap.summary,
    source: 'neon',
    seedDir: null,
  };
}
