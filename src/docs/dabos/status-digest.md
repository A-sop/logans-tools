# DABOS status digest (ln02)

One Div1–7 digest, built on ln02 by a user systemd timer. **Full digest = pull** (file + Neon + web).
Optional **Telegram tip ≤5 lines** (counts + up to three “needs you” lines + pull link) — founder
ruling `DABOS/docs/reference/founder-office/ruling-digest-delivery-2026-11-08.md`. No Grok essay,
no Slack by default. LDW pulls at 12:30 and 20:45 Berlin (or whenever); any agent may pull instead
of asking another agent for status.

## Where it lands

- `~/.local/state/dabos-status-digest/latest.md` and `latest.json` on ln02 (replaced atomically).
- Neon `role_runs`: newest row with `role_id = 'status_digest'`, `role_type = 'cadence'`.
  `summary_json->>'markdown'` is the full digest; `needsLogan`, `needsDept13`, `machineAlerts`,
  `divisions` and `sourceErrors` are structured.
- Web pull: `https://dabos.logans.tools/digest` (Clerk-gated; rewrites to `src/app/dabos/digest/page.tsx`).

```sql
SELECT ran_at, summary_json->>'markdown'
FROM role_runs WHERE role_id = 'status_digest'
ORDER BY ran_at DESC LIMIT 1;
```

## What it shows

| Section | Source |
|---|---|
| Needs you | open PRs whose latest Dept13 verdict is PASS at the current head; pending approval_queue rows |
| Waiting on Dept13 review | open non-draft PRs with no verdict, or a verdict on an older sha |
| Failed review at current head | open PRs whose current-head Dept13 verdict is FAIL |
| Divisions table | PRs by title prefix (`Div N`, else `Dept N` → division), task counts, approvals, stats posted for the last closed org week |
| Merged in 24 h | both repos |
| Cadences | latest `role_runs` per cadence role |
| ln02 user timers | state, last/next trigger and last service result; failed user units by name |
| ln02 checkout sync | `~/.local/state/dabos/checkout-sync.FAIL` and `checkout-sync.status.json` from logans-tools #59's sync; the FAIL flag is a machine alert naming the failing repos and the owner post |
| Renpho weigh-in | ln02 `~/dabos-data/!_HEALTH/renpho/RENPHO_FAILED.flag` from fitness-sync (STALE = no new cloud reading for 48h, or FAILED = login/fetch error). Always a machine alert; also a “needs you” line (and therefore a Telegram tip bullet) at most once per Berlin day. Override path with `DABOS_DIGEST_RENPHO_FLAG`. No weight or body-comp values are included. |
| Mail counts | `~/dabos/mail-triage/mail-brief-latest.json` and `mail-counts-live.json`. Per book: inbox/watch counts, oldest age, new in 24h, flagged, newest message, generated_at. Stale warning if generated_at is older than 2 h. Counts only: never subjects or senders. Override dir with `DABOS_DIGEST_MAIL_COUNTS_DIR`. |
| Source errors | any source that could not be read this run |

Dept13 verdicts are PASS or FAIL only. A review or comment body carries a verdict only when its
**first line** is exactly `Dept13 PASS @<sha>` or `Dept13 FAIL @<sha>`, with `<sha>` the full 40-hex
head sha and nothing else on the line (`parseDept13Verdict`, `VERDICT_LINE_RE`). Free text such as
`Dept13 PASS (...) @<sha>`, markdown around the line, a short or long sha, or a verdict on a later
line is not a verdict. A verdict is **current** only when its full 40-hex sha equals the PR's head
sha (`shaMatches`: no prefix match, no truncation); otherwise the PR is listed under Waiting on
Dept13 review as reviewed on an older commit.

Tasks are counted only; titles and descriptions never enter the digest.

## Schedule

`*-*-* 00/2:00:00`, `12:25:00` and `20:40:00`, all `Europe/Berlin`, `Persistent=true`.

## Secrets (names only)

| Name | What | Where |
|---|---|---|
| `DABOS_DIGEST_DATABASE_URL` | Neon connection string for role `dabos_status_digest` (SELECT on six tables, INSERT on role_runs) | ln02 `~/.config/dabos/status-digest.env`, mode 600 |
| `DABOS_DIGEST_GITHUB_TOKEN` | fine-grained PAT, read-only *Pull requests* + *Metadata* on `A-sop/DABOS` and `A-sop/logans-tools` | same file |
| `DABOS_DIGEST_TELEGRAM_TIP` | set to `1` to enable tip send after a successful write (optional) | same file |
| `DABOS_DIGEST_TELEGRAM_BOT_TOKEN` | Bot API token for tip send (optional; required only if tip=1) | same file |
| `DABOS_DIGEST_TELEGRAM_CHAT_ID` | chat id for tip send (optional; required only if tip=1) | same file |
| `DABOS_DIGEST_PULL_URL` | override tip pull link (default `https://dabos.logans.tools/digest`) | same file |

Logan places the two required secrets. Tip vars are opt-in: missing tip env = silent pull-only, not a
failure. The runner never reads `.env.local`; the install script checks only that the file exists, is
mode 600 and sets the two required names.

**ln02 install note (2026-11-08):** tip enabled with `DABOS_DIGEST_TELEGRAM_TIP=1` + bot/chat from
exec bot (`~/.dabos-exec.env`). Timer installed via `install-status-digest.sh --apply` using nvm
Node (`~/.nvm/versions/node/v22.*/bin`) — system `/usr/bin/node` has no npm. Confirm tip with
`journalctl --user -u dabos-status-digest -n 20` → `tip=ok`.

## Install / undo

See `scripts/dabos/ln02/install-status-digest.sh` (dry run unless `--apply`) and
`scripts/dabos/sql/2026-11-01_status_digest_role_grants.sql` (+ `.UNDO.sql`).

## Runbook: owner post

Owner: **Dept12 Production (Div4)** (`OWNER_POST` in the code; the digest header names it).

| Signal | Who notices | What the owner does |
|---|---|---|
| Digest run failed (`systemctl --user status dabos-status-digest.service` not success, or a `role_runs` row is missing for a scheduled slot) | LDW at its 12:30 / 20:45 read, or any reader | read `journalctl --user -u dabos-status-digest -n 50` on ln02, fix, re-run `systemctl --user start dabos-status-digest.service` |
| Digest missing or stale: `latest.md` absent, or `generatedAt` in `latest.json` / newest `role_runs` row older than 2 h 30 min | same | check the timer (`systemctl --user list-timers dabos-status-digest.timer`) and the last run; same fix |
| `checkout-sync.FAIL` shown under machine alerts / "ln02 checkout sync" | the digest itself | read `~/.local/state/dabos/checkout-sync.status.json`, fix the named repo by hand (the sync never resets or forces), then let the next full sync run clear the flag |

A reader that sees one of these sends one batched message to Dept12 Production (Div4), per the
agent wake rules; it is priority only if it blocks a Thursday close or Logan is waiting.
