-- Changes remain atomic in the operating database. This queue is delivered
-- separately to the independent audit vault; delivery is idempotent.
CREATE TABLE IF NOT EXISTS np_security_seal_pending (
  event_id TEXT PRIMARY KEY,
  queued_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS np_security_seal_pending_order ON np_security_seal_pending(queued_at,event_id);
CREATE TRIGGER IF NOT EXISTS np_security_event_enqueue
AFTER INSERT ON np_security_events BEGIN
  INSERT INTO np_security_seal_pending(event_id,queued_at) VALUES (NEW.id,NEW.recorded_at) ON CONFLICT DO NOTHING;
END;
-- Seed pre-existing events exactly once. Reapplying the migration is safe: the
-- external mirror checks existing seals before marking these delivered.
INSERT INTO np_security_seal_pending(event_id,queued_at)
  SELECT id,recorded_at FROM np_security_events WHERE 1 ON CONFLICT DO NOTHING;
