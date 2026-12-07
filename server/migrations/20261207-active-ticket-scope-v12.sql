-- V12 incremental receipt archive, maintained transactionally with the current visit ledger.
CREATE TABLE IF NOT EXISTS np_open_archive_tickets (
  store_id TEXT NOT NULL,
  business_date TEXT NOT NULL,
  ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
  record_kind TEXT NOT NULL CHECK(record_kind IN ('visit','cancellation')),
  record_id TEXT NOT NULL CHECK(length(record_id) BETWEEN 1 AND 128),
  ticket_id TEXT NOT NULL CHECK(length(ticket_id) BETWEEN 1 AND 128),
  ticket_number INTEGER,
  status TEXT,
  settlement_revision INTEGER,
  total_yen INTEGER,
  array_mask INTEGER NOT NULL CHECK(array_mask BETWEEN 0 AND 7),
  line_count INTEGER NOT NULL CHECK(line_count >= 0),
  payment_count INTEGER NOT NULL CHECK(payment_count >= 0),
  deposit_count INTEGER NOT NULL CHECK(deposit_count >= 0),
  ticket_payload TEXT NOT NULL CHECK(json_valid(ticket_payload) AND length(CAST(ticket_payload AS BLOB)) <= 160000),
  cancellation_payload TEXT CHECK(cancellation_payload IS NULL OR (json_valid(cancellation_payload) AND length(CAST(cancellation_payload AS BLOB)) <= 160000)),
  PRIMARY KEY (store_id,business_date,ordinal),
  UNIQUE (store_id,business_date,record_kind,record_id),
  FOREIGN KEY (store_id) REFERENCES np_stores(id) ON DELETE CASCADE,
  CHECK((record_kind='visit' AND cancellation_payload IS NULL) OR (record_kind='cancellation' AND cancellation_payload IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS np_open_archive_ticket_id ON np_open_archive_tickets(store_id,ticket_id,business_date);
CREATE TABLE IF NOT EXISTS np_open_archive_lines (
  store_id TEXT NOT NULL,
  business_date TEXT NOT NULL,
  record_ordinal INTEGER NOT NULL,
  ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
  line_id TEXT NOT NULL CHECK(length(line_id) BETWEEN 1 AND 128),
  menu_id TEXT,
  quantity INTEGER,
  unit_price_yen INTEGER,
  total_yen INTEGER,
  cancelled_at INTEGER,
  line_payload TEXT NOT NULL CHECK(json_valid(line_payload) AND length(CAST(line_payload AS BLOB)) <= 160000),
  PRIMARY KEY (store_id,business_date,record_ordinal,ordinal),
  UNIQUE (store_id,business_date,record_ordinal,line_id),
  FOREIGN KEY (store_id,business_date,record_ordinal) REFERENCES np_open_archive_tickets(store_id,business_date,ordinal) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_open_archive_tenders (
  store_id TEXT NOT NULL,
  business_date TEXT NOT NULL,
  record_ordinal INTEGER NOT NULL,
  tender_kind TEXT NOT NULL CHECK(tender_kind IN ('payment','deposit')),
  ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
  tender_id TEXT,
  method TEXT,
  amount_yen INTEGER,
  card_fee_yen INTEGER,
  tender_payload TEXT NOT NULL CHECK(json_valid(tender_payload) AND length(CAST(tender_payload AS BLOB)) <= 160000),
  PRIMARY KEY (store_id,business_date,record_ordinal,tender_kind,ordinal),
  UNIQUE (store_id,business_date,record_ordinal,tender_kind,tender_id),
  FOREIGN KEY (store_id,business_date,record_ordinal) REFERENCES np_open_archive_tickets(store_id,business_date,ordinal) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_open_archive_facts (
 store_id TEXT NOT NULL,
 business_date TEXT NOT NULL,
 ordinal INTEGER NOT NULL,
 native_bytes INTEGER NOT NULL CHECK(native_bytes>0),
 snapshot_bytes INTEGER NOT NULL CHECK(snapshot_bytes>0),
 sales INTEGER NOT NULL,
 guests INTEGER NOT NULL,
 tickets INTEGER NOT NULL CHECK(tickets IN (0,1)),
 receivable_sales INTEGER NOT NULL,
 deposits_applied INTEGER NOT NULL,
 cash_tender INTEGER NOT NULL,
 card_tender INTEGER NOT NULL,
 qr_tender INTEGER NOT NULL,
 cash_deposit INTEGER NOT NULL,
 card_deposit INTEGER NOT NULL,
 qr_deposit INTEGER NOT NULL,
 commission_count INTEGER NOT NULL CHECK(commission_count>=0),
 summary TEXT NOT NULL CHECK(json_valid(summary)),
 PRIMARY KEY(store_id,business_date,ordinal),
 FOREIGN KEY(store_id,business_date,ordinal) REFERENCES np_open_archive_tickets(store_id,business_date,ordinal) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_open_archive_commission (
 store_id TEXT NOT NULL,
 business_date TEXT NOT NULL,
 ordinal INTEGER NOT NULL,
 cast_id TEXT NOT NULL,
 cast_position INTEGER NOT NULL CHECK(cast_position>=0),
 sales INTEGER NOT NULL,
 amount INTEGER NOT NULL,
 points_units INTEGER NOT NULL,
 PRIMARY KEY(store_id,business_date,ordinal,cast_id),
 FOREIGN KEY(store_id,business_date,ordinal) REFERENCES np_open_archive_tickets(store_id,business_date,ordinal) ON DELETE CASCADE
);
