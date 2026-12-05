'use strict';
const crypto=require('node:crypto').webcrypto;
// SD_OWNER_REVISION_SYNC_V1 — local prototype only.
const SD_OWNER_CHUNK=700000,SD_OWNER_LIMIT=8000000;
const sdOwnerConflict=()=>Object.assign(Error('Project revision changed; encrypted local copy retained.'),{code:'sd/revision-conflict'});
const sdOwnerId=x=>typeof x==='string'&&/^[\w-]{1,128}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const sdOwnerValidHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
async function sdOwnerHash(s){const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(raw),b=>b.toString(16).padStart(2,'0')).join('');}
function sdOwnerEnvelope(x){if(!x||![0,1].includes(x.z)||typeof x.iv!=='string'||!/^[A-Za-z0-9+/]{16}$/.test(x.iv)||typeof x.ct!=='string'||x.ct.length<24||x.ct.length>SD_OWNER_LIMIT||!/^[A-Za-z0-9+/]+={0,2}$/.test(x.ct)||x.ct.length%4!==0)throw Error('Invalid encrypted snapshot');return JSON.stringify({iv:x.iv,ct:x.ct,z:x.z});}
async function sdOwnerSnapshot(tx,ref,owner){
 const snap=await tx.get(ref);if(!snap.exists())return null;
 const meta=snap.data();if(meta.sp!=='o'||meta.by!==owner||!Number.isSafeInteger(meta.u)||meta.u<0||!Number.isInteger(meta.n)||meta.n<1||meta.n>24)throw sdOwnerConflict();
 const docs=await Promise.all(Array.from({length:meta.n},(_,i)=>tx.get(ref+'/c/'+i)));
 const parts=docs.map(d=>{if(!d.exists()||typeof d.data().d!=='string'||d.data().d.length>SD_OWNER_CHUNK)throw Error('Missing encrypted chunk');return d.data().d;});
 const raw=parts.join('');if(raw.length>SD_OWNER_LIMIT)throw Error('Snapshot exceeds atomic sync limit');
 const envelope=sdOwnerEnvelope(JSON.parse(raw));const revision=await sdOwnerHash(raw);const localHash=await sdOwnerHash(envelope);
 // The actual ciphertext determines the revision; do not trust metadata alone.
 return {meta,revision,localHash,envelope};
}
async function sdOwnerTransaction(tx,ref,owner,request,guard=()=>{}){
 guard();const remote=await sdOwnerSnapshot(tx,ref,owner);guard();
 if(request.action==='read')return remote;
 if(!['write','delete'].includes(request.action))throw Error('Invalid sync action');
 if(request.expected!==null&&!sdOwnerValidHash(request.expected))throw sdOwnerConflict();
 if((remote?.revision||null)!==request.expected)throw sdOwnerConflict();
 if(request.action==='delete'){
   if(remote){for(let i=0;i<remote.meta.n;i++)tx.delete(ref+'/c/'+i);tx.delete(ref);}
   return null;
 }
 const envelope=sdOwnerEnvelope(JSON.parse(request.envelope));
 if(!Number.isSafeInteger(request.updated)||request.updated<0)throw Error('Invalid update time');
 if(remote&&request.updated<remote.meta.u)throw sdOwnerConflict();
 // Bound transaction size conservatively; fail without a partial upload.
 if(envelope.length+(remote?.envelope.length||0)>SD_OWNER_LIMIT)throw Error('Snapshot exceeds atomic sync limit');
 const revision=await sdOwnerHash(envelope);guard();
 const n=Math.ceil(envelope.length/SD_OWNER_CHUNK);
 for(let i=0;i<n;i++)tx.set(ref+'/c/'+i,{d:envelope.slice(i*SD_OWNER_CHUNK,(i+1)*SD_OWNER_CHUNK)});
 for(let i=n;i<(remote?.meta.n||0);i++)tx.delete(ref+'/c/'+i);
 const meta={u:request.updated,sp:'o',kv:0,by:owner,t:'',z:JSON.parse(envelope).z,n,rev:revision};
 tx.set(ref,meta);return {meta,revision,localHash:revision,envelope};
}
function sdOwnerDecision({local,remote,base,legacy}){
 // Match exact ciphertext, never infer a safe baseline solely from timestamps.
 if(local&&remote&&local.hash===remote.localHash)return local.updated===remote.meta.u?'adopt':'conflict';
 if(!local&&!remote)return 'none';
 if(!local)return base?'conflict':'pull';
 if(!remote)return base||legacy?'conflict':'create';
 if(!base||!sdOwnerValidHash(base.revision)||!sdOwnerValidHash(base.localHash))return 'conflict';
 const localChanged=local.hash!==base.localHash,remoteChanged=remote.revision!==base.revision;
 if(localChanged&&remoteChanged)return 'conflict';
 if(localChanged)return 'push';
 if(remoteChanged)return 'pull';
 return 'adopt';
}


module.exports={sdOwnerTransaction,sdOwnerEnvelope,sdOwnerSnapshot,sdOwnerHash,sdOwnerId,sdOwnerValidHash,sdOwnerConflict};
