import type { OutLine } from '@/lib/dabos-ops/debt/debt-out';

export type DebtClass = 'consumer' | 'education' | 'housing' | 'other';

export type DebtHeadline = {
  debtors: number;
  total: number;
  consumer: number;
  education: number;
  housing: number;
};

export type ScopedDebtor = {
  key: string;
  name: string;
  amount: number;
  apr: number | null;
  minPayment: number;
  dueDate: string | null;
};

function norm(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const EDUCATION = ['kfw', 'help', 'ato help'];
const HOUSING = ['thomas geyer', 'holthausen', 'valo', 'deinert', 'stellplatz'];
const CONSUMER = [
  'eos',
  'barclaycard',
  'n26',
  'dr smile',
  'drsmile',
  'accredis',
  'reza',
  'tim wolff',
  'stellantis',
  'grover',
  'targobank',
  'dkb',
];

function matchesAny(name: string, needles: string[]): boolean {
  const n = norm(name);
  return needles.some((needle) => n.includes(needle));
}

export function classForDebtName(name: string, overlayClass?: DebtClass | null): DebtClass {
  if (overlayClass === 'consumer' || overlayClass === 'education' || overlayClass === 'housing') {
    return overlayClass;
  }
  if (matchesAny(name, EDUCATION)) return 'education';
  if (matchesAny(name, HOUSING)) return 'housing';
  if (matchesAny(name, CONSUMER)) return 'consumer';
  return 'other';
}

export function debtorKey(name: string): string {
  const n = norm(name);
  if (n.includes('kfw')) return 'kfw';
  if (n.includes('help') || n.includes('ato')) return 'help';
  if (n.includes('thomas geyer')) return 'thomas-geyer';
  if (n.includes('holthausen')) return 'holthausen';
  if (n.includes('n26')) return 'n26';
  if (n.includes('eos') || n.includes('barclaycard')) return 'eos';
  if (n.includes('dr smile') || n.includes('drsmile') || n.includes('accredis')) return 'drsmile';
  if (n.includes('stellantis')) return 'stellantis';
  return n;
}

function isKfwSlice(name: string): boolean {
  const n = norm(name);
  return n.includes('kfw') && n !== 'kfw';
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function countedDebtLines(lines: OutLine[]): OutLine[] {
  const debtLines = lines.filter((line) => classForDebtName(line.name, line.debtClass) !== 'other');
  const hasKfwPrincipal = debtLines.some((line) => norm(line.name) === 'kfw');
  return hasKfwPrincipal ? debtLines.filter((line) => !isKfwSlice(line.name)) : debtLines;
}

const DISPLAY_NAME: Record<string, string> = {
  kfw: 'KfW',
  help: 'HELP',
  'thomas-geyer': 'Thomas Geyer',
  holthausen: 'Holthausen',
  n26: 'N26',
  eos: 'EOS',
  drsmile: 'DrSmile',
  stellantis: 'Stellantis',
};

function olderDue(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}

export function scopedDebtors(lines: OutLine[]): ScopedDebtor[] {
  const groups = new Map<string, ScopedDebtor>();
  for (const line of countedDebtLines(lines)) {
    const key = debtorKey(line.name);
    const existing = groups.get(key);
    const apr = typeof line.apr === 'number' ? line.apr : null;
    const minPayment = typeof line.minPayment === 'number' ? line.minPayment : 0;
    if (!existing) {
      groups.set(key, {
        key,
        name: DISPLAY_NAME[key] ?? line.name,
        amount: line.amount,
        apr,
        minPayment,
        dueDate: line.dueDate ?? null,
      });
      continue;
    }
    existing.amount = round2(existing.amount + line.amount);
    existing.minPayment = Math.max(existing.minPayment, minPayment);
    existing.dueDate = olderDue(existing.dueDate, line.dueDate ?? null);
    if (existing.apr == null && apr != null) existing.apr = apr;
  }
  return [...groups.values()];
}

export function debtHeadline(lines: OutLine[]): DebtHeadline {
  const counted = countedDebtLines(lines);
  const sum = (cls: DebtClass) =>
    round2(
      counted
        .filter((line) => classForDebtName(line.name, line.debtClass) === cls)
        .reduce((acc, line) => acc + line.amount, 0)
    );
  const consumer = sum('consumer');
  const education = sum('education');
  const housing = sum('housing');
  const debtors = new Set(counted.map((line) => debtorKey(line.name))).size;
  return {
    debtors,
    total: round2(consumer + education + housing),
    consumer,
    education,
    housing,
  };
}
