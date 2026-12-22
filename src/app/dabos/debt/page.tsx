import { DebtLiveView } from '@/components/dabos/debt-live-view';
import { resolveDebtDashboard } from '@/lib/dabos-ops/debt/debt-resolve';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata = {
  title: 'Debt & Bills — DABOS',
  description: 'Live Office of LDW out-total from the CSV tracker',
};

export default async function DabosDebtPage() {
  const data = await resolveDebtDashboard();

  if (!data) {
    return (
      <main className="mx-auto max-w-4xl space-y-4 font-[family-name:var(--font-dabos-body)]">
        <h1 className="font-[family-name:var(--font-dabos-display)] text-2xl font-semibold tracking-tight text-[color:var(--dabos-on-canvas)]">
          Debt &amp; Bills
        </h1>
        <p className="rounded-lg border border-border bg-card px-3 py-3 text-sm text-[color:var(--dabos-muted-on-surface)]">
          No live CSV tracker on this host and no Neon snapshot yet. Open this page on the laptop
          where <code>C:\DATA\20_ADMIN\!_FINANCE-TRACKER\debt</code> is mounted.
        </p>
      </main>
    );
  }

  return (
    <DebtLiveView
      initial={{
        picture: data.picture,
        summary: data.summary,
        source: data.source,
      }}
    />
  );
}
