-- V8 canonical root identities, relationship keys, and independently stored
-- typed field values. Legacy V7 rows are migrated per store in the revision CAS.
CREATE TABLE IF NOT EXISTS np_operation_entities (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 section TEXT NOT NULL,
 entity_key TEXT NOT NULL,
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
 envelope INTEGER NOT NULL CHECK(envelope IN (0,1)),
 cell_count INTEGER NOT NULL CHECK(cell_count BETWEEN 1 AND 12000),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes BETWEEN 1 AND 160000),
 PRIMARY KEY(store_id,section,entity_key),
 FOREIGN KEY(store_id,parent_id) REFERENCES np_operational_ticket_keys(store_id,ticket_id) ON DELETE RESTRICT,
 CHECK(record_kind NOT IN ('line','payment','deposit') OR parent_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS np_operation_entity_order ON np_operation_entities(store_id,section,position);
CREATE INDEX IF NOT EXISTS np_operation_entity_ticket ON np_operation_entities(store_id,parent_id,record_kind,position);
CREATE INDEX IF NOT EXISTS np_operation_entity_id ON np_operation_entities(store_id,record_kind,record_id,position);
CREATE INDEX IF NOT EXISTS np_operation_entity_date ON np_operation_entities(store_id,record_kind,business_date,section,position);
CREATE INDEX IF NOT EXISTS np_operation_entity_person_date ON np_operation_entities(store_id,record_kind,person_id,business_date,section,position);
CREATE TABLE IF NOT EXISTS np_operation_cells (
 store_id TEXT NOT NULL,
 section TEXT NOT NULL,
 entity_key TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 parent_ordinal INTEGER,
 field_name TEXT,
 value_kind TEXT NOT NULL CHECK(value_kind IN ('object','array','null','string','number','boolean')),
 value_text TEXT,
 PRIMARY KEY(store_id,section,entity_key,ordinal),
 FOREIGN KEY(store_id,section,entity_key) REFERENCES np_operation_entities(store_id,section,entity_key) ON DELETE CASCADE,
 FOREIGN KEY(store_id,section,entity_key,parent_ordinal) REFERENCES np_operation_cells(store_id,section,entity_key,ordinal) ON DELETE CASCADE,
 CHECK((ordinal=0 AND parent_ordinal IS NULL AND field_name IS NULL) OR (ordinal>0 AND parent_ordinal>=0 AND parent_ordinal<ordinal)),
 CHECK((value_kind IN ('null','object','array') AND value_text IS NULL) OR (value_kind IN ('string','number','boolean') AND value_text IS NOT NULL)),
 CHECK(value_kind!='boolean' OR value_text IN ('0','1'))
);
