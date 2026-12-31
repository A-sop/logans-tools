/**
 * RR-010 step 3: one Div1–7 status digest (read, not sent).
 *
 * Pure builder + small fetchers with injected dependencies (sql tag, fetch, command runner) so every
 * part is testable without network, Neon or systemd. The runner lives in scripts/dabos/status-digest.ts.
 *
 * Safety:
 * - tasks are counted, never listed (no titles or descriptions: DVAG client data stays out).
 * - systemd is asked only for unit names and state properties, never ExecStart or command lines.
 * - no secret is read here; callers pass the token in.
 */
import type { DabosSql } from '@/lib/dabos/dabos-connection';
import {
  buildOpenOrdersSection,
  readOpenOrders,
  type OpenOrderLine,
} from '@/lib/dabos/build-receipt';
import { closedOrgWeek, type OrgStatWeek } from '@/lib/dabos/org-week';

export const DIVISIONS = ['Div1', 'Div2', 'Div3', 'Div4', 'Div5', 'Div6', 'Div7'] as const;
export type DivisionId = (typeof DIVISIONS)[number];
export const UNASSIGNED = 'Unassigned';
export type DivisionKey = DivisionId | typeof UNASSIGNED;

export const DIGEST_REPOS = ['A-sop/DABOS', 'A-sop/logans-tools'] as const;
export const DIGEST_ROLE_ID = 'status_digest';
export const MERGED_WINDOW_HOURS = 24;

/** Dept N → Div: Div1 Dept1–3, Div2 Dept4–6, … Div7 Dept19–21. */
export function divisionForDepartment(dept: number): DivisionId | null {
  if (!Number.isInteger(dept) || dept < 1 || dept > 21) return null;
  return `Div${Math.ceil(dept / 3)}` as DivisionId;
}

/** Normalise `div4`, `DIV4`, `Div 4`, `Dept10`, `dept10` to a division key. */
export function normaliseDivision(raw: string | null | undefined): DivisionKey {
  if (!raw) return UNASSIGNED;
  const div = /^\s*div\s*([1-7])\s*$/i.exec(raw);
  if (div) return `Div${div[1]}` as DivisionId;
  const dept = /^\s*dept\s*(\d{1,2})\s*$/i.exec(raw);
  if (dept) return divisionForDepartment(Number(dept[1])) ?? UNASSIGNED;
  return UNASSIGNED;
}

/** Division from a PR title: first `Div N` wins, else first `Dept N`, else Unassigned. */
export function divisionFromTitle(title: string): DivisionKey {
  const div = /\bDiv\s?([1-7])\b/i.exec(title);
  if (div) return `Div${div[1]}` as DivisionId;
  const dept = /\bDept\s?(\d{1,2})\b/i.exec(title);
  if (dept) return divisionForDepartment(Number(dept[1])) ?? UNASSIGNED;
  return UNASSIGNED;
}

// ---------------------------------------------------------------------------------------------
// GitHub
// ---------------------------------------------------------------------------------------------

/** Dept13 verdicts are PASS or FAIL only. */
export type Dept13Verdict = 'PASS' | 'FAIL';
export type VerdictLine = { verdict: Dept13Verdict; sha: string; at: string };

/** A full 40-hex git sha (GitHub returns lowercase). */
export const FULL_SHA_RE = /^[0-9a-f]{40}$/;

/**
 * The whole FIRST line of the body, exactly `Dept13 PASS @<40hex>` or `Dept13 FAIL @<40hex>`.
 * Anchored at both ends: no markdown, no text between the verdict and `@`, no short or long sha.
 */
export const VERDICT_LINE_RE = /^Dept13 (PASS|FAIL) @([0-9a-f]{40})$/;

/**
 * The Dept13 verdict of a review or comment body. Only the first line is read (a CRLF line end is
 * allowed); a verdict on any later line is not a verdict.
 */
export function parseDept13Verdict(
  body: string | null | undefined
): Omit<VerdictLine, 'at'> | null {
  if (!body) return null;
  const nl = body.indexOf('\n');
  const first = (nl === -1 ? body : body.slice(0, nl)).replace(/\r$/, '');
  const m = VERDICT_LINE_RE.exec(first);
  if (!m) return null;
  return { verdict: m[1] as Dept13Verdict, sha: m[2]! };
}

/** Latest verdict across reviews and comments (by timestamp). */
export function latestVerdict(
  items: Array<{ body?: string | null; at?: string | null }>
): VerdictLine | null {
  let best: VerdictLine | null = null;
  for (const it of items) {
    const v = parseDept13Verdict(it.body);
    if (!v || !it.at) continue;
    if (!best || it.at > best.at) best = { ...v, at: it.at };
  }
  return best;
}

/** Current only when both are full 40-hex shas and equal. Never truncates, never prefix-matches. */
export function shaMatches(verdictSha: string, headSha: string): boolean {
  if (typeof verdictSha !== 'string' || typeof headSha !== 'string') return false;
  const head = headSha.toLowerCase();
  return FULL_SHA_RE.test(verdictSha) && FULL_SHA_RE.test(head) && verdictSha === head;
}

export type PrSummary = {
  repo: string;
  number: number;
  title: string;
  url: string;
  state: 'open' | 'merged';
  draft: boolean;
  headSha: string;
  updatedAt: string;
  mergedAt: string | null;
  division: DivisionKey;
  dept13: (VerdictLine & { current: boolean }) | null;
};

type GhPull = {
  number: number;
  title: string;
  html_url: string;
  draft?: boolean;
  merged_at?: string | null;
  updated_at: string;
  head: { sha: string };
};
type GhReview = { body?: string | null; submitted_at?: string | null };
type GhComment = { body?: string | null; created_at?: string | null; updated_at?: string | null };

export type FetchLike = (
  _url: string,
  _init?: { method?: string; headers?: Record<string, string>; body?: string }
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text?: () => Promise<string>;
}>;

async function ghGet<T>(fetchFn: FetchLike, token: string, path: string): Promise<T> {
  const res = await fetchFn(`https://api.github.com${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'dabos-status-digest',
    },
  });
  // Status only: never echo the request headers or the response body.
  if (!res.ok) throw new Error(`GitHub ${path.split('?')[0]} -> HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function fetchRepoPulls(opts: {
  fetchFn: FetchLike;
  token: string;
  repo: string;
  now: Date;
}): Promise<PrSummary[]> {
  const { fetchFn, token, repo, now } = opts;
  const open = await ghGet<GhPull[]>(
    fetchFn,
    token,
    `/repos/${repo}/pulls?state=open&per_page=100`
  );
  const closed = await ghGet<GhPull[]>(
    fetchFn,
    token,
    `/repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=50`
  );
  const since = now.getTime() - MERGED_WINDOW_HOURS * 3600_000;
  const merged = closed.filter((p) => p.merged_at && Date.parse(p.merged_at) >= since);

  const out: PrSummary[] = [];
  for (const p of open) {
    const reviews = await ghGet<GhReview[]>(
      fetchFn,
      token,
      `/repos/${repo}/pulls/${p.number}/reviews?per_page=100`
    );
    const comments = await ghGet<GhComment[]>(
      fetchFn,
      token,
      `/repos/${repo}/issues/${p.number}/comments?per_page=100`
    );
    const v = latestVerdict([
      ...reviews.map((r) => ({ body: r.body, at: r.submitted_at })),
      ...comments.map((c) => ({ body: c.body, at: c.updated_at ?? c.created_at })),
    ]);
    out.push({
      repo,
      number: p.number,
      title: p.title,
      url: p.html_url,
      state: 'open',
      draft: Boolean(p.draft),
      headSha: p.head.sha,
      updatedAt: p.updated_at,
      mergedAt: null,
      division: divisionFromTitle(p.title),
      dept13: v ? { ...v, current: shaMatches(v.sha, p.head.sha) } : null,
    });
  }
  for (const p of merged) {
    out.push({
      repo,
      number: p.number,
      title: p.title,
      url: p.html_url,
      state: 'merged',
      draft: false,
      headSha: p.head.sha,
      updatedAt: p.updated_at,
      mergedAt: p.merged_at ?? null,
      division: divisionFromTitle(p.title),
      dept13: null,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Neon (read-only queries; the only write is insertDigestRow)
// ---------------------------------------------------------------------------------------------

export type TaskCount = { division: DivisionKey; status: string; basket: string | null; n: number };

export async function readTaskCounts(sql: DabosSql): Promise<TaskCount[]> {
  const rows = (await sql`
    SELECT division_id, department_id, status, basket, count(*)::int AS n
    FROM tasks
    WHERE status NOT IN ('done', 'cancelled')
    GROUP BY division_id, department_id, status, basket
  `) as Array<{
    division_id: string | null;
    department_id: string | null;
    status: string;
    basket: string | null;
    n: number;
  }>;
  const merged = new Map<string, TaskCount>();
  for (const r of rows) {
    let division = normaliseDivision(r.division_id);
    if (division === UNASSIGNED) division = normaliseDivision(r.department_id);
    const key = `${division}|${r.status}|${r.basket ?? ''}`;
    const prev = merged.get(key);
    if (prev) prev.n += Number(r.n);
    else merged.set(key, { division, status: r.status, basket: r.basket, n: Number(r.n) });
  }
  return [...merged.values()];
}

export type PendingApproval = {
  id: string;
  kind: string;
  title: string;
  createdAt: string;
  division: DivisionKey;
};

export async function readPendingApprovals(sql: DabosSql): Promise<PendingApproval[]> {
  const rows = (await sql`
    SELECT id::text AS id, kind, title, division_id, department_id, created_at
    FROM approval_queue
    WHERE status = 'pending'
    ORDER BY created_at ASC
    LIMIT 50
  `) as Array<{
    id: string;
    kind: string;
    title: string;
    division_id: string | null;
    department_id: string | null;
    created_at: Date | string;
  }>;
  return rows.map((r) => {
    let division = normaliseDivision(r.division_id);
    if (division === UNASSIGNED) division = normaliseDivision(r.department_id);
    return { id: r.id, kind: r.kind, title: r.title, createdAt: toIso(r.created_at), division };
  });
}

export type StatsPosted = Record<DivisionId, number>;

/** Live (not superseded) stat rows per division whose workspace_id ends in `-<YYYY-Www>`. */
export async function readStatsPosted(sql: DabosSql, week: OrgStatWeek): Promise<StatsPosted> {
  const suffix = `%-${week.id}`;
  const rows = (await sql`
    SELECT division_id, count(*)::int AS n
    FROM stats
    WHERE superseded_at IS NULL AND workspace_id LIKE ${suffix}
    GROUP BY division_id
  `) as Array<{ division_id: string; n: number }>;
  const out = Object.fromEntries(DIVISIONS.map((d) => [d, 0])) as StatsPosted;
  for (const r of rows) {
    const d = normaliseDivision(r.division_id);
    if (d !== UNASSIGNED) out[d] += Number(r.n);
  }
  return out;
}

export type CadenceRun = { roleId: string; ranAt: string };

export async function readLatestCadenceRuns(sql: DabosSql): Promise<CadenceRun[]> {
  const rows = (await sql`
    SELECT DISTINCT ON (role_id) role_id, ran_at
    FROM role_runs
    WHERE role_type = 'cadence'
    ORDER BY role_id, ran_at DESC
  `) as Array<{ role_id: string; ran_at: Date | string }>;
  return rows.map((r) => ({ roleId: r.role_id, ranAt: toIso(r.ran_at) }));
}

export async function insertDigestRow(sql: DabosSql, digest: StatusDigest): Promise<void> {
  const summary = JSON.stringify({ ...digest.json, markdown: digest.markdown });
  await sql`
    INSERT INTO role_runs (role_id, role_type, summary_json)
    VALUES (${DIGEST_ROLE_ID}, 'cadence', ${summary}::jsonb)
  `;
}

// ---------------------------------------------------------------------------------------------
// systemd (user units on ln02)
// ---------------------------------------------------------------------------------------------

export type RunCommand = (_cmd: string, _args: string[]) => Promise<string>;

/** Properties requested from systemd. Never ExecStart / command lines. */
export const TIMER_PROPS = [
  'Id',
  'ActiveState',
  'SubState',
  'Result',
  'LastTriggerUSec',
  'NextElapseUSecRealtime',
  'Unit',
];
export const SERVICE_PROPS = ['Id', 'ActiveState', 'SubState', 'Result', 'ExecMainStatus'];

export type TimerState = {
  id: string;
  activeState: string;
  subState: string;
  result: string;
  lastTrigger: string;
  next: string;
  unit: string;
  serviceResult: string | null;
  serviceExitStatus: string | null;
};

/** First column of `--plain --no-legend` output, without status bullets. */
export function parseUnitNames(output: string): string[] {
  return output
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s●*×]+/, '').trim())
    .filter(Boolean)
    .map((l) => l.split(/\s+/)[0]!)
    .filter((n) => /^[A-Za-z0-9@_.:\\-]+$/.test(n));
}

/** Parse `systemctl show` output: blocks separated by blank lines, `Key=Value` lines. */
export function parseShowBlocks(output: string): Array<Record<string, string>> {
  const blocks: Array<Record<string, string>> = [];
  let cur: Record<string, string> = {};
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) {
      if (Object.keys(cur).length) blocks.push(cur);
      cur = {};
      continue;
    }
    const i = line.indexOf('=');
    if (i > 0) cur[line.slice(0, i)] = line.slice(i + 1);
  }
  if (Object.keys(cur).length) blocks.push(cur);
  return blocks;
}

export async function readSystemdUserState(
  run: RunCommand,
  unitFilter?: RegExp
): Promise<{ timers: TimerState[]; failedUnits: string[] }> {
  const base = ['--user', '--no-pager'];
  let timerNames = parseUnitNames(
    await run('systemctl', [
      ...base,
      'list-units',
      '--all',
      '--type=timer',
      '--plain',
      '--no-legend',
    ])
  );
  if (unitFilter) timerNames = timerNames.filter((n) => unitFilter.test(n));
  const failedUnits = parseUnitNames(
    await run('systemctl', [...base, 'list-units', '--state=failed', '--plain', '--no-legend'])
  ).filter((n) => !unitFilter || unitFilter.test(n));

  if (!timerNames.length) return { timers: [], failedUnits };
  const timerBlocks = parseShowBlocks(
    await run('systemctl', [...base, 'show', ...timerNames, `--property=${TIMER_PROPS.join(',')}`])
  );
  const serviceNames = timerBlocks.map((b) => b.Unit).filter((u): u is string => Boolean(u));
  const serviceBlocks = serviceNames.length
    ? parseShowBlocks(
        await run('systemctl', [
          ...base,
          'show',
          ...serviceNames,
          `--property=${SERVICE_PROPS.join(',')}`,
        ])
      )
    : [];
  const svcById = new Map(serviceBlocks.map((b) => [b.Id, b]));
  const timers = timerBlocks.map((b) => {
    const svc = b.Unit ? svcById.get(b.Unit) : undefined;
    return {
      id: b.Id ?? '?',
      activeState: b.ActiveState ?? '?',
      subState: b.SubState ?? '?',
      result: b.Result ?? '?',
      lastTrigger: b.LastTriggerUSec || 'n/a',
      next: b.NextElapseUSecRealtime || 'n/a',
      unit: b.Unit ?? '',
      serviceResult: svc?.Result ?? null,
      serviceExitStatus: svc?.ExecMainStatus ?? null,
    };
  });
  return { timers, failedUnits };
}

// ---------------------------------------------------------------------------------------------
// ln02 checkout sync (logans-tools #59: ops/ln02/bin/dabos-checkout-sync.sh)
// ---------------------------------------------------------------------------------------------

/** Owner post for a failed checkout sync and for a failed, missing or stale digest. */
export const OWNER_POST = 'Dept12 Production (Div4)';
export const CHECKOUT_SYNC_FAIL_FILE = 'checkout-sync.FAIL';
export const CHECKOUT_SYNC_STATUS_FILE = 'checkout-sync.status.json';
const SYNC_OK_STATES = new Set(['ok', 'up_to_date']);

export type CheckoutSyncRepo = { repo: string; state: string; message: string };
export type CheckoutSyncState = {
  failFlag: boolean;
  failFlagText: string | null;
  lastRunState: string | null;
  endedAt: string | null;
  repos: CheckoutSyncRepo[];
  failingRepos: CheckoutSyncRepo[];
  statusError: string | null;
};

/** Reads a text file; resolves null when the file does not exist. */
export type ReadText = (_path: string) => Promise<string | null>;

function oneLine(v: unknown, max = 200): string {
  return String(v ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, max);
}

function repoName(p: string): string {
  const parts = p.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

/** The FAIL flag and the status file in `dir` (ln02: ~/.local/state/dabos). Reads only those two. */
export async function readCheckoutSyncState(
  dir: string,
  readText: ReadText
): Promise<CheckoutSyncState> {
  const join = (f: string) => `${dir.replace(/[\\/]+$/, '')}/${f}`;
  const flag = await readText(join(CHECKOUT_SYNC_FAIL_FILE));
  const raw = await readText(join(CHECKOUT_SYNC_STATUS_FILE));
  const out: CheckoutSyncState = {
    failFlag: flag !== null,
    failFlagText: flag === null ? null : oneLine(flag) || null,
    lastRunState: null,
    endedAt: null,
    repos: [],
    failingRepos: [],
    statusError: null,
  };
  if (raw === null) {
    out.statusError = 'no status file';
    return out;
  }
  try {
    const j = JSON.parse(raw) as {
      state?: unknown;
      ended_at_utc?: unknown;
      repos?: Array<{ repo?: unknown; state?: unknown; message?: unknown }>;
    };
    out.lastRunState = j.state == null ? null : oneLine(j.state, 60);
    out.endedAt = j.ended_at_utc == null ? null : oneLine(j.ended_at_utc, 40);
    out.repos = (Array.isArray(j.repos) ? j.repos : []).map((r) => ({
      repo: repoName(oneLine(r.repo)),
      state: oneLine(r.state, 40),
      message: oneLine(r.message),
    }));
    out.failingRepos = out.repos.filter((r) => !SYNC_OK_STATES.has(r.state));
  } catch {
    out.statusError = 'status file is not valid JSON';
  }
  return out;
}

/** Alert lines for the digest: the FAIL flag, or an unreadable status. */
export function checkoutSyncAlerts(c: CheckoutSyncState | null): string[] {
  if (!c) return [];
  const out: string[] = [];
  if (c.failFlag) {
    const failing = c.failingRepos.length
      ? c.failingRepos.map((r) => `${r.repo} ${r.state}`).join(', ')
      : 'see checkout-sync.status.json';
    out.push(
      `${CHECKOUT_SYNC_FAIL_FILE} present (${failing}); owner ${OWNER_POST}`
    );
  } else if (c.statusError === 'status file is not valid JSON') {
    out.push(`${CHECKOUT_SYNC_STATUS_FILE} unreadable; owner ${OWNER_POST}`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------------------------

export type DigestInput = {
  now: Date;
  host: string;
  week: OrgStatWeek;
  prs: PrSummary[] | null;
  tasks: TaskCount[] | null;
  approvals: PendingApproval[] | null;
  stats: StatsPosted | null;
  cadence: CadenceRun[] | null;
  systemd: { timers: TimerState[]; failedUnits: string[] } | null;
  checkoutSync: CheckoutSyncState | null;
  /** Open build orders (start → 24 h after finish). null = source unavailable. */
  openOrders: OpenOrderLine[] | null;
  /** Renpho STALE/FAILED flag from ln02 fitness-sync (optional). */
  renphoFlag?: RenphoFlagState | null;
  /** Last Berlin day+kind the Renpho flag was included in a Telegram tip. */
  renphoLastTipped?: { berlinDate: string; kind: string } | null;
  /** Counts-only mail brief + live IMAP counts. null = source unavailable. */
  mailCounts?: MailCountsState | null;
  sourceErrors: Array<{ source: string; error: string }>;
};

export type MailBookCount = {
  book: string;
  inboxCount: number | null;
  watchCount: number | null;
  oldestDays: number | null;
  count24h: number | null;
  flagged24h: number | null;
  newest: string | null;
};

export type MailCountsState = {
  briefGeneratedAt: string | null;
  liveGeneratedAt: string | null;
  stale: boolean;
  books: MailBookCount[];
  liveInbox: number | null;
  liveWatch: number | null;
};

export type DivisionSummary = {
  division: DivisionKey;
  openPrs: number;
  needsDept13: number;
  readyForLogan: number;
  failedAtHead: number;
  mergedLast24h: number;
  openTasks: number;
  reassessTasks: number;
  pendingApprovals: number;
  statsPostedLastWeek: boolean | null;
};

export type StatusDigest = {
  markdown: string;
  json: {
    version: 1;
    generatedAt: string;
    host: string;
    week: string;
    divisions: DivisionSummary[];
    needsLogan: string[];
    needsDept13: string[];
    failAtHead: string[];
    machineAlerts: string[];
    checkoutSync: CheckoutSyncState | null;
    openOrders: OpenOrderLine[] | null;
    ownerPost: string;
    sourceErrors: Array<{ source: string; error: string }>;
  };
};

/** ln02 fitness-sync flag: no new Renpho cloud reading, or login/fetch failed. */
export type RenphoFlagState = {
  kind: 'STALE' | 'FAILED' | string;
  detail?: string;
  latestReadingAt?: string;
  flaggedAt?: string;
};

export function parseRenphoFlag(text: string | null | undefined): RenphoFlagState | null {
  if (!text?.trim()) return null;
  try {
    const j = JSON.parse(text) as Record<string, unknown>;
    const kind = String(j.kind || '').toUpperCase();
    if (kind !== 'STALE' && kind !== 'FAILED') return null;
    return {
      kind,
      detail: typeof j.detail === 'string' ? j.detail : undefined,
      latestReadingAt: typeof j.latest_reading_at === 'string' ? j.latest_reading_at : undefined,
      flaggedAt: typeof j.flagged_at === 'string' ? j.flagged_at : undefined,
    };
  } catch {
    return { kind: 'FAILED', detail: 'flag unreadable' };
  }
}

export function parseRenphoTipped(
  text: string | null | undefined
): { berlinDate: string; kind: string } | null {
  if (!text?.trim()) return null;
  try {
    const j = JSON.parse(text) as Record<string, unknown>;
    const berlinDate = typeof j.berlin_date === 'string' ? j.berlin_date : '';
    const kind = typeof j.kind === 'string' ? j.kind : '';
    if (!berlinDate || !kind) return null;
    return { berlinDate, kind };
  } catch {
    return null;
  }
}

/** YYYY-MM-DD in Europe/Berlin. */
export function berlinDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function berlinDayLabel(d: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

/** Human line for digest / Telegram. Date only — no weight or body-comp values. */
export function formatRenphoAlert(flag: RenphoFlagState, now: Date): string {
  if (flag.kind === 'STALE') {
    let latestLabel = 'unknown date';
    let ageH: number | null = null;
    if (flag.latestReadingAt) {
      const t = new Date(flag.latestReadingAt);
      if (!Number.isNaN(t.getTime())) {
        latestLabel = berlinDayLabel(t);
        ageH = (now.getTime() - t.getTime()) / 36e5;
      }
    }
    const days = ageH != null ? Math.max(1, Math.round(ageH / 24)) : null;
    const ageBit = days != null ? ` for ${days} day${days === 1 ? '' : 's'}` : '';
    return `Renpho weigh-in overdue: no new cloud reading${ageBit} (latest ${latestLabel})`;
  }
  const brief = (flag.detail || 'login or fetch error').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `Renpho sync failed: ${brief}`;
}

export function isRenphoNeedLine(s: string): boolean {
  return /^(Renpho weigh-in overdue:|Renpho sync failed:)/.test(s);
}

export function shouldTipRenphoToday(
  lastTipped: { berlinDate: string; kind: string } | null | undefined,
  now: Date,
  kind: string
): boolean {
  if (!lastTipped) return true;
  return !(lastTipped.berlinDate === berlinDate(now) && lastTipped.kind === kind);
}

export function berlinStamp(d: Date): string {
  const s = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
  return `${s} Berlin`;
}

function toIso(v: Date | string): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

function prRef(p: PrSummary): string {
  const repo = p.repo.split('/')[1];
  return `${repo}#${p.number}`;
}

/** Short human note for a PR line (no agent jargon). */
function reviewNote(p: PrSummary): string {
  if (!p.dept13) return 'waiting on Dept13 review';
  if (p.dept13.current) {
    return p.dept13.verdict === 'PASS' ? 'Dept13 passed this version' : 'Dept13 failed this version';
  }
  return `Dept13 reviewed an older commit (@${p.dept13.sha.slice(0, 8)}; head ${p.headSha.slice(0, 8)})`;
}

function prLine(p: PrSummary): string {
  const sha = p.headSha.slice(0, 8);
  return `${prRef(p)}${p.draft ? ' (draft)' : ''} @${sha}: ${p.title} — ${reviewNote(p)}`;
}

export function buildDigest(input: DigestInput): StatusDigest {
  const openPrs = (input.prs ?? []).filter((p) => p.state === 'open');
  const merged = (input.prs ?? []).filter((p) => p.state === 'merged');
  const ready = openPrs.filter((p) => p.dept13?.current && p.dept13.verdict === 'PASS');
  const needs13 = openPrs.filter((p) => !p.draft && !(p.dept13?.current ?? false));
  const failing = openPrs.filter((p) => p.dept13?.current && p.dept13.verdict !== 'PASS');

  const keys: DivisionKey[] = [...DIVISIONS, UNASSIGNED];
  const divisions: DivisionSummary[] = keys.map((division) => {
    const tasks = (input.tasks ?? []).filter((t) => t.division === division);
    return {
      division,
      openPrs: openPrs.filter((p) => p.division === division).length,
      needsDept13: needs13.filter((p) => p.division === division).length,
      readyForLogan: ready.filter((p) => p.division === division).length,
      failedAtHead: failing.filter((p) => p.division === division).length,
      mergedLast24h: merged.filter((p) => p.division === division).length,
      openTasks: tasks.filter((t) => t.status !== 'reassess').reduce((a, t) => a + t.n, 0),
      reassessTasks: tasks.filter((t) => t.status === 'reassess').reduce((a, t) => a + t.n, 0),
      pendingApprovals: (input.approvals ?? []).filter((a) => a.division === division).length,
      statsPostedLastWeek:
        division === UNASSIGNED || !input.stats
          ? null
          : (input.stats[division as DivisionId] ?? 0) > 0,
    };
  });

  const needsLogan = [
    ...ready.map((p) => `Ready to merge: ${prLine(p)}`),
    ...(input.approvals ?? []).map(
      (a) =>
        `Approval waiting [aq:${a.id}] (${a.kind}, since ${berlinStamp(new Date(a.createdAt))}): ${a.title}`
    ),
  ];
  const needsDept13 = needs13.map(prLine);
  const machineAlerts: string[] = [];
  for (const t of input.systemd?.timers ?? []) {
    if (t.activeState !== 'active')
      machineAlerts.push(`timer ${t.id} is ${t.activeState}/${t.subState}`);
    if (t.serviceResult && t.serviceResult !== 'success')
      machineAlerts.push(
        `${t.unit} last result ${t.serviceResult} (exit ${t.serviceExitStatus ?? '?'})`
      );
  }
  for (const u of input.systemd?.failedUnits ?? []) machineAlerts.push(`failed unit ${u}`);
  machineAlerts.push(...checkoutSyncAlerts(input.checkoutSync));
  if (input.renphoFlag) {
    const line = formatRenphoAlert(input.renphoFlag, input.now);
    machineAlerts.push(line);
    if (shouldTipRenphoToday(input.renphoLastTipped, input.now, input.renphoFlag.kind)) {
      // Front of the list so the ≤3-line Telegram tip includes it.
      needsLogan.unshift(line);
    }
  }

  const failAtHead = failing.map((p) => prLine(p));

  const L: string[] = [];
  L.push(`# DABOS status — ${berlinStamp(input.now)}`);
  L.push('');
  L.push(`Host ${input.host}. Last closed stat week: ${input.week.id}.`);
  L.push(`If this page is stale (>2h30) or missing: ${OWNER_POST}.`);
  L.push('');
  L.push(`## Needs you (${needsLogan.length})`);
  L.push(...(needsLogan.length ? needsLogan.map((s) => `- ${s}`) : ['- nothing']));
  L.push('');
  L.push(`## Waiting on Dept13 review (${needsDept13.length})`);
  L.push(...(needsDept13.length ? needsDept13.map((s) => `- ${s}`) : ['- nothing']));
  if (failAtHead.length) {
    L.push('');
    L.push(`## Failed review at current head (${failAtHead.length})`);
    L.push(...failAtHead.map((s) => `- ${s}`));
  }
  L.push('');
  L.push('## Divisions');
  L.push(
    '| Div | open PRs | need review | ready for you | merged 24h | open tasks | reassess | approvals | stats ' +
      input.week.id +
      ' |'
  );
  L.push('|---|---|---|---|---|---|---|---|---|');
  for (const d of divisions) {
    if (
      d.division === UNASSIGNED &&
      !d.openPrs &&
      !d.mergedLast24h &&
      !d.openTasks &&
      !d.reassessTasks &&
      !d.pendingApprovals
    )
      continue;
    const stats =
      d.statsPostedLastWeek === null ? '—' : d.statsPostedLastWeek ? 'posted' : 'NOT posted';
    L.push(
      `| ${d.division} | ${d.openPrs} | ${d.needsDept13} | ${d.readyForLogan} | ${d.mergedLast24h} | ${d.openTasks} | ${d.reassessTasks} | ${d.pendingApprovals} | ${stats} |`
    );
  }
  L.push('');
  L.push(`## Merged in the last ${MERGED_WINDOW_HOURS} h (${merged.length})`);
  L.push(
    ...(merged.length
      ? merged.map((p) => `- ${prRef(p)} @${p.headSha.slice(0, 8)}: ${p.title}`)
      : ['- none'])
  );
  L.push('');
  L.push('## Cadences (latest role_runs)');
  if (input.cadence) {
    L.push(
      ...(input.cadence.length
        ? input.cadence.map((c) => `- ${c.roleId}: ${berlinStamp(new Date(c.ranAt))}`)
        : ['- none'])
    );
  } else L.push('- unavailable');
  L.push('');
  L.push(`## ${input.host} user timers`);
  if (input.systemd) {
    L.push(...(machineAlerts.length ? machineAlerts.map((s) => `- ALERT ${s}`) : ['- no alerts']));
    for (const t of input.systemd.timers) {
      L.push(
        `- ${t.id}: ${t.activeState}/${t.subState}, last ${t.lastTrigger}, next ${t.next}, service ${t.serviceResult ?? '?'}`
      );
    }
  } else L.push('- unavailable');
  L.push('');
  L.push(`## ${input.host} checkout sync (owner ${OWNER_POST})`);
  const cs = input.checkoutSync;
  if (cs) {
    L.push(
      cs.failFlag
        ? `- ALERT ${CHECKOUT_SYNC_FAIL_FILE} present${cs.failFlagText ? `: ${cs.failFlagText}` : ''}`
        : `- no ${CHECKOUT_SYNC_FAIL_FILE}`
    );
    if (cs.statusError) L.push(`- status: ${cs.statusError}`);
    else
      L.push(
        `- last run ${cs.lastRunState ?? '?'}${cs.endedAt ? ` at ${cs.endedAt}` : ''}`,
        ...cs.repos.map((r) => `- ${r.repo}: ${r.state}${r.message ? ` (${r.message})` : ''}`)
      );
  } else L.push('- unavailable');
  L.push('');
  L.push('## Mail counts');
  const mail = input.mailCounts;
  if (mail) {
    if (mail.stale) L.push('- ALERT mail counts stale (>2 h)');
    L.push(
      `- brief generated ${mail.briefGeneratedAt ?? '—'}; live generated ${mail.liveGeneratedAt ?? '—'}`
    );
    if (mail.liveInbox !== null || mail.liveWatch !== null) {
      L.push(`- live IMAP mail@: INBOX ${mail.liveInbox ?? '—'}; Watch ${mail.liveWatch ?? '—'}`);
    }
    for (const b of mail.books) {
      L.push(
        `- ${b.book}: INBOX ${b.inboxCount ?? '—'}; Watch ${b.watchCount ?? '—'}; oldest ${b.oldestDays ?? '—'} d; 24h ${b.count24h ?? '—'}; flagged ${b.flagged24h ?? '—'}; newest ${b.newest ?? '—'}`
      );
    }
  } else L.push('- unavailable');
  L.push('');
  const openSection = buildOpenOrdersSection(input.openOrders);
  if (openSection) L.push(openSection.trimEnd(), '');
  else {
    L.push('## Open orders');
    L.push('- unavailable');
    L.push('');
  }
  if (input.sourceErrors.length) {
    L.push('## Source errors');
    L.push(...input.sourceErrors.map((e) => `- ${e.source}: ${e.error}`));
    L.push('');
  }

  return {
    markdown: L.join('\n'),
    json: {
      version: 1,
      generatedAt: input.now.toISOString(),
      host: input.host,
      week: input.week.id,
      divisions,
      needsLogan,
      needsDept13,
      failAtHead,
      machineAlerts,
      checkoutSync: input.checkoutSync,
      openOrders: input.openOrders,
      mailCounts: input.mailCounts ?? null,
      ownerPost: OWNER_POST,
      sourceErrors: input.sourceErrors,
    },
  };
}

/** Collect every source; a failing source becomes a sourceErrors entry, never a crash. */
export async function collectDigestInput(deps: {
  now: Date;
  host: string;
  sql: DabosSql | null;
  github: { fetchFn: FetchLike; token: string } | null;
  run: RunCommand | null;
  unitFilter?: RegExp;
  repos?: readonly string[];
  checkoutSync?: { dir: string; readText: ReadText } | null;
  renphoFlag?: { path: string; readText: ReadText } | null;
  renphoLastTipped?: { berlinDate: string; kind: string } | null;
  mailCounts?: { dir: string; readText: ReadText } | null;
}): Promise<DigestInput> {
  const sourceErrors: DigestInput['sourceErrors'] = [];
  const week = closedOrgWeek(deps.now);
  const safe = async <T>(source: string, fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch (e) {
      sourceErrors.push({ source, error: errorText(e) });
      return null;
    }
  };

  let prs: PrSummary[] | null = null;
  if (deps.github) {
    const gh = deps.github;
    prs = [];
    for (const repo of deps.repos ?? DIGEST_REPOS) {
      const r = await safe(`github ${repo}`, () => fetchRepoPulls({ ...gh, repo, now: deps.now }));
      if (r) prs.push(...r);
    }
  } else sourceErrors.push({ source: 'github', error: 'DABOS_DIGEST_GITHUB_TOKEN not set' });

  let tasks = null;
  let approvals = null;
  let stats = null;
  let cadence = null;
  let openOrders: OpenOrderLine[] | null = null;
  if (deps.sql) {
    const sql = deps.sql;
    tasks = await safe('neon tasks', () => readTaskCounts(sql));
    approvals = await safe('neon approval_queue', () => readPendingApprovals(sql));
    stats = await safe('neon stats', () => readStatsPosted(sql, week));
    cadence = await safe('neon role_runs', () => readLatestCadenceRuns(sql));
    // Display only. Stall INSERTs run under dabos_build_receipt via `dabos:route-stalls`.
    openOrders = await safe('neon open-orders', () => readOpenOrders(sql, deps.now));
  } else sourceErrors.push({ source: 'neon', error: 'DABOS_DIGEST_DATABASE_URL not set' });

  const systemd = deps.run
    ? await safe('systemd --user', () => readSystemdUserState(deps.run!, deps.unitFilter))
    : null;
  if (!deps.run)
    sourceErrors.push({ source: 'systemd', error: 'disabled (DABOS_DIGEST_SYSTEMD=off)' });

  const cs = deps.checkoutSync;
  const checkoutSync = cs
    ? await safe('checkout-sync', () => readCheckoutSyncState(cs.dir, cs.readText))
    : null;
  if (!cs) sourceErrors.push({ source: 'checkout-sync', error: 'not configured' });

  const rf = deps.renphoFlag;
  let renphoFlag: RenphoFlagState | null = null;
  if (rf) {
    const text = await safe('renpho-flag', () => rf.readText(rf.path));
    if (text) renphoFlag = parseRenphoFlag(text);
  }

  const mc = deps.mailCounts;
  const mailCounts = mc
    ? await safe('mail-counts', () => readMailCounts(mc.dir, mc.readText, deps.now))
    : null;
  if (!mc) sourceErrors.push({ source: 'mail-counts', error: 'not configured' });

  return {
    now: deps.now,
    host: deps.host,
    week,
    prs,
    tasks,
    approvals,
    stats,
    cadence,
    systemd,
    checkoutSync,
    openOrders,
    renphoFlag,
    renphoLastTipped: deps.renphoLastTipped ?? null,
    mailCounts,
    sourceErrors,
  };
}

const MAIL_STALE_MS = 2 * 60 * 60 * 1000;

function numOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v : null;
}

/** Counts and ages only. Drops every other field so subjects and senders cannot leak. */
export function parseMailBrief(text: string): {
  generatedAt: string | null;
  books: MailBookCount[];
} {
  const j = JSON.parse(text) as { generated_at?: unknown; accounts?: unknown };
  const accounts = Array.isArray(j.accounts) ? j.accounts : [];
  const books: MailBookCount[] = [];
  for (const raw of accounts) {
    if (!raw || typeof raw !== 'object') continue;
    const a = raw as Record<string, unknown>;
    const book = strOrNull(a.book);
    if (!book) continue;
    books.push({
      book,
      inboxCount: numOrNull(a.inbox_count),
      watchCount: numOrNull(a.watch_count),
      oldestDays: numOrNull(a.inbox_oldest_days),
      count24h: numOrNull(a.count_24h),
      flagged24h: numOrNull(a.action_required_24h),
      newest: strOrNull(a.last_message_at),
    });
  }
  return { generatedAt: strOrNull(j.generated_at), books };
}

export function parseMailLiveCounts(text: string): {
  generatedAt: string | null;
  inbox: number | null;
  watch: number | null;
} {
  const j = JSON.parse(text) as {
    generated_at?: unknown;
    inbox?: { count?: unknown };
    watch?: { count?: unknown };
  };
  return {
    generatedAt: strOrNull(j.generated_at),
    inbox: numOrNull(j.inbox?.count),
    watch: numOrNull(j.watch?.count),
  };
}

export async function readMailCounts(
  dir: string,
  readText: ReadText,
  now: Date
): Promise<MailCountsState> {
  const briefText = await readText(`${dir.replace(/[\\/]$/, '')}/mail-brief-latest.json`);
  const liveText = await readText(`${dir.replace(/[\\/]$/, '')}/mail-counts-live.json`);
  if (!briefText && !liveText) throw new Error('mail-brief-latest.json and mail-counts-live.json missing');
  const brief = briefText ? parseMailBrief(briefText) : { generatedAt: null, books: [] };
  const live = liveText ? parseMailLiveCounts(liveText) : { generatedAt: null, inbox: null, watch: null };
  const stamps = [brief.generatedAt, live.generatedAt]
    .map((s) => (s ? Date.parse(s) : NaN))
    .filter((n) => Number.isFinite(n));
  const newest = stamps.length ? Math.max(...stamps) : NaN;
  const stale = !Number.isFinite(newest) || now.getTime() - newest > MAIL_STALE_MS;
  return {
    briefGeneratedAt: brief.generatedAt,
    liveGeneratedAt: live.generatedAt,
    stale,
    books: brief.books,
    liveInbox: live.inbox,
    liveWatch: live.watch,
  };
}

/** Error text without connection strings or tokens. */
export function errorText(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  return raw
    .replace(/postgres(?:ql)?:\/\/\S+/gi, '<connection string>')
    .replace(/\b(gh[pousr]_|github_pat_)[A-Za-z0-9_]+/g, '<token>')
    .slice(0, 300);
}

/** Default human pull URL for Telegram tips (override via DABOS_DIGEST_PULL_URL). */
/** Clean path on dabos subdomain (proxy rewrites /digest → /dabos/digest). */
export const DEFAULT_DIGEST_PULL_URL = 'https://dabos.logans.tools/digest';

/**
 * Founder ruling 2026-11-08: Telegram tip ≤5 lines —
 * one counts line + up to three “needs you” lines + pull link.
 * Never includes full digest markdown, Neon task titles, or secrets.
 */
export function buildTelegramTip(
  digest: StatusDigest,
  opts?: { pullUrl?: string; maxNeedsLines?: number }
): string {
  const pull = (opts?.pullUrl ?? DEFAULT_DIGEST_PULL_URL).trim() || DEFAULT_DIGEST_PULL_URL;
  const maxNeeds = opts?.maxNeedsLines ?? 3;
  const nLogan = digest.json.needsLogan.length;
  const n13 = digest.json.needsDept13.length;
  const nAlert = digest.json.machineAlerts.length;
  const stamp = berlinStamp(new Date(digest.json.generatedAt));
  const lines: string[] = [
    `DABOS status ${stamp} · needs you:${nLogan} · review:${n13} · alerts:${nAlert}`,
  ];
  if (nLogan === 0) {
    lines.push('Nothing needs you.');
  } else {
    for (const item of digest.json.needsLogan.slice(0, maxNeeds)) {
      const bullet = tipNeedBullet(item);
      if (bullet) lines.push(bullet);
    }
  }
  lines.push(`Open: ${pull}`);
  return lines.slice(0, 5).join('\n');
}

/** One tip bullet: keep ref + title; drop long review footnotes. */
function tipNeedBullet(item: string): string {
  const parts = parseDigestNeedLine(item);
  if (parts.ref) {
    const action = /^(Ready to merge|Merge yes\?)/i.test(item.trim()) ? 'Ready to merge — ' : '';
    return `• ${action}${parts.ref}: ${parts.title}`.replace(/\s+/g, ' ').trim().slice(0, 122);
  }
  const one = item.replace(/\s+/g, ' ').trim().slice(0, 120);
  return one ? `• ${one}` : '';
}

export type TelegramTipSendResult =
  | { sent: false; reason: 'disabled' | 'missing_env' | 'empty' }
  | { sent: true; messageId?: number }
  | { sent: false; reason: 'http'; status: number; detail: string };

/**
 * Opt-in Telegram Bot API send. Secrets from env only (never logged).
 * DABOS_DIGEST_TELEGRAM_TIP=1 + BOT_TOKEN + CHAT_ID required.
 */
export async function sendTelegramTip(deps: {
  text: string;
  botToken: string | null | undefined;
  chatId: string | null | undefined;
  enabled: boolean;
  fetchFn?: FetchLike;
}): Promise<TelegramTipSendResult> {
  if (!deps.enabled) return { sent: false, reason: 'disabled' };
  const token = deps.botToken?.trim();
  const chatId = deps.chatId?.trim();
  if (!token || !chatId) return { sent: false, reason: 'missing_env' };
  const text = deps.text.trim();
  if (!text) return { sent: false, reason: 'empty' };
  const fetchFn = deps.fetchFn ?? (fetch as unknown as FetchLike);
  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
    }),
  });
  if (!res.ok) {
    const body = res.text ? await res.text().catch(() => '') : '';
    return {
      sent: false,
      reason: 'http',
      status: res.status,
      detail: body.split(token).join('<token>').slice(0, 200),
    };
  }
  let messageId: number | undefined;
  try {
    const data = (await res.json()) as { result?: { message_id?: number } };
    messageId = data.result?.message_id;
  } catch {
    /* ignore parse */
  }
  return { sent: true, messageId };
}

function asStringList(v: unknown): string[] {
  return Array.isArray(v) ? v.map(String) : [];
}

function asDivisions(v: unknown): DivisionSummary[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((row) => {
      if (!row || typeof row !== 'object') return null;
      const r = row as Record<string, unknown>;
      const division = typeof r.division === 'string' ? r.division : null;
      if (!division) return null;
      return {
        division: division as DivisionSummary['division'],
        openPrs: Number(r.openPrs) || 0,
        needsDept13: Number(r.needsDept13) || 0,
        readyForLogan: Number(r.readyForLogan) || 0,
        failedAtHead: Number(r.failedAtHead) || 0,
        mergedLast24h: Number(r.mergedLast24h) || 0,
        openTasks: Number(r.openTasks) || 0,
        reassessTasks: Number(r.reassessTasks) || 0,
        pendingApprovals: Number(r.pendingApprovals) || 0,
        statsPostedLastWeek:
          r.statsPostedLastWeek === null || r.statsPostedLastWeek === undefined
            ? null
            : Boolean(r.statsPostedLastWeek),
      } satisfies DivisionSummary;
    })
    .filter((d): d is DivisionSummary => d !== null);
}

/** Split a digester PR line into scannable parts for the pull UI. */
export function parseDigestNeedLine(line: string): {
  ref: string | null;
  title: string;
  note: string | null;
  approvalId: string | null;
  href: string | null;
} {
  const raw = line.replace(/\s+/g, ' ').trim();
  const aqMatch = raw.match(/\baq:([0-9a-f-]{36})\b/i);
  const approvalId = aqMatch?.[1] ?? null;
  const withoutAq = approvalId
    ? raw
        .replace(/\s*\[aq:[0-9a-f-]{36}\]\s*/i, ' ')
        .replace(/\s*·\s*aq:[0-9a-f-]{36}\b/i, '')
        .replace(/\s+/g, ' ')
        .trim()
    : raw;
  const body = withoutAq.replace(/^(Ready to merge|Merge yes\?):\s*/i, '');
  const m = body.match(
    /^((?:DABOS|logans-tools)#\d+(?:\s*\(draft\))?)\s*@[0-9a-f]{7,40}:\s*(.+?)\s*—\s*(.+)$/i
  );
  if (!m) {
    return {
      ref: null,
      title: withoutAq,
      note: null,
      approvalId,
      href: approvalId ? `/dabos/approvals/${approvalId}` : null,
    };
  }
  return {
    ref: m[1]!.trim(),
    title: m[2]!.trim(),
    note: m[3]!.trim(),
    approvalId,
    href: approvalId ? `/dabos/approvals/${approvalId}` : null,
  };
}

/**
 * PRD-014 Phase A: systemd noise humans do not chase (desktop portals, user session helpers).
 * Tip/JSON still carries them; Status demotes into a collapsed bucket.
 */
const NOISE_MACHINE_ALERT_RE =
  /xdg-desktop-portal|xdg-permission|pipewire|pulseaudio|gvfs|evolution-|\.scope\b|user@\d+\.service/i;

export function isNoiseMachineAlert(alert: string): boolean {
  return NOISE_MACHINE_ALERT_RE.test(alert);
}

export function partitionMachineAlerts(alerts: string[]): {
  actionable: string[];
  noise: string[];
} {
  const actionable: string[] = [];
  const noise: string[] = [];
  for (const a of alerts) {
    if (isNoiseMachineAlert(a)) noise.push(a);
    else actionable.push(a);
  }
  return { actionable, noise };
}

/** Newest status_digest row for the pull UI. */
export async function readLatestStatusDigest(sql: DabosSql): Promise<{
  ranAt: string;
  markdown: string;
  needsLogan: string[];
  needsDept13: string[];
  failAtHead: string[];
  machineAlerts: string[];
  divisions: DivisionSummary[];
  week: string | null;
  ownerPost: string | null;
  sourceErrors: Array<{ source: string; error: string }>;
  host: string | null;
} | null> {
  const rows = (await sql`
    SELECT ran_at, summary_json
    FROM role_runs
    WHERE role_id = ${DIGEST_ROLE_ID}
    ORDER BY ran_at DESC
    LIMIT 1
  `) as Array<{ ran_at: Date | string; summary_json: Record<string, unknown> | null }>;
  if (!rows.length) return null;
  const j = rows[0].summary_json ?? {};
  const markdown = typeof j.markdown === 'string' ? j.markdown : '';
  const sourceErrors = Array.isArray(j.sourceErrors)
    ? j.sourceErrors
        .map((e) => {
          if (!e || typeof e !== 'object') return null;
          const row = e as Record<string, unknown>;
          if (typeof row.source !== 'string' || typeof row.error !== 'string') return null;
          return { source: row.source, error: row.error };
        })
        .filter((e): e is { source: string; error: string } => e !== null)
    : [];
  return {
    ranAt: toIso(rows[0].ran_at),
    markdown,
    needsLogan: asStringList(j.needsLogan),
    needsDept13: asStringList(j.needsDept13),
    failAtHead: asStringList(j.failAtHead),
    machineAlerts: asStringList(j.machineAlerts),
    divisions: asDivisions(j.divisions),
    week: typeof j.week === 'string' ? j.week : null,
    ownerPost: typeof j.ownerPost === 'string' ? j.ownerPost : null,
    sourceErrors,
    host: typeof j.host === 'string' ? j.host : null,
  };
}
