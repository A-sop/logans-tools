-- Office of LDW debt/bills dashboard snapshots.
-- Local /dabos/debt reads the CSV tracker and writes the latest picture here
-- so dabos.logans.tools can show the same totals (Vercel cannot read C:\DATA).

CREATE TABLE IF NOT EXISTS debt_dashboard_snapshots (
  id BIGSERIAL PRIMARY KEY,
  built_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fingerprint TEXT NOT NULL,
  payload JSONB NOT NULL,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_debt_dashboard_snapshots_built_at
  ON debt_dashboard_snapshots (built_at DESC);
