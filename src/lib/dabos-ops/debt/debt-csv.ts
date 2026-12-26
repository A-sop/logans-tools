import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import type { BillRecord, DebtRecord, PlannedPurchaseRecord } from '@/lib/dabos-ops/debt/debt-types';

export type CsvTable = Record<string, string>[];

export function parseCsv(text: string): CsvTable {
  const src = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ',') {
      row.push(cell);
      cell = '';
      continue;
    }
    if (ch === '\n') {
      row.push(cell);
      cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      continue;
    }
    if (ch === '\r') continue;
    cell += ch;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  if (rows.length === 0) return [];
  const headers = rows[0]!.map((h) => h.trim());
  return rows.slice(1).map((cols) => {
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rec[h] = (cols[idx] ?? '').trim();
    });
    return rec;
  });
}

export function csvNumber(value: string | undefined): number {
  if (!value) return 0;
  const n = Number(String(value).replace(',', '.').trim());
  return Number.isFinite(n) ? n : 0;
}

function readTable(filePath: string): { rows: CsvTable; mtime: string | null } {
  if (!existsSync(filePath)) return { rows: [], mtime: null };
  const mtime = statSync(filePath).mtime.toISOString();
  return { rows: parseCsv(readFileSync(filePath, 'utf8')), mtime };
}

export function loadDebtCsvs(seedDir: string): {
  debts: DebtRecord[];
  bills: BillRecord[];
  planned: PlannedPurchaseRecord[];
  mtimes: { debts: string | null; bills: string | null; planned: string | null };
} {
  const debtsFile = readTable(path.join(seedDir, 'debts.csv'));
  const billsFile = readTable(path.join(seedDir, 'bills.csv'));
  const plannedFile = readTable(path.join(seedDir, 'planned_purchases.csv'));

  const debts: DebtRecord[] = debtsFile.rows
    .filter((r) => r.creditor && r.creditor !== 'Custom Order')
    .map((r, i) => ({
      id: i + 1,
      creditor: r.creditor ?? '',
      category: null,
      startDebt: csvNumber(r.start_debt_eur),
      currentBalance: csvNumber(r.current_balance_eur),
      apr: csvNumber(r.apr),
      minPayment: csvNumber(r.min_payment_eur),
      payoffOrder: r.payoff_order ? csvNumber(r.payoff_order) : null,
      inCollections: /inkasso|mahnbescheid|vollstreckungsbescheid|collections/i.test(`${r.creditor} ${r.note ?? ''}`),
      note: r.note || null,
      updatedAt: debtsFile.mtime ?? '',
    }));

  const bills: BillRecord[] = billsFile.rows
    .filter((r) => r.payee)
    .map((r, i) => ({
      id: i + 1,
      dueDate: r.due_date || null,
      payee: r.payee ?? '',
      amount: csvNumber(r.amount_eur),
      note: r.note || null,
      reference: r.reference || null,
      priority: r.priority ? csvNumber(r.priority) : null,
      status: (r.status || 'open').toLowerCase(),
      updatedAt: billsFile.mtime ?? '',
    }));

  const planned: PlannedPurchaseRecord[] = plannedFile.rows
    .filter((r) => r.item)
    .map((r, i) => ({
      id: i + 1,
      item: r.item ?? '',
      payee: r.payee || null,
      estCost: csvNumber(r.est_cost_eur),
      note: r.note || null,
      status: r.status || 'wishlist',
    }));

  return {
    debts,
    bills,
    planned,
    mtimes: {
      debts: debtsFile.mtime,
      bills: billsFile.mtime,
      planned: plannedFile.mtime,
    },
  };
}
