import type { BillRecord, DebtRecord } from '@/lib/dabos-ops/debt/debt-types';
import type { DebtOverlay } from '@/lib/dabos-ops/debt/debt-overlay';
import { debtHeadline, type DebtHeadline } from '@/lib/dabos-ops/debt/debt-class';
import { annotateOutLines } from '@/lib/dabos-ops/debt/debt-priority';

export type OutBucket = 'pay_now' | 'hold' | 'stock' | 'skip';

export type OutLine = {
  id: string;
  name: string;
  amount: number;
  bucket: OutBucket;
  source: 'debts.csv' | 'bills.csv' | 'overlay';
  dueDate?: string | null;
  note?: string | null;
  unknown?: boolean;
  debtClass?: 'consumer' | 'education' | 'housing' | 'other';
  /** Working annual rate as decimal. null = not on file. */
  apr?: number | null;
  rateBasis?: string | null;
  inkassoEventuated?: boolean;
  /** Contract / CSV minimum. Overlay and bills without a CSV row stay 0. */
  minPayment?: number;
};

export type StadtConflict = {
  csv: number;
  working: number;
  stock: number;
  q4: number;
  note: string;
};

export type OutPicture = {
  asOf: string;
  sourceMtimes: Record<string, string | null>;
  payNow: number;
  payNowLow: number;
  payNowHigh: number;
  holds: number;
  stock: number;
  namedStack: number;
  namedStackLow: number;
  namedStackHigh: number;
  headline?: DebtHeadline;
  stadt: StadtConflict | null;
  lines: OutLine[];
  skipped: OutLine[];
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function norm(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function namesMatch(a: string, b: string): boolean {
  const na = norm(a);
  const nb = norm(b);
  return na === nb || na.includes(nb) || nb.includes(na);
}

function noteBlob(note: string | null | undefined): string {
  return (note ?? '').toLowerCase();
}

function isStadtName(name: string): boolean {
  const n = norm(name);
  return n.includes('stadt') && (n.includes('koln') || n.includes('koeln') || n.includes('gewerb') || n.includes('gewst'));
}

function isGedkName(name: string): boolean {
  const n = norm(name);
  return n.includes('gedk') || n.includes('generali') && (n.includes('ppv') || n.includes('nlt') || n.includes('kv'));
}

function isFaGbrName(name: string): boolean {
  const n = norm(name);
  return (n.includes('finanzamt') || n.includes('fa gbr') || n.includes('verspatung')) && n.includes('gbr');
}

function isAdvocardName(name: string): boolean {
  const n = norm(name);
  return n.includes('advocard') || n.includes('riverty');
}

function billIsRolledOrSuperseded(bill: BillRecord): boolean {
  const blob = `${bill.payee} ${noteBlob(bill.note)}`;
  return /rolled|do not ap twice|do not double|supersede|cleared/.test(blob);
}

function overlayHasName(list: string[] | undefined, name: string): boolean {
  return (list ?? []).some((item) => namesMatch(item, name));
}

function staleBillMatch(overlay: DebtOverlay, bill: BillRecord): boolean {
  return (overlay.stale_open_bills ?? []).some((row) => {
    if (!namesMatch(row.payee, bill.payee)) return false;
    if (row.due_date && bill.dueDate && row.due_date !== bill.dueDate) return false;
    return true;
  });
}

export function computeOutPicture(
  debts: DebtRecord[],
  bills: BillRecord[],
  overlay: DebtOverlay,
  sourceMtimes: Record<string, string | null> = {},
  asOf: string = new Date().toISOString()
): OutPicture {
  const rawLines: OutLine[] = [];
  const rawSkipped: OutLine[] = [];
  const activeDebts = debts.filter((d) => d.currentBalance > 0);
  const hasAdvocardMb = activeDebts.some((d) => /mahnbescheid|vollstreckungsbescheid/i.test(d.creditor) && isAdvocardName(d.creditor));
  const hasGedkDebt = activeDebts.some((d) => isGedkName(d.creditor));
  const hasFaGbrDebt = activeDebts.some((d) => isFaGbrName(d.creditor) || /versp/i.test(d.creditor));
  const hasStadtDebt = activeDebts.some((d) => isStadtName(d.creditor));
  const stadtCfg = overlay.stadt_koeln;
  const n26Drawn = overlay.n26_drawn_eur;

  for (const debt of activeDebts) {
    let amount = debt.currentBalance;
    let bucket: OutBucket = 'pay_now';
    let note = debt.note;

    if (/^n26/i.test(debt.creditor) && typeof n26Drawn === 'number') {
      amount = n26Drawn;
      note = `Drawn frozen ${n26Drawn}; CSV limit ${debt.currentBalance}. ${debt.note ?? ''}`.trim();
    }

    if (isStadtName(debt.creditor) && stadtCfg?.working_eur) {
      amount = stadtCfg.working_eur;
      note = stadtCfg.note ?? debt.note;
    }

    if (overlayHasName(overlay.holds, debt.creditor) || /^n26/i.test(debt.creditor)) {
      bucket = 'hold';
    } else if (overlayHasName(overlay.stock, debt.creditor)) {
      bucket = 'stock';
    }

    rawLines.push({
      id: `debt-${debt.id}`,
      name: debt.creditor,
      amount: round2(amount),
      bucket,
      source: 'debts.csv',
      note,
    });
  }

  for (const bill of bills) {
    const base: OutLine = {
      id: `bill-${bill.id}`,
      name: bill.payee,
      amount: round2(bill.amount),
      bucket: 'skip',
      source: 'bills.csv',
      dueDate: bill.dueDate,
      note: bill.note,
    };

    if (bill.status === 'paid' || bill.status === 'planned' || bill.amount <= 0) {
      rawSkipped.push({ ...base, note: bill.status === 'paid' ? 'paid' : bill.note });
      continue;
    }
    if (staleBillMatch(overlay, bill) || billIsRolledOrSuperseded(bill)) {
      rawSkipped.push({ ...base, note: bill.note ?? 'stale or rolled' });
      continue;
    }
    if (hasAdvocardMb && isAdvocardName(bill.payee)) {
      rawSkipped.push({ ...base, note: 'Superseded by court instrument on debts.csv' });
      continue;
    }
    if (hasStadtDebt && isStadtName(bill.payee)) {
      rawSkipped.push({ ...base, note: 'Inside Stadt Köln stock — not additive' });
      continue;
    }
    if (hasGedkDebt && isGedkName(bill.payee)) {
      rawSkipped.push({ ...base, note: 'Monthly tariff already inside GEDK arrears' });
      continue;
    }
    if (hasFaGbrDebt && (isFaGbrName(bill.payee) || /finanzamt/i.test(bill.payee) && /gbr/i.test(`${bill.payee} ${bill.note}`))) {
      rawSkipped.push({ ...base, note: 'Same FA GbR 312 already on debts.csv' });
      continue;
    }
    if (activeDebts.some((d) => namesMatch(d.creditor, bill.payee) && Math.abs(d.currentBalance - bill.amount) < 0.02)) {
      rawSkipped.push({ ...base, note: 'Same amount already on debts.csv' });
      continue;
    }

    const bucket: OutBucket = overlayHasName(overlay.holds, bill.payee) ? 'hold' : 'pay_now';
    rawLines.push({ ...base, bucket });
  }

  for (const [i, extra] of (overlay.extras ?? []).entries()) {
    if (!extra.payee || !extra.amount_eur) continue;
    rawLines.push({
      id: `extra-${i}`,
      name: extra.payee,
      amount: round2(extra.amount_eur),
      bucket: extra.bucket,
      source: 'overlay',
      note: extra.note ?? null,
      unknown: extra.unknown,
    });
  }

  const lines = annotateOutLines(rawLines, overlay, debts);
  const skipped = annotateOutLines(rawSkipped, overlay, debts);

  const payNowLines = lines.filter((l) => l.bucket === 'pay_now');
  const holdLines = lines.filter((l) => l.bucket === 'hold');
  const stockLines = lines.filter((l) => l.bucket === 'stock');
  const payNow = round2(payNowLines.reduce((a, l) => a + l.amount, 0));
  const holds = round2(holdLines.reduce((a, l) => a + l.amount, 0));
  const stock = round2(stockLines.reduce((a, l) => a + l.amount, 0));
  const stadtLine = payNowLines.find((l) => isStadtName(l.name));
  const working = stadtCfg?.working_eur ?? stadtLine?.amount ?? 0;
  const lowStadt = stadtCfg?.csv_eur ?? working;
  const highStadt = stadtCfg?.stock_eur ?? working;
  const payNowLow = stadtLine ? round2(payNow - working + lowStadt) : payNow;
  const payNowHigh = stadtLine ? round2(payNow - working + highStadt) : payNow;
  const namedStack = round2(payNow + holds + stock);

  return {
    asOf,
    sourceMtimes,
    payNow,
    payNowLow,
    payNowHigh,
    holds,
    stock,
    namedStack,
    namedStackLow: round2(payNowLow + holds + stock),
    namedStackHigh: round2(payNowHigh + holds + stock),
    headline: debtHeadline(lines),
    stadt: stadtCfg
      ? {
          csv: stadtCfg.csv_eur ?? 0,
          working: stadtCfg.working_eur ?? 0,
          stock: stadtCfg.stock_eur ?? 0,
          q4: stadtCfg.q4_eur ?? 0,
          note: stadtCfg.note ?? '',
        }
      : null,
    lines,
    skipped,
  };
}
