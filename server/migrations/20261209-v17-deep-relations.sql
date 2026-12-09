-- V17: movement core values already have typed columns. The remaining
-- attributes are related by movement ID instead of a duplicate complete JSON.
CREATE TABLE IF NOT EXISTS np_inventory_movement_attributes (
 store_id TEXT NOT NULL,movement_id TEXT NOT NULL,field_name TEXT NOT NULL,
 value_kind TEXT NOT NULL CHECK(value_kind IN('null','text','integer','real','true','false','object','array')),
 value_text TEXT,value_bytes INTEGER NOT NULL CHECK(value_bytes>0 AND value_bytes<=160000),
 PRIMARY KEY(store_id,movement_id,field_name),
 FOREIGN KEY(store_id,movement_id) REFERENCES np_inventory_movements(store_id,movement_id) ON DELETE CASCADE,
 CHECK(value_kind='null' AND value_text IS NULL OR value_kind<>'null' AND value_text IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS np_inventory_movement_cash_attribute ON np_inventory_movement_attributes(store_id,value_text,movement_id)
 WHERE field_name='cashMovementId' AND value_kind='text';
-- Composite store setting fields are trees. Each node represents one
-- scalar or one container; no container stores its descendants as JSON.
CREATE TABLE IF NOT EXISTS np_store_setting_nodes (
 store_id TEXT NOT NULL,section TEXT NOT NULL,field_ordinal INTEGER NOT NULL,node_id INTEGER NOT NULL CHECK(node_id>=0),
 parent_id INTEGER,property_key TEXT,node_kind TEXT NOT NULL CHECK(node_kind IN('null','text','integer','real','true','false','object','array')),
 value_text TEXT,
 PRIMARY KEY(store_id,section,field_ordinal,node_id),
 FOREIGN KEY(store_id,section,field_ordinal) REFERENCES np_store_setting_fields(store_id,section,ordinal) ON DELETE CASCADE,
 FOREIGN KEY(store_id,section,field_ordinal,parent_id) REFERENCES np_store_setting_nodes(store_id,section,field_ordinal,node_id) ON DELETE CASCADE,
 CHECK(parent_id IS NULL AND property_key IS NULL OR parent_id IS NOT NULL AND property_key IS NOT NULL),
 CHECK(node_kind IN('null','object','array') AND value_text IS NULL OR node_kind NOT IN('null','object','array') AND value_text IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS np_store_setting_node_children ON np_store_setting_nodes(store_id,section,field_ordinal,parent_id,node_id);
-- Imported movement attributes can themselves be objects or arrays. Preserve
-- them as dependent nodes, not as opaque JSON, including empty containers.
CREATE TABLE IF NOT EXISTS np_inventory_movement_nodes (
 store_id TEXT NOT NULL,movement_id TEXT NOT NULL,field_name TEXT NOT NULL,node_id INTEGER NOT NULL CHECK(node_id>=0),
 parent_id INTEGER,property_key TEXT,node_kind TEXT NOT NULL CHECK(node_kind IN('null','text','integer','real','true','false','object','array')),
 value_text TEXT,
 PRIMARY KEY(store_id,movement_id,field_name,node_id),
 FOREIGN KEY(store_id,movement_id,field_name) REFERENCES np_inventory_movement_attributes(store_id,movement_id,field_name) ON DELETE CASCADE,
 FOREIGN KEY(store_id,movement_id,field_name,parent_id) REFERENCES np_inventory_movement_nodes(store_id,movement_id,field_name,node_id) ON DELETE CASCADE,
 CHECK(parent_id IS NULL AND property_key IS NULL OR parent_id IS NOT NULL AND property_key IS NOT NULL),
 CHECK(node_kind IN('null','object','array') AND value_text IS NULL OR node_kind NOT IN('null','object','array') AND value_text IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS np_inventory_movement_node_children ON np_inventory_movement_nodes(store_id,movement_id,field_name,parent_id,node_id);
