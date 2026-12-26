'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import type { OpenLoopDept, OpenLoopItem, OpenLoopsSnapshot } from '@/lib/dabos/open-loops';
import { priorityLabel } from '@/lib/dabos/priority-bands';
import { closedShare, itemDept, loopShortId, resolveGoals } from '@/lib/dabos/open-loops';
import {
  DCO_DIVISION_IDS,
  DIVISION_BAND_TITLE,
  EXECUTIVE_LABELS,
  ORG_DIVISION_IDS,
  deptNumberLabel,
  deptRoleLabel,
  type BoardDivisionId,
} from '@/lib/dabos/org-board-config';
import type { ConditionLabel } from '@/lib/dabos/types';
import styles from './open-loops.module.css';

export type OpenOrgDept = { id: string; legacy_name: string; operational_name: string };
export type OpenOrgDivision = { id: string; operational_name: string; departments: OpenOrgDept[] };

/** Build shareable dept/div board URLs on the same /open wall (one public.tasks table). */
export function openBoardHref(opts: { dept?: string; div?: string } = {}): string {
  const params = new URLSearchParams();
  if (opts.dept) params.set('dept', opts.dept);
  if (opts.div) params.set('div', opts.div);
  const q = params.toString();
  return q ? `/dabos/open?${q}` : '/dabos/open';
}

function allowedDeptsForFilter(
  org: OpenOrgDivision[],
  filterDept?: OpenLoopDept,
  filterDiv?: BoardDivisionId
): Set<string> | null {
  if (!filterDept && !filterDiv) return null;
  let ids = new Set<string>();
  if (filterDiv) {
    const div = org.find((d) => d.id === filterDiv);
    for (const d of div?.departments ?? []) ids.add(d.id);
  }
  if (filterDept) {
    if (filterDiv) {
      ids = ids.has(filterDept) ? new Set([filterDept]) : new Set();
    } else {
      ids = new Set([filterDept]);
    }
  }
  return ids;
}

type HeatFilter = 'all' | 'hot' | 'open' | 'ship';

function ageLabel(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  if (days < 1) return 'today';
  if (days < 60) return `${days}d`;
  return `${Math.round(days / 30)}mo`;
}

function AimRow({
  data,
  heat,
  setHeat,
  live,
}: {
  data: OpenLoopsSnapshot;
  heat: HeatFilter;
  setHeat: (_h: HeatFilter) => void;
  live: boolean;
}) {
  const goals = resolveGoals(data);
  const closed = data.counts.closed ?? 0;
  const still = data.counts.still_open ?? data.counts.hot + data.counts.open;
  const sharePct = Math.round(closedShare(data) * 100);
  const targetPct = Math.round(goals.closed_share_target * 100);
  const onTarget = sharePct >= targetPct;
  const generated = new Date(data.generated_at).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const tile = (key: Exclude<HeatFilter, 'all'>, n: number, label: string) => (
    <button
      type="button"
      className={`${styles.tile} ${styles[`tile_${key}`]} ${heat === key ? styles.tileActive : ''}`}
      onClick={() => setHeat(heat === key ? 'all' : key)}
      aria-pressed={heat === key}
    >
      <span className={styles.tileNum}>{n}</span>
      <span className={styles.tileLabel}>{label}</span>
    </button>
  );
  return (
    <section className={styles.aimRow} aria-label="Aim and counts">
      <div className={styles.aimBlock}>
        <div className={styles.aimLine}>
          <strong>Aim</strong>
          <span>
            {closed} closed / {still} open · {sharePct}% closed (target {targetPct}%)
          </span>
        </div>
        <div className={styles.aimTrack} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={sharePct}>
          <div
            className={`${styles.aimFill} ${onTarget ? styles.aimOk : styles.aimLow}`}
            style={{ width: `${Math.min(100, sharePct)}%` }}
          />
          <div className={styles.aimTarget} style={{ left: `${targetPct}%` }} />
        </div>
        <div className={styles.aimMeta}>{live ? `Live from tasks · ${generated}` : `Snapshot ${generated}`}</div>
      </div>
      <div className={styles.tiles}>
        {tile('hot', data.counts.hot, 'Hot')}
        {tile('open', data.counts.open, 'Open')}
        {tile('ship', data.counts.ship, 'Ship')}
        <div className={`${styles.tile} ${styles.tile_total}`}>
          <span className={styles.tileNum}>{data.counts.total}</span>
          <span className={styles.tileLabel}>On wall</span>
        </div>
      </div>
    </section>
  );
}

function loopTitle(item: OpenLoopItem): string {
  return item.why.split('\n')[0];
}

function loopPrompt(item: OpenLoopItem): string | undefined {
  return item.why.split('\n').find((l) => l.startsWith('Prompt:'));
}

function LoopDetailFields({ item, showEmpty = false }: { item: OpenLoopItem; showEmpty?: boolean }) {
  const prompt = loopPrompt(item);
  const sid = loopShortId(item);
  const blockedByLabels = item.blocked_by_labels ?? [];
  const blockedBy = blockedByLabels.length ? blockedByLabels.join('; ') : '';
  // Plain founder-a5 label is already a full sentence — do not prefix "Waiting on:" again.
  const waitingOnDisplay =
    blockedByLabels.length === 1 && blockedByLabels[0].startsWith('Waiting on ')
      ? blockedByLabels[0]
      : blockedBy
        ? `Waiting on: ${blockedBy}`
        : '';
  const hasExtra = Boolean(
    item.canonical ||
      item.resume ||
      prompt ||
      item.priority_reason ||
      item.blocked_reason ||
      blockedBy ||
      item.unit_kind === 'epic'
  );
  return (
    <>
      <span className={styles.popCanonical}>
        Neon: <span className={styles.shortId}>{sid}</span>
        {item.id.length > 8 && item.id.includes('-') ? ` · ${item.id}` : ''}
        {item.unit_kind === 'epic' ? ' · epic (not a dept done-stat)' : ' · atom'}
      </span>
      {item.priority_reason ? (
        <span className={styles.popCanonical}>{priorityLabel(item.priority)} — {item.priority_reason}</span>
      ) : null}
      {item.blocked_reason ? (
        <span className={styles.popBlocked}>Blocked: {item.blocked_reason}</span>
      ) : null}
      {waitingOnDisplay ? <span className={styles.popBlockedBy}>{waitingOnDisplay}</span> : null}
      {item.canonical ? <span className={styles.popCanonical}>SSOT: {item.canonical}</span> : null}
      {item.resume ? <span className={styles.popResume}>Resume: {item.resume}</span> : null}
      {prompt ? <span className={styles.popPrompt}>{prompt}</span> : null}
      {showEmpty && !hasExtra ? (
        <span className={styles.popEmptyInline}>No SSOT / resume / prompt filed on this task yet.</span>
      ) : null}
    </>
  );
}

function TaskPopover({
  title,
  items,
  alignRight,
  onClose,
  boardHref,
}: {
  title: string;
  items: OpenLoopItem[];
  alignRight: boolean;
  onClose: () => void;
  boardHref?: string;
}) {
  return (
    <div
      className={`${styles.popover} ${alignRight ? styles.popRight : ''}`}
      role="dialog"
      aria-label={`${title} open tasks`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className={styles.popHead}>
        <span className={styles.popTitle}>{title}</span>
        <span className={styles.popCount}>{items.length}</span>
        {boardHref ? (
          <Link href={boardHref} className={styles.popBoardLink} onClick={(e) => e.stopPropagation()}>
            Open board
          </Link>
        ) : null}
        <button type="button" className={styles.popClose} onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      {items.length === 0 ? (
        <p className={styles.popEmpty}>Nothing open.</p>
      ) : (
        <ul className={styles.popList}>
          {items.map((item) => (
            <li key={item.id} className={styles.popItem}>
              <span className={`${styles.popDot} ${styles[`popDot_${item.heat}`]}`} aria-hidden />
              <div className={styles.popBody}>
                <span className={styles.popText}>
                  <span className={styles.shortId}>{loopShortId(item)}</span>{' '}
                  {loopTitle(item)}
                </span>
                <LoopDetailFields item={item} />
              </div>
              <span className={styles.popMeta}>
                {item.status ?? item.heat}
                {item.priority != null ? ` · ${priorityLabel(item.priority)}` : ''}
                {item.created_at ? ` · ${ageLabel(item.created_at)}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Pseudo-3D drum: each face gets its own perspective() transform computed per frame,
// so no nested preserve-3d (which Android Chrome flattened / z-fought with the rim discs).
function PrayerDrum({
  faces,
  band,
  paused,
}: {
  faces: { key: string; node: ReactNode }[];
  band: { key: string; node: ReactNode; a0: number; a1: number; row: number }[];
  paused: boolean;
}) {
  const bandRefs = useRef<(HTMLDivElement | null)[]>([]);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const faceRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [width, setWidth] = useState(0);
  const st = useRef({ angle: 180 / faces.length, vel: 0, dragging: false, lastX: 0, lastT: 0, moved: 0, idleAt: 0 });
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const n = faces.length;
  const step = 360 / n;
  const w = width || 800;
  // ~3 faces visible; panel = 78% of the chord between neighbours so they never touch.
  // Two faces across the front (~45% of width each), neighbours keep a gap.
  // Flat panels of a regular N-gon prism: width = 2R·tan(π/N) so neighbours meet with a ~2px seam.
  const radius = Math.round(Math.min(320, w * 0.5));
  const faceW = Math.round(2 * radius * Math.tan(Math.PI / n)) - 2;

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let raf = 0;
    let prev = performance.now();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fixed = new URLSearchParams(window.location.search).get('drumAngle');
    if (fixed !== null && !Number.isNaN(Number(fixed))) {
      st.current.angle = Number(fixed);
    }
    const frozen = fixed !== null;
    const tick = (t: number) => {
      const dt = Math.min(64, t - prev) / 16.67;
      prev = t;
      const s = st.current;
      if (!s.dragging) {
        if (Math.abs(s.vel) > 0.02) {
          s.angle += s.vel * dt;
          s.vel *= Math.pow(0.95, dt);
          s.idleAt = t;
        } else {
          s.vel = 0;
          if (!pausedRef.current && !reduce && !frozen && t - s.idleAt > 2500) s.angle -= 0.06 * dt;
        }
      }
      if (pausedRef.current) s.idleAt = t;
      faceRefs.current.forEach((f, i) => {
        if (!f) return;
        const deg = i * step + s.angle;
        const a = (deg * Math.PI) / 180;
        const c = Math.cos(a);
        const x = radius * Math.sin(a);
        const z = radius * (c - 1);
        const rot = ((((deg + 180) % 360) + 360) % 360) - 180;
        void x;
        void z;
        void rot;
        // Pure rotateY about the drum axis (no skew/scale); perspective per panel = shared camera.
        f.style.transform = `perspective(1400px) translateZ(${-radius}px) rotateY(${deg}deg) translateZ(${radius}px)`;
        f.style.opacity = '1';
        f.style.visibility = c < 0 ? 'hidden' : 'visible';
        f.style.pointerEvents = c > 0.5 ? 'auto' : 'none';
        f.style.zIndex = String(Math.round(c * 100) + 100);
        f.style.filter = `brightness(${0.7 + 0.3 * c})`;
      });
      bandRefs.current.forEach((f) => {
        if (!f) return;
        // Label sits on the front-facing part of its arc: intersect the span with the visible
        // window, centre on that, width = chord of it (max two panels). Full ring stays at front.
        const a0 = Number(f.dataset.a0);
        const a1 = Number(f.dataset.a1);
        const WIN = 62;
        let lo = 0;
        let hi = 0;
        if (a1 - a0 + 1 >= n) {
          lo = -WIN;
          hi = WIN;
        } else {
          const start = (a0 - 0.5) * step + s.angle;
          const span = (a1 - a0 + 1) * step;
          const st0 = ((((start + 180) % 360) + 360) % 360) - 180;
          for (const k of [-360, 0, 360]) {
            const l = Math.max(st0 + k, -WIN);
            const h = Math.min(st0 + k + span, WIN);
            if (h - l > hi - lo) {
              lo = l;
              hi = h;
            }
          }
        }
        const arc = hi - lo;
        // Anchor clamped to the front-facing part (|angle| <= 35deg); fade as the arc leaves it.
        const FRONT = 35;
        const mid = Math.max(-FRONT, Math.min(FRONT, (lo + hi) / 2));
        const frontLo = Math.max(lo, -FRONT);
        const frontHi = Math.min(hi, FRONT);
        const frontArc = Math.max(0, frontHi - frontLo);
        const rad = (mid * Math.PI) / 180;
        // Never extend past the drum silhouette (projected half-width = R).
        const silhouette = (2 * (radius * 0.97 - radius * Math.abs(Math.sin(rad)))) / Math.max(0.2, Math.cos(rad));
        const width = Math.min(2 * radius * Math.sin(((arc / 2) * Math.PI) / 180), faceW * 2, silhouette) - 12;
        const show = arc > 10 && frontArc > 4 && width >= 215; // below this the label would need 3 lines
        const fade = Math.min(1, frontArc / 24);
        f.style.width = `${Math.max(0, width)}px`;
        f.style.marginLeft = `${-Math.max(0, width) / 2}px`;
        f.style.transform = `perspective(1400px) translateZ(${-radius}px) rotateY(${mid}deg) translateZ(${radius + 2}px)`;
        f.style.visibility = show ? 'visible' : 'hidden';
        f.style.opacity = show ? String(fade) : '0';
        f.style.zIndex = '450';
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [radius, step, n, faceW]);

  const degPerPx = 360 / (2 * Math.PI * Math.max(60, radius));
  const onDown = (e: ReactPointerEvent) => {
    const s = st.current;
    s.dragging = true;
    s.lastX = e.clientX;
    s.lastT = performance.now();
    s.vel = 0;
    s.moved = 0;
  };
  const onMove = (e: ReactPointerEvent) => {
    const s = st.current;
    if (!s.dragging) return;
    const dx = e.clientX - s.lastX;
    const now = performance.now();
    s.moved += Math.abs(dx);
    if (s.moved > 6 && !(e.currentTarget as Element).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    }
    s.angle += dx * degPerPx;
    const dtf = Math.max(1, now - s.lastT) / 16.67;
    s.vel = 0.7 * s.vel + 0.3 * ((dx * degPerPx) / dtf);
    s.lastX = e.clientX;
    s.lastT = now;
    s.idleAt = now;
  };
  const onUp = () => {
    const s = st.current;
    if (performance.now() - s.lastT > 80) s.vel = 0;
    s.dragging = false;
  };

  const bodyW = Math.min(radius * 2, w);
  return (
    <div className={styles.drumStage} ref={stageRef}>
      <div
        className={styles.drumView}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClickCapture={(e) => {
          if (st.current.moved > 6) {
            e.stopPropagation();
            e.preventDefault();
            st.current.moved = 0;
          }
        }}
      >
        <div className={styles.drumBody} style={{ width: bodyW, marginLeft: -bodyW / 2 }} aria-hidden>
          <div className={`${styles.drumRim} ${styles.drumRimTop}`} />
          <div className={`${styles.drumRim} ${styles.drumRimBot}`} />
          <svg className={styles.drumFinial} viewBox="0 0 100 150" aria-hidden>
            <defs>
              <linearGradient id="sbGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#fffbe6" />
                <stop offset="0.35" stopColor="#f3d27a" />
                <stop offset="0.65" stopColor="#b8862f" />
                <stop offset="1" stopColor="#fff0b8" />
              </linearGradient>
            </defs>
            <g stroke="#f6dc8c" strokeWidth="0.8" opacity="0.85">
              <line x1="50" y1="75" x2="14" y2="38" />
              <line x1="50" y1="75" x2="86" y2="38" />
              <line x1="50" y1="75" x2="14" y2="112" />
              <line x1="50" y1="75" x2="86" y2="112" />
              <line x1="50" y1="75" x2="30" y2="10" />
              <line x1="50" y1="75" x2="70" y2="10" />
            </g>
            <polygon points="50,0 57,68 96,75 57,82 50,150 43,82 4,75 43,68" fill="url(#sbGold)" stroke="#8a6420" strokeWidth="0.6" />
            <polygon points="50,6 53,70 50,75" fill="#fff" opacity="0.8" />
            <circle cx="50" cy="75" r="5" fill="#fffbe6" />
          </svg>
        </div>
        {band.map((b, i) => (
          <div
            key={b.key}
            ref={(el) => {
              bandRefs.current[i] = el;
            }}
            data-a0={b.a0}
            data-a1={b.a1}
            className={`${styles.drumBand} ${b.row === 1 ? styles.drumBandRow1 : ''}`}
          >
            {b.node}
          </div>
        ))}
        {faces.map((f, i) => (
          <div
            key={f.key}
            ref={(el) => {
              faceRefs.current[i] = el;
            }}
            className={styles.drumFace}
            style={{ width: faceW, marginLeft: -faceW / 2 }}
          >
            {f.node}
          </div>
        ))}
      </div>
    </div>
  );
}

function itemMatchesQuery(item: OpenLoopItem, q: string): boolean {
  if (!q) return true;
  const hay = `${loopShortId(item)} ${item.id} ${loopTitle(item)} ${item.why} ${item.canonical} ${item.resume} ${item.blocked_reason ?? ''} ${(item.blocked_by_labels ?? []).join(' ')}`.toLowerCase();
  return hay.includes(q);
}

/** Live query order is priority, then created_at. Within a priority, created_at ascending. */
function loopsInPriorityOrder(
  data: OpenLoopsSnapshot,
  heat: HeatFilter,
  query = '',
  allowedDepts: Set<string> | null = null
): OpenLoopItem[] {
  const all = [...data.hot, ...data.open, ...data.ship];
  const q = query.trim().toLowerCase();
  const filtered = (heat === 'all' ? all : all.filter((i) => i.heat === heat))
    .filter((i) => (allowedDepts ? allowedDepts.has(itemDept(i)) : true))
    .filter((i) => itemMatchesQuery(i, q));
  return filtered.toSorted((a, b) => {
    const pa = a.priority == null ? Number.POSITIVE_INFINITY : a.priority;
    const pb = b.priority == null ? Number.POSITIVE_INFINITY : b.priority;
    if (pa !== pb) return pa - pb;
    if (a.created_at && b.created_at && a.created_at !== b.created_at) {
      return a.created_at < b.created_at ? -1 : 1;
    }
    return 0;
  });
}

function prioritySections(items: OpenLoopItem[]): { key: string; label: string; items: OpenLoopItem[] }[] {
  const byKey = new Map<string, OpenLoopItem[]>();
  for (const item of items) {
    const key = item.priority == null ? 'none' : String(item.priority);
    const list = byKey.get(key);
    if (list) list.push(item);
    else byKey.set(key, [item]);
  }
  const numbered = [...byKey.keys()]
    .filter((key) => key !== 'none')
    .map(Number)
    .sort((a, b) => a - b);
  const sections = numbered.map((n) => ({
    key: String(n),
    label: priorityLabel(n),
    items: byKey.get(String(n)) ?? [],
  }));
  const none = byKey.get('none');
  if (none && none.length > 0) {
    sections.push({ key: 'none', label: 'No priority', items: none });
  }
  return sections;
}

function UrgencyList({
  data,
  heat,
  query,
  allowedDepts = null,
}: {
  data: OpenLoopsSnapshot;
  heat: HeatFilter;
  query: string;
  allowedDepts?: Set<string> | null;
}) {
  const sections = prioritySections(loopsInPriorityOrder(data, heat, query, allowedDepts));

  return (
    <div className={styles.urgencyList} aria-label="Open loops by priority">
      {sections.length === 0 ? (
        <p className={styles.urgencyEmpty}>
          {query.trim() ? `No loops match “${query.trim()}”.` : 'Nothing in this filter.'}
        </p>
      ) : null}
      {sections.map((section) => (
        <details key={section.key} className={styles.urgencySection} open>
          <summary className={styles.urgencySummary}>
            <span className={styles.urgencyDot} aria-hidden />
            <span className={styles.urgencyLabel}>{section.label}</span>
            <span className={styles.urgencyCount}>{section.items.length}</span>
          </summary>
          <ul className={styles.urgencyItems}>
            {section.items.map((item) => (
              <li key={item.id}>
                <details className={styles.urgencyItem}>
                  <summary className={styles.urgencyItemSummary}>
                    <span className={styles.urgencyChevron} aria-hidden />
                    <span className={styles.urgencyWhy}>
                      <span className={styles.shortId}>{loopShortId(item)}</span>{' '}
                      {loopTitle(item)}
                    </span>
                    <span className={styles.urgencyMeta}>
                      {itemDept(item)}
                      {item.status ? ` · ${item.status}` : ''}
                      {` · ${item.heat}`}
                      {item.created_at ? ` · ${ageLabel(item.created_at)}` : ''}
                      {item.blocked_by_labels?.length
                        ? ` · ${item.blocked_by_labels
                            .map((l) => {
                              const head = l.split(' · ')[0];
                              return head.startsWith('Waiting on ') ? head : `wait ${head}`;
                            })
                            .join(', ')}`
                        : ''}
                    </span>
                    <span className={styles.urgencyDetailsHint}>Details</span>
                  </summary>
                  <div className={styles.urgencyDetail}>
                    <LoopDetailFields item={item} showEmpty />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}

export function OpenLoopsBoard({
  data,
  live = false,
  org,
  workingConditions,
  filterDept,
  filterDiv,
  ageBoard,
}: {
  data: OpenLoopsSnapshot;
  live?: boolean;
  org: OpenOrgDivision[];
  workingConditions?: Record<string, ConditionLabel | null>;
  /** Deep-link dept board: `/open?dept=DeptN` (same public.tasks wall). */
  filterDept?: OpenLoopDept;
  /** Optional division slice: `/open?div=DivN` (alone or with dept). */
  filterDiv?: BoardDivisionId;
  /** Live Neon unfinished × age scoreboard (same public.tasks table). */
  ageBoard?: ReactNode;
}) {
  const router = useRouter();
  const [heat, setHeat] = useState<HeatFilter>('all');
  /** Founder default = list; Deep = 3D drum (PRD-014 Phase B). Scoped dept/div views stay on list. */
  const [view, setView] = useState<'list' | 'drum'>('list');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleClose = (id: string) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpenId((v) => (v === id ? null : v)), 250);
  };

  const allowedDepts = useMemo(
    () => allowedDeptsForFilter(org, filterDept, filterDiv),
    [org, filterDept, filterDiv]
  );
  const scoped = Boolean(allowedDepts);

  const byDept = useMemo(() => {
    const all = [...data.hot, ...data.open, ...data.ship];
    const q = query.trim().toLowerCase();
    const filtered = (heat === 'all' ? all : all.filter((i) => i.heat === heat))
      .filter((i) => (allowedDepts ? allowedDepts.has(itemDept(i)) : true))
      .filter((i) => itemMatchesQuery(i, q));
    const m = new Map<string, OpenLoopItem[]>();
    for (const i of filtered) {
      const d = itemDept(i);
      m.set(d, [...(m.get(d) ?? []), i]);
    }
    return m;
  }, [data, heat, query, allowedDepts]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpenId(null);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpenId(null);
    }
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const divById = new Map(org.map((d) => [d.id, d]));
  const countFor = (ids: readonly string[]) =>
    ids.reduce(
      (a, id) => a + (divById.get(id)?.departments ?? []).reduce((b, d) => b + (byDept.get(d.id)?.length ?? 0), 0),
      0
    );
  const total = [...byDept.values()].reduce((a, b) => a + b.length, 0);
  let openDept: OpenOrgDept | undefined;
  for (const d of org) for (const x of d.departments) if (x.id === openId) openDept = x;

  let filterDeptMeta: OpenOrgDept | undefined;
  let filterDivMeta: OpenOrgDivision | undefined;
  if (filterDept) {
    for (const d of org) {
      const hit = d.departments.find((x) => x.id === filterDept);
      if (hit) {
        filterDeptMeta = hit;
        break;
      }
    }
  }
  if (filterDiv) filterDivMeta = divById.get(filterDiv);

  const scopedTitle = filterDept
    ? `${deptNumberLabel(filterDept, { short: true })} · ${
        filterDeptMeta ? deptRoleLabel(filterDeptMeta).replace(/-\n/g, '').replace(/\s*\n\s*/g, ' ') : filterDept
      }`
    : filterDiv
      ? `${DIVISION_BAND_TITLE[filterDiv] ?? filterDiv}${
          filterDivMeta ? ` · ${filterDivMeta.operational_name}` : ''
        }`
      : 'Open loops';

  const drumOrder: BoardDivisionId[] = [...DCO_DIVISION_IDS, ...ORG_DIVISION_IDS];
  const renderDivision = (id: BoardDivisionId) => {
    const div = divById.get(id);
    if (!div) return null;
    const divCount = div.departments.reduce((a, d) => a + (byDept.get(d.id)?.length ?? 0), 0);
    return (
      <div key={id} className={styles.divCol}>
        {(() => {
          const group: readonly string[] = (DCO_DIVISION_IDS as readonly string[]).includes(id)
            ? DCO_DIVISION_IDS
            : ORG_DIVISION_IDS;
          return (
            <div
              className={`${styles.execStrip} ${id === group[0] ? styles.execStripFirst : ''} ${id === group[group.length - 1] ? styles.execStripLast : ''}`}
            />
          );
        })()}
        <div className={styles.divHead}>
          <span className={styles.divBand}>{DIVISION_BAND_TITLE[id]}</span>
          <span className={styles.divName}>{div.operational_name}</span>
          <span className={styles.divCount}>{divCount}</span>
        </div>
        {div.departments.map((dept) => {
          const items = byDept.get(dept.id) ?? [];
          const hot = items.some((i) => i.heat === 'hot');
          const isOpen = openId === dept.id;
          const cond = workingConditions?.[dept.id] ?? null;
          const role = deptRoleLabel(dept).replace(/-\n/g, '').replace(/\s*\n\s*/g, ' ');
          return (
            <div
              key={dept.id}
              className={styles.deptWrap}
              onMouseEnter={(e) => {
                if (window.matchMedia('(hover: hover)').matches) {
                  if (closeTimer.current) clearTimeout(closeTimer.current);
                  setOpenId(dept.id);
                }
                e.stopPropagation();
              }}
              onMouseLeave={() => {
                if (window.matchMedia('(hover: hover)').matches) scheduleClose(dept.id);
              }}
            >
              <button
                type="button"
                className={`${styles.deptCard} ${items.length === 0 ? styles.deptEmpty : ''} ${isOpen ? styles.deptActive : ''}`}
                aria-expanded={isOpen}
                title={`Open ${deptNumberLabel(dept.id, { short: true })} board`}
                onClick={(e) => {
                  e.stopPropagation();
                  router.push(openBoardHref({ dept: dept.id }));
                }}
              >
                <span className={styles.deptNum}>{deptNumberLabel(dept.id, { short: true })}</span>
                <span className={styles.deptName}>{role}</span>
                <span className={styles.deptFoot}>
                  <span className={styles.deptCond}>{cond ?? '—'}</span>
                  <span className={styles.deptCount}>
                    {hot ? <i className={styles.hotDot} aria-label="has hot tasks" /> : null}
                    {items.length}
                  </span>
                </span>
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  const showDrum = !scoped && view === 'drum';

  return (
    <div className={styles.root} ref={rootRef}>
      <header className={styles.header}>
        <h1 className={styles.title}>{scoped ? scopedTitle : 'Open loops'}</h1>
        {scoped ? (
          <Link href={openBoardHref()} className={styles.backOrg}>
            ← Org wall
          </Link>
        ) : (
          <div className={styles.viewToggle} role="group" aria-label="Open view">
            <button
              type="button"
              className={`${styles.viewBtn} ${view === 'list' ? styles.viewBtnActive : ''}`}
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              List
            </button>
            <button
              type="button"
              className={`${styles.viewBtn} ${view === 'drum' ? styles.viewBtnActive : ''}`}
              aria-pressed={view === 'drum'}
              onClick={() => setView('drum')}
            >
              Deep
            </button>
          </div>
        )}
        <AimRow data={data} heat={heat} setHeat={setHeat} live={live} />
        {ageBoard}
        <label className={styles.searchWrap}>
          <span className={styles.searchLabel}>Find</span>
          <input
            type="search"
            className={styles.searchInput}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="title or short id (e.g. d5a8e059)"
            aria-label="Filter open loops by title or Neon short id"
          />
        </label>
      </header>

      {scoped ? (
        <p className={styles.scopeNote}>
          Dept board view on the same Neon <code>public.tasks</code> wall
          {filterDept ? ` · ${filterDept}` : ''}
          {filterDiv ? ` · ${filterDiv}` : ''}
          {` · ${total} open`}
        </p>
      ) : null}

      {showDrum ? (
        <div className={styles.drumWrap}>
          <div className={styles.boardDrum}>
            <div className={styles.execHeader}>
              <div className={`${styles.execPlate} ${styles.execPlateEd}`}>
                <span>{EXECUTIVE_LABELS.director}</span>
                <strong>{total}</strong>
              </div>
            </div>
            <PrayerDrum
              paused={openId !== null}
              faces={drumOrder.map((id) => ({ key: id, node: renderDivision(id) }))}
              band={[
                {
                  key: 'dco',
                  row: 0,
                  a0: drumOrder.indexOf(DCO_DIVISION_IDS[0]),
                  a1: drumOrder.indexOf(DCO_DIVISION_IDS[DCO_DIVISION_IDS.length - 1]),
                  node: (
                    <span className={styles.execOverlay}>
                      <span>{EXECUTIVE_LABELS.dcoSecretary}</span>
                      <strong>{countFor(DCO_DIVISION_IDS)}</strong>
                    </span>
                  ),
                },
                {
                  key: 'oec',
                  row: 0,
                  a0: drumOrder.indexOf(ORG_DIVISION_IDS[0]),
                  a1: drumOrder.indexOf(ORG_DIVISION_IDS[ORG_DIVISION_IDS.length - 1]),
                  node: (
                    <span className={styles.execOverlay}>
                      <span>{EXECUTIVE_LABELS.orgSecretary}</span>
                      <strong>{countFor(ORG_DIVISION_IDS)}</strong>
                    </span>
                  ),
                },
              ]}
            />
            {openDept ? (
              <div
                className={styles.drumPop}
                onMouseEnter={() => closeTimer.current && clearTimeout(closeTimer.current)}
                onMouseLeave={() =>
                  window.matchMedia('(hover: hover)').matches && scheduleClose(openDept!.id)
                }
              >
                <TaskPopover
                  title={`${deptNumberLabel(openDept.id, { short: true })} \u00b7 ${deptRoleLabel(openDept)}`}
                  items={byDept.get(openDept.id) ?? []}
                  alignRight={false}
                  onClose={() => setOpenId(null)}
                  boardHref={openBoardHref({ dept: openDept.id })}
                />
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <UrgencyList data={data} heat={heat} query={query} allowedDepts={allowedDepts} />
      )}
    </div>
  );
}
