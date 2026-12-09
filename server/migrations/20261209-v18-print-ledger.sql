-- V18: print issuance and result evidence is indexed separately from the
-- operational snapshot. Tree nodes preserve every source field and type,
-- while the root columns are checked query projections.
CREATE TABLE IF NOT EXISTS np_print_documents (
 store_id TEXT NOT NULL,document_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 business_date TEXT NOT NULL,ticket_id TEXT NOT NULL,kind TEXT NOT NULL,version TEXT NOT NULL,
 issue_number INTEGER NOT NULL CHECK(issue_number>0),person_index INTEGER NOT NULL CHECK(person_index>=-1),
 recorded_at INTEGER NOT NULL CHECK(recorded_at>=0),delivery_status TEXT NOT NULL CHECK(delivery_status IN('pending','unknown','failed','confirmed','legacy')),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0 AND logical_bytes<=160000),node_count INTEGER NOT NULL CHECK(node_count>0 AND node_count<=12000),
 PRIMARY KEY(store_id,document_id),UNIQUE(store_id,ordinal),
 UNIQUE(store_id,business_date,ticket_id,kind,version,person_index,issue_number),
 FOREIGN KEY(store_id) REFERENCES np_stores(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS np_print_documents_date ON np_print_documents(store_id,business_date,recorded_at DESC,issue_number DESC,document_id DESC);
CREATE INDEX IF NOT EXISTS np_print_documents_status ON np_print_documents(store_id,business_date,delivery_status,recorded_at DESC,issue_number DESC,document_id DESC);
CREATE TABLE IF NOT EXISTS np_print_document_nodes (
 store_id TEXT NOT NULL,document_id TEXT NOT NULL,node_id INTEGER NOT NULL CHECK(node_id>=0),
 parent_id INTEGER,property_key TEXT,node_kind TEXT NOT NULL CHECK(node_kind IN('null','text','integer','real','true','false','object','array')),value_text TEXT,
 PRIMARY KEY(store_id,document_id,node_id),
 FOREIGN KEY(store_id,document_id) REFERENCES np_print_documents(store_id,document_id) ON DELETE CASCADE,
 FOREIGN KEY(store_id,document_id,parent_id) REFERENCES np_print_document_nodes(store_id,document_id,node_id) ON DELETE CASCADE,
 CHECK(parent_id IS NULL AND property_key IS NULL OR parent_id IS NOT NULL AND property_key IS NOT NULL),
 CHECK(node_kind IN('null','object','array') AND value_text IS NULL OR node_kind NOT IN('null','object','array') AND value_text IS NOT NULL)
);
