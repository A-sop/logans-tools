import { describe, expect, it } from 'vitest';

import { parseCsv } from '@/lib/dabos-ops/debt/debt-csv';
import { computeOutPicture } from '@/lib/dabos-ops/debt/debt-out';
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
