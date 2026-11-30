-- Rebuildable, non-personal read projection for historical closing summaries.
-- Canonical history remains in np_state_chunks / np_state_sections.
CREATE TABLE IF NOT EXISTS np_archive_days (
  store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
  business_date TEXT NOT NULL,
  summary TEXT NOT NULL CHECK(length(CAST(summary AS BLOB)) <= 4096 AND json_valid(summary)),
  PRIMARY KEY (store_id,business_date)
);
CREATE TABLE IF NOT EXISTS np_archive_tickets (
  store_id TEXT NOT NULL,
  business_date TEXT NOT NULL,
  ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
  summary TEXT NOT NULL CHECK(length(CAST(summary AS BLOB)) <= 4096 AND json_valid(summary)),
  PRIMARY KEY (store_id,business_date,ordinal),
  FOREIGN KEY (store_id,business_date) REFERENCES np_archive_days(store_id,business_date) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_archive_projection (
  store_id TEXT PRIMARY KEY REFERENCES np_stores(id) ON DELETE CASCADE,
  source_revision INTEGER NOT NULL CHECK(source_revision > 0),
  archive_revision INTEGER NOT NULL CHECK(archive_revision > 0 AND archive_revision <= source_revision),
  unindexed_days INTEGER NOT NULL CHECK(unindexed_days >= 0)
);
