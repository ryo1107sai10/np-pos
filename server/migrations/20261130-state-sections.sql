-- Independently chunked state fields. Old snapshots are converted on the first successful
-- write in the same transaction as the operation ledger and revision update.
CREATE TABLE IF NOT EXISTS np_state_sections (
  store_id TEXT NOT NULL REFERENCES np_stores(id),
  section TEXT NOT NULL,
  position INTEGER NOT NULL CHECK(position >= 0),
  payload TEXT NOT NULL,
  PRIMARY KEY (store_id,section,position)
);
