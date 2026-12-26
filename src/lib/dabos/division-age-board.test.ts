// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  emptyDivisionAgeBoard,
  mergeDivisionAgeBuckets,
  roundAgeDays,
} from '@/lib/dabos/division-age-board';

describe('division-age-board', () => {
  it('normalises lowercase division ids and folds dept-only rows', () => {
    const { rows, totals } = mergeDivisionAgeBuckets([
      {
        division_id: 'div4',
        department_id: null,
        status: 'todo',
        n: 3,
        age_days_sum: 30,
        max_age_days: 16.7,
      },
      {
        division_id: null,
        department_id: 'Dept2',
        status: 'blocked',
        n: 2,
        age_days_sum: 40,
        max_age_days: 25,
      },
      {
        division_id: 'Div1',
        department_id: 'Dept1',
        status: 'todo',
        n: 1,
        age_days_sum: 10,
        max_age_days: 10,
      },
    ]);

    const div4 = rows.find((r) => r.division === 'Div4');
    const div1 = rows.find((r) => r.division === 'Div1');
    expect(div4?.todo).toBe(3);
    expect(div4?.unfinished).toBe(3);
    expect(div4?.avg_age_days).toBeCloseTo(10, 5);
    expect(div4?.max_age_days).toBe(16.7);

    expect(div1?.todo).toBe(1);
    expect(div1?.blocked).toBe(2);
    expect(div1?.unfinished).toBe(3);
    expect(div1?.avg_age_days).toBeCloseTo(50 / 3, 5);
    expect(div1?.max_age_days).toBe(25);

    expect(totals.unfinished).toBe(6);
    expect(totals.todo).toBe(4);
    expect(totals.blocked).toBe(2);
    expect(totals.division).toBe('TOTAL');
  });

  it('counts unknown unfinished statuses under other but in unfinished', () => {
    const { rows } = mergeDivisionAgeBuckets([
      {
        division_id: 'Div3',
        department_id: null,
        status: 'review',
        n: 4,
        age_days_sum: 8,
        max_age_days: 3,
      },
      {
        division_id: 'Div3',
        department_id: null,
        status: 'doing',
        n: 1,
        age_days_sum: 2,
        max_age_days: 2,
      },
    ]);
    const div3 = rows.find((r) => r.division === 'Div3');
    expect(div3?.other).toBe(4);
    expect(div3?.doing).toBe(1);
    expect(div3?.unfinished).toBe(5);
    expect(div3?.avg_age_days).toBe(2);
  });

  it('always returns Div1–7 rows even when empty', () => {
    const board = emptyDivisionAgeBoard('2026-12-14T12:00:00.000Z');
    expect(board.live).toBe(false);
    expect(board.rows.map((r) => r.division)).toEqual([
      'Div1',
      'Div2',
      'Div3',
      'Div4',
      'Div5',
      'Div6',
      'Div7',
    ]);
    expect(board.totals.unfinished).toBe(0);
    expect(board.totals.avg_age_days).toBeNull();
  });

  it('rounds age days to one decimal', () => {
    expect(roundAgeDays(30.64)).toBe(30.6);
    expect(roundAgeDays(null)).toBeNull();
  });
});
