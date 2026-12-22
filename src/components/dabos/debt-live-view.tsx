'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { computeScopedDebtFree } from '@/lib/dabos-ops/debt/debt-calc';
import { classForDebtName, debtHeadline, scopedDebtors } from '@/lib/dabos-ops/debt/debt-class';
import type { OutLine, OutPicture } from '@/lib/dabos-ops/debt/debt-out';
import {
  PAYOFF_MODES,
  formatApr,
  rankOutLines,
  type PayoffMode,
} from '@/lib/dabos-ops/debt/debt-priority';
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

function monthYear(iso: string | null | undefined): string {
  if (!iso) return '—';
  const match = /^(\d{4})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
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

function Card({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[color:var(--dabos-muted-on-surface)]">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function bucketLabel(bucket: OutLine['bucket']): string {
  if (bucket === 'hold') return 'Hold';
  if (bucket === 'stock') return 'Stock';
  return 'Pay now';
}

function PayoffOrderTable({ lines, mode }: { lines: OutLine[]; mode: PayoffMode }) {
  const ranked = useMemo(() => rankOutLines(lines, mode), [lines, mode]);

  return (
    <div className="max-h-96 overflow-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[color:var(--dabos-muted-on-surface)]">
            <th className="py-1 pr-2">#</th>
            <th className="py-1 pr-2">Creditor</th>
            <th className="py-1 pr-2">Due</th>
            <th className="py-1 pr-2 text-right">Rate</th>
            <th className="py-1 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {ranked.map((row, index) => (
            <tr key={row.id} className="border-t border-border/70">
              <td className="py-1 pr-2 tabular-nums">{index + 1}</td>
              <td className="py-1 pr-2">
                <div className="font-medium text-foreground">{row.name}</div>
                {row.bucket !== 'pay_now' ? (
                  <div className="text-xs text-[color:var(--dabos-muted-on-surface)]">
                    {bucketLabel(row.bucket)}
                    {row.bucket === 'hold' ? ' — do not pay until the gate clears' : ''}
                  </div>
                ) : null}
              </td>
              <td className="py-1 pr-2 whitespace-nowrap text-xs">
                {row.dueDate ?? 'not locked'}
              </td>
              <td className="py-1 pr-2 text-right tabular-nums">{formatApr(row.apr)}</td>
              <td className="py-1 text-right tabular-nums">{euro(row.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DebtLiveView({ initial }: { initial: DebtLivePayload }) {
  const [data, setData] = useState(initial);
  const [mode, setMode] = useState<PayoffMode>('dateline');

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
  const headline = p.headline ?? debtHeadline(p.lines);
  const inDebtScope = (line: OutLine) => classForDebtName(line.name, line.debtClass) !== 'other';
  const payNow = p.lines.filter((l) => l.bucket === 'pay_now' && inDebtScope(l));
  const holds = p.lines.filter((l) => l.bucket === 'hold' && inDebtScope(l));
  const stock = p.lines.filter((l) => l.bucket === 'stock' && inDebtScope(l));
  const debtLines = p.lines.filter(inDebtScope);
  const debtFree = useMemo(
    () =>
      computeScopedDebtFree(
        scopedDebtors(p.lines),
        summary.settings.monthlyBudget,
        summary.asOf || p.asOf,
        mode,
      ),
    [p.lines, p.asOf, summary.settings.monthlyBudget, summary.asOf, mode],
  );
  const modeLabel = PAYOFF_MODES.find((row) => row.id === mode)?.label ?? mode;
  const debtFreeHint = !debtFree.feasible
    ? `Tracker budget ${euro(summary.settings.monthlyBudget)} is below minimums ${euro(debtFree.totalMin)}`
    : [
        `At ${euro(summary.settings.monthlyBudget)}/month · ${modeLabel}`,
        'Holds stay gated until they clear',
        debtFree.unknownRateNames.length > 0
          ? `${debtFree.unknownRateNames.join(', ')} rate not on file — no invented interest`
          : null,
      ]
        .filter(Boolean)
        .join('. ');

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
          {headline.debtors} debtors open · {euro(headline.total)}
        </h1>
        <p className="text-sm text-[color:var(--dabos-on-canvas)]/80">
          Consumer {euro(headline.consumer)} · Education {euro(headline.education)} · Housing{' '}
          {euro(headline.housing)}. Live from the CSV tracker. Reloads every 15 seconds. Source:{' '}
          {source === 'csv' ? 'local debts.csv + bills.csv + overlay' : 'last Neon snapshot'}.
          Nothing here pays a bill.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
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
        <Kpi
          label="Stock (not this week)"
          value={euro(p.stock)}
          hint="Education loans parked off this week: KfW + HELP"
        />
        <Kpi
          label="Named stack"
          value={euro(p.namedStack)}
          hint={
            p.stadt
              ? `Range ${euro(p.namedStackLow)} – ${euro(p.namedStackHigh)}`
              : 'Pay now + holds + stock'
          }
        />
        <Kpi
          label="Debt-free by"
          value={debtFree.feasible && debtFree.freeDate ? monthYear(debtFree.freeDate) : '—'}
          hint={debtFreeHint}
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
        <Card
          title="Payoff order"
          action={
            <select
              aria-label="Payoff order"
              className="h-8 rounded-md border border-input bg-transparent px-2 text-xs text-foreground"
              value={mode}
              onChange={(event) => setMode(event.target.value as PayoffMode)}
            >
              {PAYOFF_MODES.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.label}
                </option>
              ))}
            </select>
          }
        >
          <PayoffOrderTable lines={debtLines} mode={mode} />
        </Card>
      </div>
    </main>
  );
}
