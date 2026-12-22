# Debt tracker (DABOS Ops)

Ported from the CSV+Python tracker in `C:\DATA\20_ADMIN\!_FINANCE-TRACKER\debt`.
`/dabos/debt` reads those CSVs **live** (plus `dashboard-overlay.json`) and polls
`/api/dabos/debt/picture` every 15 seconds. Daily read (`/dabos/read`) polls
`/api/dabos/debt/out-kpis` on the same interval so the Out now strip stays current
without reloading the org board.
SQLite remains optional history; it is not the dashboard source.

## Files
- `debt-config.ts` — paths + default settings. DB lives **outside the repo** at
  `C:\DATA\10_WORK\DABOS-Debt\dabos-debt.db` (override with `DABOS_DEBT_DB_PATH`).
- `debt-types.ts` — shared types.
- `debt-index.ts` — `better-sqlite3` store (debts, bills, planned_purchases, settings, balance_history).
- `debt-calc.ts` — pure payoff math (snowball / avalanche / custom + DtI). Faithful port of
  `debt_report.py`; verified to match to the cent (€55,832 · DtI 59% · 66 months @ €1,000/mo).

## Use
```bash
npm run dabos:migrate  # debt_dashboard_snapshots for production
npm run dev            # then open http://localhost:3100/dabos/debt
```

## Editing the numbers
The **CSVs in `!_FINANCE-TRACKER\debt` remain the editable source**. Edit a balance or
`dashboard-overlay.json`; the next dashboard load (or 15s refresh) picks it up. Local loads
also write a Neon snapshot so `https://dabos.logans.tools/dabos/debt` can show the same picture.

Settings (income, monthly budget, strategy) live in `config.json` next to the CSVs. The page
reads them on each load. Strategy: `snowball | avalanche | custom`.

## Next (v2 ideas)
- Inline edit UI on `/dabos/debt` (write back to SQLite) so the CSVs aren't needed.
- Balance-over-time chart from `balance_history`.
- Pull live balances where an API exists (KfW, banks) instead of manual entry.
