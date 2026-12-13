import { notFound } from 'next/navigation';

import { ReadDivisionView, type ReadHelperCard } from '@/app/dabos/read/read-division-view';
import {
  fetchDivisionHelperStats,
  twelveWeekDayGrid,
} from '@/app/dabos/read/read-board-series';
import {
  READ_DIVISION_SIDEBAR_ORDER,
  type ReadDivisionBlock,
  type ReadTaskRow,
  type ReadWorkflowColumns,
} from '@/app/dabos/read/read-live-types';
import { humanStatLabel } from '@/app/dabos/read/read-metric-labels';
import {
  BOARD_STAT_YEAR,
  clampCalendarWeek,
  currentCalendarWeek,
} from '@/lib/dabos/calendar-week';
import { getDabosSql } from '@/lib/dabos/db';
import { getLiveOpenLoops } from '@/lib/dabos/open-loops-live';
import {
  BOARD_DIVISION_ORDER,
  deptNumberLabel,
  type BoardDivisionId,
} from '@/lib/dabos/org-board-config';
import { dabosConfigured, fetchOrgBoardData } from '@/lib/dabos/server-data';

export const dynamic = 'force-dynamic';

type PageProps = { params: Promise<{ id: string }> };

function isDivisionId(id: string): id is BoardDivisionId {
  return (BOARD_DIVISION_ORDER as readonly string[]).includes(id);
}

function divNumber(divId: string): string {
  return divId.replace(/^Div/i, '');
}

function emptyColumns(): ReadWorkflowColumns {
  return { in: [], working: [], out: [] };
}

function sanitizeTitle(raw: string): string {
  const line = raw.split('\n')[0]?.trim() ?? raw;
  return line.length > 96 ? `${line.slice(0, 96)}…` : line;
}

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params;
  return { title: `${id} helper stats — DABOS` };
}

export default async function ReadDivisionPage({ params }: PageProps) {
  const { id } = await params;
  if (!isDivisionId(id) || !dabosConfigured()) notFound();

  const statYear = BOARD_STAT_YEAR;
  const calendarWeek = clampCalendarWeek(statYear, currentCalendarWeek(statYear));

  const sql = getDabosSql();
  const [board, helpers, loops] = await Promise.all([
    fetchOrgBoardData({ year: statYear, calendarWeek, period: 'year' }),
    fetchDivisionHelperStats(sql, id, { year: statYear, calendarWeek }),
    getLiveOpenLoops(),
  ]);

  const division = board.divisions.find((d) => d.id === id);
  if (!division) notFound();

  const tree: ReadDivisionBlock[] = READ_DIVISION_SIDEBAR_ORDER.filter((divId) =>
    board.divisions.some((d) => d.id === divId)
  ).map((divId) => {
    const div = board.divisions.find((d) => d.id === divId)!;
    return {
      divisionId: divId,
      divisionNumber: divNumber(divId),
      operationalName: div.operational_name,
      vfpDescription: div.description?.trim() || null,
      climbLag: Boolean(div.climbLag),
      series: [],
      departments: div.departments,
      columns: emptyColumns(),
    };
  });

  const deptIds = new Set(division.departments.map((d) => d.id));
  const columns = emptyColumns();

  if (loops.live) {
    for (const item of [...loops.hot, ...loops.open, ...loops.ship]) {
      if (!deptIds.has(item.dept)) continue;
      const row: ReadTaskRow = {
        id: item.id,
        title: `${item.dept} · ${item.short_id ?? item.id.slice(0, 8)} · ${sanitizeTitle(item.why)}`,
        dateIso: item.created_at ?? new Date().toISOString(),
      };
      if (item.status === 'doing') columns.working.push(row);
      else if (item.status === 'todo' || item.status === 'blocked' || item.status === 'open') {
        columns.in.push(row);
      } else if (item.status === 'review') columns.out.push(row);
    }
  }

  const doneRows = (await sql`
    SELECT id::text, title, department_id, COALESCE(completed_at, updated_at) AS done_at
    FROM tasks
    WHERE status = 'done'
      AND division_id = ${id}
      AND COALESCE(ingest_meta->>'unit_kind', 'atom') <> 'epic'
    ORDER BY COALESCE(completed_at, updated_at) DESC NULLS LAST
    LIMIT 40
  `) as {
    id: string;
    title: string | null;
    department_id: string | null;
    done_at: Date | string;
  }[];

  for (const row of doneRows) {
    columns.out.push({
      id: row.id,
      title: sanitizeTitle(row.title ?? '(untitled)'),
      dateIso: new Date(row.done_at).toISOString(),
    });
  }

  const byNewest = (a: ReadTaskRow, b: ReadTaskRow) =>
    new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime();
  columns.in.sort(byNewest);
  columns.working.sort(byNewest);
  columns.out.sort(byNewest);

  const cards: ReadHelperCard[] = division.departments.map((dept) => {
    const bundle = helpers.find((h) => h.departmentId === dept.id);
    const climb = Boolean(dept.climbLag);
    const series = (bundle?.series ?? []).map((s) => {
      const holdGreen = !climb && s.holdGreen;
      return {
        metricKey: s.metricKey,
        chartPoints: s.chartPoints,
        holdGreen,
        hasHistory: s.chartPoints.length > 0,
        weekGrid: twelveWeekDayGrid(statYear, calendarWeek, s.weeklyByWeek, s.dailyByDate, holdGreen),
      };
    });
    return {
      departmentId: dept.id,
      numberLabel: deptNumberLabel(dept.id).replace(/^Department\s*/i, ''),
      operationalName: dept.operational_name,
      series,
    };
  });

  const main = division.stat;
  const mainHold = !division.climbLag && (main?.point_count ?? 0) >= 3;

  return (
    <ReadDivisionView
      tree={tree}
      divisionId={id}
      divisionNumber={divNumber(id)}
      operationalName={division.operational_name}
      vfp={division.description?.trim() || null}
      mainStatLabel={main ? humanStatLabel(main.metric_key) : null}
      mainStatValue={
        main
          ? main.value.toLocaleString('en-DE', { maximumFractionDigits: main.value % 1 === 0 ? 0 : 2 })
          : null
      }
      mainHoldGreen={mainHold}
      weekLabel={board.week.label}
      helpers={cards}
      columns={columns}
      showAdCouncil
    />
  );
}
