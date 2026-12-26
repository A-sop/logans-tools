'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import type { ReadOutKpis } from '@/app/dabos/read/read-live-types';

const POLL_MS = 15000;

function euro(n: number): string {
  return n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
}

export function DebtOutKpisLive({
  initial,
  borderColor,
}: {
  initial: ReadOutKpis | null;
  borderColor: string;
}) {
  const [kpis, setKpis] = useState<ReadOutKpis | null>(initial);

  useEffect(() => {
    setKpis(initial);
  }, [initial]);

  useEffect(() => {
    let cancelled = false;

    const pull = async () => {
      try {
        const res = await fetch('/api/dabos/debt/out-kpis', {
          cache: 'no-store',
          credentials: 'include',
        });
        if (!res.ok) return;
        const json = (await res.json()) as ReadOutKpis;
        if (!cancelled && typeof json.payNow === 'number' && typeof json.namedStack === 'number') {
          setKpis(json);
        }
      } catch {
        /* Keep the last picture if a poll fails. */
      }
    };

    const id = window.setInterval(() => {
      void pull();
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  if (!kpis) return null;

  return (
    <Link
      href="/dabos/debt"
      className="mt-4 mb-6 flex flex-wrap items-baseline justify-between gap-2 border px-3 py-2.5"
      style={{ borderColor, backgroundColor: '#1f2328' }}
    >
      <span className="text-sm text-[#d8d9da]">Out now</span>
      <span className="tabular-nums text-sm text-[#d8d9da]">
        {euro(kpis.payNow)}
        <span className="ml-3 text-xs text-[#8e8e8e]">stack {euro(kpis.namedStack)}</span>
      </span>
    </Link>
  );
}
