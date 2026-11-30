/**
 * Close a hat activation: role_runs receipt + task basket out.
 *
 * Standard on-every-wake call (comm-center runbook):
 *   npm run dabos:hat-receipt -- --dept DeptN --task <uuid> --summary "<one line>"
 *
 * Agents stamp pending.last_reviewed when reviewing PENDING (P5) via
 * stampPendingReviewed() in src/lib/dabos/comm-center/write-pending.ts.
 *
 *   npm run dabos:hat-receipt -- --dept Dept20 --task <id> --summary "text" [--artifact path]
 */
import os from 'os';
import { execSync } from 'child_process';

import { createDabosSql } from '../../src/lib/dabos/dabos-connection';
import { requireDatabaseUrl } from './load-env';

function argValue(args: string[], name: string): string | null {
  const idx = args.indexOf(name);
  if (idx < 0) return null;
  const value = args[idx + 1];
  if (!value || value.startsWith('--')) return null;
  return value;
}

function normalizeDept(raw: string): string | null {
  const match = raw.trim().match(/^Dept0*(\d{1,2})$/i);
  if (!match) return null;
  const n = Number(match[1]);
  if (n < 1 || n > 21) return null;
  return `Dept${n}`;
}

function gitHead(): string | null {
  try {
    return execSync('git rev-parse HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dept = normalizeDept(argValue(args, '--dept') ?? '');
  const taskArg = argValue(args, '--task');
  const summary = argValue(args, '--summary');
  const artifact = argValue(args, '--artifact');

  const keepOpen = args.includes('--keep-open');
  const midSitting = args.includes('--mid-sitting');

  if (!dept || !taskArg || !summary) {
    console.error(
      'Usage: npm run dabos:hat-receipt -- --dept DeptN --task <id> --summary "<text>" [--artifact <path>] [--mid-sitting|--keep-open]'
    );
    console.error(
      'Default: status=done + completed_at + basket=out (atom closes for /open stats). --mid-sitting: append receipt, stay doing, basket unchanged.'
    );
    process.exit(1);
  }

  const sql = createDabosSql(requireDatabaseUrl());
  const rows = await sql`
    SELECT id::text AS id, basket, status, description, ingest_meta
    FROM tasks
    WHERE id::text = ${taskArg}
       OR (${taskArg.length >= 8} AND id::text LIKE ${`${taskArg}%`})
    LIMIT 2
  `;

  if (rows.length !== 1) {
    console.error(rows.length === 0 ? `No task for ${taskArg}` : `Task id ${taskArg} is ambiguous`);
    process.exit(1);
  }

  const taskId = String(rows[0].id);
  const unitKind =
    rows[0].ingest_meta &&
    typeof rows[0].ingest_meta === 'object' &&
    (rows[0].ingest_meta as { unit_kind?: string }).unit_kind === 'epic'
      ? 'epic'
      : 'atom';
  const stamp = new Date().toISOString().slice(0, 16);
  const receiptBlock = `\n\n---\n## RECEIPT ${dept} ${stamp} (${os.hostname()})\n${summary}${
    artifact ? `\nArtifact: ${artifact}` : ''
  }\n`;

  if (midSitting || keepOpen) {
    if (unitKind === 'epic') {
      console.error('Refuse mid-sitting close on epic — close atom children for stats');
      process.exit(1);
    }
    await sql`
      UPDATE tasks
      SET description = coalesce(description, '') || ${receiptBlock},
          status = CASE WHEN status IN ('todo', 'open') THEN 'doing' ELSE status END,
          updated_at = NOW()
      WHERE id = ${taskId}::uuid
    `;
    const payload = {
      task: taskId,
      artifact: artifact,
      host: os.hostname(),
      commit: gitHead(),
      dept,
      summary,
      mid_sitting: true,
      unit_kind: unitKind,
    };
    await sql`
      INSERT INTO role_runs (role_id, role_type, summary_json)
      VALUES (${dept}, ${'department'}, ${JSON.stringify(payload)}::jsonb)
    `;
    console.log(`role_runs ${dept} task ${taskId} mid-sitting (status doing; not done)`);
  } else {
    if (unitKind === 'epic') {
      console.error(
        'Refuse hat-receipt done on epic — complete atom children (unit_kind=atom); epic flips when children out'
      );
      process.exit(1);
    }
    const payload = {
      task: taskId,
      artifact: artifact,
      host: os.hostname(),
      commit: gitHead(),
      dept,
      summary,
      unit_kind: unitKind,
      closes_atom: true,
    };
    await sql`
      INSERT INTO role_runs (role_id, role_type, summary_json)
      VALUES (${dept}, ${'department'}, ${JSON.stringify(payload)}::jsonb)
    `;
    const updated = await sql`
      UPDATE tasks
      SET description = coalesce(description, '') || ${receiptBlock},
          status = 'done',
          completed_at = NOW(),
          basket = 'out',
          updated_at = NOW()
      WHERE id = ${taskId}::uuid
      RETURNING id::text AS id, basket, status
    `;
    if (updated.length !== 1) {
      console.error(`Receipt written but update missed task ${taskId}`);
      process.exit(1);
    }
    console.log(
      `role_runs ${dept} task ${taskId} status ${updated[0].status} basket ${updated[0].basket} (atom done → /open closed)`
    );
  }

  if ('end' in sql && typeof sql.end === 'function') {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
