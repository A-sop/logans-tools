import {
  BOARD_STAT_YEAR,
  clampCalendarWeek,
  currentCalendarWeek,
} from '@/lib/dabos/calendar-week';
import { dabosConfigured, fetchOrgBoardData } from '@/lib/dabos/server-data';
import { getLiveOpenLoops } from '@/lib/dabos/open-loops-live';
import { readLatestStatusDigest, readPendingApprovals } from '@/lib/dabos/status-digest';
import { enrichDigestNeedItems } from '@/lib/dabos/digest-need-links';
import { getDabosSql } from '@/lib/dabos/db';
import { resolveDebtDashboard } from '@/lib/dabos-ops/debt/debt-resolve';
import type { BoardDivisionId } from '@/lib/dabos/org-board-config';
import type { OrgBoardDepartment } from '@/components/dabos/org-board/division-column';

import { ReadLiveView } from '@/app/dabos/read/read-daily-shell';
import type { VentureContext } from '@/app/dabos/read/read-venture-switcher';
import {
  fetchReadDivisionStatBundles,
  twelveWeekDayGrid,
} from '@/app/dabos/read/read-board-series';
import {
  READ_VENTURE_SCOPE,
  ventureDivisionIds,
} from '@/app/dabos/read/read-venture-scope';
import { formatStatWeekId } from '@/lib/dabos/org-week';
import {
  deptStatHoldStatus,
  READ_PALETTE,
  READ_DIVISION_SIDEBAR_ORDER,
  type ReadPagePayload,
  type ReadTaskRow,
  type ReadVenturePane,
  type ReadDivisionBlock,
  type ReadWorkflowColumns,
  type ReadAdCouncilCard,
} from '@/app/dabos/read/read-live-types';
import type { OpenLoopDept } from '@/lib/dabos/open-loops';

export const metadata = {
  title: 'Daily read — DABOS',
  description: 'Charcoal org read with live department stats from the organizing board',
};

export const dynamic = 'force-dynamic';

const NEEDS_CAP = 40;

const VENTURE_META: Omit<ReadVenturePane, 'openLoopCount' | 'divisionBlocks' | 'divisionOrder'>[] = [
  {
    id: 'proviso',
    label: 'Proviso',
    tagline: 'DVAG practice layer — client ops stay local; board counts only.',
  },
  {
    id: 'gfp',
    label: 'GFP',
    tagline: 'German Financial Planning — B2C funnel and household dossiers.',
  },
  {
    id: 'ldw',
    label: 'loganwilliams.com',
    tagline: 'Personal brand site — content, insights, and GEO discovery.',
  },
  {
    id: 'consulting',
    label: 'Consulting und More',
    tagline: 'LDW consulting venture cabinet — T&T and light ESTO engagements.',
  },
];

function countOpenLoopsByDepts(
  loops: Awaited<ReturnType<typeof getLiveOpenLoops>>,
  depts: OpenLoopDept[]
): number | null {
  if (!loops.live) return null;
  const deptSet = new Set(depts);
  const all = [...loops.hot, ...loops.open, ...loops.ship];
  return all.filter((item) => deptSet.has(item.dept)).length;
}

function ventureDepartmentsForDivision(
  ventureId: ReadVenturePane['id'],
  divId: string,
  departments: OrgBoardDepartment[],
  deptToDiv: Map<string, string>
): OrgBoardDepartment[] {
  const { loopDepts, incomeDivisions } = READ_VENTURE_SCOPE[ventureId];
  const loopInDiv = loopDepts.filter((d) => deptToDiv.get(d) === divId);
  if (incomeDivisions.includes(divId as BoardDivisionId) && loopInDiv.length === 0) {
    return departments;
  }
  const allow = new Set(loopInDiv);
  return departments.filter((d) => allow.has(d.id as OpenLoopDept));
}

function buildVentureWorkflow(
  ventureId: ReadVenturePane['id'],
  loops: Awaited<ReturnType<typeof getLiveOpenLoops>>,
  doneRows: {
    id: string;
    title: string | null;
    division_id: string | null;
    department_id: string | null;
    done_at: Date | string;
  }[],
  deptToDiv: Map<string, string>
): Map<string, ReadWorkflowColumns> {
  const deptSet = new Set(READ_VENTURE_SCOPE[ventureId].loopDepts);
  const divIds = ventureDivisionIds(ventureId, deptToDiv);
  const workflow = new Map<string, ReadWorkflowColumns>();
  for (const divId of divIds) {
    workflow.set(divId, emptyWorkflowColumns());
  }

  if (loops.live) {
    const allItems = [...loops.hot, ...loops.open, ...loops.ship];
    for (const item of allItems) {
      if (!deptSet.has(item.dept)) continue;
      const divId = deptToDiv.get(item.dept);
      const row = loopRow(item);
      if (item.status === 'doing') {
        pushWorkflow(workflow, divId, 'working', row);
      } else if (item.status === 'todo' || item.status === 'blocked' || item.status === 'open') {
        pushWorkflow(workflow, divId, 'in', row);
      } else if (item.status === 'review') {
        pushWorkflow(workflow, divId, 'out', row);
      }
    }
  }

  for (const row of doneRows) {
    if (row.department_id && !deptSet.has(row.department_id as OpenLoopDept)) continue;
    const divId =
      row.division_id ??
      (row.department_id ? deptToDiv.get(row.department_id) : undefined) ??
      null;
    if (!divId || !workflow.has(divId)) continue;
    pushWorkflow(workflow, divId, 'out', {
      id: row.id,
      title: sanitizeTitle(row.title ?? '(untitled)'),
      dateIso: new Date(row.done_at).toISOString(),
    });
  }

  const sortNewest = (a: ReadTaskRow, b: ReadTaskRow) =>
    new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime();
  for (const cols of workflow.values()) {
    cols.in.sort(sortNewest);
    cols.working.sort(sortNewest);
    cols.out.sort(sortNewest);
  }
  return workflow;
}

function buildVenturePanes(
  divisionBlocks: ReadDivisionBlock[],
  divisionOrder: BoardDivisionId[],
  loops: Awaited<ReturnType<typeof getLiveOpenLoops>>,
  doneRows: {
    id: string;
    title: string | null;
    division_id: string | null;
    department_id: string | null;
    done_at: Date | string;
  }[],
  deptToDiv: Map<string, string>
): ReadVenturePane[] {
  return VENTURE_META.map((meta) => {
    const divIds = ventureDivisionIds(meta.id, deptToDiv);
    const order = divisionOrder.filter((id) => divIds.includes(id));
    const ventureWorkflow = buildVentureWorkflow(meta.id, loops, doneRows, deptToDiv);
    const blocks: ReadDivisionBlock[] = order.map((divId) => {
      const base = divisionBlocks.find((b) => b.divisionId === divId);
      if (!base) {
        return {
          divisionId: divId,
          divisionNumber: divNumber(divId),
          operationalName: divId,
          vfpDescription: null,
          climbLag: false,
          series: [],
          departments: [],
          columns: ventureWorkflow.get(divId) ?? emptyWorkflowColumns(),
        };
      }
      const departments = ventureDepartmentsForDivision(
        meta.id,
        divId,
        base.departments,
        deptToDiv
      );
      return {
        ...base,
        departments,
        columns: ventureWorkflow.get(divId) ?? emptyWorkflowColumns(),
      };
    });
    return {
      ...meta,
      openLoopCount: countOpenLoopsByDepts(loops, READ_VENTURE_SCOPE[meta.id].loopDepts),
      divisionBlocks: blocks,
      divisionOrder: order,
    };
  });
}

function sanitizeTitle(raw: string): string {
  const line = raw.split('\n')[0]?.trim() ?? raw;
  return line.length > 96 ? `${line.slice(0, 96)}…` : line;
}

function loopRow(item: {
  id: string;
  dept: string;
  short_id?: string;
  why: string;
  created_at?: string;
}): ReadTaskRow {
  const sid = item.short_id ?? item.id.slice(0, 8);
  return {
    id: item.id,
    title: `${item.dept} · ${sid} · ${sanitizeTitle(item.why)}`,
    dateIso: item.created_at ?? new Date().toISOString(),
  };
}

function emptyWorkflowColumns(): ReadWorkflowColumns {
  return { in: [], working: [], out: [] };
}

function pushWorkflow(
  buckets: Map<string, ReadWorkflowColumns>,
  divisionId: string | null | undefined,
  column: keyof ReadWorkflowColumns,
  row: ReadTaskRow
) {
  if (!divisionId || !buckets.has(divisionId)) return;
  buckets.get(divisionId)![column].push(row);
}

function divNumber(divId: string): string {
  return divId.replace(/^Div/i, '');
}

function DbMissingBanner() {
  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center font-sans px-4"
      style={{ backgroundColor: READ_PALETTE.bg, color: READ_PALETTE.text }}
    >
      <p className="max-w-md text-center text-sm text-[#8e8e8e]">
        Database is not configured on this host — add DATABASE_URL to .env.local and run{' '}
        <code className="text-[#d8d9da]">npm run dabos:migrate</code>.
      </p>
    </div>
  );
}

function buildSummary(payload: {
  orgCondition: string | null;
  needsCount: number;
  openTasks: number;
  atRisk: number;
  deptTotal: number;
  weekLabel: string;
}): string {
  const cond = payload.orgCondition ?? 'unknown';
  const needs =
    payload.needsCount === 0
      ? 'nothing flagged for you in the latest digest'
      : `${payload.needsCount} item${payload.needsCount === 1 ? '' : 's'} need you`;
  const risk =
    payload.atRisk === 0
      ? 'every department has at least three weekly stat points on the line'
      : `${payload.atRisk} of ${payload.deptTotal} departments are off the stat line or climbing lag`;
  return `Org condition is ${cond} (${payload.weekLabel}). ${needs}; ${payload.openTasks} open tasks on the board. ${risk}.`;
}

function parseVenture(raw: string | undefined): VentureContext {
  if (raw === 'proviso' || raw === 'gfp' || raw === 'ldw' || raw === 'consulting') return raw;
  return 'dabos';
}

export default async function DabosReadPage({
  searchParams,
}: {
  searchParams: Promise<{ venture?: string }>;
}) {
  const { venture } = await searchParams;
  if (!dabosConfigured()) {
    return <DbMissingBanner />;
  }

  const statYear = BOARD_STAT_YEAR;
  const calendarWeek = clampCalendarWeek(statYear, currentCalendarWeek(statYear));

  try {
    const sql = getDabosSql();
    const [board, loops, latest, pendingApprovals, statBundles] = await Promise.all([
      fetchOrgBoardData({ year: statYear, calendarWeek, period: 'year' }),
      getLiveOpenLoops(),
      readLatestStatusDigest(sql),
      readPendingApprovals(sql),
      fetchReadDivisionStatBundles(sql, { year: statYear, calendarWeek }),
    ]);

    const allDepts = board.divisions.flatMap((d) => d.departments);
    const atRisk = allDepts.filter((d) => deptStatHoldStatus(d) === 'red').length;
    const needsLines = latest?.needsLogan ?? [];
    const needsEnriched = enrichDigestNeedItems(needsLines.slice(0, NEEDS_CAP), pendingApprovals);

    const deptToDiv = new Map<string, string>();
    for (const d of board.divisions) {
      for (const dept of d.departments) {
        deptToDiv.set(dept.id, d.id);
      }
    }

    const workflowByDiv = new Map<string, ReadWorkflowColumns>();
    for (const d of board.divisions) {
      workflowByDiv.set(d.id, emptyWorkflowColumns());
    }

    // Digest needs are founder-wide — no division_id; do not copy to every division.

    if (loops.live) {
      const allItems = [...loops.hot, ...loops.open, ...loops.ship];
      for (const item of allItems) {
        const divId = deptToDiv.get(item.dept);
        const row = loopRow(item);
        if (item.status === 'doing') {
          pushWorkflow(workflowByDiv, divId, 'working', row);
        } else if (item.status === 'todo' || item.status === 'blocked' || item.status === 'open') {
          pushWorkflow(workflowByDiv, divId, 'in', row);
        } else if (item.status === 'review') {
          pushWorkflow(workflowByDiv, divId, 'out', row);
        }
      }
    }

    const doneRows = (await sql`
      SELECT id::text, title, division_id, department_id, COALESCE(completed_at, updated_at) AS done_at
      FROM tasks
      WHERE status = 'done'
        AND COALESCE(ingest_meta->>'unit_kind', 'atom') <> 'epic'
      ORDER BY COALESCE(completed_at, updated_at) DESC NULLS LAST
      LIMIT 80
    `) as {
      id: string;
      title: string | null;
      division_id: string | null;
      department_id: string | null;
      done_at: Date | string;
    }[];

    for (const row of doneRows) {
      const divId =
        row.division_id ??
        (row.department_id ? deptToDiv.get(row.department_id) : undefined) ??
        null;
      pushWorkflow(workflowByDiv, divId, 'out', {
        id: row.id,
        title: sanitizeTitle(row.title ?? '(untitled)'),
        dateIso: new Date(row.done_at).toISOString(),
      });
    }

    const sortNewest = (a: ReadTaskRow, b: ReadTaskRow) =>
      new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime();
    for (const cols of workflowByDiv.values()) {
      cols.in.sort(sortNewest);
      cols.working.sort(sortNewest);
      cols.out.sort(sortNewest);
    }

    const orgCondition = board.executive.org.condition;
    const needsTotal = needsLines.length;
    const openTasks = board.cadence?.open_tasks_total ?? 0;

    const divisionOrder = READ_DIVISION_SIDEBAR_ORDER.filter((id) =>
      board.divisions.some((d) => d.id === id)
    ) as BoardDivisionId[];

    const divisionBlocks: ReadDivisionBlock[] = divisionOrder.map((divId) => {
      const div = board.divisions.find((d) => d.id === divId)!;
      const bundle = statBundles.get(divId);
      const primaryHold = !div.climbLag && (div.stat?.point_count ?? 0) >= 3;

      const series =
        bundle?.series.map((s, i) => {
          const holdGreen = i === 0 ? primaryHold : s.holdGreen;
          return {
            metricKey: s.metricKey,
            chartPoints: s.chartPoints,
            holdGreen,
            hasHistory: s.chartPoints.length > 0,
            weekGrid: twelveWeekDayGrid(
              statYear,
              calendarWeek,
              s.weeklyByWeek,
              s.dailyByDate,
              holdGreen
            ),
          };
        }) ?? [];

      return {
        divisionId: divId,
        divisionNumber: divNumber(divId),
        operationalName: div.operational_name,
        vfpDescription: div.description?.trim() || null,
        climbLag: Boolean(div.climbLag),
        series,
        departments: div.departments,
        columns: workflowByDiv.get(divId) ?? emptyWorkflowColumns(),
      };
    });

    const ventures: ReadVenturePane[] = buildVenturePanes(
      divisionBlocks,
      divisionOrder,
      loops,
      doneRows,
      deptToDiv
    );

    const statWeekId = formatStatWeekId(statYear, calendarWeek);
    const councilSessions = (await sql`
      SELECT id::text, stat_week_id, purpose, status
      FROM ad_council_sessions
      WHERE stat_week_id = ${statWeekId}
        AND superseded_at IS NULL
      ORDER BY recorded_at DESC
      LIMIT 1
    `) as { id: string; stat_week_id: string; purpose: string; status: string }[];

    let adCouncil: ReadAdCouncilCard | null = {
      title: 'Ad Council',
      sessionWeekId: null,
      purpose: null,
      decisionCount: 0,
      series: [],
    };
    if (councilSessions.length > 0) {
      const sess = councilSessions[0]!;
      const decRows = (await sql`
        SELECT COUNT(*)::int AS n
        FROM ad_council_decisions
        WHERE session_id = ${sess.id}::uuid AND superseded_at IS NULL
      `) as { n: number }[];
      adCouncil = {
        title: 'Ad Council',
        sessionWeekId: sess.stat_week_id,
        purpose: sess.purpose,
        decisionCount: decRows[0]?.n ?? 0,
        series: [],
      };
    }

    let outKpis: ReadPagePayload['outKpis'] = null;
    try {
      const debt = await resolveDebtDashboard();
      if (debt) {
        outKpis = {
          payNow: debt.picture.payNow,
          namedStack: debt.picture.namedStack,
          asOf: debt.picture.asOf,
          source: debt.source,
        };
      }
    } catch {
      outKpis = null;
    }

    const payload: ReadPagePayload = {
      summaryAnswer: buildSummary({
        orgCondition,
        needsCount: needsTotal,
        openTasks,
        atRisk,
        deptTotal: allDepts.length,
        weekLabel: board.week.label,
      }),
      weekLabel: board.week.label,
      divisionBlocks,
      divisionOrder,
      ventures,
      loopsLive: loops.live,
      statYear,
      referenceWeek: calendarWeek,
      adCouncil,
      outKpis,
    };

    return <ReadLiveView data={payload} initialVenture={parseVenture(venture)} />;
  } catch (e) {
    const loadError = e instanceof Error ? e.message : String(e);
    return (
      <div
        className="fixed inset-0 z-[200] flex items-center justify-center px-4 font-sans"
        style={{ backgroundColor: READ_PALETTE.bg, color: READ_PALETTE.text }}
      >
        <p className="text-sm text-[#f2495c]" role="alert">
          Could not load board data: {loadError.slice(0, 200)}
        </p>
      </div>
    );
  }
}