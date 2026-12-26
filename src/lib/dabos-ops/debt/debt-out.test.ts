import { describe, expect, it } from 'vitest';

import { computeScopedDebtFree } from '@/lib/dabos-ops/debt/debt-calc';
import { parseCsv } from '@/lib/dabos-ops/debt/debt-csv';
import { scopedDebtors } from '@/lib/dabos-ops/debt/debt-class';
import { computeOutPicture } from '@/lib/dabos-ops/debt/debt-out';
import { rankOutLines } from '@/lib/dabos-ops/debt/debt-priority';
import type { BillRecord, DebtRecord } from '@/lib/dabos-ops/debt/debt-types';

function debt(partial: Partial<DebtRecord> & Pick<DebtRecord, 'id' | 'creditor' | 'currentBalance'>): DebtRecord {
  return {
    category: null,
    startDebt: partial.currentBalance,
    apr: 0,
    minPayment: 0,
    payoffOrder: null,
    inCollections: false,
    note: null,
    updatedAt: '',
    ...partial,
  };
}

function bill(partial: Partial<BillRecord> & Pick<BillRecord, 'id' | 'payee' | 'amount'>): BillRecord {
  return {
    dueDate: null,
    note: null,
    reference: null,
    priority: 1,
    status: 'open',
    updatedAt: '',
    ...partial,
  };
}

describe('parseCsv', () => {
  it('keeps quoted commas', () => {
    const rows = parseCsv('payee,note\n"Kashani","a, b"\n');
    expect(rows[0]?.note).toBe('a, b');
  });
});

describe('computeOutPicture', () => {
  it('does not double-count rolled bills or superseded claims', () => {
    const picture = computeOutPicture(
      [
        debt({ id: 1, creditor: 'FA GbR Verspätung 2024', currentBalance: 312 }),
        debt({ id: 2, creditor: 'ADVOCARD Mahnbescheid 26-3900176', currentBalance: 534.24 }),
        debt({ id: 3, creditor: 'GbR - StadtKöln GewSt', currentBalance: 4055.2 }),
        debt({ id: 4, creditor: 'GEDK PPV (PVN)', currentBalance: 948.38 }),
        debt({ id: 5, creditor: 'KfW', currentBalance: 18439.7 }),
      ],
      [
        bill({ id: 1, payee: 'Finanzamt Koeln-Altstadt GbR', amount: 312, note: 'Verspaetungszuschlag 2024' }),
        bill({ id: 2, payee: 'Riverty ADVOCARD', amount: 416.72, dueDate: '2026-10-01' }),
        bill({
          id: 3,
          payee: 'Stadt Koeln Stadtkasse',
          amount: 1683,
          note: 'GewSt VZ Q4 2026 inside Kz stock',
        }),
        bill({ id: 4, payee: 'GEDK PPV', amount: 74.91, note: 'Monthly PVN tariff' }),
        bill({ id: 5, payee: 'KfW Studienkredit arrears', amount: 437.4 }),
      ],
      {
        holds: ['FA GbR Verspätung 2024'],
        stock: ['KfW'],
        stadt_koeln: { csv_eur: 4055.2, working_eur: 6380, stock_eur: 11331.2, q4_eur: 1683 },
        stale_open_bills: [{ payee: 'Riverty ADVOCARD', due_date: '2026-10-01' }],
      }
    );

    expect(picture.payNow).toBeCloseTo(534.24 + 6380 + 948.38 + 437.4, 2);
    expect(picture.holds).toBeCloseTo(312, 2);
    expect(picture.stock).toBeCloseTo(18439.7, 2);
    expect(picture.skipped.some((l) => l.name === 'Riverty ADVOCARD')).toBe(true);
  });
});

describe('rankOutLines', () => {
  const lines = [
    {
      id: 'a',
      name: 'N26',
      amount: 2750,
      bucket: 'hold' as const,
      source: 'debts.csv' as const,
      dueDate: null,
      apr: 0.134,
    },
    {
      id: 'b',
      name: 'Tim Wolff',
      amount: 1500,
      bucket: 'pay_now' as const,
      source: 'debts.csv' as const,
      dueDate: '2023-11-01',
      apr: 0,
    },
    {
      id: 'c',
      name: 'Pingen',
      amount: 24.78,
      bucket: 'pay_now' as const,
      source: 'overlay' as const,
      dueDate: null,
      apr: 0,
    },
    {
      id: 'd',
      name: 'DrSmile',
      amount: 726.93,
      bucket: 'hold' as const,
      source: 'debts.csv' as const,
      dueDate: '2024-07-01',
      apr: 0.0939,
    },
    {
      id: 'e',
      name: 'Unknown rate MB',
      amount: 534.24,
      bucket: 'pay_now' as const,
      source: 'debts.csv' as const,
      dueDate: '2026-10-01',
      apr: null,
    },
  ];

  it('orders dateline by oldest due date and parks undated lines last', () => {
    expect(rankOutLines(lines, 'dateline').map((l) => l.name)).toEqual([
      'Tim Wolff',
      'DrSmile',
      'Unknown rate MB',
      'Pingen',
      'N26',
    ]);
  });

  it('orders snowball by smallest open balance', () => {
    expect(rankOutLines(lines, 'snowball').map((l) => l.name)).toEqual([
      'Pingen',
      'Unknown rate MB',
      'DrSmile',
      'Tim Wolff',
      'N26',
    ]);
  });

  it('orders avalanche by highest working interest and parks unknown rates last', () => {
    expect(rankOutLines(lines, 'avalanche').map((l) => l.name)).toEqual([
      'N26',
      'DrSmile',
      'Pingen',
      'Tim Wolff',
      'Unknown rate MB',
    ]);
  });
});

describe('computeOutPicture priority', () => {
  it('attaches overlay rates without inflating the payable amount', () => {
    const picture = computeOutPicture(
      [debt({ id: 1, creditor: 'Tim Wolff', currentBalance: 1500, apr: 0 })],
      [],
      {
        priority: [
          {
            name: 'Tim Wolff',
            due_date: '2023-11-01',
            apr: 0,
            inkasso_eventuated: false,
            rate_basis: 'No interest until it eventuates',
          },
        ],
      }
    );
    const tim = picture.lines.find((l) => l.name === 'Tim Wolff');
    expect(picture.payNow).toBe(1500);
    expect(tim?.dueDate).toBe('2023-11-01');
    expect(tim?.apr).toBe(0);
    expect(tim?.inkassoEventuated).toBe(false);
    expect(tim?.debtClass).toBe('consumer');
    expect(picture.headline?.debtors).toBe(1);
    expect(picture.headline?.total).toBe(1500);
  });
});

describe('computeOutPicture headline', () => {
  it('counts consumer, education, and housing once and leaves tax out', () => {
    const picture = computeOutPicture(
      [
        debt({ id: 1, creditor: 'Barclaycard EOS Inkasso', currentBalance: 4778.41 }),
        debt({ id: 2, creditor: 'KfW', currentBalance: 18439.7 }),
        debt({ id: 3, creditor: 'ATO - HELP Debt', currentBalance: 2798.24 }),
        debt({ id: 4, creditor: 'Holthausen Mahnbescheid 26-4600927', currentBalance: 1010.56 }),
        debt({ id: 5, creditor: 'Tax 2021-2024', currentBalance: 4127 }),
      ],
      [
        bill({ id: 1, payee: 'KfW Studienkredit arrears', amount: 437.4 }),
        bill({ id: 2, payee: 'Thomas Geyer', amount: 40 }),
      ],
      {
        stock: ['KfW', 'ATO - HELP Debt'],
        extras: [{ payee: 'Thomas Geyer remainder', amount_eur: 80, bucket: 'pay_now' }],
      }
    );

    expect(picture.headline?.debtors).toBe(5);
    expect(picture.headline?.education).toBeCloseTo(21237.94, 2);
    expect(picture.headline?.housing).toBeCloseTo(1130.56, 2);
    expect(picture.headline?.consumer).toBeCloseTo(4778.41, 2);
    expect(picture.headline?.total).toBeCloseTo(27146.91, 2);
  });
});

describe('scopedDebtors + computeScopedDebtFree', () => {
  it('rolls Geyer slices and KfW principal into one debtor each and dates payoff from budget', () => {
    const picture = computeOutPicture(
      [
        debt({ id: 1, creditor: 'Barclaycard EOS Inkasso', currentBalance: 200, apr: 0.08, minPayment: 20 }),
        debt({ id: 2, creditor: 'KfW', currentBalance: 1000, apr: 0.0651, minPayment: 40 }),
        debt({ id: 3, creditor: 'Holthausen Mahnbescheid 26-4600927', currentBalance: 100, apr: 0, minPayment: 10 }),
      ],
      [
        bill({ id: 1, payee: 'KfW Studienkredit arrears', amount: 50 }),
        bill({ id: 2, payee: 'Thomas Geyer', amount: 40 }),
      ],
      {
        stock: ['KfW'],
        extras: [{ payee: 'Thomas Geyer remainder', amount_eur: 80, bucket: 'pay_now' }],
        priority: [
          { name: 'Holthausen Mahnbescheid 26-4600927', due_date: '2026-09-14', apr: null, inkasso_eventuated: true },
          { name: 'Thomas Geyer', due_date: '2026-11-02', apr: 0, inkasso_eventuated: false },
          { name: 'Thomas Geyer remainder', due_date: '2026-09-01', apr: 0, inkasso_eventuated: false },
        ],
      }
    );

    const debtors = scopedDebtors(picture.lines);
    expect(debtors.map((d) => d.key).sort()).toEqual(['eos', 'holthausen', 'kfw', 'thomas-geyer']);
    expect(debtors.find((d) => d.key === 'thomas-geyer')?.amount).toBeCloseTo(120, 2);
    expect(debtors.find((d) => d.key === 'kfw')?.amount).toBeCloseTo(1000, 2);

    const snowball = computeScopedDebtFree(debtors, 100, '2026-12-22', 'snowball');
    const avalanche = computeScopedDebtFree(debtors, 100, '2026-12-22', 'avalanche');
    expect(snowball.feasible).toBe(true);
    expect(snowball.freeDate).toMatch(/^\d{4}-\d{2}$/);
    expect(avalanche.freeDate).toMatch(/^\d{4}-\d{2}$/);
    expect(snowball.unknownRateNames).toEqual(['Holthausen']);
    expect(computeScopedDebtFree(debtors, 10, '2026-12-22', 'snowball').feasible).toBe(false);
  });
});
