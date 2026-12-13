'use client';

import { useRouter } from 'next/navigation';

import { ReadQuarterGrids } from '@/app/dabos/read/read-quarter-grid';
import { ReadDivisionChart } from '@/app/dabos/read/read-division-chart';
import { DivisionWorkflowColumns } from '@/app/dabos/read/read-daily-shell';
import { ReadSidebar } from '@/app/dabos/read/read-sidebar';
import {
  READ_PALETTE,
  type ReadDivisionBlock,
  type ReadDivisionStatSeriesClient,
  type ReadWorkflowColumns,
} from '@/app/dabos/read/read-live-types';
import { ReadVentureSwitcher, type VentureContext } from '@/app/dabos/read/read-venture-switcher';

const C = READ_PALETTE;

export type ReadHelperCard = {
  departmentId: string;
  numberLabel: string;
  operationalName: string;
  series: ReadDivisionStatSeriesClient[];
};

export function ReadDivisionView({
  tree,
  divisionId,
  divisionNumber,
  operationalName,
  vfp,
  mainStatLabel,
  mainStatValue,
  mainHoldGreen,
  weekLabel,
  helpers,
  columns,
  showAdCouncil,
}: {
  tree: ReadDivisionBlock[];
  divisionId: string;
  divisionNumber: string;
  operationalName: string;
  vfp: string | null;
  mainStatLabel: string | null;
  mainStatValue: string | null;
  mainHoldGreen: boolean;
  weekLabel: string;
  helpers: ReadHelperCard[];
  columns: ReadWorkflowColumns;
  showAdCouncil: boolean;
}) {
  const router = useRouter();

  return (
    <div
      className="fixed inset-0 z-[200] flex flex-col overflow-hidden font-sans"
      style={{ backgroundColor: C.bg, color: C.text }}
    >
      <div className="min-h-0 flex flex-1 flex-col md:flex-row">
        <ReadSidebar divisions={tree} activeDivisionId={divisionId} showAdCouncil={showAdCouncil} />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <ReadVentureSwitcher
            value="dabos"
            onChange={(next: VentureContext) => {
              if (next === 'dabos') router.push('/dabos/read');
              else router.push(`/dabos/read?venture=${next}`);
            }}
          />
          <div className="min-h-0 flex-1 overflow-y-auto">
            <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
              <p className="mb-3 text-xs text-[#8e8e8e]">
                {divisionNumber} {operationalName} · helper stats · {weekLabel}
              </p>
              <header>
                <h1 className="text-lg font-semibold tracking-tight">
                  {divisionNumber} {operationalName}
                </h1>
                {vfp ? (
                  <p className="mt-1 max-w-2xl text-sm leading-snug text-[#8e8e8e]">{vfp}</p>
                ) : null}
                {mainStatLabel && mainStatValue ? (
                  <p className="mt-2 text-xs tabular-nums" style={{ color: mainHoldGreen ? C.green : C.red }}>
                    Main stat · {mainStatLabel} {mainStatValue}
                  </p>
                ) : null}
              </header>

              <div className="mt-6 space-y-6">
                {helpers.map((card) => (
                  <section
                    key={card.departmentId}
                    id={`dept-${card.departmentId}`}
                    className="scroll-mt-4 border px-4 py-4"
                    style={{ borderColor: C.border, backgroundColor: '#1f2328' }}
                  >
                    <h2 className="text-base font-semibold">
                      {card.numberLabel} {card.operationalName}
                    </h2>
                    {card.series.length === 0 ? (
                      <p className="mt-3 text-sm text-[#8e8e8e]">No helper stat on this department.</p>
                    ) : (
                      <>
                        <ReadQuarterGrids series={card.series} />
                        <ReadDivisionChart series={card.series} />
                      </>
                    )}
                  </section>
                ))}
              </div>

              <DivisionWorkflowColumns columns={columns} />
            </main>
          </div>
        </div>
      </div>
    </div>
  );
}
