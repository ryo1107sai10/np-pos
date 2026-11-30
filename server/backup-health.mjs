import { backupPrefix, decryptBackupPart, importBackupKey } from './backup-format.mjs';
import { openBackupVault } from './backup-vault.mjs';
import { resultRow } from './db-queries.mjs';
import { requireCondition } from './policy.mjs';
const dayMs=86_400_000;
const hex=/^[0-9a-f]{64}$/i;

export async function requireBackupMonitor(request,env) {
  const token=env.NP_POS_BACKUP_HEALTH_TOKEN;
  requireCondition(hex.test(token??''),503,'backup-monitor-unconfigured','バックアップ監視が未設定です。');
  const supplied=/^Bearer ([0-9a-f]{64})$/i.exec(request.headers.get('Authorization')??'')?.[1];
  // Compare fixed-length digests, so comparison time cannot reveal the token itself.
  const digest=async value=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
  const [expected,actual]=await Promise.all([digest(token),digest(supplied??'')]);
  let difference=0;for(let i=0;i<expected.length;i++)difference|=expected[i]^actual[i];
  requireCondition(supplied&&difference===0,401,'backup-monitor-forbidden','バックアップ監視の認証が必要です。');
}

export async function readBackupHealth(env,{now=Date.now()}={}) {
  const local=new Date(now+9*3600_000);
  const today=local.toISOString().slice(0,10);
  const yesterday=new Date(local.getTime()-dayMs).toISOString().slice(0,10);
  const afterDeadline=local.getUTCHours()*60+local.getUTCMinutes()>=8*60+15;
  const expectedDay=afterDeadline?today:yesterday;
  const bucket=env.NP_POS_BACKUPS??(env.NP_POS_BACKUP_VAULT?openBackupVault(env.NP_POS_BACKUP_VAULT):null);
  if(env.NP_POS_BACKUP_RUN!=='1'||!bucket||!env.NP_POS_BACKUP_KEY)return {ok:false,status:'unconfigured',expectedDay};
  try {
    const key=await importBackupKey(env.NP_POS_BACKUP_KEY);
    const db=env.DB.withSession?.('first-primary')??env.DB;
    let completedDay=null,marker=null;
    for(const day of [today,yesterday]) {
      const path=`${backupPrefix}/${day}/complete.npb`;
      const object=await bucket.get(path);
      if(!object)continue;
      marker=await decryptBackupPart(key,path,new Uint8Array(await object.arrayBuffer()));
      if(marker.day!==day||!Number.isSafeInteger(marker.storeCount)||marker.storeCount<0)throw new Error('Invalid completion marker');
      completedDay=day;break;
    }
    if(!completedDay||completedDay<expectedDay)return {ok:false,status:'missing-completion',expectedDay,completedDay};
    const results=await resultRow(db,`SELECT COUNT(*) AS total,SUM(CASE WHEN phase='complete' THEN 1 ELSE 0 END) AS complete,
      COUNT(captured_at) AS captured,MIN(captured_at) AS oldest,MAX(captured_at) AS newest FROM np_backup_jobs WHERE backup_day=?`,completedDay);
    const pending=await resultRow(db,`SELECT COUNT(*) AS total FROM np_backup_jobs WHERE phase<>'complete' AND (last_error IS NOT NULL OR backup_day<=?)`,expectedDay);
    const countMatches=results.total===marker.storeCount && (results.complete??0)===marker.storeCount && results.captured===marker.storeCount;
    const timesValid=marker.storeCount===0 || Number.isSafeInteger(results.oldest)&&results.oldest>0&&Number.isSafeInteger(results.newest)&&results.newest<=now;
    const ageMs=results.oldest==null?null:Math.max(0,now-results.oldest);
    const status=!countMatches?'inconsistent-job-count':!timesValid?'invalid-capture-time':pending.total?'failed-jobs':ageMs!==null&&ageMs>dayMs?'snapshot-stale':'healthy';
    return {ok:status==='healthy',status,expectedDay,completedDay,snapshotAgeSeconds:ageMs===null?null:Math.floor(ageMs/1000),failedJobs:pending.total};
  }catch{return {ok:false,status:'vault-or-database-unavailable',expectedDay};}
}
