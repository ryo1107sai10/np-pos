CREATE TABLE IF NOT EXISTS np_request_limits (
  uid TEXT NOT NULL,
  bucket TEXT NOT NULL CHECK(bucket IN ('read','write')),
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL CHECK(count>0),
  PRIMARY KEY(uid,bucket)
);
CREATE INDEX IF NOT EXISTS np_request_limits_age ON np_request_limits(window_start);
CREATE INDEX IF NOT EXISTS np_stores_owner_created ON np_stores(owner_uid,created_at);
