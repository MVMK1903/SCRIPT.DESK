'use strict';
// Server-only candidate. Caller must authenticate the actor and validate access
// in the same transaction as the encrypted project revision write.
const crypto = require('node:crypto');
const {isDeepStrictEqual: equal} = require('node:util');
const {TOOLS, projectView, modes} = require('./shared-view.cjs');
const id = x => typeof x === 'string' && /^[\w-]{1,128}$/.test(x) && !['__proto__','constructor','prototype'].includes(x);
const hash = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const permissions = Object.fromEntries(TOOLS.map(t => [t, t === 'write' ? 'none' : 'view']));
const omit = (o, keys) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !keys.includes(k)));
function projection(p, tool) {
  const v = projectView(p, tool, {...permissions, [tool]:'view'});
  if (v.draft) v.draft = {...omit(v.draft,['at','syncedAt']), els:(v.draft.els||[]).map(e=>omit(e,['id']))};
  return v;
}
function rowsById(rows) {
  const m = new Map();
  for (const r of rows || []) {
    if (!id(r.id) || m.has(r.id)) throw Error('Invalid scene identifier');
    m.set(r.id,r);
  }
  return m;
}
function createActivity({before, after, owner, actorUid, previousRevision, revision, at}) {
  if (!id(owner)||!id(actorUid)||!id(after?.id)||before?.id!==after.id||before.space!=='o'||after.space!=='o'||!hash(previousRevision)||!hash(revision)||previousRevision===revision||!Number.isSafeInteger(at)||at<0) throw Error('Invalid activity scope');
  const changes=[];
  for (const tool of TOOLS) {
    const a=projection(before,tool), b=projection(after,tool);
    const aa=rowsById(a.scenes),bb=rowsById(b.scenes);
    const scenes=[];
    for(const sid of new Set([...aa.keys(),...bb.keys()])) {
      const x=aa.get(sid), y=bb.get(sid);
      if(equal(x,y))continue;
      // No text, field values, scene headings or location names in the history.
      scenes.push({id:sid,number:String((y||x).no||'').slice(0,32),kind:!x?'added':!y?'removed':'updated',fields:!x||!y?[]:[...new Set([...Object.keys(x),...Object.keys(y)])].filter(k=>!equal(x[k],y[k])).sort()});
    }
    const fields=[...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>k!=='scenes'&&!equal(a[k],b[k])).sort();
    const reordered=!equal([...aa.keys()],[...bb.keys()]);
    if(scenes.length||fields.length||reordered) changes.push({tool,scenes:scenes.slice(0,100),sceneCount:scenes.length,fields,reordered});
  }
  if(!changes.length)return null;
  return {version:1,owner,projectId:after.id,actorUid,previousRevision,revision,at,changes};
}
function scopeAad(scope) {
  if (!id(scope.owner)||!id(scope.projectId)||!hash(scope.revision))throw Error('Invalid activity scope');
  return Buffer.from(JSON.stringify(['sd-team-activity-v1',scope.owner,scope.projectId,scope.revision]));
}
function activityKey(key) {
  if(!Buffer.isBuffer(key)||key.length!==32)throw Error('Invalid activity key');
  return Buffer.from(crypto.hkdfSync('sha256',key,Buffer.alloc(0),Buffer.from('ScriptDesk/team-activity/v1'),32));
}
function encryptActivity(event,key) {
  const aad=scopeAad(event),iv=crypto.randomBytes(12);
  const plain=Buffer.from(JSON.stringify(event));
  if(plain.length>500000)throw Error('Activity too large');
  const c=crypto.createCipheriv('aes-256-gcm',activityKey(key),iv);c.setAAD(aad);
  return {version:1,iv:iv.toString('base64'),ct:Buffer.concat([c.update(plain),c.final(),c.getAuthTag()]).toString('base64')};
}
function decryptActivity(record,scope,key) {
  if(record?.version!==1||typeof record.ct!=='string'||record.ct.length>700000)throw Error('Invalid activity record');
  const iv=Buffer.from(record.iv,'base64'),ct=Buffer.from(record.ct,'base64');
  if(iv.length!==12||ct.length<16)throw Error('Invalid activity record');
  const d=crypto.createDecipheriv('aes-256-gcm',activityKey(key),iv);d.setAAD(scopeAad(scope));d.setAuthTag(ct.subarray(-16));
  const event=JSON.parse(Buffer.concat([d.update(ct.subarray(0,-16)),d.final()]).toString());
  if(event.owner!==scope.owner||event.projectId!==scope.projectId||event.revision!==scope.revision)throw Error('Invalid activity scope');
  return event;
}
// Access object must come from server-side authorization (never request JSON).
// Caller must validate active membership, epoch, project approval and OTP first.
function visibleActivity(event, access) {
  if(!event||access?.authorized!==true||access.owner!==event.owner||access.projectId!==event.projectId||!id(access.uid))return null;
  const p=access.uid===event.owner?Object.fromEntries(TOOLS.map(t=>[t,'edit'])):modes(access.grant);
  if(access.uid!==event.owner&&access.grant?.approvedSpace!=='o')return null;
  const changes=event.changes.filter(c=>['view','edit'].includes(p[c.tool]));
  if(!changes.length)return null;
  // Avoid disclosing global revision sequence or inaccessible tool counts.
  return structuredClone({actorUid:event.actorUid,actorName:event.actorName|| (event.actorUid===event.owner?'Director':'Team member'),role:event.actorUid===event.owner?'Director':'Team member',at:event.at,changes});
}
// Same Firestore transaction as the project save, server-only collection.
function stageActivity({tx, db, key, actorName, heads, ...args}) {
  const event=createActivity(args);if(!event)return false;
  const ref=db.doc(`sdTeamActivity/${event.owner}/projects/${event.projectId}/events/${event.revision}`);
  // Store a trusted account display label, never caller-provided edit metadata.
  event.actorName=String(actorName||'').trim().slice(0,100)|| (event.actorUid===event.owner?'Director':'Team member');
  const record=encryptActivity(event,key);
  tx.set(ref,record);
  // Pointers hold no screenplay content. All writes share the project transaction.
  for(const c of event.changes){
    const prior=heads?.[c.tool]||[];
    tx.set(db.doc(`sdTeamActivity/${event.owner}/projects/${event.projectId}/latest/${c.tool}`),{revision:event.revision,revisions:[...new Set([event.revision,...prior.filter(hash)])].slice(0,12)});
  }
  return true;
}
async function latestActivity({tx,db,key,owner,projectId,uid,grant,tool}){
  if(!TOOLS.includes(tool)||!id(owner)||!id(projectId)||!id(uid))return null;
  if(uid!==owner&&(!['view','edit'].includes(modes(grant)[tool])||grant.approvedSpace!=='o'))return null;
  const path=`sdTeamActivity/${owner}/projects/${projectId}`;
  const pointer=await tx.get(db.doc(`${path}/latest/${tool}`));
  if(!pointer.exists||!hash(pointer.data().revision))return null;
  const revision=pointer.data().revision;
  const snapshot=await tx.get(db.doc(`${path}/events/${revision}`));
  if(!snapshot.exists)return null;
  const event=decryptActivity(snapshot.data(),{owner,projectId,revision},key);
  // Do not reveal activity before this grant was issued or renewed.
  if(uid!==owner&&(!Number.isSafeInteger(grant.updatedAt)||event.at<grant.updatedAt))return null;
  const visible=visibleActivity(event,{authorized:true,owner,projectId,uid,grant});
  if(!visible)return null;
  visible.changes=visible.changes.filter(c=>c.tool===tool);
  return visible.changes.length?visible:null;
}
// Read before any Firestore transaction writes. Old single-pointer records migrate
// naturally at the next save; no existing events or project records are deleted.
function pointerRevisions(snapshot){if(!snapshot.exists)return [];const d=snapshot.data();return [...new Set([d.revision,...(Array.isArray(d.revisions)?d.revisions:[])].filter(hash))].slice(0,12);}
async function readActivityHeads({tx,db,owner,projectId}){
 if(!id(owner)||!id(projectId))throw Error('Invalid activity scope');
 const path=`sdTeamActivity/${owner}/projects/${projectId}/latest`;
 const snapshots=await Promise.all(TOOLS.map(t=>tx.get(db.doc(`${path}/${t}`))));
 return Object.fromEntries(TOOLS.map((t,i)=>[t,pointerRevisions(snapshots[i])]));
}
async function recentActivity({tx,db,key,owner,projectId,uid,grant,tool}){
 if(!TOOLS.includes(tool)||!id(owner)||!id(projectId)||!id(uid))return [];
 if(uid!==owner&&(!['view','edit'].includes(modes(grant)[tool])||grant?.approvedSpace!=='o'||!Number.isSafeInteger(grant.updatedAt)))return [];
 const path=`sdTeamActivity/${owner}/projects/${projectId}`;
 const pointer=await tx.get(db.doc(`${path}/latest/${tool}`));
 const revisions=pointerRevisions(pointer);
 const snapshots=await Promise.all(revisions.map(revision=>tx.get(db.doc(`${path}/events/${revision}`))));
 const out=[];
 for(let i=0;i<snapshots.length;i++){
   if(!snapshots[i].exists)continue;
   const e=decryptActivity(snapshots[i].data(),{owner,projectId,revision:revisions[i]},key);
   if(uid!==owner&&e.at<grant.updatedAt)continue;
   const visible=visibleActivity(e,{authorized:true,owner,projectId,uid,grant});
   if(!visible)continue;
   visible.changes=visible.changes.filter(c=>c.tool===tool);
   if(visible.changes.length)out.push(visible);
 }
 return out;
}
module.exports={latestActivity,recentActivity,readActivityHeads,createActivity,encryptActivity,decryptActivity,visibleActivity,stageActivity};
