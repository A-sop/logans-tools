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
also write a Neon snapshot so `https://dabos.loganwilliams.com/dabos/debt` can show the same picture.

Settings (income, monthly budget, strategy) live in `config.json` next to the CSVs. The page
reads them on each load. The headline and the four walk cards count open **consumer**, **education**, and **housing**
debtors. KfW Kontostand already includes arrears, so KfW slices are not added
on top of the headline total. The KPI cards still show the full out picture. **Stock** on this page is those education loans (KfW principal + HELP) parked off this
week's pay-now queue. **Debt-free by** is the tracker month when those same consumer / education / housing debtors would clear at `monthly_debt_budget_eur` from `config.json`, following the selected payoff order. Holds stay gated; the date does not mean they are payable now. A rate not on file accrues no invented interest. The existing **Payoff order** card has a dropdown: **Dateline** (oldest
due date), **Snowball** (smallest open balance), **Avalanche** (highest working interest).
Working dates and rates live in `dashboard-overlay.json` `priority[]`. Inkasso fees and default
interest rank only after they have been billed; Out now is not inflated with speculative costs.

## Next (v2 ideas)
- Inline edit UI on `/dabos/debt` (write back to SQLite) so the CSVs aren't needed.
- Balance-over-time chart from `balance_history`.
- Pull live balances where an API exists (KfW, banks) instead of manual entry.
