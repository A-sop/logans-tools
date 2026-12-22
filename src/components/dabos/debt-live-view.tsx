'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import type { OutLine, OutPicture } from '@/lib/dabos-ops/debt/debt-out';
import type { DebtSummary } from '@/lib/dabos-ops/debt/debt-types';

const POLL_MS = 15000;

export type DebtLivePayload = {
  picture: OutPicture;
  summary: DebtSummary;
  source: 'csv' | 'neon';
};

function euro(n: number): string {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

function when(iso: string | null | undefined): string {
  if (!iso) return 'missing';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

function LineTable({ rows, empty }: { rows: OutLine[]; empty: string }) {
  if (rows.length === 0) {
    return <p className="text-sm text-[color:var(--dabos-muted-on-surface)]">{empty}</p>;
  }
  return (
    <div className="max-h-96 overflow-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[color:var(--dabos-muted-on-surface)]">
            <th className="py-1 pr-2">Line</th>
            <th className="py-1 pr-2">Source</th>
            <th className="py-1 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-border/70">
              <td className="py-1.5 pr-2">
                <div className="font-medium text-foreground">{row.name}</div>
                {row.unknown ? (
                  <div className="text-xs text-amber-700">Amount not confirmed</div>
                ) : null}
                {row.note ? (
                  <div className="text-xs text-[color:var(--dabos-muted-on-surface)] line-clamp-2">
                    {row.note}
                  </div>
                ) : null}
              </td>
              <td className="py-1.5 pr-2 whitespace-nowrap text-xs text-[color:var(--dabos-muted-on-surface)]">
                {row.source}
              </td>
              <td className="py-1.5 text-right tabular-nums">{euro(row.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="text-xs uppercase tracking-wide text-[color:var(--dabos-muted-on-surface)]">
        {label}
      </div>
      <div className="mt-1 text-xl font-semibold tabular-nums text-foreground">{value}</div>
      <div className="mt-1 text-xs text-[color:var(--dabos-muted-on-surface)]">{hint}</div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[color:var(--dabos-muted-on-surface)]">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function DebtLiveView({ initial }: { initial: DebtLivePayload }) {
  const [data, setData] = useState(initial);

  useEffect(() => {
    setData(initial);
  }, [initial]);

  useEffect(() => {
    let cancelled = false;

    const pull = async () => {
      try {
        const res = await fetch('/api/dabos/debt/picture', {
          cache: 'no-store',
          credentials: 'include',
        });
        if (!res.ok) return;
        const json = (await res.json()) as DebtLivePayload;
        if (!cancelled && json.picture && json.summary) {
          setData(json);
        }
      } catch {
        /* Keep the last picture if a poll fails. */
      }
    };

    const id = window.setInterval(() => {
      void pull();
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  const { picture: p, summary, source } = data;
  const payNow = p.lines.filter((l) => l.bucket === 'pay_now');
  const holds = p.lines.filter((l) => l.bucket === 'hold');
  const stock = p.lines.filter((l) => l.bucket === 'stock');

  return (
    <main className="mx-auto max-w-5xl space-y-6 font-[family-name:var(--font-dabos-body)]">
      <header className="space-y-1">
        <p className="text-xs text-[color:var(--dabos-on-canvas)]/70">
          <Link href="/dabos/systems" className="underline-offset-2 hover:underline">
            Systems
          </Link>
          <span aria-hidden> · </span>
          <Link href="/dabos/read" className="underline-offset-2 hover:underline">
            Daily read
          </Link>
        </p>
        <h1 className="font-[family-name:var(--font-dabos-display)] text-2xl font-semibold tracking-tight text-[color:var(--dabos-on-canvas)]">
          Debt &amp; Bills
        </h1>
        <p className="text-sm text-[color:var(--dabos-on-canvas)]/80">
          Live from the CSV tracker. Reloads every 15 seconds. Source:{' '}
          {source === 'csv' ? 'local debts.csv + bills.csv + overlay' : 'last Neon snapshot'}.
          Nothing here pays a bill.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Out now (pay / overdue)"
          value={euro(p.payNow)}
          hint={
            p.stadt
              ? `Stadt range ${euro(p.payNowLow)} – ${euro(p.payNowHigh)}`
              : 'Court, arrears, open operating lines'
          }
        />
        <Kpi label="Held / disputed" value={euro(p.holds)} hint="Do not pay until the gate clears" />
        <Kpi label="Stock (not this week)" value={euro(p.stock)} hint="KfW principal, HELP" />
        <Kpi
          label="Named stack"
          value={euro(p.namedStack)}
          hint={
            p.stadt
              ? `Range ${euro(p.namedStackLow)} – ${euro(p.namedStackHigh)}`
              : 'Pay now + holds + stock'
          }
        />
      </section>

      {p.stadt ? (
        <p className="rounded-lg border border-amber-300/70 bg-card px-3 py-3 text-sm text-foreground">
          Stadt Köln is still a range: CSV {euro(p.stadt.csv)} · working {euro(p.stadt.working)} ·
          stock {euro(p.stadt.stock)}. Q4 {euro(p.stadt.q4)} sits inside the stock, not on top.{' '}
          {p.stadt.note}
        </p>
      ) : null}

      <p className="text-xs text-[color:var(--dabos-on-canvas)]/70">
        Files: debts {when(p.sourceMtimes.debts)} · bills {when(p.sourceMtimes.bills)} · overlay{' '}
        {when(p.sourceMtimes.overlay)} · picture {when(p.asOf)}
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={`Out now (${payNow.length})`}>
          <LineTable rows={payNow} empty="Nothing in the pay-now bucket." />
        </Card>
        <Card title={`Held / disputed (${holds.length})`}>
          <LineTable rows={holds} empty="No holds." />
        </Card>
        <Card title={`Stock (${stock.length})`}>
          <LineTable rows={stock} empty="No stock lines." />
        </Card>
        <Card title={`Payoff order (${summary.settings.strategy})`}>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[color:var(--dabos-muted-on-surface)]">
                  <th className="py-1 pr-2">#</th>
                  <th className="py-1 pr-2">Creditor</th>
                  <th className="py-1 text-right">CSV balance</th>
                </tr>
              </thead>
              <tbody>
                {summary.order.map((step) => (
                  <tr key={step.creditor} className="border-t border-border/70">
                    <td className="py-1 pr-2">{step.order}</td>
                    <td className="py-1 pr-2">{step.creditor}</td>
                    <td className="py-1 text-right tabular-nums">{euro(step.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </main>
  );
}
