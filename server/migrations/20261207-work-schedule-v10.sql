-- V10 (manifest VA): native relations for the daily work and shift ledgers.
-- Ordinals retain historical display order, not business identity; deletion
-- never requires re-keying later records.
CREATE TABLE IF NOT EXISTS np_daily_work (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 cast_id TEXT NOT NULL,
 business_date TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 minutes INTEGER NOT NULL CHECK(minutes BETWEEN 0 AND 1440),
 status TEXT NOT NULL CHECK(status IN ('pending','approved')),
 key_order TEXT NOT NULL CHECK(length(key_order)=4),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>=1),
 PRIMARY KEY(store_id,cast_id,business_date),
 UNIQUE(store_id,ordinal)
);
CREATE INDEX IF NOT EXISTS np_daily_work_date ON np_daily_work(store_id,business_date,cast_id,ordinal);
CREATE INDEX IF NOT EXISTS np_daily_work_person ON np_daily_work(store_id,cast_id,business_date,ordinal);
CREATE TABLE IF NOT EXISTS np_shift_journal (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 shift_id TEXT NOT NULL,
 cast_id TEXT NOT NULL,
 business_date TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 start_minute INTEGER NOT NULL CHECK(start_minute>=0 AND start_minute<1440),
 end_minute INTEGER NOT NULL CHECK(end_minute>start_minute AND end_minute-start_minute<=1440),
 status TEXT NOT NULL CHECK(status IN ('requested','confirmed')),
 note TEXT NOT NULL CHECK(length(note)<=120),
 key_order TEXT NOT NULL CHECK(length(key_order)=7),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>=1),
 PRIMARY KEY(store_id,shift_id),
 UNIQUE(store_id,ordinal)
);
CREATE INDEX IF NOT EXISTS np_shift_journal_date ON np_shift_journal(store_id,business_date,cast_id,ordinal);
CREATE INDEX IF NOT EXISTS np_shift_journal_person ON np_shift_journal(store_id,cast_id,business_date,ordinal);
CREATE TABLE IF NOT EXISTS np_work_schedule_stats (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 section TEXT NOT NULL CHECK(section IN ('attendances','shifts')),
 record_count INTEGER NOT NULL CHECK(record_count>=0),
 record_bytes INTEGER NOT NULL CHECK(record_bytes>=0),
 PRIMARY KEY(store_id,section)
);
CREATE TRIGGER IF NOT EXISTS np_daily_work_added AFTER INSERT ON np_daily_work BEGIN
 INSERT INTO np_work_schedule_stats(store_id,section,record_count,record_bytes) VALUES(NEW.store_id,'attendances',1,NEW.logical_bytes)
 ON CONFLICT(store_id,section) DO UPDATE SET record_count=record_count+1,record_bytes=record_bytes+NEW.logical_bytes;
END;
CREATE TRIGGER IF NOT EXISTS np_daily_work_updated AFTER UPDATE OF logical_bytes ON np_daily_work BEGIN
 UPDATE np_work_schedule_stats SET record_bytes=record_bytes+NEW.logical_bytes-OLD.logical_bytes WHERE store_id=NEW.store_id AND section='attendances';
END;
CREATE TRIGGER IF NOT EXISTS np_daily_work_removed AFTER DELETE ON np_daily_work BEGIN
 UPDATE np_work_schedule_stats SET record_count=record_count-1,record_bytes=record_bytes-OLD.logical_bytes WHERE store_id=OLD.store_id AND section='attendances';
 DELETE FROM np_work_schedule_stats WHERE store_id=OLD.store_id AND section='attendances' AND record_count=0;
END;
CREATE TRIGGER IF NOT EXISTS np_shift_added AFTER INSERT ON np_shift_journal BEGIN
 INSERT INTO np_work_schedule_stats(store_id,section,record_count,record_bytes) VALUES(NEW.store_id,'shifts',1,NEW.logical_bytes)
 ON CONFLICT(store_id,section) DO UPDATE SET record_count=record_count+1,record_bytes=record_bytes+NEW.logical_bytes;
END;
CREATE TRIGGER IF NOT EXISTS np_shift_updated AFTER UPDATE OF logical_bytes ON np_shift_journal BEGIN
 UPDATE np_work_schedule_stats SET record_bytes=record_bytes+NEW.logical_bytes-OLD.logical_bytes WHERE store_id=NEW.store_id AND section='shifts';
END;
CREATE TRIGGER IF NOT EXISTS np_shift_removed AFTER DELETE ON np_shift_journal BEGIN
 UPDATE np_work_schedule_stats SET record_count=record_count-1,record_bytes=record_bytes-OLD.logical_bytes WHERE store_id=OLD.store_id AND section='shifts';
 DELETE FROM np_work_schedule_stats WHERE store_id=OLD.store_id AND section='shifts' AND record_count=0;
END;
