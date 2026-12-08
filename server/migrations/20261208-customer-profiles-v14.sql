-- Customer identity and search data have independent typed rows. Photos
-- remain in np_customer_media; only their lengths are stored here.
CREATE TABLE IF NOT EXISTS np_customer_profiles (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 customer_id TEXT NOT NULL CHECK(length(customer_id) BETWEEN 1 AND 128),
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 name TEXT NOT NULL,
 kana TEXT,
 phone TEXT,
 cast_id TEXT,
 flagged INTEGER CHECK(flagged IS NULL OR flagged IN (0,1)),
 first_visit_date TEXT,
 created_by_uid TEXT,
 created_at INTEGER,
 updated_at INTEGER,
 birthday TEXT,
 memo TEXT,
 email TEXT,
 receipt_recipient TEXT,
 credit_enabled INTEGER CHECK(credit_enabled IS NULL OR credit_enabled IN (0,1)),
 credit_limit_yen INTEGER,
 photo_length INTEGER,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 legacy_detail TEXT NOT NULL CHECK(json_valid(legacy_detail)),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0),
 stored_bytes INTEGER NOT NULL CHECK(stored_bytes>0),
 tag_count INTEGER NOT NULL CHECK(tag_count>=0),
 day_count INTEGER NOT NULL CHECK(day_count>=0),
 anniversary_count INTEGER NOT NULL CHECK(anniversary_count>=0),
 bottle_count INTEGER NOT NULL CHECK(bottle_count>=0),
 PRIMARY KEY(store_id,customer_id)
);
CREATE INDEX IF NOT EXISTS np_customer_profile_order ON np_customer_profiles(store_id,ordinal);
CREATE INDEX IF NOT EXISTS np_customer_profile_name ON np_customer_profiles(store_id,name,customer_id);
CREATE INDEX IF NOT EXISTS np_customer_profile_owner ON np_customer_profiles(store_id,created_by_uid,customer_id);
CREATE TABLE IF NOT EXISTS np_customer_tags (
 store_id TEXT NOT NULL,customer_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),tag TEXT NOT NULL,
 PRIMARY KEY(store_id,customer_id,ordinal),
 FOREIGN KEY(store_id,customer_id) REFERENCES np_customer_profiles(store_id,customer_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_customer_days_off (
 store_id TEXT NOT NULL,customer_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),weekday TEXT NOT NULL,
 PRIMARY KEY(store_id,customer_id,ordinal),
 FOREIGN KEY(store_id,customer_id) REFERENCES np_customer_profiles(store_id,customer_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_customer_anniversaries (
 store_id TEXT NOT NULL,customer_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 month_day TEXT NOT NULL,label TEXT NOT NULL,key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 PRIMARY KEY(store_id,customer_id,ordinal),
 FOREIGN KEY(store_id,customer_id) REFERENCES np_customer_profiles(store_id,customer_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_customer_bottles (
 store_id TEXT NOT NULL,customer_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 name TEXT NOT NULL,quantity_text TEXT NOT NULL,unit TEXT,expires_at TEXT,photo_length INTEGER,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),legacy_detail TEXT NOT NULL CHECK(json_valid(legacy_detail)),
 PRIMARY KEY(store_id,customer_id,ordinal),
 FOREIGN KEY(store_id,customer_id) REFERENCES np_customer_profiles(store_id,customer_id) ON DELETE CASCADE
);
