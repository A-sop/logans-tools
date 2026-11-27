/**
 * When a task goes done/cancelled, flip dependents that cite its UUID in
 * ingest_meta.blocked_by (JSON — no SQL depends_on).
 *
 * Same algorithm as DABOS `scripts/dept02-coordination/Flip-BlockedDependents.mjs`
 * (CLI dry-run/live). This module is the API/hook path.
 *
 * Ruling: DABOS docs/reference/dept02-coordination/ruling-named-blockers-no-empty-blocked-2026-11-27.md
 */
/** Compatible with getDabosSql() / neon() tagged templates. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sql = (strings: TemplateStringsArray, ...values: any[]) => Promise<any[]>;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FlipPlan = {
  id: string;
  title: string;
  from: string;
  to: 'todo' | 'blocked';
  remaining: string[];
};

export type FlipResult = {
  closer: { id: string; status: string; title: string };
  flipped: FlipPlan[];
};

export function blockedByTokens(meta: Record<string, unknown> | null | undefined): string[] {
  const raw = meta?.blocked_by;
  if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean);
  if (typeof raw === 'string' && raw.trim()) return [raw.trim()];
  return [];
}

export function planDependentFlip(input: {
  closerId: string;
  meta: Record<string, unknown>;
  remainingOpenIds: Set<string>;
}): {
  nextStatus: 'todo' | 'blocked';
  nextMeta: Record<string, unknown>;
  stillBlocking: string[];
} {
  const remaining = blockedByTokens(input.meta).filter((t) => t !== input.closerId);
  const stillBlocking = remaining.filter(
    (t) => t === 'founder-a5' || (UUID_RE.test(t) && input.remainingOpenIds.has(t))
  );
  const flipToTodo = stillBlocking.length === 0;
  const nextMeta: Record<string, unknown> = {
    ...input.meta,
    blocked_by: stillBlocking,
  };
  if (flipToTodo) {
    delete nextMeta.blocked_reason;
  } else if (!nextMeta.blocked_reason) {
    nextMeta.blocked_reason = input.meta.blocked_reason || 'remaining named blocker(s)';
  }
  return {
    nextStatus: flipToTodo ? 'todo' : 'blocked',
    nextMeta,
    stillBlocking,
  };
}

/**
 * Live flip. Caller must already have set the closer to done|cancelled.
 * No-ops (empty flipped) if closer is not done/cancelled or has no dependents.
 */
export async function flipBlockedDependents(sql: Sql, closedTaskId: string): Promise<FlipResult> {
  if (!UUID_RE.test(closedTaskId)) {
    throw new Error(`Invalid task id: ${closedTaskId}`);
  }

  const closed = await sql`
    SELECT id::text AS id, title, status, basket
    FROM tasks
    WHERE id = ${closedTaskId}::uuid
  `;
  if (!closed[0]) {
    throw new Error(`Task not found: ${closedTaskId}`);
  }

  const closer = closed[0] as { id: string; title: string; status: string };
  if (!['done', 'cancelled'].includes(closer.status)) {
    return {
      closer: { id: closer.id, status: closer.status, title: closer.title },
      flipped: [],
    };
  }

  const dependents = await sql`
    SELECT id::text AS id,
           title,
           status,
           basket,
           coalesce(description, '') AS description,
           ingest_meta
    FROM tasks
    WHERE status = 'blocked'
      AND COALESCE(basket, 'in') IN ('in', 'pending')
      AND ingest_meta->'blocked_by' IS NOT NULL
      AND (
        (
          jsonb_typeof(ingest_meta->'blocked_by') = 'array'
          AND ingest_meta->'blocked_by' ? ${closedTaskId}
        )
        OR (
          jsonb_typeof(ingest_meta->'blocked_by') = 'string'
          AND btrim(ingest_meta->>'blocked_by') = ${closedTaskId}
        )
      )
    ORDER BY created_at ASC
  `;

  const short = closedTaskId.slice(0, 8);
  const stamp = new Date().toISOString().slice(0, 10);
  const results: FlipPlan[] = [];

  for (const dep of dependents as Array<{
    id: string;
    title: string;
    status: string;
    description: string;
    ingest_meta: Record<string, unknown> | null;
  }>) {
    const meta =
      dep.ingest_meta && typeof dep.ingest_meta === 'object' ? { ...dep.ingest_meta } : {};
    const remaining = blockedByTokens(meta).filter((t) => t !== closedTaskId);
    const openUuids = remaining.filter((t) => UUID_RE.test(t));
    let openStill: Array<{ id: string; status: string }> = [];
    if (openUuids.length > 0) {
      openStill = (await sql`
        SELECT id::text AS id, status
        FROM tasks
        WHERE id = ANY(${openUuids}::uuid[])
          AND status NOT IN ('done', 'cancelled')
      `) as Array<{ id: string; status: string }>;
    }
    const openIds = new Set(openStill.map((r) => r.id));
    const { nextStatus, nextMeta, stillBlocking } = planDependentFlip({
      closerId: closedTaskId,
      meta,
      remainingOpenIds: openIds,
    });

    const note = `\n\n[${stamp} Flip-BlockedDependents] Cleared blocker ${short} (${closer.status}). ${
      nextStatus === 'todo'
        ? 'No open blockers left → status todo.'
        : `Still waiting on: ${stillBlocking.join(', ')}.`
    }`;
    const nextDesc = `${dep.description || ''}${note}`.trim();
    const metaJson = JSON.stringify(nextMeta);

    await sql`
      UPDATE tasks
      SET status = ${nextStatus},
          description = ${nextDesc},
          ingest_meta = ${metaJson}::jsonb,
          updated_at = NOW()
      WHERE id = ${dep.id}::uuid
    `;

    results.push({
      id: dep.id,
      title: dep.title,
      from: dep.status,
      to: nextStatus,
      remaining: stillBlocking,
    });
  }

  return {
    closer: { id: closer.id, status: closer.status, title: closer.title },
    flipped: results,
  };
}
