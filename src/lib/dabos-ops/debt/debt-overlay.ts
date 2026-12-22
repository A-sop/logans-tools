import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export type OverlayExtra = {
  payee: string;
  amount_eur: number;
  bucket: 'pay_now' | 'hold' | 'stock';
  unknown?: boolean;
  note?: string;
};

export type OverlayStaleBill = {
  payee: string;
  due_date?: string;
  reason?: string;
};

export type DebtOverlay = {
  updated?: string;
  note?: string;
  n26_drawn_eur?: number;
  stadt_koeln?: {
    csv_eur?: number;
    working_eur?: number;
    stock_eur?: number;
    q4_eur?: number;
    note?: string;
  };
  holds?: string[];
  stock?: string[];
  stale_open_bills?: OverlayStaleBill[];
  extras?: OverlayExtra[];
};

export function loadDebtOverlay(seedDir: string): { overlay: DebtOverlay; mtime: string | null } {
  const filePath = path.join(seedDir, 'dashboard-overlay.json');
  if (!existsSync(filePath)) return { overlay: {}, mtime: null };
  const overlay = JSON.parse(readFileSync(filePath, 'utf8')) as DebtOverlay;
  return { overlay, mtime: statSync(filePath).mtime.toISOString() };
}
