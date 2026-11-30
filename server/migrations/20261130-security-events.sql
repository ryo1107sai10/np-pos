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
