// Can be run by an independent monitor without access to store data or backup keys.
const token=process.env.NP_POS_BACKUP_HEALTH_TOKEN;
const address=process.env.NP_POS_BACKUP_HEALTH_URL;
if(!/^[0-9a-f]{64}$/i.test(token??'')||!address)throw new Error('Configure the backup monitoring URL and dedicated credential.');
const url=new URL(address);
if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/api/operations/backup-health')throw new Error('Invalid monitoring URL.');
const response=await fetch(url,{headers:{Authorization:`Bearer ${token}`},redirect:'error',signal:AbortSignal.timeout(15000)});
if(!response.ok)throw new Error(`Backup monitor failed (HTTP ${response.status}). Review operations logs.`);
const result=await response.json();
if(result.ok!==true||result.status!=='healthy')throw new Error('Backup freshness could not be verified.');
console.log(`Backup verified: ${result.completedDay}; snapshot age ${result.snapshotAgeSeconds??'n/a'}s.`);

const securityUrl=new URL('/api/operations/security-audit-health',url);
const securityResponse=await fetch(securityUrl,{headers:{Authorization:`Bearer ${token}`},redirect:'error',signal:AbortSignal.timeout(15000)});
if(!securityResponse.ok)throw new Error(`Security audit monitoring failed (HTTP ${securityResponse.status}). Review audit queues.`);
const audit=await securityResponse.json();
if(audit.ok!==true||!['healthy','pending'].includes(audit.status))throw new Error('Security audit seal freshness could not be verified.');
console.log(`Security audit: ${audit.status}; pending ${audit.pending}.`);
