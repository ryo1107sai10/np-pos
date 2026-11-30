-- Only token hashes are stored; do not include this ephemeral capability table in backups.
CREATE TABLE IF NOT EXISTS np_guest_order_tokens (
  store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY(store_id,session_id)
);
CREATE INDEX IF NOT EXISTS np_guest_order_tokens_expiry ON np_guest_order_tokens(expires_at);
