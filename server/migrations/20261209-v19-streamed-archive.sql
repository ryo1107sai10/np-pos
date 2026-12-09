-- V19: preserve non-engine legacy line details independently of the receipt
-- workspace and the staged/closed business journals. Keys and full logical
-- size allow exact reconstruction without loading unrelated lines.
CREATE TABLE IF NOT EXISTS np_open_archive_line_extensions (
 store_id TEXT NOT NULL,business_date TEXT NOT NULL,record_ordinal INTEGER NOT NULL,line_ordinal INTEGER NOT NULL,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),full_bytes INTEGER NOT NULL CHECK(full_bytes>0 AND full_bytes<=160000),
 node_count INTEGER NOT NULL CHECK(node_count>0 AND node_count<=12000),
 PRIMARY KEY(store_id,business_date,record_ordinal,line_ordinal),
 FOREIGN KEY(store_id,business_date,record_ordinal,line_ordinal) REFERENCES np_open_archive_lines(store_id,business_date,record_ordinal,ordinal) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_open_archive_line_extension_nodes (
 store_id TEXT NOT NULL,business_date TEXT NOT NULL,record_ordinal INTEGER NOT NULL,line_ordinal INTEGER NOT NULL,node_id INTEGER NOT NULL CHECK(node_id>=0),
 parent_id INTEGER CHECK(parent_id IS NULL OR (parent_id>=0 AND parent_id<node_id)),field_name TEXT,
 node_kind TEXT NOT NULL CHECK(node_kind IN('null','object','array','string','number','boolean')),value_text TEXT,
 PRIMARY KEY(store_id,business_date,record_ordinal,line_ordinal,node_id),
 FOREIGN KEY(store_id,business_date,record_ordinal,line_ordinal) REFERENCES np_open_archive_line_extensions(store_id,business_date,record_ordinal,line_ordinal) ON DELETE CASCADE,
 CHECK(node_kind IN('null','object','array') AND value_text IS NULL OR node_kind NOT IN('null','object','array') AND value_text IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS np_closed_ledger_line_extensions (
 store_id TEXT NOT NULL,business_date TEXT NOT NULL,record_ordinal INTEGER NOT NULL,line_ordinal INTEGER NOT NULL,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),full_bytes INTEGER NOT NULL CHECK(full_bytes>0 AND full_bytes<=160000),
 node_count INTEGER NOT NULL CHECK(node_count>0 AND node_count<=12000),
 PRIMARY KEY(store_id,business_date,record_ordinal,line_ordinal),
 FOREIGN KEY(store_id,business_date,record_ordinal,line_ordinal) REFERENCES np_closed_ledger_lines(store_id,business_date,record_ordinal,ordinal) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_closed_ledger_line_extension_nodes (
 store_id TEXT NOT NULL,business_date TEXT NOT NULL,record_ordinal INTEGER NOT NULL,line_ordinal INTEGER NOT NULL,node_id INTEGER NOT NULL CHECK(node_id>=0),
 parent_id INTEGER CHECK(parent_id IS NULL OR (parent_id>=0 AND parent_id<node_id)),field_name TEXT,
 node_kind TEXT NOT NULL CHECK(node_kind IN('null','object','array','string','number','boolean')),value_text TEXT,
 PRIMARY KEY(store_id,business_date,record_ordinal,line_ordinal,node_id),
 FOREIGN KEY(store_id,business_date,record_ordinal,line_ordinal) REFERENCES np_closed_ledger_line_extensions(store_id,business_date,record_ordinal,line_ordinal) ON DELETE CASCADE,
 CHECK(node_kind IN('null','object','array') AND value_text IS NULL OR node_kind NOT IN('null','object','array') AND value_text IS NOT NULL)
);
-- Reservation/waiting history is a separate typed ledger; table assignments
-- are independent ordered relationships, not embedded JSON arrays.
CREATE TABLE IF NOT EXISTS np_floor_booking_records (
 store_id TEXT NOT NULL,booking_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),business_date TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN('reservation','walkIn')),status TEXT NOT NULL CHECK(status IN('reserved','waiting','seated','cancelled','noShow','left')),
 alias TEXT NOT NULL,guests INTEGER NOT NULL CHECK(guests BETWEEN 1 AND 100),visit_type TEXT NOT NULL,note TEXT NOT NULL,
 created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,start_at INTEGER,end_at INTEGER,arrived_at INTEGER,seated_at INTEGER,
 ticket_id TEXT,ticket_number INTEGER,closed_at INTEGER,closed_reason TEXT,key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0 AND logical_bytes<=160000),table_count INTEGER NOT NULL CHECK(table_count>=0),
 PRIMARY KEY(store_id,booking_id),UNIQUE(store_id,ordinal),FOREIGN KEY(store_id) REFERENCES np_stores(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS np_floor_booking_active ON np_floor_booking_records(store_id,status,ordinal);
CREATE INDEX IF NOT EXISTS np_floor_booking_date ON np_floor_booking_records(store_id,business_date,ordinal DESC);
CREATE TABLE IF NOT EXISTS np_floor_booking_tables (
 store_id TEXT NOT NULL,booking_id TEXT NOT NULL,list_kind TEXT NOT NULL CHECK(list_kind IN('tableIds','seatedTableIds')),
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),table_id TEXT NOT NULL,
 PRIMARY KEY(store_id,booking_id,list_kind,ordinal),UNIQUE(store_id,booking_id,list_kind,table_id),
 FOREIGN KEY(store_id,booking_id) REFERENCES np_floor_booking_records(store_id,booking_id) ON DELETE CASCADE
);
