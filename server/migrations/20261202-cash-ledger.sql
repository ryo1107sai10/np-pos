-- Canonical cash ledger for V7 stores whose manifest externalized
-- state.cashMovements. For every other store these rows are a projection.
CREATE TABLE IF NOT EXISTS np_cash_movements (
  store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
  movement_id TEXT NOT NULL CHECK(length(movement_id) BETWEEN 1 AND 128),
  ordinal INTEGER NOT NULL CHECK(ordinal>=0),
  business_date TEXT,
  recorded_at INTEGER,
  kind TEXT,
  payload TEXT NOT NULL CHECK(json_valid(payload) AND length(CAST(payload AS BLOB))<=160000),
  PRIMARY KEY(store_id,movement_id),
  UNIQUE(store_id,ordinal)
);
CREATE INDEX IF NOT EXISTS np_cash_movements_date ON np_cash_movements(store_id,business_date,ordinal);
CREATE TABLE IF NOT EXISTS np_cash_projection (
  store_id TEXT PRIMARY KEY REFERENCES np_stores(id) ON DELETE CASCADE,
  source_revision INTEGER NOT NULL CHECK(source_revision>0),
  ledger_revision INTEGER NOT NULL CHECK(ledger_revision>0 AND ledger_revision<=source_revision),
  format_version INTEGER NOT NULL CHECK(format_version=1),
  supported INTEGER NOT NULL CHECK(supported IN (0,1)),
  movement_count INTEGER NOT NULL CHECK(movement_count>=0)
);
