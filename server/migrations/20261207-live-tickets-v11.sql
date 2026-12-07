-- V11: native current-business-day visits, lines, and payments. Arbitrary
-- historical snapshot extensions are losslessly decomposed into typed nodes.
CREATE TABLE IF NOT EXISTS np_live_visits (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 ticket_id TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 ticket_number INTEGER NOT NULL,
 status TEXT NOT NULL,
 customer_id TEXT,
 guests INTEGER,
 created_at INTEGER,
 ends_at INTEGER,
 settled_at INTEGER,
 departed_at INTEGER,
 discount_yen INTEGER,
 settlement_total_yen INTEGER,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 line_count INTEGER NOT NULL CHECK(line_count>=0),
 payment_count INTEGER NOT NULL CHECK(payment_count>=0),
 deposit_count INTEGER NOT NULL CHECK(deposit_count>=0),
 field_count INTEGER NOT NULL CHECK(field_count>=1),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0),
 PRIMARY KEY(store_id,ticket_id)
);
CREATE INDEX IF NOT EXISTS np_live_visits_order ON np_live_visits(store_id,ordinal);
CREATE INDEX IF NOT EXISTS np_live_visits_status ON np_live_visits(store_id,status,ordinal);
CREATE TABLE IF NOT EXISTS np_live_visit_lines (
 store_id TEXT NOT NULL,
 ticket_id TEXT NOT NULL,
 line_id TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 menu_id TEXT,
 quantity INTEGER,
 unit_price_yen INTEGER,
 total_yen INTEGER,
 cancelled_at INTEGER,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 field_count INTEGER NOT NULL CHECK(field_count>=1),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0),
 PRIMARY KEY(store_id,ticket_id,line_id),
 FOREIGN KEY(store_id,ticket_id) REFERENCES np_live_visits(store_id,ticket_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS np_live_visit_lines_order ON np_live_visit_lines(store_id,ticket_id,ordinal);
CREATE INDEX IF NOT EXISTS np_live_visit_lines_id ON np_live_visit_lines(store_id,line_id,ticket_id);
CREATE TABLE IF NOT EXISTS np_live_visit_tenders (
 store_id TEXT NOT NULL,
 ticket_id TEXT NOT NULL,
 tender_kind TEXT NOT NULL CHECK(tender_kind IN ('payment','deposit')),
 record_key TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 tender_id TEXT,
 method TEXT,
 amount_yen INTEGER,
 card_fee_yen INTEGER,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 field_count INTEGER NOT NULL CHECK(field_count>=1),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0),
 PRIMARY KEY(store_id,ticket_id,tender_kind,record_key),
 FOREIGN KEY(store_id,ticket_id) REFERENCES np_live_visits(store_id,ticket_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS np_live_visit_tenders_order ON np_live_visit_tenders(store_id,ticket_id,tender_kind,ordinal);
CREATE INDEX IF NOT EXISTS np_live_visit_tenders_id ON np_live_visit_tenders(store_id,tender_kind,tender_id,ticket_id);
CREATE TABLE IF NOT EXISTS np_live_visit_fields (
 store_id TEXT NOT NULL,
 ticket_id TEXT NOT NULL,
 record_kind TEXT NOT NULL CHECK(record_kind IN ('ticket','line','payment','deposit')),
 record_key TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 parent_ordinal INTEGER CHECK(parent_ordinal IS NULL OR (parent_ordinal>=0 AND parent_ordinal<ordinal)),
 field_name TEXT,
 value_kind TEXT NOT NULL CHECK(value_kind IN ('object','array','null','string','number','boolean')),
 value_text TEXT,
 PRIMARY KEY(store_id,ticket_id,record_kind,record_key,ordinal),
 FOREIGN KEY(store_id,ticket_id) REFERENCES np_live_visits(store_id,ticket_id) ON DELETE CASCADE,
 CHECK((value_kind IN ('object','array','null') AND value_text IS NULL) OR
       (value_kind IN ('string','number','boolean') AND value_text IS NOT NULL))
);
