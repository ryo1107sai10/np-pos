-- Typed store catalog records. Historical records are indexed independently;
-- recipes are a relation to sale items and inventory IDs in fixed millionths.
CREATE TABLE IF NOT EXISTS np_master_catalog (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 section TEXT NOT NULL CHECK(section IN ('menu','cast','stock','tables','archivedCast','archivedStock','archivedTables')),
 record_id TEXT NOT NULL CHECK(length(record_id) BETWEEN 1 AND 256),
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 name TEXT NOT NULL,
 category TEXT,
 price_yen INTEGER,
 duration_minutes INTEGER,
 area TEXT,
 capacity INTEGER,
 unit TEXT,
 enabled INTEGER CHECK(enabled IS NULL OR enabled IN (0,1)),
 hidden INTEGER CHECK(hidden IS NULL OR hidden IN (0,1)),
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 detail_json TEXT NOT NULL CHECK(json_valid(detail_json) AND length(CAST(detail_json AS BLOB))<=160000),
 recipe_count INTEGER NOT NULL CHECK(recipe_count>=0),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0),
 PRIMARY KEY(store_id,section,record_id)
);
CREATE INDEX IF NOT EXISTS np_master_catalog_ordinal ON np_master_catalog(store_id,section,ordinal);
CREATE TABLE IF NOT EXISTS np_master_recipe (
 store_id TEXT NOT NULL,
 section TEXT NOT NULL CHECK(section='menu'),
 record_id TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 stock_section TEXT NOT NULL CHECK(stock_section='stock'),
 stock_id TEXT NOT NULL,
 quantity_units INTEGER NOT NULL CHECK(quantity_units>0),
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 PRIMARY KEY(store_id,record_id,ordinal),
 UNIQUE(store_id,record_id,stock_id),
 FOREIGN KEY(store_id,section,record_id) REFERENCES np_master_catalog(store_id,section,record_id) ON DELETE CASCADE,
 FOREIGN KEY(store_id,stock_section,stock_id) REFERENCES np_master_catalog(store_id,section,record_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX IF NOT EXISTS np_master_recipe_stock ON np_master_recipe(store_id,stock_id);
