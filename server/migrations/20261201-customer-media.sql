-- Additive migration; no old canonical state is modified. A V4 marker is
-- written only by an explicitly approved atomic store operation.
CREATE TABLE IF NOT EXISTS np_customer_media (
  store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL CHECK(length(customer_id) BETWEEN 1 AND 128),
  slot INTEGER NOT NULL CHECK(slot BETWEEN -1 AND 29),
  payload TEXT NOT NULL CHECK(length(payload) BETWEEN 40 AND 12000),
  byte_count INTEGER GENERATED ALWAYS AS (length(CAST(payload AS BLOB))) STORED,
  PRIMARY KEY(store_id,customer_id,slot)
);
CREATE INDEX IF NOT EXISTS np_customer_media_size ON np_customer_media(store_id,byte_count);
