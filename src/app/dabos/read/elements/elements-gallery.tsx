'use client';

import { useId, useMemo, useState } from 'react';

import { READ_PALETTE } from '@/app/dabos/read/read-live-types';
import { cn } from '@/lib/utils';

const GROUND = READ_PALETTE.bg;
const CARD = '#22262c';
const CARD_BORDER = READ_PALETTE.border;
const TEXT = READ_PALETTE.text;
const MUTED = READ_PALETTE.muted;
const GREEN = READ_PALETTE.green;
const RED = READ_PALETTE.red;
const RAIL = '#12151a';

const VENTURES = [
  'Proviso',
  'GFP',
  'loganwilliams.com',
  'Consulting und More',
] as const;

const SWITCHER_OPTIONS = ['DABOS', ...VENTURES] as const;
type SwitcherOption = (typeof SWITCHER_OPTIONS)[number];

const LINKS_BY_SWITCHER: Record<SwitcherOption, string[]> = {
  DABOS: ['Org board (sample)', 'Open loops (sample)', 'Conditions (sample)'],
  Proviso: ['Cases (sample)', 'Proviso stats (sample)', 'Proviso ingest (sample)'],
  GFP: ['Finanztipps (sample)', 'Prospects (sample)', 'GFP pipeline (sample)'],
  'loganwilliams.com': ['Insights (sample)', 'Content plan (sample)', 'SEO queue (sample)'],
  'Consulting und More': ['Engagements (sample)', 'Invoices (sample)', 'Time log (sample)'],
};

const DIVISIONS: { name: string; depts: string[] }[] = [
  {
    name: 'Communications',
    depts: ['Dept 1 Intake', 'Dept 2 Coordination', 'Dept 3 Ethics'],
  },
  {
    name: 'Dissemination',
    depts: ['Dept 6 Audience', 'Dept 7 Publications'],
  },
  {
    name: 'Treasury',
    depts: ['Dept 8 Finance', 'Dept 9 Assets'],
  },
  {
    name: 'Technical',
    depts: ['Dept 10 Design', 'Dept 11 Engineering'],
  },
  {
    name: 'Qualification',
    depts: ['Dept 12 Training', 'Dept 13 Inspection'],
  },
  {
    name: 'Public',
    depts: ['Dept 14 Quality', 'Dept 15 Stats'],
  },
  {
    name: 'Executive',
    depts: ['Dept 20 Organizing', 'Dept 21 Executive Director'],
  },
];

const SEARCH_ITEMS = [
  ...VENTURES.map((v) => ({ kind: 'venture' as const, label: v })),
  ...DIVISIONS.flatMap((d) => [
    { kind: 'division' as const, label: d.name },
    ...d.depts.map((dept) => ({ kind: 'department' as const, label: dept })),
  ]),
];

const SAMPLE_COLUMN_ROWS = {
  needsYou: ['Stat line late (SAMPLE)', 'Receipt overdue (SAMPLE)'],
  inProgress: ['Board wiring (SAMPLE)', 'Harness doc pass (SAMPLE)'],
  due: ['Weekly close inputs (SAMPLE)', 'Hat receipt batch (SAMPLE)'],
};

const SAMPLE_DEPT_GRID = [
  { name: 'Dept 1 Intake', stat: 'particles = 12 · SAMPLE', open: 2, status: 'green' as const },
  { name: 'Dept 8 Finance', stat: 'emit = 0.8 · SAMPLE', open: 5, status: 'red' as const },
  { name: 'Dept 15 Stats', stat: 'points = 3/3 · SAMPLE', open: 0, status: 'green' as const },
  { name: 'Dept 21 Executive Director', stat: 'sessions = 4 · SAMPLE', open: 1, status: 'green' as const },
];

function SampleTag({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
        className
      )}
      style={{ background: '#2c3235', color: MUTED }}
    >
      Sample
    </span>
  );
}

function SpecimenBlock({
  n,
  title,
  description,
  children,
}: {
  n: number;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className="w-full rounded-lg border p-4 sm:p-6"
      style={{ background: CARD, borderColor: CARD_BORDER }}
    >
      <h2 className="text-base font-semibold sm:text-lg" style={{ color: TEXT }}>
        {n} · {title}
      </h2>
      <p className="mt-1 text-sm" style={{ color: MUTED }}>
        {description}
      </p>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function AccordionSpecimen() {
  const [open, setOpen] = useState<Set<'ventures' | 'divisions'>>(new Set());

  const toggle = (key: 'ventures' | 'divisions') => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <NarrowRail>
      {(['ventures', 'divisions'] as const).map((group) => {
        const isOpen = open.has(group);
        const label = group === 'ventures' ? 'Ventures' : 'Divisions';
        const items = group === 'ventures' ? VENTURES : DIVISIONS.map((d) => d.name);
        const panelId = `acc-${group}`;
        return (
          <div key={group} className="border-b" style={{ borderColor: CARD_BORDER }}>
            <button
              type="button"
              className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium hover:bg-[#252a30]"
              style={{ color: TEXT }}
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => toggle(group)}
            >
              {label}
              <span className="text-xs" style={{ color: MUTED }}>
                {isOpen ? '−' : '+'}
              </span>
            </button>
            {isOpen ? (
              <ul id={panelId} className="pb-2 pl-2">
                {items.map((item) => (
                  <li key={item}>
                    <button
                      type="button"
                      className="block w-full rounded px-3 py-1.5 text-left text-sm hover:bg-[#252a30]"
                      style={{ color: MUTED }}
                    >
                      {item}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}
    </NarrowRail>
  );
}

function NarrowRail({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="w-full max-w-[200px] overflow-hidden rounded-md border"
      style={{ background: RAIL, borderColor: CARD_BORDER }}
    >
      {children}
    </div>
  );
}

function PopOpenMenuSpecimen() {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string>('Ventures');
  const listId = useId();

  return (
    <div className="relative inline-block">
      <button
        type="button"
        id={listId + '-btn'}
        className="rounded-md border px-3 py-2 text-sm font-medium"
        style={{ borderColor: CARD_BORDER, color: TEXT, background: RAIL }}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
      >
        {picked}
      </button>
      {open ? (
        <ul
          id={listId}
          role="menu"
          className="absolute left-0 top-full z-10 mt-1 min-w-[200px] rounded-md border py-1 shadow-lg"
          style={{ background: CARD, borderColor: CARD_BORDER }}
        >
          {VENTURES.map((v) => (
            <li key={v} role="none">
              <button
                type="button"
                role="menuitem"
                className="block w-full px-3 py-2 text-left text-sm hover:bg-[#2c3235]"
                style={{ color: TEXT }}
                onClick={() => {
                  setPicked(v);
                  setOpen(false);
                }}
              >
                {v}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function FlyoutSpecimen() {
  const [flyoutOpen, setFlyoutOpen] = useState(false);

  return (
    <div className="flex items-start gap-0">
      <div
        className="w-[140px] shrink-0 rounded-l-md border border-r-0 py-2"
        style={{ background: RAIL, borderColor: CARD_BORDER }}
      >
        <button
          type="button"
          className={cn(
            'block w-full px-3 py-2 text-left text-sm font-medium',
            flyoutOpen && 'bg-[#252a30]'
          )}
          style={{ color: TEXT }}
          aria-expanded={flyoutOpen}
          onClick={() => setFlyoutOpen((o) => !o)}
        >
          Ventures
        </button>
      </div>
      {flyoutOpen ? (
        <div
          className="min-w-[180px] rounded-r-md border py-2"
          style={{ background: CARD, borderColor: CARD_BORDER }}
        >
          {VENTURES.map((v) => (
            <button
              key={v}
              type="button"
              className="block w-full px-3 py-1.5 text-left text-sm hover:bg-[#2c3235]"
              style={{ color: MUTED }}
              onClick={() => setFlyoutOpen(false)}
            >
              {v}
            </button>
          ))}
        </div>
      ) : (
        <div
          className="flex h-[88px] w-8 items-center justify-center rounded-r-md border border-l-0 text-xs"
          style={{ borderColor: CARD_BORDER, color: MUTED }}
        >
          →
        </div>
      )}
    </div>
  );
}

function SwitcherSpecimen() {
  const [pick, setPick] = useState<SwitcherOption>('DABOS');
  const links = LINKS_BY_SWITCHER[pick];

  return (
    <div className="flex max-w-xs flex-col gap-3 sm:flex-row">
      <div
        className="w-full shrink-0 rounded-md border p-3 sm:w-[200px]"
        style={{ background: RAIL, borderColor: CARD_BORDER }}
      >
        <label className="mb-1 block text-xs font-medium" style={{ color: MUTED }}>
          Context
        </label>
        <select
          className="w-full rounded border px-2 py-1.5 text-sm"
          style={{
            background: CARD,
            borderColor: CARD_BORDER,
            color: TEXT,
          }}
          value={pick}
          onChange={(e) => setPick(e.target.value as SwitcherOption)}
        >
          {SWITCHER_OPTIONS.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        <p className="mt-2 text-[11px]" style={{ color: MUTED }}>
          Links below switch with selection ({pick})
        </p>
        <ul className="mt-3 space-y-1 border-t pt-2" style={{ borderColor: CARD_BORDER }}>
          {links.map((link) => (
            <li key={link}>
              <span className="text-sm underline decoration-dotted" style={{ color: GREEN }}>
                {link}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function TreeSpecimen() {
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['Communications']));

  const toggleDiv = (name: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  return (
    <ul className="max-w-sm space-y-0.5 text-sm" style={{ color: TEXT }}>
      {DIVISIONS.map((div) => {
        const isOpen = expanded.has(div.name);
        return (
          <li key={div.name}>
            <button
              type="button"
              className="flex w-full items-center gap-1 rounded px-1 py-1 text-left font-medium hover:bg-[#2c3235]"
              onClick={() => toggleDiv(div.name)}
            >
              <span className="w-4 text-xs" style={{ color: MUTED }}>
                {isOpen ? '▼' : '▶'}
              </span>
              {div.name}
            </button>
            {isOpen ? (
              <ul className="ml-5 border-l pl-2" style={{ borderColor: CARD_BORDER }}>
                {div.depts.map((dept) => (
                  <li key={dept}>
                    <button
                      type="button"
                      className="block w-full rounded py-1 pl-1 text-left hover:bg-[#2c3235]"
                      style={{ color: MUTED }}
                    >
                      {dept}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function SearchRailSpecimen() {
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return SEARCH_ITEMS.slice(0, 10);
    return SEARCH_ITEMS.filter((item) => item.label.toLowerCase().includes(needle)).slice(0, 12);
  }, [q]);

  return (
    <div
      className="w-full max-w-[240px] rounded-md border p-2"
      style={{ background: RAIL, borderColor: CARD_BORDER }}
    >
      <input
        type="search"
        placeholder="Filter departments…"
        className="w-full rounded border px-2 py-1.5 text-sm"
        style={{
          background: CARD,
          borderColor: CARD_BORDER,
          color: TEXT,
        }}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <ul className="mt-2 max-h-[160px] space-y-0.5 overflow-y-auto">
        {filtered.map((item) => (
          <li key={`${item.kind}-${item.label}`}>
            <button
              type="button"
              className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-[#252a30]"
              style={{ color: MUTED }}
            >
              {item.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AskLineSpecimen() {
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <form
      className="max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg('Sample. No model on this page.');
      }}
    >
      <input
        type="text"
        name="ask"
        placeholder="Ask how the org is doing"
        className="w-full rounded-md border px-3 py-2 text-sm"
        style={{
          background: CARD,
          borderColor: CARD_BORDER,
          color: TEXT,
        }}
      />
      {msg ? (
        <p className="mt-2 text-sm" style={{ color: MUTED }} role="status">
          {msg}
        </p>
      ) : null}
    </form>
  );
}

function BigNumbersSpecimen() {
  const items = [
    { label: 'Condition', value: 'Normal', status: 'green' as const, cap: 'SAMPLE' },
    { label: 'Needs you', value: '3', status: 'neutral' as const, cap: 'SAMPLE' },
    { label: 'Posts this week', value: '2/2', status: 'green' as const, cap: 'SAMPLE' },
    { label: 'Calls this week', value: '1/4', status: 'red' as const, cap: 'SAMPLE' },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-md border p-3 text-center"
          style={{ borderColor: CARD_BORDER, background: GROUND }}
        >
          <div
            className="text-2xl font-bold tabular-nums"
            style={{
              color:
                item.status === 'green' ? GREEN : item.status === 'red' ? RED : TEXT,
            }}
          >
            {item.value}
          </div>
          <div className="mt-1 text-xs font-medium" style={{ color: MUTED }}>
            {item.label}
          </div>
          <div className="mt-1 text-[10px]" style={{ color: MUTED }}>
            {item.cap}
          </div>
        </div>
      ))}
    </div>
  );
}

function ThreeColumnsSpecimen() {
  const cols = [
    { key: 'needsYou', title: 'Needs you' },
    { key: 'inProgress', title: 'In progress' },
    { key: 'due', title: 'Due' },
  ] as const;

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {cols.map((col) => (
        <div
          key={col.key}
          className="rounded-md border p-3"
          style={{ borderColor: CARD_BORDER, background: GROUND }}
        >
          <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: MUTED }}>
            {col.title} <SampleTag className="ml-1 align-middle" />
          </h3>
          <ul className="mt-2 space-y-2">
            {SAMPLE_COLUMN_ROWS[col.key].map((title) => (
              <li
                key={title}
                className="rounded border px-2 py-2 text-sm"
                style={{ borderColor: CARD_BORDER, color: TEXT }}
              >
                {title}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function YearSquaresSpecimen() {
  const weeks = 13;
  const postsFilled = [0, 1, 2, 4, 5, 6, 8, 9, 10, 11];
  const callsFilled = [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11];
  const callsRed = 4;

  const row = (label: string, filled: number[], redAt?: number) => (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-14 shrink-0 text-xs font-medium" style={{ color: MUTED }}>
        {label}
      </span>
      <div className="flex flex-wrap gap-1">
        {Array.from({ length: weeks }, (_, i) => {
          const on = filled.includes(i);
          const isRed = redAt === i;
          let bg: string = READ_PALETTE.cellMiss;
          if (on) bg = isRed ? RED : GREEN;
          return (
            <div
              key={i}
              title={`Week ${i + 1} · SAMPLE`}
              className="size-3 rounded-sm"
              style={{ background: bg }}
            />
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      {row('Posts', postsFilled)}
      {row('Calls', callsFilled, callsRed)}
      <p className="text-xs" style={{ color: MUTED }}>
        SAMPLE — not live history
      </p>
    </div>
  );
}

function DeptStatGridSpecimen() {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[320px] text-left text-sm">
        <thead>
          <tr className="border-b text-xs uppercase tracking-wide" style={{ borderColor: CARD_BORDER, color: MUTED }}>
            <th className="pb-2 pr-3 font-medium">Department</th>
            <th className="pb-2 pr-3 font-medium">Stat line</th>
            <th className="pb-2 pr-3 font-medium">Open</th>
            <th className="pb-2 font-medium">Hold</th>
          </tr>
        </thead>
        <tbody>
          {SAMPLE_DEPT_GRID.map((row) => (
            <tr key={row.name} className="border-b" style={{ borderColor: CARD_BORDER }}>
              <td className="py-2 pr-3" style={{ color: TEXT }}>
                {row.name}
              </td>
              <td className="py-2 pr-3 text-xs" style={{ color: MUTED }}>
                {row.stat}
              </td>
              <td className="py-2 pr-3 tabular-nums" style={{ color: TEXT }}>
                {row.open}
              </td>
              <td className="py-2">
                <span
                  className="inline-block size-2.5 rounded-full"
                  style={{ background: row.status === 'green' ? GREEN : RED }}
                  title={row.status === 'green' ? 'Holding (SAMPLE)' : 'Crossed (SAMPLE)'}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs" style={{ color: MUTED }}>
        All counts SAMPLE
      </p>
    </div>
  );
}

function DivisionFullPageSpecimen() {
  const [division, setDivision] = useState(DIVISIONS[0]!.name);
  const picked = DIVISIONS.find((d) => d.name === division) ?? DIVISIONS[0]!;

  return (
    <div className="space-y-3">
      <label className="flex flex-wrap items-center gap-2 text-sm" style={{ color: MUTED }}>
        Pick division:
        <select
          className="rounded border px-2 py-1 text-sm"
          style={{ background: CARD, borderColor: CARD_BORDER, color: TEXT }}
          value={division}
          onChange={(e) => setDivision(e.target.value)}
        >
          {DIVISIONS.map((d) => (
            <option key={d.name} value={d.name}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <div
        className="min-h-[200px] rounded-lg border p-4"
        style={{ background: GROUND, borderColor: GREEN }}
      >
        <p className="text-xs font-medium uppercase tracking-wide" style={{ color: MUTED }}>
          Only this division (SAMPLE) — not a filtered grid
        </p>
        <h3 className="mt-2 text-xl font-bold" style={{ color: TEXT }}>
          {picked.name}
        </h3>
        <p className="mt-1 text-sm" style={{ color: GREEN }}>
          Stat: emit = 1.2 · CW50 · 3/3 pts · SAMPLE
        </p>
        <ul className="mt-4 space-y-1">
          {picked.depts.map((dept) => (
            <li
              key={dept}
              className="rounded border px-3 py-2 text-sm"
              style={{ borderColor: CARD_BORDER, color: MUTED }}
            >
              {dept}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function ElementsGallery() {
  return (
    <div
      className="min-h-screen px-4 py-6 sm:px-8 sm:py-10"
      style={{ background: GROUND, color: TEXT }}
    >
      <header className="mx-auto mb-8 max-w-3xl">
        <p className="text-sm font-medium" style={{ color: GREEN }}>
          Sample only. Say the numbers that match.
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Daily read — UI element gallery</h1>
        <p className="mt-2 text-sm" style={{ color: MUTED }}>
          Charcoal specimen page for choosing rail and body patterns. Nothing here is live Neon or
          board data.
        </p>
      </header>

      <div className="mx-auto flex max-w-3xl flex-col gap-8">
        <SpecimenBlock
          n={1}
          title="Accordion"
          description="A narrow rail where group headers stay visible and clicking expands items inside the rail."
        >
          <AccordionSpecimen />
        </SpecimenBlock>

        <SpecimenBlock
          n={2}
          title="Pop-open menu"
          description="One closed control opens a floating list; picking an item updates the label and closes the menu."
        >
          <PopOpenMenuSpecimen />
        </SpecimenBlock>

        <SpecimenBlock
          n={3}
          title="Flyout"
          description="A short rail item opens a secondary list panel to the right of the rail."
        >
          <FlyoutSpecimen />
        </SpecimenBlock>

        <SpecimenBlock
          n={4}
          title="Switcher at the top"
          description="A context dropdown at the top of the sidebar swaps which link set appears underneath."
        >
          <SwitcherSpecimen />
        </SpecimenBlock>

        <SpecimenBlock
          n={5}
          title="Tree"
          description="Divisions expand to show indented child departments."
        >
          <TreeSpecimen />
        </SpecimenBlock>

        <SpecimenBlock
          n={6}
          title="Search box in the rail"
          description="Type to filter a short list of ventures, divisions, and departments in the rail."
        >
          <SearchRailSpecimen />
        </SpecimenBlock>

        <SpecimenBlock
          n={7}
          title="One ask line"
          description="A single prompt field for org questions; submit shows a sample-only response."
        >
          <AskLineSpecimen />
        </SpecimenBlock>

        <SpecimenBlock
          n={8}
          title="A few big numbers"
          description="A row of headline figures with green when holding and red when a weekly line crossed."
        >
          <BigNumbersSpecimen />
        </SpecimenBlock>

        <SpecimenBlock
          n={9}
          title="Three columns"
          description="Needs you, in progress, and due columns with sample task titles only."
        >
          <ThreeColumnsSpecimen />
        </SpecimenBlock>

        <SpecimenBlock
          n={10}
          title="Year of squares"
          description="Weekly completion grids for posts and calls; filled squares are sample status only."
        >
          <YearSquaresSpecimen />
        </SpecimenBlock>

        <SpecimenBlock
          n={11}
          title="Department stat grid"
          description="Rows of department name, stat line, open count, and hold indicator."
        >
          <DeptStatGridSpecimen />
        </SpecimenBlock>

        <SpecimenBlock
          n={12}
          title="One division filling the page"
          description="Choosing a division replaces the main area with only that division’s sample stat and departments."
        >
          <DivisionFullPageSpecimen />
        </SpecimenBlock>
      </div>
    </div>
  );
}