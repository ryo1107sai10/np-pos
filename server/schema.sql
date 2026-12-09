PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS np_stores (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  created_at INTEGER NOT NULL,
  refund_approval_not_before INTEGER NOT NULL DEFAULT 0 CHECK(refund_approval_not_before >= 0)
);

CREATE TABLE IF NOT EXISTS np_members (
  store_id TEXT NOT NULL REFERENCES np_stores(id),
  uid TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  role TEXT NOT NULL CHECK(role IN ('admin', 'manager', 'staff', 'cast', 'trainee')),
  PRIMARY KEY (store_id, uid),
  UNIQUE (store_id, email)
);

CREATE INDEX IF NOT EXISTS np_members_uid ON np_members(uid, store_id);

CREATE TABLE IF NOT EXISTS np_invites (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES np_stores(id),
  email TEXT NOT NULL COLLATE NOCASE,
  role TEXT NOT NULL CHECK(role IN ('admin', 'manager', 'staff', 'cast', 'trainee')),
  created_at INTEGER NOT NULL,
  UNIQUE (store_id, email)
);

CREATE INDEX IF NOT EXISTS np_invites_email ON np_invites(email, store_id);

CREATE TABLE IF NOT EXISTS np_state_chunks (
  store_id TEXT NOT NULL REFERENCES np_stores(id),
  position INTEGER NOT NULL CHECK(position >= 0),
  payload TEXT NOT NULL,
  PRIMARY KEY (store_id, position)
);

CREATE TABLE IF NOT EXISTS np_auto_extension_schedule (
  store_id TEXT PRIMARY KEY REFERENCES np_stores(id),
  next_at INTEGER CHECK(next_at >= 0)
);

CREATE INDEX IF NOT EXISTS np_auto_extension_due ON np_auto_extension_schedule(next_at,store_id) WHERE next_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS np_operations (
  store_id TEXT NOT NULL REFERENCES np_stores(id),
  operation_id TEXT NOT NULL,
  actor_uid TEXT NOT NULL,
  operation TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision > 0),
  recorded_at INTEGER NOT NULL,
  PRIMARY KEY (store_id, operation_id),
  UNIQUE (store_id, revision)
);

CREATE TABLE IF NOT EXISTS np_audit_events (
  store_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision > 0),
  payload TEXT NOT NULL,
  PRIMARY KEY (store_id, revision),
  FOREIGN KEY (store_id, operation_id) REFERENCES np_operations(store_id, operation_id)
);

CREATE TABLE IF NOT EXISTS np_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS np_groups_owner ON np_groups(owner_uid, created_at);

CREATE TABLE IF NOT EXISTS np_group_stores (
  store_id TEXT PRIMARY KEY REFERENCES np_stores(id),
  group_id TEXT NOT NULL REFERENCES np_groups(id)
);

CREATE INDEX IF NOT EXISTS np_group_stores_group ON np_group_stores(group_id, store_id);

CREATE TABLE IF NOT EXISTS np_group_members (
  group_id TEXT NOT NULL REFERENCES np_groups(id),
  uid TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  role TEXT NOT NULL CHECK(role IN ('manager', 'staff')),
  PRIMARY KEY (group_id, uid),
  UNIQUE (group_id, email)
);

CREATE INDEX IF NOT EXISTS np_group_members_uid ON np_group_members(uid, group_id);

CREATE TABLE IF NOT EXISTS np_group_invites (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES np_groups(id),
  email TEXT NOT NULL COLLATE NOCASE,
  role TEXT NOT NULL CHECK(role IN ('manager', 'staff')),
  created_at INTEGER NOT NULL,
  UNIQUE (group_id, email)
);

CREATE INDEX IF NOT EXISTS np_group_invites_email ON np_group_invites(email, group_id);

CREATE VIEW IF NOT EXISTS np_store_access AS
  SELECT store_id, uid, role FROM np_members
  UNION ALL
  SELECT gs.store_id, gm.uid, gm.role
    FROM np_group_stores gs JOIN np_group_members gm ON gm.group_id = gs.group_id
    WHERE NOT EXISTS (
      SELECT 1 FROM np_members m WHERE m.store_id = gs.store_id AND m.uid = gm.uid
    );

CREATE TABLE IF NOT EXISTS np_guide_usage (
  store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  requests INTEGER NOT NULL CHECK (requests > 0),
  PRIMARY KEY (store_id, date)
);

CREATE TABLE IF NOT EXISTS np_store_access_blocks (
  store_id TEXT NOT NULL REFERENCES np_stores(id),
  uid TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  invite_id TEXT,
  PRIMARY KEY (store_id, uid)
);

CREATE INDEX IF NOT EXISTS np_store_access_blocks_email ON np_store_access_blocks(store_id, email);

CREATE TRIGGER IF NOT EXISTS np_store_access_block_removes_membership
AFTER INSERT ON np_store_access_blocks BEGIN
  DELETE FROM np_members WHERE store_id = NEW.store_id AND uid = NEW.uid;
  DELETE FROM np_invites WHERE store_id = NEW.store_id AND email = NEW.email;
END;

DROP VIEW IF EXISTS np_store_access;

CREATE VIEW np_store_access AS
  SELECT a.store_id, a.uid, a.email, a.role, a.source FROM (
    SELECT store_id, uid, email, role, 'direct' AS source FROM np_members
    UNION ALL
    SELECT gs.store_id, gm.uid, gm.email, gm.role, 'group' AS source
      FROM np_group_stores gs JOIN np_group_members gm ON gm.group_id = gs.group_id
      WHERE NOT EXISTS (
        SELECT 1 FROM np_members m WHERE m.store_id = gs.store_id AND m.uid = gm.uid
      )
  ) a WHERE NOT EXISTS (
    SELECT 1 FROM np_store_access_blocks b WHERE b.store_id = a.store_id AND (b.uid = a.uid OR b.email = a.email)
  );

CREATE TABLE IF NOT EXISTS np_member_role_profiles (
  store_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  PRIMARY KEY (store_id, uid),
  FOREIGN KEY (store_id, uid) REFERENCES np_members(store_id, uid) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS np_member_role_profiles_profile
  ON np_member_role_profiles(store_id, profile_id);

CREATE TABLE IF NOT EXISTS np_invite_role_profiles (
  invite_id TEXT PRIMARY KEY REFERENCES np_invites(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS np_line_settings (
  store_id TEXT PRIMARY KEY REFERENCES np_stores(id),
  configuration_id TEXT NOT NULL,
  destination_hash TEXT,
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  extension INTEGER NOT NULL CHECK(extension IN (0,1)),
  low_stock INTEGER NOT NULL CHECK(low_stock IN (0,1)),
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS np_line_jobs (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES np_stores(id),
  event_key TEXT NOT NULL,
  configuration_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('test','extension','low-stock')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','failed','expired','cancelled')),
  created_at INTEGER NOT NULL,
  available_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  lease_until INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  response_status INTEGER,
  finished_at INTEGER,
  UNIQUE (store_id, event_key)
);

CREATE INDEX IF NOT EXISTS np_line_jobs_ready ON np_line_jobs(status, available_at, expires_at);
CREATE INDEX IF NOT EXISTS np_line_jobs_history ON np_line_jobs(store_id, created_at DESC);

CREATE TABLE IF NOT EXISTS np_backup_jobs (
  backup_day TEXT NOT NULL,
  store_id TEXT NOT NULL REFERENCES np_stores(id),
  phase TEXT NOT NULL DEFAULT 'capture' CHECK(phase IN ('capture','snapshot','ledger','publish','complete')),
  snapshot_revision INTEGER,
  captured_at INTEGER,
  stage_cursor INTEGER NOT NULL DEFAULT 0,
  stage_count INTEGER NOT NULL DEFAULT 0,
  ledger_cursor INTEGER NOT NULL DEFAULT 0,
  part_count INTEGER NOT NULL DEFAULT 0,
  lease_token TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  retry_at INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER,
  last_error TEXT,
  PRIMARY KEY (backup_day, store_id)
);

CREATE INDEX IF NOT EXISTS np_backup_jobs_pending ON np_backup_jobs(phase, backup_day, retry_at, lease_until);

CREATE TABLE IF NOT EXISTS np_backup_stage (
  sequence INTEGER PRIMARY KEY,
  backup_day TEXT NOT NULL,
  store_id TEXT NOT NULL,
  source_table TEXT NOT NULL,
  ordinal INTEGER,
  payload TEXT NOT NULL,
  FOREIGN KEY (backup_day, store_id) REFERENCES np_backup_jobs(backup_day, store_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS np_backup_stage_scope ON np_backup_stage(backup_day, store_id, sequence);

CREATE TABLE IF NOT EXISTS np_line_pairings (
  store_id TEXT PRIMARY KEY REFERENCES np_stores(id),
  id TEXT NOT NULL UNIQUE,
  code_hash TEXT NOT NULL UNIQUE,
  credential_id TEXT NOT NULL,
  bot_id TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  destination_id TEXT
);

CREATE TABLE IF NOT EXISTS np_line_destinations (
  store_id TEXT PRIMARY KEY REFERENCES np_stores(id),
  pairing_id TEXT NOT NULL,
  destination_id TEXT NOT NULL,
  label TEXT NOT NULL,
  credential_id TEXT NOT NULL,
  confirmed_at INTEGER NOT NULL,
  confirmed_by TEXT NOT NULL
);

-- Separate, append-only authorization ledger; audit context exists only inside the same D1 batch.
CREATE TABLE IF NOT EXISTS np_security_context (
  singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
  actor_uid TEXT NOT NULL, actor_email TEXT NOT NULL, action TEXT NOT NULL,
  request_id TEXT NOT NULL, recorded_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS np_security_events (
  id TEXT PRIMARY KEY,
  scope_kind TEXT NOT NULL CHECK(scope_kind IN ('store','group')),
  scope_id TEXT NOT NULL,
  recorded_at INTEGER NOT NULL,
  actor_uid TEXT NOT NULL, actor_email TEXT NOT NULL,
  action TEXT NOT NULL, request_id TEXT NOT NULL, target_table TEXT NOT NULL,
  before_json TEXT, after_json TEXT
);
CREATE INDEX IF NOT EXISTS np_security_events_scope ON np_security_events(scope_kind,scope_id,recorded_at DESC,id DESC);

CREATE TRIGGER IF NOT EXISTS np_sec_members_store_insert
AFTER INSERT ON np_members
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',NEW.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_members',NULL,json_object('uid',NEW.uid,'email',NEW.email,'role',NEW.role)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_members_store_update
AFTER UPDATE ON np_members
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1) AND (OLD.uid IS NOT NEW.uid OR OLD.email IS NOT NEW.email OR OLD.role IS NOT NEW.role)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',NEW.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_members',json_object('uid',OLD.uid,'email',OLD.email,'role',OLD.role),json_object('uid',NEW.uid,'email',NEW.email,'role',NEW.role)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_members_store_delete
AFTER DELETE ON np_members
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',OLD.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_members',json_object('uid',OLD.uid,'email',OLD.email,'role',OLD.role),NULL
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_invites_store_insert
AFTER INSERT ON np_invites
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',NEW.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_invites',NULL,json_object('id',NEW.id,'email',NEW.email,'role',NEW.role,'created_at',NEW.created_at,'profile_id',(SELECT profile_id FROM np_invite_role_profiles WHERE invite_id=NEW.id))
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_invites_store_update
AFTER UPDATE ON np_invites
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1) AND (OLD.id IS NOT NEW.id OR OLD.email IS NOT NEW.email OR OLD.role IS NOT NEW.role OR OLD.created_at IS NOT NEW.created_at)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',NEW.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_invites',json_object('id',OLD.id,'email',OLD.email,'role',OLD.role,'created_at',OLD.created_at,'profile_id',(SELECT profile_id FROM np_invite_role_profiles WHERE invite_id=OLD.id)),json_object('id',NEW.id,'email',NEW.email,'role',NEW.role,'created_at',NEW.created_at,'profile_id',(SELECT profile_id FROM np_invite_role_profiles WHERE invite_id=NEW.id))
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_invites_store_delete
BEFORE DELETE ON np_invites
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',OLD.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_invites',json_object('id',OLD.id,'email',OLD.email,'role',OLD.role,'created_at',OLD.created_at,'profile_id',(SELECT profile_id FROM np_invite_role_profiles WHERE invite_id=OLD.id)),NULL
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_store_access_blocks_store_insert
AFTER INSERT ON np_store_access_blocks
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',NEW.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_store_access_blocks',NULL,json_object('uid',NEW.uid,'email',NEW.email,'invite_id',NEW.invite_id)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_store_access_blocks_store_update
AFTER UPDATE ON np_store_access_blocks
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1) AND (OLD.uid IS NOT NEW.uid OR OLD.email IS NOT NEW.email OR OLD.invite_id IS NOT NEW.invite_id)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',NEW.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_store_access_blocks',json_object('uid',OLD.uid,'email',OLD.email,'invite_id',OLD.invite_id),json_object('uid',NEW.uid,'email',NEW.email,'invite_id',NEW.invite_id)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_store_access_blocks_store_delete
AFTER DELETE ON np_store_access_blocks
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',OLD.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_store_access_blocks',json_object('uid',OLD.uid,'email',OLD.email,'invite_id',OLD.invite_id),NULL
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_member_role_profiles_store_insert
AFTER INSERT ON np_member_role_profiles
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',NEW.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_member_role_profiles',NULL,json_object('uid',NEW.uid,'profile_id',NEW.profile_id)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_member_role_profiles_store_update
AFTER UPDATE ON np_member_role_profiles
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1) AND (OLD.uid IS NOT NEW.uid OR OLD.profile_id IS NOT NEW.profile_id)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',NEW.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_member_role_profiles',json_object('uid',OLD.uid,'profile_id',OLD.profile_id),json_object('uid',NEW.uid,'profile_id',NEW.profile_id)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_member_role_profiles_store_delete
AFTER DELETE ON np_member_role_profiles
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',OLD.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_member_role_profiles',json_object('uid',OLD.uid,'profile_id',OLD.profile_id),NULL
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_group_members_group_insert
AFTER INSERT ON np_group_members
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'group',NEW.group_id,recorded_at,actor_uid,actor_email,action,request_id,'np_group_members',NULL,json_object('uid',NEW.uid,'email',NEW.email,'role',NEW.role)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_group_members_group_update
AFTER UPDATE ON np_group_members
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1) AND (OLD.uid IS NOT NEW.uid OR OLD.email IS NOT NEW.email OR OLD.role IS NOT NEW.role)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'group',NEW.group_id,recorded_at,actor_uid,actor_email,action,request_id,'np_group_members',json_object('uid',OLD.uid,'email',OLD.email,'role',OLD.role),json_object('uid',NEW.uid,'email',NEW.email,'role',NEW.role)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_group_members_group_delete
AFTER DELETE ON np_group_members
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'group',OLD.group_id,recorded_at,actor_uid,actor_email,action,request_id,'np_group_members',json_object('uid',OLD.uid,'email',OLD.email,'role',OLD.role),NULL
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_group_invites_group_insert
AFTER INSERT ON np_group_invites
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'group',NEW.group_id,recorded_at,actor_uid,actor_email,action,request_id,'np_group_invites',NULL,json_object('id',NEW.id,'email',NEW.email,'role',NEW.role,'created_at',NEW.created_at)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_group_invites_group_update
AFTER UPDATE ON np_group_invites
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1) AND (OLD.id IS NOT NEW.id OR OLD.email IS NOT NEW.email OR OLD.role IS NOT NEW.role OR OLD.created_at IS NOT NEW.created_at)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'group',NEW.group_id,recorded_at,actor_uid,actor_email,action,request_id,'np_group_invites',json_object('id',OLD.id,'email',OLD.email,'role',OLD.role,'created_at',OLD.created_at),json_object('id',NEW.id,'email',NEW.email,'role',NEW.role,'created_at',NEW.created_at)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_group_invites_group_delete
AFTER DELETE ON np_group_invites
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'group',OLD.group_id,recorded_at,actor_uid,actor_email,action,request_id,'np_group_invites',json_object('id',OLD.id,'email',OLD.email,'role',OLD.role,'created_at',OLD.created_at),NULL
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_group_stores_group_insert
AFTER INSERT ON np_group_stores
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'group',NEW.group_id,recorded_at,actor_uid,actor_email,action,request_id,'np_group_stores',NULL,json_object('store_id',NEW.store_id)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_group_stores_group_update
AFTER UPDATE ON np_group_stores
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1) AND (OLD.store_id IS NOT NEW.store_id)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'group',NEW.group_id,recorded_at,actor_uid,actor_email,action,request_id,'np_group_stores',json_object('store_id',OLD.store_id),json_object('store_id',NEW.store_id)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_group_stores_group_delete
AFTER DELETE ON np_group_stores
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'group',OLD.group_id,recorded_at,actor_uid,actor_email,action,request_id,'np_group_stores',json_object('store_id',OLD.store_id),NULL
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_group_stores_store_insert
AFTER INSERT ON np_group_stores
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',NEW.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_group_stores',NULL,json_object('group_id',NEW.group_id)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_group_stores_store_update
AFTER UPDATE ON np_group_stores
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1) AND (OLD.group_id IS NOT NEW.group_id)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',NEW.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_group_stores',json_object('group_id',OLD.group_id),json_object('group_id',NEW.group_id)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_group_stores_store_delete
AFTER DELETE ON np_group_stores
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',OLD.store_id,recorded_at,actor_uid,actor_email,action,request_id,'np_group_stores',json_object('group_id',OLD.group_id),NULL
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_groups_group_insert
AFTER INSERT ON np_groups
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'group',NEW.id,recorded_at,actor_uid,actor_email,action,request_id,'np_groups',NULL,json_object('name',NEW.name,'owner_uid',NEW.owner_uid)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_groups_group_update
AFTER UPDATE ON np_groups
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1) AND (OLD.name IS NOT NEW.name OR OLD.owner_uid IS NOT NEW.owner_uid)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'group',NEW.id,recorded_at,actor_uid,actor_email,action,request_id,'np_groups',json_object('name',OLD.name,'owner_uid',OLD.owner_uid),json_object('name',NEW.name,'owner_uid',NEW.owner_uid)
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_groups_group_delete
AFTER DELETE ON np_groups
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'group',OLD.id,recorded_at,actor_uid,actor_email,action,request_id,'np_groups',json_object('name',OLD.name,'owner_uid',OLD.owner_uid),NULL
  FROM np_security_context WHERE singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_invite_profile_insert
AFTER INSERT ON np_invite_role_profiles
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',i.store_id,c.recorded_at,c.actor_uid,c.actor_email,c.action,c.request_id,'np_invite_role_profiles',NULL,json_object('invite_id',NEW.invite_id,'profile_id',NEW.profile_id)
  FROM np_security_context c JOIN np_invites i ON i.id=NEW.invite_id WHERE c.singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_invite_profile_update
AFTER UPDATE ON np_invite_role_profiles
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1) AND OLD.profile_id IS NOT NEW.profile_id
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',i.store_id,c.recorded_at,c.actor_uid,c.actor_email,c.action,c.request_id,'np_invite_role_profiles',json_object('invite_id',OLD.invite_id,'profile_id',OLD.profile_id),json_object('invite_id',NEW.invite_id,'profile_id',NEW.profile_id)
  FROM np_security_context c JOIN np_invites i ON i.id=NEW.invite_id WHERE c.singleton=1;
END;

CREATE TRIGGER IF NOT EXISTS np_sec_invite_profile_delete
AFTER DELETE ON np_invite_role_profiles
WHEN EXISTS (SELECT 1 FROM np_security_context WHERE singleton=1)
BEGIN
  INSERT INTO np_security_events
  SELECT lower(hex(randomblob(16))),'store',i.store_id,c.recorded_at,c.actor_uid,c.actor_email,c.action,c.request_id,'np_invite_role_profiles',json_object('invite_id',OLD.invite_id,'profile_id',OLD.profile_id),NULL
  FROM np_security_context c JOIN np_invites i ON i.id=OLD.invite_id WHERE c.singleton=1;
END;
-- Independently chunked state fields. Old snapshots are converted on the first successful
-- write in the same transaction as the operation ledger and revision update.
CREATE TABLE IF NOT EXISTS np_state_sections (
  store_id TEXT NOT NULL REFERENCES np_stores(id),
  section TEXT NOT NULL,
  position INTEGER NOT NULL CHECK(position >= 0),
  payload TEXT NOT NULL,
  PRIMARY KEY (store_id,section,position)
);

-- Independent authorization-event sealing queue.
CREATE TABLE IF NOT EXISTS np_security_seal_pending (
  event_id TEXT PRIMARY KEY,
  queued_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS np_security_seal_pending_order ON np_security_seal_pending(queued_at,event_id);
CREATE TRIGGER IF NOT EXISTS np_security_event_enqueue
AFTER INSERT ON np_security_events BEGIN
  INSERT INTO np_security_seal_pending(event_id,queued_at) VALUES (NEW.id,NEW.recorded_at) ON CONFLICT DO NOTHING;
END;

CREATE TABLE IF NOT EXISTS np_request_limits (
  uid TEXT NOT NULL,
  bucket TEXT NOT NULL CHECK(bucket IN ('read','write')),
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL CHECK(count>0),
  PRIMARY KEY(uid,bucket)
);
CREATE INDEX IF NOT EXISTS np_request_limits_age ON np_request_limits(window_start);
CREATE INDEX IF NOT EXISTS np_stores_owner_created ON np_stores(owner_uid,created_at);
-- Only token hashes are stored; do not include this ephemeral capability table in backups.
CREATE TABLE IF NOT EXISTS np_guest_order_tokens (
  store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY(store_id,session_id)
);
CREATE INDEX IF NOT EXISTS np_guest_order_tokens_expiry ON np_guest_order_tokens(expires_at);
-- Rebuildable, non-personal read projection for historical closing summaries.
-- Canonical history remains in np_state_chunks / np_state_sections.
CREATE TABLE IF NOT EXISTS np_archive_days (
  store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
  business_date TEXT NOT NULL,
  summary TEXT NOT NULL CHECK(length(CAST(summary AS BLOB)) <= 4096 AND json_valid(summary)),
  PRIMARY KEY (store_id,business_date)
);
CREATE TABLE IF NOT EXISTS np_archive_tickets (
  store_id TEXT NOT NULL,
  business_date TEXT NOT NULL,
  ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
  summary TEXT NOT NULL CHECK(length(CAST(summary AS BLOB)) <= 4096 AND json_valid(summary)),
  PRIMARY KEY (store_id,business_date,ordinal),
  FOREIGN KEY (store_id,business_date) REFERENCES np_archive_days(store_id,business_date) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_archive_projection (
  store_id TEXT PRIMARY KEY REFERENCES np_stores(id) ON DELETE CASCADE,
  source_revision INTEGER NOT NULL CHECK(source_revision > 0),
  archive_revision INTEGER NOT NULL CHECK(archive_revision > 0 AND archive_revision <= source_revision),
  unindexed_days INTEGER NOT NULL CHECK(unindexed_days >= 0)
);

-- Exact records for closed-day history. Rebuildable for V2 state; authoritative
-- closed-day snapshot storage for an explicitly migrated V3 store.
CREATE TABLE IF NOT EXISTS np_closed_ledger_days (
  store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
  business_date TEXT NOT NULL,
  day_payload TEXT NOT NULL CHECK(json_valid(day_payload) AND length(CAST(day_payload AS BLOB)) <= 160000),
  snapshot_present INTEGER NOT NULL CHECK(snapshot_present IN (0,1)),
  visit_count INTEGER NOT NULL CHECK(visit_count >= 0),
  cancellation_count INTEGER NOT NULL CHECK(cancellation_count >= 0),
  PRIMARY KEY (store_id,business_date)
);
CREATE TABLE IF NOT EXISTS np_closed_ledger_tickets (
  store_id TEXT NOT NULL,
  business_date TEXT NOT NULL,
  ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
  record_kind TEXT NOT NULL CHECK(record_kind IN ('visit','cancellation')),
  record_id TEXT NOT NULL CHECK(length(record_id) BETWEEN 1 AND 128),
  ticket_id TEXT NOT NULL CHECK(length(ticket_id) BETWEEN 1 AND 128),
  ticket_number INTEGER,
  status TEXT,
  settlement_revision INTEGER,
  total_yen INTEGER,
  array_mask INTEGER NOT NULL CHECK(array_mask BETWEEN 0 AND 7),
  line_count INTEGER NOT NULL CHECK(line_count >= 0),
  payment_count INTEGER NOT NULL CHECK(payment_count >= 0),
  deposit_count INTEGER NOT NULL CHECK(deposit_count >= 0),
  ticket_payload TEXT NOT NULL CHECK(json_valid(ticket_payload) AND length(CAST(ticket_payload AS BLOB)) <= 160000),
  cancellation_payload TEXT CHECK(cancellation_payload IS NULL OR (json_valid(cancellation_payload) AND length(CAST(cancellation_payload AS BLOB)) <= 160000)),
  PRIMARY KEY (store_id,business_date,ordinal),
  UNIQUE (store_id,business_date,record_kind,record_id),
  FOREIGN KEY (store_id,business_date) REFERENCES np_closed_ledger_days(store_id,business_date) ON DELETE CASCADE,
  CHECK((record_kind='visit' AND cancellation_payload IS NULL) OR (record_kind='cancellation' AND cancellation_payload IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS np_closed_ledger_ticket_id ON np_closed_ledger_tickets(store_id,ticket_id,business_date);
CREATE TABLE IF NOT EXISTS np_closed_ledger_lines (
  store_id TEXT NOT NULL,
  business_date TEXT NOT NULL,
  record_ordinal INTEGER NOT NULL,
  ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
  line_id TEXT NOT NULL CHECK(length(line_id) BETWEEN 1 AND 128),
  menu_id TEXT,
  quantity INTEGER,
  unit_price_yen INTEGER,
  total_yen INTEGER,
  cancelled_at INTEGER,
  line_payload TEXT NOT NULL CHECK(json_valid(line_payload) AND length(CAST(line_payload AS BLOB)) <= 160000),
  PRIMARY KEY (store_id,business_date,record_ordinal,ordinal),
  UNIQUE (store_id,business_date,record_ordinal,line_id),
  FOREIGN KEY (store_id,business_date,record_ordinal) REFERENCES np_closed_ledger_tickets(store_id,business_date,ordinal) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_closed_ledger_tenders (
  store_id TEXT NOT NULL,
  business_date TEXT NOT NULL,
  record_ordinal INTEGER NOT NULL,
  tender_kind TEXT NOT NULL CHECK(tender_kind IN ('payment','deposit')),
  ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
  tender_id TEXT,
  method TEXT,
  amount_yen INTEGER,
  card_fee_yen INTEGER,
  tender_payload TEXT NOT NULL CHECK(json_valid(tender_payload) AND length(CAST(tender_payload AS BLOB)) <= 160000),
  PRIMARY KEY (store_id,business_date,record_ordinal,tender_kind,ordinal),
  UNIQUE (store_id,business_date,record_ordinal,tender_kind,tender_id),
  FOREIGN KEY (store_id,business_date,record_ordinal) REFERENCES np_closed_ledger_tickets(store_id,business_date,ordinal) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_closed_ledger_projection (
  store_id TEXT PRIMARY KEY REFERENCES np_stores(id) ON DELETE CASCADE,
  source_revision INTEGER NOT NULL CHECK(source_revision > 0),
  ledger_revision INTEGER NOT NULL CHECK(ledger_revision > 0 AND ledger_revision <= source_revision),
  format_version INTEGER NOT NULL CHECK(format_version = 1),
  omitted_days INTEGER NOT NULL CHECK(omitted_days >= 0)
);
-- V4 source-of-truth photo payloads. Customer/bottle metadata remains in
-- canonical state sections, with validated references to these individual rows.
CREATE TABLE IF NOT EXISTS np_customer_media (
  store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL CHECK(length(customer_id) BETWEEN 1 AND 128),
  slot INTEGER NOT NULL CHECK(slot BETWEEN -1 AND 29),
  payload TEXT NOT NULL CHECK(length(payload) BETWEEN 40 AND 12000),
  byte_count INTEGER GENERATED ALWAYS AS (length(CAST(payload AS BLOB))) STORED,
  PRIMARY KEY(store_id,customer_id,slot)
);
CREATE INDEX IF NOT EXISTS np_customer_media_size ON np_customer_media(store_id,byte_count);
-- Typed inventory entities. V6 makes movements the canonical append-only ledger; the current stock state remains the item write authority.
CREATE TABLE IF NOT EXISTS np_inventory_items (
  store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
  stock_id TEXT NOT NULL CHECK(length(stock_id) BETWEEN 1 AND 128),
  archived INTEGER NOT NULL CHECK(archived IN (0,1)),
  ordinal INTEGER NOT NULL CHECK(ordinal>=0),
  name TEXT,
  unit TEXT,
  quantity_micros INTEGER,
  minimum_micros INTEGER,
  unit_cost_micros TEXT,
  value_micros TEXT,
  payload TEXT NOT NULL CHECK(json_valid(payload) AND length(CAST(payload AS BLOB))<=160000),
  PRIMARY KEY(store_id,stock_id),
  UNIQUE(store_id,archived,ordinal)
);
CREATE TABLE IF NOT EXISTS np_inventory_movements (
  store_id TEXT NOT NULL,
  movement_id TEXT NOT NULL CHECK(length(movement_id) BETWEEN 1 AND 128),
  stock_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL CHECK(ordinal>=0),
  business_date TEXT,
  recorded_at INTEGER,
  kind TEXT,
  quantity_micros INTEGER,
  unit_cost_micros TEXT,
  value_change_micros TEXT,
  cost_micros TEXT,
  ticket_id TEXT,
  source_line_id TEXT,
  reverses_id TEXT,
  payload TEXT NOT NULL CHECK(json_valid(payload) AND length(CAST(payload AS BLOB))<=160000),
  PRIMARY KEY(store_id,movement_id),
  UNIQUE(store_id,ordinal),
  UNIQUE(store_id,stock_id,movement_id),
  FOREIGN KEY(store_id,stock_id) REFERENCES np_inventory_items(store_id,stock_id) ON DELETE CASCADE,
  FOREIGN KEY(store_id,stock_id,reverses_id) REFERENCES np_inventory_movements(store_id,stock_id,movement_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS np_inventory_movements_stock ON np_inventory_movements(store_id,stock_id,ordinal DESC);
CREATE INDEX IF NOT EXISTS np_inventory_movements_date ON np_inventory_movements(store_id,business_date,ordinal DESC);
CREATE INDEX IF NOT EXISTS np_inventory_movements_ticket ON np_inventory_movements(store_id,ticket_id);
-- Linked purchase cash lookup used by bounded archive correction.
CREATE INDEX IF NOT EXISTS np_inventory_movements_cash_link ON np_inventory_movements(store_id,json_extract(payload,'$.cashMovementId')) WHERE json_type(payload,'$.cashMovementId')='text';
CREATE TABLE IF NOT EXISTS np_inventory_projection (
  store_id TEXT PRIMARY KEY REFERENCES np_stores(id) ON DELETE CASCADE,
  source_revision INTEGER NOT NULL CHECK(source_revision>0),
  ledger_revision INTEGER NOT NULL CHECK(ledger_revision>0 AND ledger_revision<=source_revision),
  format_version INTEGER NOT NULL CHECK(format_version=1),
  supported INTEGER NOT NULL CHECK(supported IN (0,1)),
  item_count INTEGER NOT NULL CHECK(item_count>=0),
  movement_count INTEGER NOT NULL CHECK(movement_count>=0)
);
-- V7 canonical operational rows. Existing V1–V6 stores retain their layout.
CREATE TABLE IF NOT EXISTS np_operational_ticket_keys (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 ticket_id TEXT NOT NULL,
 PRIMARY KEY(store_id,ticket_id)
);
CREATE TABLE IF NOT EXISTS np_operational_records (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 section TEXT NOT NULL,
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
 payload TEXT NOT NULL CHECK(length(CAST(payload AS BLOB))<=160000 AND
   (json_valid(payload) OR (record_kind='ticket' AND substr(payload,1,1)='!' AND json_valid(substr(payload,2))))),
 PRIMARY KEY(store_id,section,position),
 FOREIGN KEY(store_id,parent_id) REFERENCES np_operational_ticket_keys(store_id,ticket_id) ON DELETE RESTRICT,
 CHECK(record_kind NOT IN ('line','payment','deposit') OR parent_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS np_operational_by_kind ON np_operational_records(store_id,record_kind,position);
CREATE INDEX IF NOT EXISTS np_operational_by_ticket ON np_operational_records(store_id,parent_id,record_kind,position);
CREATE INDEX IF NOT EXISTS np_operational_by_person_date ON np_operational_records(store_id,person_id,business_date,record_kind);
CREATE TABLE IF NOT EXISTS np_cash_journal (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 position INTEGER NOT NULL CHECK(position>=0),
 movement_id TEXT NOT NULL,
 business_date TEXT NOT NULL,
 kind TEXT NOT NULL,
 amount_yen INTEGER NOT NULL CHECK(amount_yen>0),
 category TEXT,
 voided_at INTEGER,
 stock_purchase_id TEXT,
 settlement_refund_id TEXT,
 payload TEXT NOT NULL CHECK(json_valid(payload) AND length(CAST(payload AS BLOB))<=160000),
 PRIMARY KEY(store_id,position),
 UNIQUE(store_id,movement_id)
);
CREATE INDEX IF NOT EXISTS np_cash_journal_date ON np_cash_journal(store_id,business_date,position);
CREATE INDEX IF NOT EXISTS np_cash_journal_refund ON np_cash_journal(store_id,settlement_refund_id);
-- Read relations over typed records, without a second canonical copy.
CREATE VIEW IF NOT EXISTS np_live_ticket_records AS
 SELECT store_id,record_id AS ticket_id,position,status,amount_yen AS total_yen,payload FROM np_operational_records WHERE record_kind='ticket';
CREATE VIEW IF NOT EXISTS np_live_line_records AS
 SELECT store_id,parent_id AS ticket_id,position,record_id AS line_id,quantity,amount_yen AS unit_price_yen,payload FROM np_operational_records WHERE record_kind='line';
CREATE VIEW IF NOT EXISTS np_live_tender_records AS
 SELECT store_id,parent_id AS ticket_id,record_kind AS tender_kind,position,record_id AS tender_id,method,amount_yen,payload FROM np_operational_records WHERE record_kind IN ('payment','deposit');
CREATE VIEW IF NOT EXISTS np_live_attendance_records AS
 SELECT store_id,record_kind,record_id,person_id,business_date,minutes,status,payload FROM np_operational_records WHERE record_kind IN ('cast-attendance','shift','staffLabor:attendance');
CREATE VIEW IF NOT EXISTS np_live_payroll_records AS
 SELECT store_id,record_kind,record_id,person_id,business_date,status,amount_yen,payload FROM np_operational_records WHERE record_kind LIKE 'payroll:%' OR record_kind LIKE 'staffPayroll:%';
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
-- The V9 marker keeps the V8 canonical related-field records. These indexes
-- let the engine obtain only recent shifts and unresolved clock-ins without
-- scanning/transferring every historical attendance document.
CREATE INDEX IF NOT EXISTS np_operation_attendance_date ON np_operation_entities(store_id,section,business_date,position);
CREATE INDEX IF NOT EXISTS np_operation_attendance_person_date ON np_operation_entities(store_id,section,person_id,business_date,position);
CREATE INDEX IF NOT EXISTS np_operation_attendance_status ON np_operation_entities(store_id,section,status,position);
CREATE INDEX IF NOT EXISTS np_operation_open_clock ON np_operation_cells(store_id,section,entity_key) WHERE parent_ordinal=0 AND field_name='clockOutAt' AND value_kind='null';
CREATE INDEX IF NOT EXISTS np_operation_attendance_coverage ON np_operation_entities(store_id,section,position,cell_count,logical_bytes);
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
-- V11: native current-business-day visits, lines, and payments. Arbitrary
-- historical snapshot extensions are losslessly decomposed into typed nodes.
CREATE TABLE IF NOT EXISTS np_live_visits (
 store_id TEXT NOT NULL REFERENCES np_stores(id) ON DELETE CASCADE,
 ticket_id TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 ticket_number INTEGER NOT NULL,
 status TEXT NOT NULL,
 customer_id TEXT,
 guests INTEGER,
 created_at INTEGER,
 ends_at INTEGER,
 settled_at INTEGER,
 departed_at INTEGER,
 discount_yen INTEGER,
 settlement_total_yen INTEGER,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 line_count INTEGER NOT NULL CHECK(line_count>=0),
 payment_count INTEGER NOT NULL CHECK(payment_count>=0),
 deposit_count INTEGER NOT NULL CHECK(deposit_count>=0),
 field_count INTEGER NOT NULL CHECK(field_count>=1),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0),
 PRIMARY KEY(store_id,ticket_id)
);
CREATE INDEX IF NOT EXISTS np_live_visits_order ON np_live_visits(store_id,ordinal);
CREATE INDEX IF NOT EXISTS np_live_visits_status ON np_live_visits(store_id,status,ordinal);
CREATE TABLE IF NOT EXISTS np_live_visit_lines (
 store_id TEXT NOT NULL,
 ticket_id TEXT NOT NULL,
 line_id TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 menu_id TEXT,
 quantity INTEGER,
 unit_price_yen INTEGER,
 total_yen INTEGER,
 cancelled_at INTEGER,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 field_count INTEGER NOT NULL CHECK(field_count>=1),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0),
 PRIMARY KEY(store_id,ticket_id,line_id),
 FOREIGN KEY(store_id,ticket_id) REFERENCES np_live_visits(store_id,ticket_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS np_live_visit_lines_order ON np_live_visit_lines(store_id,ticket_id,ordinal);
CREATE INDEX IF NOT EXISTS np_live_visit_lines_id ON np_live_visit_lines(store_id,line_id,ticket_id);
CREATE TABLE IF NOT EXISTS np_live_visit_tenders (
 store_id TEXT NOT NULL,
 ticket_id TEXT NOT NULL,
 tender_kind TEXT NOT NULL CHECK(tender_kind IN ('payment','deposit')),
 record_key TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 tender_id TEXT,
 method TEXT,
 amount_yen INTEGER,
 card_fee_yen INTEGER,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 field_count INTEGER NOT NULL CHECK(field_count>=1),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0),
 PRIMARY KEY(store_id,ticket_id,tender_kind,record_key),
 FOREIGN KEY(store_id,ticket_id) REFERENCES np_live_visits(store_id,ticket_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS np_live_visit_tenders_order ON np_live_visit_tenders(store_id,ticket_id,tender_kind,ordinal);
CREATE INDEX IF NOT EXISTS np_live_visit_tenders_id ON np_live_visit_tenders(store_id,tender_kind,tender_id,ticket_id);
CREATE TABLE IF NOT EXISTS np_live_visit_fields (
 store_id TEXT NOT NULL,
 ticket_id TEXT NOT NULL,
 record_kind TEXT NOT NULL CHECK(record_kind IN ('ticket','line','payment','deposit')),
 record_key TEXT NOT NULL,
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 parent_ordinal INTEGER CHECK(parent_ordinal IS NULL OR (parent_ordinal>=0 AND parent_ordinal<ordinal)),
 field_name TEXT,
 value_kind TEXT NOT NULL CHECK(value_kind IN ('object','array','null','string','number','boolean')),
 value_text TEXT,
 PRIMARY KEY(store_id,ticket_id,record_kind,record_key,ordinal),
 FOREIGN KEY(store_id,ticket_id) REFERENCES np_live_visits(store_id,ticket_id) ON DELETE CASCADE,
 CHECK((value_kind IN ('object','array','null') AND value_text IS NULL) OR
       (value_kind IN ('string','number','boolean') AND value_text IS NOT NULL))
);

-- V12 incremental receipt archive, maintained transactionally with the current visit ledger.
CREATE TABLE IF NOT EXISTS np_open_archive_tickets (
  store_id TEXT NOT NULL,
  business_date TEXT NOT NULL,
  ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
  record_kind TEXT NOT NULL CHECK(record_kind IN ('visit','cancellation')),
  record_id TEXT NOT NULL CHECK(length(record_id) BETWEEN 1 AND 128),
  ticket_id TEXT NOT NULL CHECK(length(ticket_id) BETWEEN 1 AND 128),
  ticket_number INTEGER,
  status TEXT,
  settlement_revision INTEGER,
  total_yen INTEGER,
  array_mask INTEGER NOT NULL CHECK(array_mask BETWEEN 0 AND 7),
  line_count INTEGER NOT NULL CHECK(line_count >= 0),
  payment_count INTEGER NOT NULL CHECK(payment_count >= 0),
  deposit_count INTEGER NOT NULL CHECK(deposit_count >= 0),
  ticket_payload TEXT NOT NULL CHECK(json_valid(ticket_payload) AND length(CAST(ticket_payload AS BLOB)) <= 160000),
  cancellation_payload TEXT CHECK(cancellation_payload IS NULL OR (json_valid(cancellation_payload) AND length(CAST(cancellation_payload AS BLOB)) <= 160000)),
  PRIMARY KEY (store_id,business_date,ordinal),
  UNIQUE (store_id,business_date,record_kind,record_id),
  FOREIGN KEY (store_id) REFERENCES np_stores(id) ON DELETE CASCADE,
  CHECK((record_kind='visit' AND cancellation_payload IS NULL) OR (record_kind='cancellation' AND cancellation_payload IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS np_open_archive_ticket_id ON np_open_archive_tickets(store_id,ticket_id,business_date);
CREATE TABLE IF NOT EXISTS np_open_archive_lines (
  store_id TEXT NOT NULL,
  business_date TEXT NOT NULL,
  record_ordinal INTEGER NOT NULL,
  ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
  line_id TEXT NOT NULL CHECK(length(line_id) BETWEEN 1 AND 128),
  menu_id TEXT,
  quantity INTEGER,
  unit_price_yen INTEGER,
  total_yen INTEGER,
  cancelled_at INTEGER,
  line_payload TEXT NOT NULL CHECK(json_valid(line_payload) AND length(CAST(line_payload AS BLOB)) <= 160000),
  PRIMARY KEY (store_id,business_date,record_ordinal,ordinal),
  UNIQUE (store_id,business_date,record_ordinal,line_id),
  FOREIGN KEY (store_id,business_date,record_ordinal) REFERENCES np_open_archive_tickets(store_id,business_date,ordinal) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_open_archive_tenders (
  store_id TEXT NOT NULL,
  business_date TEXT NOT NULL,
  record_ordinal INTEGER NOT NULL,
  tender_kind TEXT NOT NULL CHECK(tender_kind IN ('payment','deposit')),
  ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
  tender_id TEXT,
  method TEXT,
  amount_yen INTEGER,
  card_fee_yen INTEGER,
  tender_payload TEXT NOT NULL CHECK(json_valid(tender_payload) AND length(CAST(tender_payload AS BLOB)) <= 160000),
  PRIMARY KEY (store_id,business_date,record_ordinal,tender_kind,ordinal),
  UNIQUE (store_id,business_date,record_ordinal,tender_kind,tender_id),
  FOREIGN KEY (store_id,business_date,record_ordinal) REFERENCES np_open_archive_tickets(store_id,business_date,ordinal) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_open_archive_facts (
 store_id TEXT NOT NULL,
 business_date TEXT NOT NULL,
 ordinal INTEGER NOT NULL,
 native_bytes INTEGER NOT NULL CHECK(native_bytes>0),
 snapshot_bytes INTEGER NOT NULL CHECK(snapshot_bytes>0),
 sales INTEGER NOT NULL,
 guests INTEGER NOT NULL,
 tickets INTEGER NOT NULL CHECK(tickets IN (0,1)),
 receivable_sales INTEGER NOT NULL,
 deposits_applied INTEGER NOT NULL,
 cash_tender INTEGER NOT NULL,
 card_tender INTEGER NOT NULL,
 qr_tender INTEGER NOT NULL,
 cash_deposit INTEGER NOT NULL,
 card_deposit INTEGER NOT NULL,
 qr_deposit INTEGER NOT NULL,
 commission_count INTEGER NOT NULL CHECK(commission_count>=0),
 summary TEXT NOT NULL CHECK(json_valid(summary)),
 PRIMARY KEY(store_id,business_date,ordinal),
 FOREIGN KEY(store_id,business_date,ordinal) REFERENCES np_open_archive_tickets(store_id,business_date,ordinal) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_open_archive_commission (
 store_id TEXT NOT NULL,
 business_date TEXT NOT NULL,
 ordinal INTEGER NOT NULL,
 cast_id TEXT NOT NULL,
 cast_position INTEGER NOT NULL CHECK(cast_position>=0),
 sales INTEGER NOT NULL,
 amount INTEGER NOT NULL,
 points_units INTEGER NOT NULL,
 PRIMARY KEY(store_id,business_date,ordinal,cast_id),
 FOREIGN KEY(store_id,business_date,ordinal) REFERENCES np_open_archive_tickets(store_id,business_date,ordinal) ON DELETE CASCADE
);
-- Independently indexed occupying visits and table assignments. Large receipt
-- details remain canonical in the V11 normalized visit/line/tender relations.
CREATE TABLE IF NOT EXISTS np_live_visit_scope (
 store_id TEXT NOT NULL,
 ticket_id TEXT NOT NULL,
 native_bytes INTEGER NOT NULL CHECK(native_bytes>0),
 table_count INTEGER NOT NULL CHECK(table_count>0),
 total_yen INTEGER NOT NULL CHECK(total_yen>=0),
 remaining_yen INTEGER NOT NULL CHECK(remaining_yen>=0),
 resumed_at INTEGER,
 paused_at INTEGER,
 pause_source TEXT,
 discount_pending INTEGER NOT NULL CHECK(discount_pending IN (0,1)),
 sales INTEGER NOT NULL CHECK(sales>=0),
 guests INTEGER NOT NULL CHECK(guests>=0),
 tickets INTEGER NOT NULL CHECK(tickets IN (0,1)),
 receivable_sales INTEGER NOT NULL CHECK(receivable_sales>=0),
 deposits_applied INTEGER NOT NULL CHECK(deposits_applied>=0),
 cash_tender INTEGER NOT NULL CHECK(cash_tender>=0),
 card_tender INTEGER NOT NULL CHECK(card_tender>=0),
 qr_tender INTEGER NOT NULL CHECK(qr_tender>=0),
 cash_deposit INTEGER NOT NULL CHECK(cash_deposit>=0),
 card_deposit INTEGER NOT NULL CHECK(card_deposit>=0),
 qr_deposit INTEGER NOT NULL CHECK(qr_deposit>=0),
 PRIMARY KEY(store_id,ticket_id),
 FOREIGN KEY(store_id,ticket_id) REFERENCES np_live_visits(store_id,ticket_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_live_visit_active_tables (
 store_id TEXT NOT NULL,
 ticket_id TEXT NOT NULL,
 table_id TEXT NOT NULL CHECK(length(table_id) BETWEEN 1 AND 256),
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 PRIMARY KEY(store_id,table_id),
 UNIQUE(store_id,ticket_id,ordinal),
 FOREIGN KEY(store_id,ticket_id) REFERENCES np_live_visit_scope(store_id,ticket_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS np_live_visit_active_tables_ticket ON np_live_visit_active_tables(store_id,ticket_id,ordinal);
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
-- V19: preserve non-engine legacy line details independently of the receipt
-- workspace and the staged/closed business journals. Keys and full logical
-- size allow exact reconstruction without loading unrelated lines.
CREATE TABLE IF NOT EXISTS np_open_archive_line_extensions (
 store_id TEXT NOT NULL,business_date TEXT NOT NULL,record_ordinal INTEGER NOT NULL,line_ordinal INTEGER NOT NULL,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),full_bytes INTEGER NOT NULL CHECK(full_bytes>0 AND full_bytes<=160000),
 node_count INTEGER NOT NULL CHECK(node_count>0 AND node_count<=12000),
 PRIMARY KEY(store_id,business_date,record_ordinal,line_ordinal),
 FOREIGN KEY(store_id,business_date,record_ordinal,line_ordinal) REFERENCES np_open_archive_lines(store_id,business_date,record_ordinal,ordinal) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_open_archive_line_extension_nodes (
 store_id TEXT NOT NULL,business_date TEXT NOT NULL,record_ordinal INTEGER NOT NULL,line_ordinal INTEGER NOT NULL,node_id INTEGER NOT NULL CHECK(node_id>=0),
 parent_id INTEGER CHECK(parent_id IS NULL OR (parent_id>=0 AND parent_id<node_id)),field_name TEXT,
 node_kind TEXT NOT NULL CHECK(node_kind IN('null','object','array','string','number','boolean')),value_text TEXT,
 PRIMARY KEY(store_id,business_date,record_ordinal,line_ordinal,node_id),
 FOREIGN KEY(store_id,business_date,record_ordinal,line_ordinal) REFERENCES np_open_archive_line_extensions(store_id,business_date,record_ordinal,line_ordinal) ON DELETE CASCADE,
 CHECK(node_kind IN('null','object','array') AND value_text IS NULL OR node_kind NOT IN('null','object','array') AND value_text IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS np_closed_ledger_line_extensions (
 store_id TEXT NOT NULL,business_date TEXT NOT NULL,record_ordinal INTEGER NOT NULL,line_ordinal INTEGER NOT NULL,
 key_order TEXT NOT NULL CHECK(json_valid(key_order)),full_bytes INTEGER NOT NULL CHECK(full_bytes>0 AND full_bytes<=160000),
 node_count INTEGER NOT NULL CHECK(node_count>0 AND node_count<=12000),
 PRIMARY KEY(store_id,business_date,record_ordinal,line_ordinal),
 FOREIGN KEY(store_id,business_date,record_ordinal,line_ordinal) REFERENCES np_closed_ledger_lines(store_id,business_date,record_ordinal,ordinal) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS np_closed_ledger_line_extension_nodes (
 store_id TEXT NOT NULL,business_date TEXT NOT NULL,record_ordinal INTEGER NOT NULL,line_ordinal INTEGER NOT NULL,node_id INTEGER NOT NULL CHECK(node_id>=0),
 parent_id INTEGER CHECK(parent_id IS NULL OR (parent_id>=0 AND parent_id<node_id)),field_name TEXT,
 node_kind TEXT NOT NULL CHECK(node_kind IN('null','object','array','string','number','boolean')),value_text TEXT,
 PRIMARY KEY(store_id,business_date,record_ordinal,line_ordinal,node_id),
 FOREIGN KEY(store_id,business_date,record_ordinal,line_ordinal) REFERENCES np_closed_ledger_line_extensions(store_id,business_date,record_ordinal,line_ordinal) ON DELETE CASCADE,
 CHECK(node_kind IN('null','object','array') AND value_text IS NULL OR node_kind NOT IN('null','object','array') AND value_text IS NOT NULL)
);
-- Reservation/waiting history is a separate typed ledger; table assignments
-- are independent ordered relationships, not embedded JSON arrays.
CREATE TABLE IF NOT EXISTS np_floor_booking_records (
 store_id TEXT NOT NULL,booking_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),business_date TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN('reservation','walkIn')),status TEXT NOT NULL CHECK(status IN('reserved','waiting','seated','cancelled','noShow','left')),
 alias TEXT NOT NULL,guests INTEGER NOT NULL CHECK(guests BETWEEN 1 AND 100),visit_type TEXT NOT NULL,note TEXT NOT NULL,
 created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,start_at INTEGER,end_at INTEGER,arrived_at INTEGER,seated_at INTEGER,
 ticket_id TEXT,ticket_number INTEGER,closed_at INTEGER,closed_reason TEXT,key_order TEXT NOT NULL CHECK(json_valid(key_order)),
 logical_bytes INTEGER NOT NULL CHECK(logical_bytes>0 AND logical_bytes<=160000),table_count INTEGER NOT NULL CHECK(table_count>=0),
 PRIMARY KEY(store_id,booking_id),UNIQUE(store_id,ordinal),FOREIGN KEY(store_id) REFERENCES np_stores(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS np_floor_booking_active ON np_floor_booking_records(store_id,status,ordinal);
CREATE INDEX IF NOT EXISTS np_floor_booking_date ON np_floor_booking_records(store_id,business_date,ordinal DESC);
CREATE TABLE IF NOT EXISTS np_floor_booking_tables (
 store_id TEXT NOT NULL,booking_id TEXT NOT NULL,list_kind TEXT NOT NULL CHECK(list_kind IN('tableIds','seatedTableIds')),
 ordinal INTEGER NOT NULL CHECK(ordinal>=0),table_id TEXT NOT NULL,
 PRIMARY KEY(store_id,booking_id,list_kind,ordinal),UNIQUE(store_id,booking_id,list_kind,table_id),
 FOREIGN KEY(store_id,booking_id) REFERENCES np_floor_booking_records(store_id,booking_id) ON DELETE CASCADE
);
