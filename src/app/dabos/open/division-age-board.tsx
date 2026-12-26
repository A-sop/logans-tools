'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { DivisionAgeBoard, DivisionAgeRow, DivisionAgeTotals } from '@/lib/dabos/division-age-board';
import { isBoardDivisionId } from '@/lib/dabos/division-age-board';
import { openBoardHref } from './open-loops-board';
import styles from './open-loops.module.css';

function fmtAge(n: number | null): string {
  if (n == null) return '—';
  return `${n.toFixed(1)}d`;
}

function fmtCount(n: number): string {
  return n === 0 ? '0' : String(n);
}

function AgeTableRow({
  row,
  highlight,
  isTotal = false,
}: {
  row: DivisionAgeRow | DivisionAgeTotals;
  highlight?: boolean;
  isTotal?: boolean;
}) {
  const label = row.division;
  const cell = (
    <>
      <td className={styles.ageDiv}>
        {isTotal || !isBoardDivisionId(String(row.division)) ? (
          label
        ) : (
          <Link href={openBoardHref({ div: row.division })} className={styles.ageDivLink}>
            {label}
          </Link>
        )}
      </td>
      <td className={styles.ageNum}>{fmtCount(row.unfinished)}</td>
      <td className={styles.ageNum}>{fmtCount(row.todo)}</td>
      <td className={styles.ageNum}>{fmtCount(row.open)}</td>
      <td className={styles.ageNum}>{fmtCount(row.blocked)}</td>
      <td className={styles.ageNum}>{fmtCount(row.doing)}</td>
      <td className={styles.ageNum}>{fmtAge(row.avg_age_days)}</td>
      <td className={styles.ageNum}>{fmtAge(row.max_age_days)}</td>
    </>
  );
  return (
    <tr
      className={`${isTotal ? styles.ageTotalRow : ''} ${highlight ? styles.ageHighlight : ''}`}
    >
      {cell}
    </tr>
  );
}

export function DivisionAgeBoardPanel({
  board,
  highlightDiv,
}: {
  board: DivisionAgeBoard;
  highlightDiv?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(true);
  const generated = new Date(board.generated_at).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <section className={styles.ageBoard} aria-label="Unfinished task age by division">
      <div className={styles.ageHead}>
        <button
          type="button"
          className={styles.ageToggle}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span className={styles.ageTitle}>Division age</span>
          <span className={styles.ageHint}>unfinished · Neon tasks</span>
        </button>
        <div className={styles.ageActions}>
          <span className={styles.ageMeta}>
            {board.live ? `Live · ${generated}` : `Offline · ${generated}`}
          </span>
          <button
            type="button"
            className={styles.ageRefresh}
            disabled={pending}
            onClick={() => startTransition(() => router.refresh())}
          >
            {pending ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>
      {open ? (
        <div className={styles.ageScroll}>
          <table className={styles.ageTable}>
            <thead>
              <tr>
                <th scope="col">Division</th>
                <th scope="col">Unfinished</th>
                <th scope="col">Todo</th>
                <th scope="col">Open</th>
                <th scope="col">Blocked</th>
                <th scope="col">Doing</th>
                <th scope="col">Avg age</th>
                <th scope="col">Max age</th>
              </tr>
            </thead>
            <tbody>
              {board.rows.map((row) => (
                <AgeTableRow
                  key={row.division}
                  row={row}
                  highlight={Boolean(highlightDiv && row.division === highlightDiv)}
                />
              ))}
              <AgeTableRow row={board.totals} isTotal />
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
