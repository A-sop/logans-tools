import { classForDebtName } from '@/lib/dabos-ops/debt/debt-class';
import type { DebtRecord } from '@/lib/dabos-ops/debt/debt-types';
import type { DebtOverlay, OverlayPriority } from '@/lib/dabos-ops/debt/debt-overlay';

export type RankableLine = {
  id: string;
  name: string;
  amount: number;
  dueDate?: string | null;
  apr?: number | null;
  rateBasis?: string | null;
  inkassoEventuated?: boolean;
  debtClass?: 'consumer' | 'education' | 'housing' | 'other';
  minPayment?: number;
};

export type PayoffMode = 'dateline' | 'snowball' | 'avalanche';

export const PAYOFF_MODES: { id: PayoffMode; label: string; hint: string }[] = [
  {
    id: 'dateline',
    label: 'Dateline · oldest due',
    hint: 'Oldest due / origin date first. Undated lines last.',
  },
  {
    id: 'snowball',
    label: 'Snowball · lowest balance',
    hint: 'Smallest open balance first.',
  },
  {
    id: 'avalanche',
    label: 'Avalanche · highest interest',
    hint: 'Highest working interest first. Rate not on file last.',
  },
];

function norm(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function findPriority(rows: OverlayPriority[] | undefined, name: string): OverlayPriority | undefined {
  const list = rows ?? [];
  const n = norm(name);
  return list.find((row) => norm(row.name) === n);
}

function debtApr(debts: DebtRecord[], name: string): number | null {
  const n = norm(name);
  const hit = debts.find((d) => norm(d.creditor) === n);
  if (!hit) return null;
  return hit.apr > 0 ? hit.apr : 0;
}

function debtMin(debts: DebtRecord[], name: string): number {
  const n = norm(name);
  const hit = debts.find((d) => norm(d.creditor) === n);
  return hit ? hit.minPayment : 0;
}

export function annotateOutLines<T extends RankableLine>(
  lines: T[],
  overlay: DebtOverlay,
  debts: DebtRecord[] = []
): T[] {
  return lines.map((line) => {
    const row = findPriority(overlay.priority, line.name);
    const fallbackApr = debtApr(debts, line.name);
    return {
      ...line,
      dueDate: row?.due_date ?? line.dueDate ?? null,
      apr: row && 'apr' in row ? row.apr : fallbackApr,
      rateBasis: row?.rate_basis ?? null,
      inkassoEventuated: row?.inkasso_eventuated ?? false,
      debtClass: classForDebtName(line.name, row?.debt_class ?? line.debtClass),
      minPayment: line.minPayment ?? debtMin(debts, line.name),
    };
  });
}

function dueKey(line: RankableLine): string {
  return line.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(line.dueDate) ? line.dueDate : '9999-99-99';
}

function aprKey(line: RankableLine): number {
  return typeof line.apr === 'number' ? line.apr : -1;
}

export function rankOutLines<T extends RankableLine>(lines: T[], mode: PayoffMode): T[] {
  const copy = [...lines];
  if (mode === 'snowball') {
    copy.sort((a, b) => a.amount - b.amount || dueKey(a).localeCompare(dueKey(b)) || a.name.localeCompare(b.name));
  } else if (mode === 'avalanche') {
    copy.sort((a, b) => aprKey(b) - aprKey(a) || a.amount - b.amount || a.name.localeCompare(b.name));
  } else {
    copy.sort((a, b) => dueKey(a).localeCompare(dueKey(b)) || a.amount - b.amount || a.name.localeCompare(b.name));
  }
  return copy;
}

export function formatApr(apr: number | null | undefined): string {
  if (typeof apr !== 'number') return 'not on file';
  return `${(apr * 100).toFixed(2).replace(/\.00$/, '')}%`;
}
