-- Independently indexed occupying visits and table assignments. Large receipt
-- details remain canonical in the V11 normalized visit/line/tender relations.
CREATE TABLE IF NOT EXISTS np_live_visit_scope (
 store_id TEXT NOT NULL,
 ticket_id TEXT NOT NULL,
 native_bytes INTEGER NOT NULL CHECK(native_bytes>0),
 table_count INTEGER NOT NULL CHECK(table_count>0),
 total_yen INTEGER NOT NULL CHECK(total_yen>=0),
 remaining_yen INTEGER NOT NULL CHECK(remaining_yen>=0),
 resumed_at INTEGER,
 paused_at INTEGER,
 pause_source TEXT,
 discount_pending INTEGER NOT NULL CHECK(discount_pending IN (0,1)),
 sales INTEGER NOT NULL CHECK(sales>=0),
 guests INTEGER NOT NULL CHECK(guests>=0),
 tickets INTEGER NOT NULL CHECK(tickets IN (0,1)),
 receivable_sales INTEGER NOT NULL CHECK(receivable_sales>=0),
 deposits_applied INTEGER NOT NULL CHECK(deposits_applied>=0),
 cash_tender INTEGER NOT NULL CHECK(cash_tender>=0),
 card_tender INTEGER NOT NULL CHECK(card_tender>=0),
 qr_tender INTEGER NOT NULL CHECK(qr_tender>=0),
 cash_deposit INTEGER NOT NULL CHECK(cash_deposit>=0),
 card_deposit INTEGER NOT NULL CHECK(card_deposit>=0),
 qr_deposit INTEGER NOT NULL CHECK(qr_deposit>=0),
 PRIMARY KEY(store_id,ticket_id),
 FOREIGN KEY(store_id,ticket_id) REFERENCES np_live_visits(store_id,ticket_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_live_visit_active_tables (
 store_id TEXT NOT NULL,
 ticket_id TEXT NOT NULL,
 table_id TEXT NOT NULL CHECK(length(table_id) BETWEEN 1 AND 256),
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 PRIMARY KEY(store_id,table_id),
 UNIQUE(store_id,ticket_id,ordinal),
 FOREIGN KEY(store_id,ticket_id) REFERENCES np_live_visit_scope(store_id,ticket_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS np_live_visit_active_tables_ticket ON np_live_visit_active_tables(store_id,ticket_id,ordinal);
