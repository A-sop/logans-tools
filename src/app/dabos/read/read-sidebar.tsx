'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { deptNumberLabel } from '@/lib/dabos/org-board-config';

import { READ_PALETTE, type ReadDivisionBlock } from '@/app/dabos/read/read-live-types';

const RAIL_BG = '#12151a';
const RAIL_BORDER = '#2c3235';

type DivisionNav = ReadDivisionBlock;

function matchesNeedle(text: string, needle: string): boolean {
  return text.toLowerCase().includes(needle);
}

export function ReadSidebar({
  divisions,
  activeDivisionId,
  showAdCouncil,
}: {
  divisions: DivisionNav[];
  activeDivisionId?: string | null;
  showAdCouncil: boolean;
}) {
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(() =>
    new Set(activeDivisionId ? [activeDivisionId] : divisions.map((d) => d.divisionId))
  );

  const needle = search.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!needle) return divisions;
    return divisions
      .map((motion) => {
        const divHay = `${motion.divisionNumber} ${motion.operationalName}`;
        const divMatch = matchesNeedle(divHay, needle);
        const depts = motion.departments.filter((dept) => {
          const n = deptNumberLabel(dept.id).replace(/^Department\s*/i, '');
          return (
            divMatch ||
            matchesNeedle(`${n} ${dept.operational_name}`, needle) ||
            matchesNeedle(dept.id, needle)
          );
        });
        if (divMatch) return motion;
        if (depts.length > 0) return { ...motion, departments: depts };
        return null;
      })
      .filter(Boolean) as DivisionNav[];
  }, [divisions, needle]);

  const toggleDiv = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <aside
      className="flex w-full shrink-0 flex-col border-b md:h-full md:w-56 md:border-b-0 md:border-r lg:w-60"
      style={{ backgroundColor: RAIL_BG, borderColor: RAIL_BORDER }}
      aria-label="Division tree"
    >
      <div className="p-2">
        <input
          type="search"
          placeholder="Filter divisions & depts…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-md border px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-[#73bf69]"
          style={{
            backgroundColor: '#1f2328',
            borderColor: RAIL_BORDER,
            color: READ_PALETTE.text,
          }}
        />
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto px-1 pb-2 text-sm">
        {filtered.map((div) => {
          const isOpen = expanded.has(div.divisionId) || Boolean(needle);
          const divActive = activeDivisionId === div.divisionId;
          return (
            <li key={div.divisionId} className="mb-0.5">
              <div className="flex items-center gap-0.5 rounded hover:bg-[#252a30]">
                <button
                  type="button"
                  className="w-5 shrink-0 py-1 text-center text-xs"
                  style={{ color: READ_PALETTE.muted }}
                  aria-expanded={isOpen}
                  aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${div.operationalName}`}
                  onClick={() => {
                    if (!needle) toggleDiv(div.divisionId);
                  }}
                >
                  {isOpen ? '▼' : '▶'}
                </button>
                <Link
                  href={`/dabos/read/div/${div.divisionId}`}
                  className="min-w-0 flex-1 truncate py-1 pr-1 text-left font-medium"
                  style={{
                    color: divActive ? READ_PALETTE.green : READ_PALETTE.text,
                  }}
                >
                  {div.divisionNumber} {div.operationalName}
                </Link>
              </div>
              {isOpen ? (
                <ul className="ml-5 border-l pl-2" style={{ borderColor: RAIL_BORDER }}>
                  {div.departments.map((dept) => {
                    const n = deptNumberLabel(dept.id).replace(/^Department\s*/i, '');
                    return (
                      <li key={dept.id}>
                        <Link
                          href={`/dabos/read/div/${div.divisionId}#dept-${dept.id}`}
                          className="block rounded py-1 pl-1 hover:bg-[#252a30]"
                          style={{ color: READ_PALETTE.muted }}
                        >
                          {n} {dept.operational_name}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </li>
          );
        })}
        {showAdCouncil ? (
          <li className="mt-2 border-t pt-2" style={{ borderColor: RAIL_BORDER }}>
            <Link
              href="/dabos/read#read-ad-council"
              className="block rounded px-1 py-1 font-medium hover:bg-[#252a30]"
              style={{ color: READ_PALETTE.muted }}
            >
              Ad Council
            </Link>
          </li>
        ) : null}
      </ul>
      <div
        className="shrink-0 border-t p-2"
        style={{ borderColor: RAIL_BORDER, backgroundColor: RAIL_BG }}
      >
        <Link
          href="/dabos/board"
          className="block rounded-md border px-2 py-2 text-center text-xs font-medium hover:bg-[#252a30]"
          style={{ borderColor: RAIL_BORDER, color: READ_PALETTE.green }}
        >
          Org board
        </Link>
      </div>
    </aside>
  );
}