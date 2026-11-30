-- Read projection for exact inventory entities. The current state remains the write authority.
CREATE TABLE IF NOT EXISTS np_inventory_items (
  store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
  stock_id TEXT NOT NULL CHECK(length(stock_id) BETWEEN 1 AND 128),
  archived INTEGER NOT NULL CHECK(archived IN (0,1)),
  ordinal INTEGER NOT NULL CHECK(ordinal>=0),
  name TEXT,
  unit TEXT,
  quantity_micros INTEGER,
  minimum_micros INTEGER,
  unit_cost_micros TEXT,
  value_micros TEXT,
  payload TEXT NOT NULL CHECK(json_valid(payload) AND length(CAST(payload AS BLOB))<=160000),
  PRIMARY KEY(store_id,stock_id),
  UNIQUE(store_id,archived,ordinal)
);
CREATE TABLE IF NOT EXISTS np_inventory_movements (
  store_id TEXT NOT NULL,
  movement_id TEXT NOT NULL CHECK(length(movement_id) BETWEEN 1 AND 128),
  stock_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL CHECK(ordinal>=0),
  business_date TEXT,
  recorded_at INTEGER,
  kind TEXT,
  quantity_micros INTEGER,
  unit_cost_micros TEXT,
  value_change_micros TEXT,
  cost_micros TEXT,
  ticket_id TEXT,
  source_line_id TEXT,
  reverses_id TEXT,
  payload TEXT NOT NULL CHECK(json_valid(payload) AND length(CAST(payload AS BLOB))<=160000),
  PRIMARY KEY(store_id,movement_id),
  UNIQUE(store_id,ordinal),
  UNIQUE(store_id,stock_id,movement_id),
  FOREIGN KEY(store_id,stock_id) REFERENCES np_inventory_items(store_id,stock_id) ON DELETE CASCADE,
  FOREIGN KEY(store_id,stock_id,reverses_id) REFERENCES np_inventory_movements(store_id,stock_id,movement_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS np_inventory_movements_stock ON np_inventory_movements(store_id,stock_id,ordinal DESC);
CREATE INDEX IF NOT EXISTS np_inventory_movements_date ON np_inventory_movements(store_id,business_date,ordinal DESC);
CREATE INDEX IF NOT EXISTS np_inventory_movements_ticket ON np_inventory_movements(store_id,ticket_id);
CREATE TABLE IF NOT EXISTS np_inventory_projection (
  store_id TEXT PRIMARY KEY REFERENCES np_stores(id) ON DELETE CASCADE,
  source_revision INTEGER NOT NULL CHECK(source_revision>0),
  ledger_revision INTEGER NOT NULL CHECK(ledger_revision>0 AND ledger_revision<=source_revision),
  format_version INTEGER NOT NULL CHECK(format_version=1),
  supported INTEGER NOT NULL CHECK(supported IN (0,1)),
  item_count INTEGER NOT NULL CHECK(item_count>=0),
  movement_count INTEGER NOT NULL CHECK(movement_count>=0)
);
