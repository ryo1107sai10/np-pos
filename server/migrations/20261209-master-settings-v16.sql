-- V16 active-master detail separation; one typed valuation tuple per stock
-- identity. Numeric strings are exact millionths, including values exceeding
-- JavaScript's safe integer range. The inventory history projection is derived.
CREATE TABLE IF NOT EXISTS np_master_stock_values (
 store_id TEXT NOT NULL,section TEXT NOT NULL CHECK(section='stock'),record_id TEXT NOT NULL,
 quantity_micros TEXT CHECK(quantity_micros IS NULL OR (typeof(quantity_micros)='text' AND length(quantity_micros) BETWEEN 1 AND 30 AND (quantity_micros='0' OR (substr(quantity_micros,1,1) BETWEEN '1' AND '9' AND quantity_micros NOT GLOB '*[^0-9]*') OR (substr(quantity_micros,1,1)='-' AND substr(quantity_micros,2,1) BETWEEN '1' AND '9' AND substr(quantity_micros,2) NOT GLOB '*[^0-9]*')))),
 minimum_micros TEXT CHECK(minimum_micros IS NULL OR (typeof(minimum_micros)='text' AND length(minimum_micros) BETWEEN 1 AND 30 AND (minimum_micros='0' OR (substr(minimum_micros,1,1) BETWEEN '1' AND '9' AND minimum_micros NOT GLOB '*[^0-9]*') OR (substr(minimum_micros,1,1)='-' AND substr(minimum_micros,2,1) BETWEEN '1' AND '9' AND substr(minimum_micros,2) NOT GLOB '*[^0-9]*')))),
 maximum_micros TEXT CHECK(maximum_micros IS NULL OR (typeof(maximum_micros)='text' AND length(maximum_micros) BETWEEN 1 AND 30 AND (maximum_micros='0' OR (substr(maximum_micros,1,1) BETWEEN '1' AND '9' AND maximum_micros NOT GLOB '*[^0-9]*') OR (substr(maximum_micros,1,1)='-' AND substr(maximum_micros,2,1) BETWEEN '1' AND '9' AND substr(maximum_micros,2) NOT GLOB '*[^0-9]*')))),
 unit_cost_micros TEXT CHECK(unit_cost_micros IS NULL OR (typeof(unit_cost_micros)='text' AND length(unit_cost_micros) BETWEEN 1 AND 30 AND (unit_cost_micros='0' OR (substr(unit_cost_micros,1,1) BETWEEN '1' AND '9' AND unit_cost_micros NOT GLOB '*[^0-9]*') OR (substr(unit_cost_micros,1,1)='-' AND substr(unit_cost_micros,2,1) BETWEEN '1' AND '9' AND substr(unit_cost_micros,2) NOT GLOB '*[^0-9]*')))),
 default_unit_cost_micros TEXT CHECK(default_unit_cost_micros IS NULL OR (typeof(default_unit_cost_micros)='text' AND length(default_unit_cost_micros) BETWEEN 1 AND 30 AND (default_unit_cost_micros='0' OR (substr(default_unit_cost_micros,1,1) BETWEEN '1' AND '9' AND default_unit_cost_micros NOT GLOB '*[^0-9]*') OR (substr(default_unit_cost_micros,1,1)='-' AND substr(default_unit_cost_micros,2,1) BETWEEN '1' AND '9' AND substr(default_unit_cost_micros,2) NOT GLOB '*[^0-9]*')))),
 value_micros TEXT CHECK(value_micros IS NULL OR (typeof(value_micros)='text' AND length(value_micros) BETWEEN 1 AND 30 AND (value_micros='0' OR (substr(value_micros,1,1) BETWEEN '1' AND '9' AND value_micros NOT GLOB '*[^0-9]*') OR (substr(value_micros,1,1)='-' AND substr(value_micros,2,1) BETWEEN '1' AND '9' AND substr(value_micros,2) NOT GLOB '*[^0-9]*')))),
 PRIMARY KEY(store_id,section,record_id),
 FOREIGN KEY(store_id,section,record_id) REFERENCES np_master_catalog(store_id,section,record_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_master_extension_fields (
 store_id TEXT NOT NULL,section TEXT NOT NULL CHECK(section IN('menu','stock','cast','tables')),record_id TEXT NOT NULL,field_name TEXT NOT NULL,
 value_json TEXT NOT NULL CHECK(json_valid(value_json)),value_bytes INTEGER NOT NULL CHECK(value_bytes>0 AND value_bytes<=160000 AND value_bytes=length(CAST(value_json AS BLOB))),
 PRIMARY KEY(store_id,section,record_id,field_name),
 FOREIGN KEY(store_id,section,record_id) REFERENCES np_master_catalog(store_id,section,record_id) ON DELETE CASCADE
);
-- Role identities and grants are relational; user/invitation assignments are
-- already scoped by store and independently transaction-fenced.
CREATE TABLE IF NOT EXISTS np_store_role_policy_root (
 store_id TEXT PRIMARY KEY REFERENCES np_stores(id) ON DELETE CASCADE,
 key_order TEXT NOT NULL CHECK(json_valid(key_order))
);
CREATE TABLE IF NOT EXISTS np_store_role_policy_roles (
 store_id TEXT NOT NULL REFERENCES np_store_role_policy_root(store_id) ON DELETE CASCADE,
 role_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('builtin','custom')),ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 label TEXT NOT NULL,base_role TEXT NOT NULL CHECK(base_role IN('manager','staff')),key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 PRIMARY KEY(store_id,role_id),UNIQUE(store_id,kind,ordinal),
 CHECK(kind='custom' OR role_id=base_role)
);
CREATE TABLE IF NOT EXISTS np_store_role_policy_permissions (
 store_id TEXT NOT NULL,role_id TEXT NOT NULL,permission_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 PRIMARY KEY(store_id,role_id,permission_id),UNIQUE(store_id,role_id,ordinal),
 FOREIGN KEY(store_id,role_id) REFERENCES np_store_role_policy_roles(store_id,role_id) ON DELETE CASCADE
);
-- Common configuration is independent of the business snapshot. Scalar
-- fields use typed representations; nested legacy/option values keep exact
-- bounded JSON until their domain-specific relational conversion.
CREATE TABLE IF NOT EXISTS np_store_setting_sections (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,section TEXT NOT NULL,root_kind TEXT NOT NULL CHECK(root_kind IN('object','array','scalar')),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0),field_count INTEGER NOT NULL CHECK(field_count>=0),
 PRIMARY KEY(store_id,section)
);
CREATE TABLE IF NOT EXISTS np_store_setting_fields (
 store_id TEXT NOT NULL,section TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),field_name TEXT,
 value_kind TEXT NOT NULL CHECK(value_kind IN('null','boolean','integer','number','text','object','array')),
 value_text TEXT,legacy INTEGER NOT NULL CHECK(legacy IN(0,1)),value_bytes INTEGER NOT NULL CHECK(value_bytes>0 AND value_bytes<=160000),
 CHECK((value_kind='null' AND value_text IS NULL) OR (value_kind='text' AND value_text IS NOT NULL) OR (value_kind='boolean' AND value_text IN('true','false')) OR (value_kind IN('integer','number','object','array') AND json_valid(value_text) AND (value_kind='integer' AND json_type(value_text)='integer' OR value_kind='number' AND json_type(value_text) IN('integer','real') OR value_kind='object' AND json_type(value_text)='object' OR value_kind='array' AND json_type(value_text)='array'))),
 PRIMARY KEY(store_id,section,ordinal),UNIQUE(store_id,section,field_name),
 FOREIGN KEY(store_id,section) REFERENCES np_store_setting_sections(store_id,section) ON DELETE CASCADE
);
