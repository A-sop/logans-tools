import { Cinzel, IBM_Plex_Mono, Inter } from 'next/font/google';
import { redirect } from 'next/navigation';

import { OpenLoopsBoard } from './open-loops-board';
import { DivisionAgeBoardPanel } from './division-age-board';
import { DEPT_ORDER, getOpenLoopsSnapshot, type OpenLoopDept } from '@/lib/dabos/open-loops';
import { getLiveOpenLoops } from '@/lib/dabos/open-loops-live';
import { getLiveDivisionAgeBoard } from '@/lib/dabos/division-age-board-live';
import { emptyDivisionAgeBoard } from '@/lib/dabos/division-age-board';
import { getDabosSql } from '@/lib/dabos/db';
import type { OpenOrgDivision } from './open-loops-board';
import { dabosConfigured } from '@/lib/dabos/server-data';
import { evaluateBoardConditions } from '@/lib/dabos/queries';
import type { ConditionLabel } from '@/lib/dabos/types';
import { BOARD_DIVISION_ORDER, type BoardDivisionId } from '@/lib/dabos/org-board-config';

export const metadata = {
  title: 'Open loops — DABOS',
  description: 'Chat backlog + ship board across founder desk lanes',
};

/** Need Neon for live working conditions on the drum. */
export const dynamic = 'force-dynamic';

const display = Cinzel({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-ol-display',
  display: 'swap',
});

const body = Inter({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-ol-body',
  display: 'swap',
});

const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-ol-mono',
  display: 'swap',
});

async function loadWorkingConditions(): Promise<Record<string, ConditionLabel | null>> {
  const workingConditions = Object.fromEntries(DEPT_ORDER.map((d) => [d, null])) as Record<
    string,
    ConditionLabel | null
  >;
  if (!dabosConfigured()) return workingConditions;
  try {
    const board = await evaluateBoardConditions();
    for (const dept of DEPT_ORDER) {
      const ev = board.departments.get(dept);
      workingConditions[dept] = ev?.working_condition ?? ev?.condition ?? null;
    }
    return workingConditions;
  } catch {
    return workingConditions;
  }
}

async function loadOrg(): Promise<OpenOrgDivision[]> {
  if (!dabosConfigured()) return [];
  try {
    const sql = getDabosSql();
    const divs = (await sql`SELECT id, operational_name FROM divisions ORDER BY id`) as {
      id: string;
      operational_name: string;
    }[];
    const depts = (await sql`
      SELECT id, division_id, legacy_name, operational_name
      FROM departments
      ORDER BY (substring(id from 5))::int
    `) as {
      id: string;
      division_id: string;
      legacy_name: string;
      operational_name: string;
    }[];
    return divs.map((d) => ({
      ...d,
      departments: depts.filter((x) => x.division_id === d.id),
    }));
  } catch {
    return [];
  }
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEPT_SET = new Set<string>(DEPT_ORDER);
const DIV_SET = new Set<string>(BOARD_DIVISION_ORDER);

function parseDept(raw: string | undefined): OpenLoopDept | undefined {
  if (!raw) return undefined;
  const id = raw.trim();
  return DEPT_SET.has(id) ? (id as OpenLoopDept) : undefined;
}

function parseDiv(raw: string | undefined): BoardDivisionId | undefined {
  if (!raw) return undefined;
  const id = raw.trim();
  return DIV_SET.has(id) ? (id as BoardDivisionId) : undefined;
}

type PageProps = {
  searchParams: Promise<{ aq?: string; dept?: string; div?: string }>;
};

export default async function DabosOpenLoopsPage({ searchParams }: PageProps) {
  const { aq, dept: deptRaw, div: divRaw } = await searchParams;
  if (aq && UUID_RE.test(aq)) {
    redirect(`/dabos/approvals/${aq.toLowerCase()}`);
  }

  const filterDept = parseDept(deptRaw);
  const filterDiv = parseDiv(divRaw);

  const [data, ageBoard, workingConditions, org] = await Promise.all([
    getLiveOpenLoops().catch(() => ({ ...getOpenLoopsSnapshot(), live: false as const })),
    getLiveDivisionAgeBoard().catch(() => emptyDivisionAgeBoard()),
    loadWorkingConditions(),
    loadOrg(),
  ]);

  return (
    <main className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <OpenLoopsBoard
        data={data}
        live={data.live}
        org={org}
        workingConditions={workingConditions}
        filterDept={filterDept}
        filterDiv={filterDiv}
        ageBoard={<DivisionAgeBoardPanel board={ageBoard} highlightDiv={filterDiv} />}
      />
    </main>
  );
}
