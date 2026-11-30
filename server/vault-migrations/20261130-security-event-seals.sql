CREATE TABLE IF NOT EXISTS np_security_event_seals (
  event_id TEXT PRIMARY KEY,
  scope_kind TEXT NOT NULL CHECK(scope_kind IN ('store','group')),
  scope_id TEXT NOT NULL,
  recorded_at INTEGER NOT NULL,
  signature TEXT NOT NULL CHECK(length(signature)=64),
  sealed_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS np_security_event_seals_scope ON np_security_event_seals(scope_kind,scope_id,recorded_at DESC,event_id DESC);
