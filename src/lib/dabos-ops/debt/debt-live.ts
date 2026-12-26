import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { getDebtPaths } from '@/lib/dabos-ops/debt/debt-config';
import { loadDebtCsvs } from '@/lib/dabos-ops/debt/debt-csv';
import { loadDebtOverlay } from '@/lib/dabos-ops/debt/debt-overlay';
import { computeOutPicture, type OutPicture } from '@/lib/dabos-ops/debt/debt-out';
import { computeSummary } from '@/lib/dabos-ops/debt/debt-calc';
import { DEFAULT_SETTINGS } from '@/lib/dabos-ops/debt/debt-config';
import type { DebtSettings, DebtStrategy, DebtSummary } from '@/lib/dabos-ops/debt/debt-types';

export type LiveDebtDashboard = {
  picture: OutPicture;
  summary: DebtSummary;
  seedDir: string;
  fingerprint: string;
};

export function csvSeedAvailable(seedDir = getDebtPaths().seedDir): boolean {
  return existsSync(seedDir);
}

function loadCsvSettings(seedDir: string): DebtSettings {
  const filePath = path.join(seedDir, 'config.json');
  if (!existsSync(filePath)) return DEFAULT_SETTINGS;
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf8')) as {
      monthly_income_eur?: number;
      monthly_debt_budget_eur?: number;
      strategy?: string;
      currency?: string;
    };
    const strategy = (raw.strategy ?? DEFAULT_SETTINGS.strategy).split(/\s+/)[0] as DebtStrategy;
    return {
      monthlyIncome: Number(raw.monthly_income_eur ?? DEFAULT_SETTINGS.monthlyIncome),
      monthlyBudget: Number(raw.monthly_debt_budget_eur ?? DEFAULT_SETTINGS.monthlyBudget),
      strategy: ['snowball', 'avalanche', 'custom'].includes(strategy)
        ? strategy
        : DEFAULT_SETTINGS.strategy,
      currency: raw.currency ?? DEFAULT_SETTINGS.currency,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function loadLiveDebtDashboard(): LiveDebtDashboard | null {
  const { seedDir } = getDebtPaths();
  if (!csvSeedAvailable(seedDir)) return null;
  const csv = loadDebtCsvs(seedDir);
  if (csv.debts.length === 0 && csv.bills.length === 0) return null;
  const { overlay, mtime } = loadDebtOverlay(seedDir);
  const sourceMtimes = { ...csv.mtimes, overlay: mtime };
  const picture = computeOutPicture(csv.debts, csv.bills, overlay, sourceMtimes);
  const summary = computeSummary(csv.debts, loadCsvSettings(seedDir), csv.bills, csv.planned);
  const fingerprint = Object.values(sourceMtimes).filter(Boolean).join('|');
  return { picture, summary, seedDir, fingerprint };
}
