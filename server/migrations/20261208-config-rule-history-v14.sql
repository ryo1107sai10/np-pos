-- Effective-date prices, cast rates and calculation revisions are stored as
-- parent books and independently keyed version rows. Historical campaigns
-- are separate typed records instead of an embedded state-wide array.
CREATE TABLE IF NOT EXISTS np_config_rule_books (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 section TEXT NOT NULL CHECK(section IN('menuPriceHistory','castRateHistory','calculationRuleHistory','calculationSettings','commissionCampaigns')),
 subject_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 baseline_price_yen INTEGER,applied_date TEXT,activated_through TEXT,active_version_id TEXT,
 menu_id TEXT,cast_id TEXT,display_name TEXT,start_date TEXT,end_date TEXT,created_at INTEGER,cancelled_at INTEGER,cancel_reason TEXT,
 fixed_yen INTEGER,rate_bps INTEGER,points_milli INTEGER,
 value_kind TEXT,value_key_order TEXT,value_fixed_yen INTEGER,value_rate_bps INTEGER,value_points_milli INTEGER,
 service_rate_bps INTEGER,service_rounding TEXT,tax_rounding TEXT,service_base TEXT,price_mode TEXT,service_rounding_unit INTEGER,
 sales_discount_mode TEXT,allow_service_exclusion INTEGER,allow_tax_override INTEGER,allow_line_discount INTEGER,allocation_json TEXT, value_legacy_json TEXT,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),legacy_detail TEXT NOT NULL CHECK(json_valid(legacy_detail)),version_count INTEGER NOT NULL CHECK(version_count>=0),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0),
 PRIMARY KEY(store_id,section,subject_id),UNIQUE(store_id,section,ordinal)
);
CREATE INDEX IF NOT EXISTS np_config_rule_books_subject ON np_config_rule_books(store_id,section,subject_id);
CREATE TABLE IF NOT EXISTS np_config_rule_versions (
 store_id TEXT NOT NULL,section TEXT NOT NULL,subject_id TEXT NOT NULL,version_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 kind TEXT,display_name TEXT,effective_from TEXT,applied_date TEXT,price_yen INTEGER,target_id TEXT,recorded_at INTEGER,actor_id TEXT,actor_label TEXT,actor_role TEXT,actor_key_order TEXT,reason TEXT,source TEXT,
 value_kind TEXT,value_key_order TEXT,value_fixed_yen INTEGER,value_rate_bps INTEGER,value_points_milli INTEGER,
 service_rate_bps INTEGER,service_rounding TEXT,tax_rounding TEXT,service_base TEXT,price_mode TEXT,service_rounding_unit INTEGER,
 sales_discount_mode TEXT,allow_service_exclusion INTEGER,allow_tax_override INTEGER,allow_line_discount INTEGER,allocation_json TEXT,value_legacy_json TEXT,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),legacy_detail TEXT NOT NULL CHECK(json_valid(legacy_detail)),logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0),
 PRIMARY KEY(store_id,section,subject_id,version_id),UNIQUE(store_id,section,subject_id,ordinal),
 FOREIGN KEY(store_id,section,subject_id) REFERENCES np_config_rule_books(store_id,section,subject_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS np_config_rule_effective ON np_config_rule_versions(store_id,section,subject_id,effective_from,ordinal);
