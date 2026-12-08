-- Current menu options, recipe adjustments, fixed bundles and commissions
-- are related to the master by its stable identity, not duplicated in JSON.
CREATE TABLE IF NOT EXISTS np_menu_option_groups (
 store_id TEXT NOT NULL,section TEXT NOT NULL CHECK(section='menu'),record_id TEXT NOT NULL,group_id TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),name TEXT NOT NULL,required INTEGER NOT NULL CHECK(required IN(0,1)),key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 PRIMARY KEY(store_id,record_id,group_id),UNIQUE(store_id,record_id,ordinal),
 FOREIGN KEY(store_id,section,record_id) REFERENCES np_master_catalog(store_id,section,record_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_menu_option_choices (
 store_id TEXT NOT NULL,record_id TEXT NOT NULL,group_id TEXT NOT NULL,choice_id TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),name TEXT NOT NULL,price_delta_yen INTEGER NOT NULL,key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 PRIMARY KEY(store_id,record_id,group_id,choice_id),UNIQUE(store_id,record_id,group_id,ordinal),
 FOREIGN KEY(store_id,record_id,group_id) REFERENCES np_menu_option_groups(store_id,record_id,group_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_menu_option_recipe_deltas (
 store_id TEXT NOT NULL,record_id TEXT NOT NULL,group_id TEXT NOT NULL,choice_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 stock_section TEXT NOT NULL CHECK(stock_section='stock'),stock_id TEXT NOT NULL,quantity_units INTEGER NOT NULL CHECK(quantity_units<>0),key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 PRIMARY KEY(store_id,record_id,group_id,choice_id,ordinal),UNIQUE(store_id,record_id,group_id,choice_id,stock_id),
 FOREIGN KEY(store_id,record_id,group_id,choice_id) REFERENCES np_menu_option_choices(store_id,record_id,group_id,choice_id) ON DELETE CASCADE,
 FOREIGN KEY(store_id,stock_section,stock_id) REFERENCES np_master_catalog(store_id,section,record_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX IF NOT EXISTS np_menu_option_recipe_stock ON np_menu_option_recipe_deltas(store_id,stock_id);
CREATE TABLE IF NOT EXISTS np_menu_bundle_components (
 store_id TEXT NOT NULL,section TEXT NOT NULL CHECK(section='menu'),record_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 component_section TEXT NOT NULL CHECK(component_section='menu'),component_id TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity>0),key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 PRIMARY KEY(store_id,record_id,ordinal),UNIQUE(store_id,record_id,component_id),
 FOREIGN KEY(store_id,section,record_id) REFERENCES np_master_catalog(store_id,section,record_id) ON DELETE CASCADE,
 FOREIGN KEY(store_id,component_section,component_id) REFERENCES np_master_catalog(store_id,section,record_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE IF NOT EXISTS np_master_commission_rules (
 store_id TEXT NOT NULL,section TEXT NOT NULL CHECK(section IN('menu','cast')),record_id TEXT NOT NULL,
 fixed_yen INTEGER,rate_bps INTEGER,points_milli INTEGER,value_kind TEXT NOT NULL CHECK(value_kind IN('object','null')),key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 PRIMARY KEY(store_id,section,record_id),
 FOREIGN KEY(store_id,section,record_id) REFERENCES np_master_catalog(store_id,section,record_id) ON DELETE CASCADE
);
