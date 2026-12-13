import 'server-only';

import { buildDivisionChartBundle, pickChartSeries, type BoardChartPoint } from '@/lib/dabos/board-charts';
import { bucketStatWeek } from '@/lib/dabos/board-conditions-query';
import { ytdRangeThroughWeek, BOARD_STAT_YEAR, currentCalendarWeek, clampCalendarWeek } from '@/lib/dabos/calendar-week';
import type { BoardStatSnapshot } from '@/lib/dabos/condition-display';
import type { DabosSql } from '@/lib/dabos/dabos-connection';
import { weeksInYear } from '@/lib/dabos/calendar-week';
import type { DayCell, TwelveWeekColumn } from '@/app/dabos/read/read-live-types';
import { berlinDateString, berlinLocalToUtc, statWeekWindow } from '@/lib/dabos/org-week';

export type { DayCell, TwelveWeekColumn } from '@/app/dabos/read/read-live-types';

function closingMonth(year: number, week: number): { calendarYear: number; monthIndex: number } {
  const [y, m] = statWeekWindow(year, week).endDate.split('-').map(Number) as [number, number];
  return { calendarYear: y, monthIndex: m - 1 };
}

function quarterOfMonth(monthIndex: number): number {
  return Math.floor(monthIndex / 3);
}

const LABELLED_ROW_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

type StatPoint = {
  division_id: string;
  department_id: string | null;
  metric_key: string;
  value: number;
  iso_week: number;
  recorded_at: Date;
};

function weeklyEntries(
  points: StatPoint[],
  filter: (p: StatPoint) => boolean,
  throughWeek: number
): { week: number; value: number }[] {
  const byWeek = new Map<number, number>();
  for (const p of points) {
    if (!filter(p) || p.iso_week > throughWeek || p.iso_week < 1) continue;
    const prev = byWeek.get(p.iso_week);
    if (prev === undefined) byWeek.set(p.iso_week, p.value);
    else byWeek.set(p.iso_week, prev + p.value);
  }
  return [...byWeek.entries()]
    .sort(([a], [b]) => a - b)
    .map(([week, value]) => ({ week, value }));
}

function snapshotFromEntries(
  entries: { week: number; value: number }[],
  metricKey: string
): BoardStatSnapshot | null {
  if (entries.length === 0) return null;
  const last = entries[entries.length - 1]!;
  return {
    metric_key: metricKey,
    value: last.value,
    calendar_week: last.week,
    point_count: entries.length,
  };
}

export type ReadDivisionStatSeries = {
  metricKey: string;
  chartPoints: BoardChartPoint[];
  weeklyByWeek: Map<number, number>;
  dailyByDate: Map<string, number>;
  snapshot: BoardStatSnapshot | null;
  holdGreen: boolean;
};

export type ReadDivisionStatBundle = {
  divisionId: string;
  series: ReadDivisionStatSeries[];
};

function seriesHoldGreen(snapshot: BoardStatSnapshot | null, climbLag: boolean): boolean {
  if (climbLag) return false;
  if (!snapshot || snapshot.point_count < 3) return false;
  return true;
}

export async function fetchReadDivisionStatBundles(
  sql: DabosSql,
  input?: { year?: number; calendarWeek?: number }
): Promise<Map<string, ReadDivisionStatBundle>> {
  const year = input?.year ?? BOARD_STAT_YEAR;
  const calendarWeek =
    input?.calendarWeek ?? clampCalendarWeek(year, currentCalendarWeek(year));
  const { start, end, week } = ytdRangeThroughWeek(year, calendarWeek);

  const divisions = await sql`
    SELECT id, primary_metric_key, secondary_metric_key, operational_name
    FROM divisions ORDER BY id
  `;
  const departments = await sql`
    SELECT id, division_id, primary_metric_key FROM departments ORDER BY id
  `;

  const statRows = await sql`
    SELECT workspace_id, division_id, department_id, metric_key, value::float8 AS value, recorded_at
    FROM stats
    WHERE recorded_at >= ${start.toISOString()}::timestamptz
      AND recorded_at <= ${new Date(end.getTime() + LABELLED_ROW_GRACE_MS).toISOString()}::timestamptz
      AND superseded_at IS NULL
    ORDER BY recorded_at ASC
  `;

  const points: StatPoint[] = statRows.map((s) => {
    const recordedAt = new Date(s.recorded_at as string);
    return {
      division_id: s.division_id as string,
      department_id: (s.department_id as string | null) ?? null,
      metric_key: s.metric_key as string,
      value: Number(s.value),
      iso_week:
        bucketStatWeek(year, recordedAt, (s.workspace_id as string | null) ?? null) ?? 0,
      recorded_at: recordedAt,
    };
  });

  const deptsByDiv = new Map<string, string[]>();
  const deptMetric = new Map<string, string>();
  for (const d of departments) {
    const divId = d.division_id as string;
    const list = deptsByDiv.get(divId) ?? [];
    list.push(d.id as string);
    deptsByDiv.set(divId, list);
    if (d.primary_metric_key) deptMetric.set(d.id as string, d.primary_metric_key as string);
  }

  const out = new Map<string, ReadDivisionStatBundle>();

  for (const div of divisions) {
    const divId = div.id as string;
    const primary = (div.primary_metric_key as string | null) ?? 'tasks_completed';
    const secondary = div.secondary_metric_key as string | null;
    const metricKeys: string[] = [primary];
    if (secondary && !metricKeys.includes(secondary)) metricKeys.push(secondary);

    const deptIds = deptsByDiv.get(divId) ?? [];
    for (const deptId of deptIds.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
      if (metricKeys.length >= 3) break;
      const mk = deptMetric.get(deptId);
      if (mk && !metricKeys.includes(mk)) metricKeys.push(mk);
    }

    const series: ReadDivisionStatSeries[] = [];

    for (const metricKey of metricKeys.slice(0, 3)) {
      const divDeptSet = new Set(deptIds);
      const entries = weeklyEntries(
        points,
        (p) =>
          p.metric_key === metricKey &&
          p.iso_week >= 1 &&
          ((p.division_id === divId && p.department_id == null) ||
            (p.department_id != null && divDeptSet.has(p.department_id))),
        week
      );
      const bundle = buildDivisionChartBundle(entries, year, week);
      const chartPoints = pickChartSeries(bundle, 'year');
      const weeklyByWeek = new Map(entries.map((e) => [e.week, e.value]));
      const dailyByDate = new Map<string, number>();
      for (const p of points) {
        if (p.iso_week > week || p.iso_week < 1) continue;
        if (
          p.metric_key !== metricKey ||
          !(
            (p.division_id === divId && p.department_id == null) ||
            (p.department_id != null && divDeptSet.has(p.department_id))
          )
        ) {
          continue;
        }
        const day = berlinDateString(p.recorded_at);
        const prev = dailyByDate.get(day);
        if (prev === undefined) dailyByDate.set(day, p.value);
        else dailyByDate.set(day, prev + p.value);
      }
      const snapshot = snapshotFromEntries(entries, metricKey);
      const climbLag = false;
      series.push({
        metricKey,
        chartPoints,
        weeklyByWeek,
        dailyByDate,
        snapshot,
        holdGreen: seriesHoldGreen(snapshot, climbLag),
      });
    }

    out.set(divId, { divisionId: divId, series });
  }

  return out;
}

export type ReadDeptHelperBundle = {
  departmentId: string;
  series: ReadDivisionStatSeries[];
};

/** Department headline stats (and other keys posted on that department) for one division. */
export async function fetchDivisionHelperStats(
  sql: DabosSql,
  divisionId: string,
  input?: { year?: number; calendarWeek?: number }
): Promise<ReadDeptHelperBundle[]> {
  const year = input?.year ?? BOARD_STAT_YEAR;
  const calendarWeek =
    input?.calendarWeek ?? clampCalendarWeek(year, currentCalendarWeek(year));
  const { start, end, week } = ytdRangeThroughWeek(year, calendarWeek);

  const departments = await sql`
    SELECT id, primary_metric_key
    FROM departments
    WHERE division_id = ${divisionId}
    ORDER BY id
  `;
  const deptIds = departments.map((d) => d.id as string);
  if (deptIds.length === 0) return [];

  const statRows = await sql`
    SELECT workspace_id, department_id, metric_key, value::float8 AS value, recorded_at
    FROM stats
    WHERE department_id = ANY(${deptIds})
      AND recorded_at >= ${start.toISOString()}::timestamptz
      AND recorded_at <= ${new Date(end.getTime() + LABELLED_ROW_GRACE_MS).toISOString()}::timestamptz
      AND superseded_at IS NULL
    ORDER BY recorded_at ASC
  `;

  const points: StatPoint[] = statRows.map((s) => {
    const recordedAt = new Date(s.recorded_at as string);
    return {
      division_id: divisionId,
      department_id: (s.department_id as string | null) ?? null,
      metric_key: s.metric_key as string,
      value: Number(s.value),
      iso_week:
        bucketStatWeek(year, recordedAt, (s.workspace_id as string | null) ?? null) ?? 0,
      recorded_at: recordedAt,
    };
  });

  const bundles: ReadDeptHelperBundle[] = [];

  for (const dept of departments) {
    const deptId = dept.id as string;
    const primary = (dept.primary_metric_key as string | null) ?? null;
    const posted = new Set<string>();
    for (const p of points) {
      if (p.department_id === deptId) posted.add(p.metric_key);
    }
    const metricKeys: string[] = [];
    if (primary) metricKeys.push(primary);
    for (const key of [...posted].sort()) {
      if (!metricKeys.includes(key)) metricKeys.push(key);
    }
    const chosen = metricKeys.slice(0, 3);
    const series: ReadDivisionStatSeries[] = [];

    for (const metricKey of chosen) {
      const entries = weeklyEntries(
        points,
        (p) => p.department_id === deptId && p.metric_key === metricKey && p.iso_week >= 1,
        week
      );
      const bundle = buildDivisionChartBundle(entries, year, week);
      const chartPoints = pickChartSeries(bundle, 'year');
      const weeklyByWeek = new Map(entries.map((e) => [e.week, e.value]));
      const dailyByDate = new Map<string, number>();
      for (const p of points) {
        if (p.department_id !== deptId || p.metric_key !== metricKey) continue;
        if (p.iso_week > week || p.iso_week < 1) continue;
        const day = berlinDateString(p.recorded_at);
        const prev = dailyByDate.get(day);
        if (prev === undefined) dailyByDate.set(day, p.value);
        else dailyByDate.set(day, prev + p.value);
      }
      const snapshot = snapshotFromEntries(entries, metricKey);
      series.push({
        metricKey,
        chartPoints,
        weeklyByWeek,
        dailyByDate,
        snapshot,
        holdGreen: seriesHoldGreen(snapshot, false),
      });
    }

    bundles.push({ departmentId: deptId, series });
  }

  return bundles;
}

function addBerlinCalendarDays(startDate: string, offset: number): string {
  const [y, m, d] = startDate.split('-').map(Number) as [number, number, number];
  const noon = berlinLocalToUtc(y, m, d, 12, 0);
  return berlinDateString(new Date(noon.getTime() + offset * 86_400_000));
}

function lastStatWeeks(
  year: number,
  throughWeek: number,
  count: number
): { year: number; week: number }[] {
  const out: { year: number; week: number }[] = [];
  let y = year;
  let w = throughWeek;
  for (let i = 0; i < count; i += 1) {
    out.unshift({ year: y, week: w });
    w -= 1;
    if (w < 1) {
      y -= 1;
      w = weeksInYear(y);
    }
  }
  return out;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function weekdayShortBerlin(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number) as [number, number, number];
  const noon = berlinLocalToUtc(y, m, d, 12, 0);
  return WEEKDAY_SHORT[noon.getUTCDay()] ?? '';
}

export function twelveWeekDayGrid(
  year: number,
  referenceWeek: number,
  weeklyByWeek: Map<number, number>,
  dailyByDate: Map<string, number>,
  holdGreen: boolean
): TwelveWeekColumn[] {
  return lastStatWeeks(year, referenceWeek, 12).map(({ year: y, week: w }) => {
    const window = statWeekWindow(y, w);
    const dates = Array.from({ length: 7 }, (_, i) => addBerlinCalendarDays(window.startDate, i));
    const weeklyTotal = weeklyByWeek.get(w) ?? null;
    const datesWithEmit = dates.filter((d) => dailyByDate.has(d));
    const weeklyOnly = weeklyTotal != null && datesWithEmit.length <= 1;
    const isRefWeek = y === year && w === referenceWeek;

    const days: DayCell[] = dates.map((date) => {
      const raw = dailyByDate.get(date);
      if (weeklyOnly || raw === undefined) {
        return { date, weekday: weekdayShortBerlin(date), status: 'empty', value: null };
      }
      let status: DayCell['status'] = 'green';
      if (isRefWeek && !holdGreen) status = 'red';
      return { date, weekday: weekdayShortBerlin(date), status, value: raw };
    });

    const weekLabel = w === referenceWeek && y === year ? `W${w}` : `W${w}`;
    return {
      year: y,
      week: w,
      weekLabel,
      days,
      weeklyOnly,
      weeklyTotal,
    };
  });
}

export type QuarterWeekCell = {
  week: number;
  value: number | null;
  status: 'green' | 'red' | 'empty';
};

/** @deprecated use twelveWeekDayGrid */
export function quarterWeekGrid(
  year: number,
  referenceWeek: number,
  weeklyByWeek: Map<number, number>,
  holdGreen: boolean
): { quarter: number; weeks: QuarterWeekCell[] }[] {
  const maxWeek = weeksInYear(year);
  const quarters: { quarter: number; weeks: QuarterWeekCell[] }[] = [
    { quarter: 1, weeks: [] },
    { quarter: 2, weeks: [] },
    { quarter: 3, weeks: [] },
    { quarter: 4, weeks: [] },
  ];

  for (let w = 1; w <= maxWeek; w += 1) {
    const { monthIndex } = closingMonth(year, w);
    if (w > referenceWeek) continue;
    const q = quarterOfMonth(monthIndex) + 1;
    const value = weeklyByWeek.get(w) ?? null;
    const isRef = w === referenceWeek;
    let status: QuarterWeekCell['status'] = 'empty';
    if (value != null) {
      if (isRef && !holdGreen) status = 'red';
      else status = 'green';
    }
    const bucket = quarters[q - 1];
    if (bucket) bucket.weeks.push({ week: w, value, status });
  }

  return quarters;
}