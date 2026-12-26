'use client';

import type {
  DayCell,
  ReadDivisionStatSeriesClient,
  TwelveWeekColumn,
} from '@/app/dabos/read/read-live-types';
import { READ_PALETTE } from '@/app/dabos/read/read-live-types';
import { humanStatLabel } from '@/app/dabos/read/read-metric-labels';
import { berlinDateString, berlinLocalToUtc } from '@/lib/dabos/org-week';

const MONTH_LABELS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const;

const CELL_PX = 12;
const CELL_GAP_PX = 2;

function cellColor(status: 'green' | 'red' | 'empty'): string {
  if (status === 'green') return READ_PALETTE.green;
  if (status === 'red') return READ_PALETTE.red;
  return READ_PALETTE.cellMiss;
}

function addBerlinDays(startDate: string, offset: number): string {
  const [y, m, d] = startDate.split('-').map(Number) as [number, number, number];
  const noon = berlinLocalToUtc(y, m, d, 12, 0);
  return berlinDateString(new Date(noon.getTime() + offset * 86_400_000));
}

/** Mon = 0 … Sun = 6 (Berlin calendar date). */
function weekdayRowMonFirst(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number) as [number, number, number];
  const noon = berlinLocalToUtc(y, m, d, 12, 0);
  const dow = noon.getUTCDay();
  return dow === 0 ? 6 : dow - 1;
}

function orgWeekClosingThursday(col: TwelveWeekColumn): string {
  const start = col.days[0]?.date;
  if (!start) return `${col.year}-01-01`;
  return addBerlinDays(start, 7);
}

type MonthMarker = { colIndex: number; text: string };

function monthMarkers(columns: TwelveWeekColumn[]): MonthMarker[] {
  const out: MonthMarker[] = [];
  let prevMonthKey: string | null = null;
  let prevYear: number | null = null;

  columns.forEach((col, colIndex) => {
    const closeThu = orgWeekClosingThursday(col);
    const [y, m] = closeThu.split('-').map(Number) as [number, number];
    const monthKey = `${y}-${String(m).padStart(2, '0')}`;
    if (monthKey === prevMonthKey) return;

    let text: string;
    if (prevYear != null && y > prevYear) {
      text = String(y);
    } else {
      text = MONTH_LABELS[m - 1] ?? '???';
    }

    out.push({ colIndex, text });
    prevMonthKey = monthKey;
    prevYear = y;
  });

  return out;
}

function markerActiveForLastColumn(markers: MonthMarker[], lastColIndex: number): number {
  let active = -1;
  for (let i = 0; i < markers.length; i += 1) {
    if (markers[i]!.colIndex <= lastColIndex) active = i;
  }
  return active;
}

function buildDayMatrix(columns: TwelveWeekColumn[]): (DayCell | null)[][] {
  const cols = columns.length;
  const matrix: (DayCell | null)[][] = Array.from({ length: 7 }, () =>
    Array.from({ length: cols }, () => null)
  );

  columns.forEach((col, colIndex) => {
    for (const day of col.days) {
      const row = weekdayRowMonFirst(day.date);
      matrix[row]![colIndex] = day;
    }
  });

  return matrix;
}

function StatWeekGrid({ weekGrid }: { weekGrid: TwelveWeekColumn[] }) {
  const cols = weekGrid.length;
  if (cols === 0) return null;

  const matrix = buildDayMatrix(weekGrid);
  const markers = monthMarkers(weekGrid);
  const lastCol = cols - 1;
  const activeMarker = markerActiveForLastColumn(markers, lastCol);
  const markerByCol = new Map(markers.map((mk, i) => [mk.colIndex, { ...mk, markerIndex: i }]));

  const lastColData = weekGrid[lastCol];
  const weeklyAside =
    lastColData?.weeklyOnly && lastColData.weeklyTotal != null ? (
      <div className="mt-1 shrink-0 self-end text-right leading-tight sm:mt-0 sm:pb-0.5">
        <p className="text-[10px] font-semibold tabular-nums" style={{ color: READ_PALETTE.muted }}>
          {lastColData.weeklyTotal}
        </p>
        <p className="text-[8px] uppercase tracking-wide" style={{ color: READ_PALETTE.muted }}>
          Weekly only
        </p>
      </div>
    ) : null;

  const track = {
    gridTemplateColumns: `repeat(${cols}, ${CELL_PX}px)`,
    columnGap: CELL_GAP_PX,
    width: 'max-content',
  } as const;

  return (
    <div className="flex items-end gap-3">
      <div>
        <div className="mb-1 grid" style={track} aria-hidden>
          {Array.from({ length: cols }, (_, colIndex) => {
            const mk = markerByCol.get(colIndex);
            const markerIndex = mk?.markerIndex ?? -1;
            return (
              <span
                key={`m-${colIndex}`}
                className="overflow-visible whitespace-nowrap text-[10px] font-semibold uppercase leading-none tracking-wide"
                style={{
                  color:
                    mk && markerIndex === activeMarker ? READ_PALETTE.text : READ_PALETTE.muted,
                }}
              >
                {mk?.text ?? ''}
              </span>
            );
          })}
        </div>
        <div className="grid" style={{ ...track, rowGap: CELL_GAP_PX }}>
          {matrix.map((row, rowIdx) =>
            row.map((day, colIdx) => {
              const key = day?.date ?? `e-${rowIdx}-${colIdx}`;
              const status = day?.status ?? 'empty';
              return (
                <div
                  key={key}
                  title={
                    day
                      ? day.value != null
                        ? `${day.date}: ${day.value}`
                        : `${day.date}: no daily emit`
                      : undefined
                  }
                  className="rounded-[2px]"
                  style={{
                    width: CELL_PX,
                    height: CELL_PX,
                    backgroundColor: cellColor(status),
                    opacity: status === 'empty' ? 0.45 : 1,
                  }}
                />
              );
            })
          )}
        </div>
      </div>
      {weeklyAside}
    </div>
  );
}

export function ReadQuarterGrids({ series }: { series: ReadDivisionStatSeriesClient[] }) {
  if (series.length === 0) {
    return (
      <p className="text-sm" style={{ color: READ_PALETTE.muted }}>
        No stat series on this division.
      </p>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap items-start gap-x-8 gap-y-4">
      {series.map((row) => (
        <div key={row.metricKey} className="min-w-0">
          <p className="mb-1 text-xs font-medium leading-snug" style={{ color: READ_PALETTE.muted }}>
            {humanStatLabel(row.metricKey)}
            {!row.hasHistory ? ' · No history yet' : ''}
          </p>
          {row.hasHistory ? <StatWeekGrid weekGrid={row.weekGrid} /> : null}
        </div>
      ))}
    </div>
  );
}