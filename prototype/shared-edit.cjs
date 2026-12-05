'use strict';
// Offline development contract. Do not mount as a callable until owner writes
// and recipient UI are revision-safe. A grant must come from a trusted transaction.
const crypto=require('node:crypto');
const zlib=require('node:zlib');
const {TOOLS,modes}=require('./shared-view.cjs');
const CHUNK=700000, MAX_CHUNKS=24, MAX_PLAIN=16000000;
class EditError extends Error {constructor(code,message){super(message);this.code=code;}}
const fail=(code,message)=>{throw new EditError(code,message)};
const own=(o,k)=>o&&Object.prototype.hasOwnProperty.call(o,k);
const isObject=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const cleanId=x=>typeof x==='string'&&/^[\w-]{1,128}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const record=(a,id)=>{if(!cleanId(id)||!Array.isArray(a))fail('invalid-argument','Invalid record.');const matches=a.filter(x=>isObject(x)&&x.id===id);if(matches.length!==1)fail('failed-precondition','Record unavailable.');return matches[0]};
const idx=(a,i)=>{if(!Array.isArray(a)||!Number.isSafeInteger(i)||i<0||i>=a.length)fail('invalid-argument','Invalid item index.');return a[i]};
const obj=x=>{if(!isObject(x))fail('failed-precondition','Record unavailable.');return x};
const str=(x,max=20000)=>{if(typeof x!=='string'||x.length>max||x.includes('\0'))fail('invalid-argument','Invalid text.');return x};
const short=x=>str(x,500).trim();
const numberText=x=>{x=short(x);if(x!==''&&(!/^-?\d+(?:\.\d+)?$/.test(x)||!Number.isFinite(Number(x))||Math.abs(Number(x))>1e12))fail('invalid-argument','Invalid number.');return x};
const field=(o,k,keys)=>{if(typeof k!=='string'||!keys.includes(k))fail('permission-denied','Field is not editable through this tool.');return obj(o)};
const list=x=>{if(!Array.isArray(x)||x.length>500)fail('invalid-argument','Invalid list.');return x.map(v=>str(v,500).trim()).filter(Boolean)};
const listFields=['juniors','extras','props','art','makeup','vehicles','animals','vfx','sfx','spl_sets','spl_props','equipment','technicians','story'];
const lock=(s,k)=>{if(!isObject(s.locked))s.locked={};s.locked[k]=1};
const textHash=s=>{s=String(s||'');let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return (h>>>0).toString(36)+'.'+s.length};
// Revision is a hash of the exact stored encrypted envelope, not plaintext or timestamps.
function revisionOf(chunks){if(!Array.isArray(chunks)||!chunks.length||chunks.length>MAX_CHUNKS||chunks.some(v=>typeof v!=='string'||v.length>CHUNK))fail('failed-precondition','Invalid encrypted snapshot.');return crypto.createHash('sha256').update(chunks.join(''),'utf8').digest('hex');}
function validateRevision(expected,actual){if(typeof expected!=='string'||!/^[a-f0-9]{64}$/.test(expected)||typeof actual!=='string'||!/^[a-f0-9]{64}$/.test(actual)||expected!==actual)fail('aborted','Project changed. Reload before editing.');}
function applyOne(p,tool,op,now){
 obj(op);if(Object.keys(op).some(k=>!['target','id','parent','index','field','value'].includes(k)))fail('invalid-argument','Unknown edit property.');
 const {target,id,parent,index,field:k,value:v}=op;
 const scene=()=>record(p.scenes,id);
 switch(tool){
 case 'write': {
   if(target!=='draftLine'||k!=='x'||id!==undefined||parent!==undefined)break;
   require('./writer-mirror.cjs').applyWriterText(p,index,str(v),now,fail);return;
 }
 case 'story': {
   if(target==='beat'){field(record(p.beats?.cards,id),k,['title','body'])[k]=str(v);return;}
   if(target==='structure'){field(p.structure,k,['main','also','why','ttype','tnotes'])[k]=str(v);return;}
   if(target==='structurePart'){field(idx(p.structure?.parts,index),k,['name','summary','scenes'])[k]=str(v);return;}
   break;
 }
 case 'characters': {
   if(target==='artist'){const a=field(record(p.artists,id),k,['designation','actor','tier']);let val=short(v);if(k==='tier'&&!['Primary','Secondary'].includes(val))fail('invalid-argument','Invalid character tier.');a[k]=k==='designation'?val.toUpperCase():val;a.locked=1;return;}
   if(target==='profile'&&cleanId(id)&&own(p.profiles,id)){field(p.profiles[id],k,['description','start','turns','end','relationships','key'])[k]=str(v);return;}
   break;
 }
 case 'breakdown': {
   if(target==='scene'){const s=scene();field(s,k,['title','desc','setup','notes','timeline',...listFields]);s[k]=listFields.includes(k)?list(v):k==='title'?short(v).toUpperCase():str(v).trim();lock(s,k);return;}
   break;
 }
 case 'locations': {
   if(target==='scene'&&k==='loc'){const s=scene();s.loc=short(v).toUpperCase();lock(s,'loc');return;}
   break;
 }
 case 'singleLine': {
   if(target==='scene'){const s=scene();field(s,k,['desc','setup','loc','scenic']);s[k]=k==='loc'?short(v).toUpperCase():str(v).trim();lock(s,k);return;}
   break;
 }
 case 'plan': {
   if(target==='shot'){const s=record(p.scenes,parent);field(record(s.shots,id),k,['size','angle','move','lens','desc','cast','notes'])[k]=str(v);return;}
   if(target==='scheduleDay'&&k==='note'){record(p.sched?.days,id).note=str(v);return;}
   break;
 }
 case 'shootDay': {
   if(target==='callSheet'){const d=record(p.sched?.days,id);if(d.type!=='shoot')fail('failed-precondition','Not a shoot day.');if(!['shift','crewCall','breakfast','lunchT','location','address','map','hospital','hospAddr','police','weather','instr','crowdNote','req'].includes(k))break;if(!isObject(d.cs))d.cs={};d.cs[k]=str(v);return;}
   break;
 }
 case 'budget': {
   if(target==='budgetItem'){const h=record(p.budget?.heads,parent),i=field(record(h.items,id),k,['n','u','d','q','r','a','t']);i[k]=['d','q','r','a'].includes(k)?numberText(v):str(v);return;}
   if(target==='budgetHead'&&k==='n'){const h=record(p.budget?.heads,id);const n=short(v);if(!n)fail('invalid-argument','Category name required.');h.n=n;return;}
   break;
 }
 case 'translation': {
   if(target==='translationLine'&&k==='t'){
     const s=scene(),r=obj(s.tr);if(r.h!==textHash(s.text))fail('aborted','Translation is stale.');const lines=String(s.text||'').split('\n');if(typeof idx(lines,index)!=='string'||!lines[index].trim()||typeof idx(r.t,index)!=='string')fail('invalid-argument','Translation line unavailable.');r.t[index]=str(v).replace(/\s*\n\s*/g,' ').trim();if(!isObject(r.ed))r.ed={};r.ed[index]=1;for(const name of ['u','sg','fx','fw'])if(isObject(r[name]))delete r[name][index];r.ck=false;return;
   }break;
 }
 }
 fail('permission-denied','Operation is not editable through this tool.');
}
function prepareEdit({project,tool,grant,expectedRevision,actualRevision,operations,now=Date.now()}){
 if(!TOOLS.includes(tool)||modes(grant)[tool]!=='edit'||grant?.approvedSpace!=='o')fail('permission-denied','Edit permission required.');
 validateRevision(expectedRevision,actualRevision);
 if(!isObject(project)||project.space!=='o'||!cleanId(project.id)||!Array.isArray(project.scenes)||project.scenes.length>3000)fail('failed-precondition','Invalid project.');
 if(!Array.isArray(operations)||!operations.length||operations.length>30||Buffer.byteLength(JSON.stringify(operations),'utf8')>30000)fail('invalid-argument','Invalid edit batch.');
 if(!Number.isSafeInteger(now)||now<0||now>=Number.MAX_SAFE_INTEGER||!Number.isSafeInteger(project.updated)||project.updated<0||project.updated>=Number.MAX_SAFE_INTEGER)fail('failed-precondition','Invalid timestamp.');
 const next=structuredClone(project);const stamp=Math.max(now,project.updated+1);
 for(const op of operations)applyOne(next,tool,op,stamp);
 next.updated=stamp;
 if(Buffer.byteLength(JSON.stringify(next),'utf8')>MAX_PLAIN)fail('resource-exhausted','Project too large.');
 return next;
}
function sealProject(project,key){if(!Buffer.isBuffer(key)||key.length!==32)fail('failed-precondition','Encryption unavailable.');const plain=Buffer.from(JSON.stringify(project),'utf8');if(plain.length>MAX_PLAIN)fail('resource-exhausted','Project too large.');const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);const ct=Buffer.concat([cipher.update(zlib.gzipSync(plain)),cipher.final(),cipher.getAuthTag()]);const sealed=JSON.stringify({z:1,iv:iv.toString('base64'),ct:ct.toString('base64')});const chunks=[];for(let i=0;i<sealed.length;i+=CHUNK)chunks.push(sealed.slice(i,i+CHUNK));if(chunks.length>MAX_CHUNKS)fail('resource-exhausted','Project too large.');return {chunks,revision:revisionOf(chunks)};}
function openProject(chunks,key){revisionOf(chunks);if(!Buffer.isBuffer(key)||key.length!==32)fail('failed-precondition','Encryption unavailable.');try{const s=JSON.parse(chunks.join(''));if(![0,1].includes(s.z))throw Error();const iv=Buffer.from(s.iv,'base64'),ct=Buffer.from(s.ct,'base64');if(iv.length!==12||ct.length<16)throw Error();const decipher=crypto.createDecipheriv('aes-256-gcm',key,iv);decipher.setAuthTag(ct.subarray(-16));const raw=Buffer.concat([decipher.update(ct.subarray(0,-16)),decipher.final()]);return JSON.parse((s.z?zlib.gunzipSync(raw,{maxOutputLength:MAX_PLAIN}):raw).toString('utf8'));}catch(e){fail('failed-precondition','Encrypted project unavailable.');}}
// Only usable after all owner writers adopt a transaction and a revision guard.
// Caller must load authorization, metadata, key and chunks in the SAME transaction.
function stageEdit({tx,projectRef,meta,key,chunks,grant,tool,expectedRevision,operations,now}){
 if(!tx||!projectRef||!isObject(meta)||meta.sp!=='o'||meta.n!==chunks?.length||!cleanId(meta.by))fail('failed-precondition','Invalid project metadata.');
 const actualRevision=revisionOf(chunks);const project=openProject(chunks,key);
 if(!isObject(project)||project.id!==projectRef.id||project.updated!==meta.u)fail('failed-precondition','Project snapshot mismatch.');
 const next=prepareEdit({project,tool,grant,expectedRevision,actualRevision,operations,now});const sealed=sealProject(next,key);
 if(chunks.join('').length+sealed.chunks.join('').length>8000000)fail('resource-exhausted','Snapshot exceeds atomic sync limit.');
 const ref=i=>projectRef.collection('c').doc(String(i));
 sealed.chunks.forEach((d,i)=>tx.set(ref(i),{d}));for(let i=sealed.chunks.length;i<meta.n;i++)tx.delete(ref(i));
 tx.set(projectRef,{...meta,n:sealed.chunks.length,u:next.updated,z:1,rev:sealed.revision});
 return {project:next,revision:sealed.revision,updated:next.updated};
}
module.exports={EditError,revisionOf,validateRevision,prepareEdit,sealProject,openProject,stageEdit};
