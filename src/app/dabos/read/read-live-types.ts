import type { BoardChartPoint } from '@/lib/dabos/board-charts';
import type { BoardDivisionId } from '@/lib/dabos/org-board-config';
import type { OrgBoardDepartment } from '@/components/dabos/org-board/division-column';
import { humanStatLabel } from '@/app/dabos/read/read-metric-labels';
import type { BoardStatSnapshot } from '@/lib/dabos/condition-display';

export const READ_PALETTE = {
  bg: '#181b1f',
  text: '#d8d9da',
  muted: '#8e8e8e',
  border: '#2c3235',
  green: '#73bf69',
  red: '#f2495c',
  cellFilled: '#73bf69',
  cellMiss: '#2c3235',
} as const;

export type FigureStatus = 'green' | 'red' | 'neutral';

export type DayCell = {
  date: string;
  weekday: string;
  status: 'green' | 'red' | 'empty';
  value: number | null;
};

export type TwelveWeekColumn = {
  year: number;
  week: number;
  weekLabel: string;
  days: DayCell[];
  weeklyOnly: boolean;
  weeklyTotal: number | null;
};

export type ReadTaskRow = {
  id: string;
  title: string;
  dateIso: string;
};

export type ReadDivisionStatSeriesClient = {
  metricKey: string;
  chartPoints: BoardChartPoint[];
  holdGreen: boolean;
  hasHistory: boolean;
  weekGrid: TwelveWeekColumn[];
};

export type ReadWorkflowColumns = {
  in: ReadTaskRow[];
  working: ReadTaskRow[];
  out: ReadTaskRow[];
};

export type ReadDivisionBlock = {
  divisionId: string;
  divisionNumber: string;
  operationalName: string;
  vfpDescription: string | null;
  climbLag: boolean;
  series: ReadDivisionStatSeriesClient[];
  departments: OrgBoardDepartment[];
  columns: ReadWorkflowColumns;
};

export type ReadAdCouncilCard = {
  title: string;
  sessionWeekId: string | null;
  purpose: string | null;
  decisionCount: number;
  series: ReadDivisionStatSeriesClient[];
};

export type ReadVentureId = 'proviso' | 'gfp' | 'ldw' | 'consulting';

export type ReadVenturePane = {
  id: ReadVentureId;
  label: string;
  tagline: string;
  openLoopCount: number | null;
  divisionBlocks: ReadDivisionBlock[];
  divisionOrder: BoardDivisionId[];
};

export const READ_DIVISION_SIDEBAR_ORDER: BoardDivisionId[] = [
  'Div7',
  'Div1',
  'Div2',
  'Div3',
  'Div4',
  'Div5',
  'Div6',
];

export type ReadOutKpis = {
  payNow: number;
  namedStack: number;
  asOf: string;
  source: 'csv' | 'neon';
};

export type ReadPagePayload = {
  summaryAnswer: string;
  weekLabel: string;
  divisionBlocks: ReadDivisionBlock[];
  divisionOrder: BoardDivisionId[];
  statYear: number;
  referenceWeek: number;
  ventures: ReadVenturePane[];
  loopsLive: boolean;
  adCouncil: ReadAdCouncilCard | null;
  outKpis: ReadOutKpis | null;
};

export function deptStatHoldStatus(dept: OrgBoardDepartment): FigureStatus {
  if (dept.climbLag) return 'red';
  if (!dept.stat || dept.stat.point_count < 3) return 'red';
  return 'green';
}

export function formatStatValue(value: number): string {
  if (Math.abs(value) >= 1000) return value.toLocaleString('en-DE', { maximumFractionDigits: 0 });
  if (Math.abs(value) < 10 && value % 1 !== 0) return value.toFixed(2);
  return String(Math.round(value * 100) / 100);
}

export function statLine(stat: BoardStatSnapshot | null): string {
  if (!stat) return 'No emit this week';
  return `${humanStatLabel(stat.metric_key)} = ${formatStatValue(stat.value)} · CW${stat.calendar_week} · ${stat.point_count}/3 pts`;
}