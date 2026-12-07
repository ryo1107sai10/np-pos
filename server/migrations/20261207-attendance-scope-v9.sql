-- The V9 marker keeps the V8 canonical related-field records. These indexes
-- let the engine obtain only recent shifts and unresolved clock-ins without
-- scanning/transferring every historical attendance document.
CREATE INDEX IF NOT EXISTS np_operation_attendance_date ON np_operation_entities(store_id,section,business_date,position);
CREATE INDEX IF NOT EXISTS np_operation_attendance_person_date ON np_operation_entities(store_id,section,person_id,business_date,position);
CREATE INDEX IF NOT EXISTS np_operation_attendance_status ON np_operation_entities(store_id,section,status,position);
CREATE INDEX IF NOT EXISTS np_operation_open_clock ON np_operation_cells(store_id,section,entity_key) WHERE parent_ordinal=0 AND field_name='clockOutAt' AND value_kind='null';
CREATE INDEX IF NOT EXISTS np_operation_attendance_coverage ON np_operation_entities(store_id,section,position,cell_count,logical_bytes);
-- A compact list of actual collections avoids scanning tens of thousands
-- of omitted attendance roots merely to enumerate the active sections.
CREATE TABLE IF NOT EXISTS np_operation_sections (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 section TEXT NOT NULL,
 record_count INTEGER NOT NULL CHECK(record_count>=0),
 cell_count INTEGER NOT NULL CHECK(cell_count>=0),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>=0),
 PRIMARY KEY(store_id,section)
);
CREATE TRIGGER IF NOT EXISTS np_operation_section_added AFTER INSERT ON np_operation_entities
BEGIN
 INSERT INTO np_operation_sections(store_id,section,record_count,cell_count,logical_bytes)
 VALUES(NEW.store_id,NEW.section,1,NEW.cell_count,NEW.logical_bytes)
 ON CONFLICT(store_id,section) DO UPDATE SET record_count=record_count+1,cell_count=cell_count+NEW.cell_count,logical_bytes=logical_bytes+NEW.logical_bytes;
END;
CREATE TRIGGER IF NOT EXISTS np_operation_section_updated AFTER UPDATE OF cell_count,logical_bytes ON np_operation_entities
BEGIN
 UPDATE np_operation_sections SET cell_count=cell_count+NEW.cell_count-OLD.cell_count,logical_bytes=logical_bytes+NEW.logical_bytes-OLD.logical_bytes
 WHERE store_id=NEW.store_id AND section=NEW.section;
END;
CREATE TRIGGER IF NOT EXISTS np_operation_section_removed AFTER DELETE ON np_operation_entities
BEGIN
 UPDATE np_operation_sections SET record_count=record_count-1,cell_count=cell_count-OLD.cell_count,logical_bytes=logical_bytes-OLD.logical_bytes
 WHERE store_id=OLD.store_id AND section=OLD.section;
 DELETE FROM np_operation_sections WHERE store_id=OLD.store_id AND section=OLD.section AND record_count=0;
END;

INSERT INTO np_operation_sections(store_id,section,record_count,cell_count,logical_bytes)
 SELECT store_id,section,COUNT(*),SUM(cell_count),SUM(logical_bytes) FROM np_operation_entities WHERE 1 GROUP BY store_id,section
 ON CONFLICT(store_id,section) DO UPDATE SET record_count=excluded.record_count,cell_count=excluded.cell_count,logical_bytes=excluded.logical_bytes;
