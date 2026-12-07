-- V7 canonical operational rows. Existing V1–V6 stores retain their layout.
CREATE TABLE IF NOT EXISTS np_operational_ticket_keys (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 ticket_id TEXT NOT NULL,
 PRIMARY KEY(store_id,ticket_id)
);
CREATE TABLE IF NOT EXISTS np_operational_records (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 section TEXT NOT NULL,
 position INTEGER NOT NULL CHECK(position>=0),
 record_kind TEXT NOT NULL,
 record_id TEXT,
 parent_id TEXT,
 business_date TEXT,
 person_id TEXT,
 status TEXT,
 amount_yen INTEGER,
 method TEXT,
 quantity INTEGER,
 minutes INTEGER,
 payload TEXT NOT NULL CHECK(length(CAST(payload AS BLOB))<=160000 AND
   (json_valid(payload) OR (record_kind='ticket' AND substr(payload,1,1)='!' AND json_valid(substr(payload,2))))),
 PRIMARY KEY(store_id,section,position),
 FOREIGN KEY(store_id,parent_id) REFERENCES np_operational_ticket_keys(store_id,ticket_id) ON DELETE RESTRICT,
 CHECK(record_kind NOT IN ('line','payment','deposit') OR parent_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS np_operational_by_kind ON np_operational_records(store_id,record_kind,position);
CREATE INDEX IF NOT EXISTS np_operational_by_ticket ON np_operational_records(store_id,parent_id,record_kind,position);
CREATE INDEX IF NOT EXISTS np_operational_by_person_date ON np_operational_records(store_id,person_id,business_date,record_kind);
CREATE TABLE IF NOT EXISTS np_cash_journal (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 position INTEGER NOT NULL CHECK(position>=0),
 movement_id TEXT NOT NULL,
 business_date TEXT NOT NULL,
 kind TEXT NOT NULL,
 amount_yen INTEGER NOT NULL CHECK(amount_yen>0),
 category TEXT,
 voided_at INTEGER,
 stock_purchase_id TEXT,
 settlement_refund_id TEXT,
 payload TEXT NOT NULL CHECK(json_valid(payload) AND length(CAST(payload AS BLOB))<=160000),
 PRIMARY KEY(store_id,position),
 UNIQUE(store_id,movement_id)
);
CREATE INDEX IF NOT EXISTS np_cash_journal_date ON np_cash_journal(store_id,business_date,position);
CREATE INDEX IF NOT EXISTS np_cash_journal_refund ON np_cash_journal(store_id,settlement_refund_id);
-- Read relations over typed records, without a second canonical copy.
CREATE VIEW IF NOT EXISTS np_live_ticket_records AS
 SELECT store_id,record_id AS ticket_id,position,status,amount_yen AS total_yen,payload FROM np_operational_records WHERE record_kind='ticket';
CREATE VIEW IF NOT EXISTS np_live_line_records AS
 SELECT store_id,parent_id AS ticket_id,position,record_id AS line_id,quantity,amount_yen AS unit_price_yen,payload FROM np_operational_records WHERE record_kind='line';
CREATE VIEW IF NOT EXISTS np_live_tender_records AS
 SELECT store_id,parent_id AS ticket_id,record_kind AS tender_kind,position,record_id AS tender_id,method,amount_yen,payload FROM np_operational_records WHERE record_kind IN ('payment','deposit');
CREATE VIEW IF NOT EXISTS np_live_attendance_records AS
 SELECT store_id,record_kind,record_id,person_id,business_date,minutes,status,payload FROM np_operational_records WHERE record_kind IN ('cast-attendance','shift','staffLabor:attendance');
CREATE VIEW IF NOT EXISTS np_live_payroll_records AS
 SELECT store_id,record_kind,record_id,person_id,business_date,status,amount_yen,payload FROM np_operational_records WHERE record_kind LIKE 'payroll:%' OR record_kind LIKE 'staffPayroll:%';
