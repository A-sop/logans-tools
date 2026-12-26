'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';

import { READ_PALETTE, type ReadVentureId } from '@/app/dabos/read/read-live-types';

export type VentureContext = 'dabos' | ReadVentureId;

const MENU_ITEMS: { id: VentureContext; label: string }[] = [
  { id: 'dabos', label: 'DABOS' },
  { id: 'proviso', label: 'Proviso' },
  { id: 'gfp', label: 'GFP' },
  { id: 'ldw', label: 'loganwilliams.com' },
  { id: 'consulting', label: 'Consulting und More' },
];

function DabosMonogram() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <rect x="1" y="1" width="30" height="30" rx="6" fill="#12151a" stroke="#2c3235" strokeWidth="1" />
      <text
        x="16"
        y="19"
        textAnchor="middle"
        fill="#73bf69"
        fontSize="8"
        fontWeight="700"
        fontFamily="system-ui, sans-serif"
      >
        DABOS
      </text>
    </svg>
  );
}

function selectionLabel(value: VentureContext): string {
  return MENU_ITEMS.find((item) => item.id === value)?.label ?? 'DABOS';
}

export function ReadVentureSwitcher({
  value,
  onChange,
}: {
  value: VentureContext;
  onChange: (v: VentureContext) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="relative z-30 flex items-center gap-2 border-b px-4 py-2.5 sm:px-6"
      style={{ borderColor: READ_PALETTE.border, backgroundColor: READ_PALETTE.bg }}
    >
      <Link href="/dabos/read" aria-label="All ventures" className="shrink-0">
        <DabosMonogram />
      </Link>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex min-w-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#73bf69]"
        style={{
          borderColor: READ_PALETTE.border,
          color: READ_PALETTE.text,
          backgroundColor: '#1f2328',
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="truncate">{selectionLabel(value)}</span>
        <ChevronDown
          className="size-3.5 shrink-0 transition-transform"
          style={{ transform: open ? 'rotate(180deg)' : undefined }}
          aria-hidden
        />
      </button>
      {open ? (
        <ul
          role="listbox"
          className="absolute left-4 top-full z-50 mt-1 min-w-[12rem] rounded-md border py-1 shadow-lg sm:left-6"
          style={{
            borderColor: READ_PALETTE.border,
            backgroundColor: '#1f2328',
          }}
        >
          {MENU_ITEMS.map((item) => {
            const selected = value === item.id;
            return (
              <li key={item.id} role="option" aria-selected={selected}>
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left text-xs font-medium hover:bg-[#252a30]"
                  style={{
                    color: selected ? READ_PALETTE.green : READ_PALETTE.text,
                  }}
                  onClick={() => {
                    onChange(item.id);
                    setOpen(false);
                  }}
                >
                  {item.label}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
