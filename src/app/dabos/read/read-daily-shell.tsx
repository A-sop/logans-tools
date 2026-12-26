'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type RefObject } from 'react';

import { deptNumberLabel } from '@/lib/dabos/org-board-config';
import type { OrgBoardDepartment } from '@/components/dabos/org-board/division-column';

import { ReadPrompt, type ReadPromptHandle } from '@/app/dabos/read/read-prompt';
import { ReadSidebar } from '@/app/dabos/read/read-sidebar';
import { ReadVentureSwitcher, type VentureContext } from '@/app/dabos/read/read-venture-switcher';
import { ReadQuarterGrids } from '@/app/dabos/read/read-quarter-grid';
import { ReadDivisionChart } from '@/app/dabos/read/read-division-chart';
import {
  READ_PALETTE,
  deptStatHoldStatus,
  formatStatValue,
  statLine,
  type ReadAdCouncilCard,
  type ReadDivisionBlock,
  type ReadPagePayload,
  type ReadTaskRow,
  type ReadVenturePane,
} from '@/app/dabos/read/read-live-types';
import { humanStatLabel } from '@/app/dabos/read/read-metric-labels';
import { DebtOutKpisLive } from '@/components/dabos/debt-out-kpis-live';

const C = READ_PALETTE;

const STAMP = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin',
  day: 'numeric',
  month: 'short',
});

function taskStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return STAMP.format(d);
}

function TaskColumn({ title, rows }: { title: string; rows: ReadTaskRow[] }) {
  return (
    <div
      className="flex min-h-0 flex-col border"
      style={{ borderColor: C.border, backgroundColor: '#1f2328' }}
    >
      <h3
        className="shrink-0 border-b px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#8e8e8e]"
        style={{ borderColor: C.border }}
      >
        {title}
      </h3>
      <div className="h-[200px] overflow-y-auto px-2 py-2">
        {rows.length === 0 ? (
          <p className="text-sm text-[#8e8e8e]">None</p>
        ) : (
          <ul className="space-y-2 text-sm text-[#d8d9da]">
            {rows.map((row) => (
              <li key={row.id} className="leading-snug">
                <p suppressHydrationWarning>{row.title}</p>
                <p className="text-xs tabular-nums text-[#8e8e8e]" suppressHydrationWarning>
                  {taskStamp(row.dateIso)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function DeptRow({
  dept,
  selected,
}: {
  dept: OrgBoardDepartment;
  selected: boolean;
}) {
  const hold = deptStatHoldStatus(dept);
  const statColor = hold === 'green' ? C.green : hold === 'red' ? C.red : C.text;
  const n = deptNumberLabel(dept.id).replace(/^Department\s*/i, '');

  return (
    <div
      id={`dept-${dept.id}`}
      className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b py-2 last:border-0"
      style={{
        borderColor: `${C.border}80`,
        backgroundColor: selected ? '#252a30' : 'transparent',
      }}
    >
      <div className="min-w-0">
        <Link
          href={`/dabos/depts/${dept.id}`}
          className="text-sm font-medium text-[#d8d9da] underline-offset-2 hover:underline"
        >
          {n} {dept.operational_name}
        </Link>
      </div>
      <p className="text-right text-xs tabular-nums" style={{ color: statColor }}>
        {statLine(dept.stat)}
      </p>
    </div>
  );
}

export function DivisionWorkflowColumns({
  columns,
}: {
  columns: ReadPagePayload['divisionBlocks'][0]['columns'];
}) {
  return (
    <div className="mt-4 grid gap-2 sm:grid-cols-3" aria-label="Division workflow">
      <TaskColumn title="In" rows={columns.in} />
      <TaskColumn title="Working" rows={columns.working} />
      <TaskColumn title="Out" rows={columns.out} />
    </div>
  );
}

function DivisionReadSection({ div }: { div: ReadDivisionBlock }) {
  const primary = div.series[0];
  const headerStatColor =
    primary && !primary.holdGreen ? C.red : primary?.holdGreen ? C.green : C.muted;

  return (
    <section
      id={`read-div-${div.divisionId}`}
      className="scroll-mt-4 border px-4 py-4"
      style={{ borderColor: C.border, backgroundColor: '#1f2328' }}
    >
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">
          {div.divisionNumber} {div.operationalName}
        </h2>
        {primary?.chartPoints.length ? (
          <span className="text-xs tabular-nums" style={{ color: headerStatColor }}>
            {humanStatLabel(primary.metricKey)}{' '}
            {formatStatValue(primary.chartPoints[primary.chartPoints.length - 1]!.value)}
          </span>
        ) : null}
      </header>
      {div.vfpDescription ? (
        <p className="mt-1 max-w-2xl text-sm leading-snug text-[#8e8e8e] line-clamp-2">
          {div.vfpDescription}
        </p>
      ) : null}

      {div.series.length > 0 ? (
        <>
          <ReadQuarterGrids series={div.series} />
          <ReadDivisionChart series={div.series} />
        </>
      ) : (
        <p className="mt-3 text-sm text-[#8e8e8e]">No series yet</p>
      )}

      {div.departments.length > 0 ? (
        <div className="mt-4 border-t pt-3" style={{ borderColor: C.border }}>
          {div.departments.map((dept) => (
            <DeptRow key={dept.id} dept={dept} selected={false} />
          ))}
        </div>
      ) : null}

      <DivisionWorkflowColumns columns={div.columns} />
    </section>
  );
}

function VentureReadMain({
  venture,
  weekLabel,
  loopsLive,
  summaryAnswer,
  promptRef,
}: {
  venture: ReadVenturePane;
  weekLabel: string;
  loopsLive: boolean;
  summaryAnswer: string;
  promptRef: RefObject<ReadPromptHandle | null>;
}) {
  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <p className="mb-3 text-xs text-[#8e8e8e]">
        {venture.label} read · {weekLabel}
        {!loopsLive ? ' · open-loop counts offline' : ''}
      </p>

      <ReadPrompt ref={promptRef} summaryAnswer={summaryAnswer} compact />

      <header className="mt-6 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{venture.label}</h1>
        <p className="text-sm text-[#8e8e8e]">{venture.tagline}</p>
        <p className="tabular-nums text-xs text-[#8e8e8e]">
          {venture.openLoopCount === null
            ? 'Counts when wired'
            : `${venture.openLoopCount} open loop${venture.openLoopCount === 1 ? '' : 's'} on venture departments`}
        </p>
      </header>

      <div className="mt-8 space-y-10">
        {venture.divisionBlocks.length === 0 ? (
          <p className="text-sm text-[#8e8e8e]">No venture divisions on file for this lane yet.</p>
        ) : (
          venture.divisionBlocks.map((div) => (
            <DivisionReadSection key={div.divisionId} div={div} />
          ))
        )}
      </div>
    </main>
  );
}

function AdCouncilSection({ card }: { card: ReadAdCouncilCard }) {
  return (
    <section
      id="read-ad-council"
      className="scroll-mt-4 border px-4 py-4"
      style={{ borderColor: C.border, backgroundColor: '#1f2328' }}
    >
      <h2 className="text-lg font-semibold tracking-tight">{card.title}</h2>
      <p className="mt-1 text-sm leading-snug text-[#8e8e8e]">
        Program clearance — week close / plan sessions in Neon (not a division GDS).
      </p>
      {card.sessionWeekId ? (
        <p className="mt-2 text-xs text-[#8e8e8e]">
          Latest session: <span className="text-[#d8d9da]">{card.sessionWeekId}</span>
          {card.purpose ? ` · ${card.purpose.replace(/_/g, ' ')}` : ''}
          {card.decisionCount > 0
            ? ` · ${card.decisionCount} live decision${card.decisionCount === 1 ? '' : 's'}`
            : ' · no live decisions yet'}
        </p>
      ) : (
        <p className="mt-2 text-sm text-[#8e8e8e]">No Ad Council session on file for this stat week.</p>
      )}
      {card.series.length > 0 ? (
        <>
          <ReadQuarterGrids series={card.series} />
          <ReadDivisionChart series={card.series} />
        </>
      ) : (
        <p className="mt-3 text-sm text-[#8e8e8e]">No stat series on the council body.</p>
      )}
    </section>
  );
}

export function ReadDailyShell({
  data,
  initialVenture = 'dabos',
}: {
  data: ReadPagePayload;
  initialVenture?: VentureContext;
}) {
  const promptRef = useRef<ReadPromptHandle>(null);
  const [venture, setVenture] = useState<VentureContext>(initialVenture);

  useEffect(() => {
    const id = window.location.hash.replace(/^#/, '');
    if (!id) return;
    document.getElementById(id)?.scrollIntoView({ block: 'start' });
  }, []);

  const showDabos = venture === 'dabos';
  const venturePane =
    venture === 'dabos' ? null : (data.ventures.find((v) => v.id === venture) ?? null);

  return (
    <div
      className="fixed inset-0 z-[200] flex flex-col overflow-hidden font-sans"
      style={{ backgroundColor: C.bg, color: C.text }}
    >
      <div className="min-h-0 flex flex-1 flex-col md:flex-row">
        {showDabos ? (
          <ReadSidebar
            divisions={data.divisionBlocks}
            showAdCouncil={Boolean(data.adCouncil)}
          />
        ) : null}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <ReadVentureSwitcher value={venture} onChange={setVenture} />

          <div className="min-h-0 flex-1 overflow-y-auto">
            {showDabos ? (
              <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
                <p className="mb-3 text-xs text-[#8e8e8e]">
                  Live org read · {data.weekLabel}
                  {!data.loopsLive ? ' · open-loop counts offline' : ''}
                </p>

                <ReadPrompt ref={promptRef} summaryAnswer={data.summaryAnswer} compact />

                <DebtOutKpisLive initial={data.outKpis} borderColor={C.border} />

                <div className="space-y-10">
                  {data.adCouncil ? <AdCouncilSection card={data.adCouncil} /> : null}

                  {data.divisionBlocks.map((div) => (
                    <DivisionReadSection key={div.divisionId} div={div} />
                  ))}
                </div>
              </main>
            ) : venturePane ? (
              <VentureReadMain
                venture={venturePane}
                weekLabel={data.weekLabel}
                loopsLive={data.loopsLive}
                summaryAnswer={data.summaryAnswer}
                promptRef={promptRef}
              />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReadLiveView({
  data,
  initialVenture = 'dabos',
}: {
  data: ReadPagePayload;
  initialVenture?: VentureContext;
}) {
  return <ReadDailyShell data={data} initialVenture={initialVenture} />;
}