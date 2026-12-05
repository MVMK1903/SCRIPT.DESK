'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const E=require('./shared-edit.cjs');
const app=fs.readFileSync(path.join(__dirname,'../src/app.html'),'utf8');
const core=app.slice(app.indexOf('// SD_OWNER_REVISION_SYNC_V1'),app.indexOf('const CS={busy:false'));
const O=new Function('crypto',core+'\nreturn {sdOwnerHash,sdOwnerEnvelope,sdOwnerDecision,sdOwnerId,sdOwnerConflict}')(crypto.webcrypto);
const key=crypto.randomBytes(32),account={sub:'owner'},pid='p1',col='users/owner/projects';
const project=(updated=1,text='Original')=>({id:pid,space:'o',title:'Dummy',updated,scenes:[{id:'s1',text}]});
const envelope=p=>JSON.parse(E.sealProject(p,key).chunks.join(''));
const stored=p=>({__sd:1,id:pid,space:'o',title:p.title,updated:p.updated,...envelope(p)});
const remote=async p=>{const e=O.sdOwnerEnvelope(envelope(p)),h=await O.sdOwnerHash(e);return {meta:{u:p.updated},protected:true,revision:h,localHash:h,envelope:e};};
function saveFixture(prior){
 const state={prior,account,seal:0,writes:0,onRead:null};
 const code=app.slice(app.indexOf('// SD_COLLAB_NOOP_SAVE_V1'),app.indexOf('async function secureLocalOpen('));
 const run=new Function('state','account','key','O','E','envelope',`
 const FB_LOCAL=true,GA={user:account},LSKEY='account',GA_NS='account',OTPK={p1:key};
 const pkMake=async()=>null,boxKey=async()=>key,csBox=async()=>{if(state.onRead)state.onRead(GA,OTPK);return state.prior;};
 const openJson=async(k,b)=>E.openProject([O.sdOwnerEnvelope(b)],k),sdOwnerEnvelope=O.sdOwnerEnvelope;
 const sealJson=async(k,o)=>{state.seal++;return envelope(o);};
 const lsSet=(k,v)=>{state.writes++;state.prior=v;return true;};
 const IDB={set:async()=>true};
 ${code}
 return secureLocalSaveNow;`)(state,account,key,O,E,envelope);
 return {state,run};
}
test('closing an unchanged encrypted project reuses exact ciphertext',async()=>{const p=project(),prior=stored(p),f=saveFixture(prior);assert(await f.run(p));assert.equal(f.state.seal,0);assert.equal(O.sdOwnerEnvelope(f.state.prior),O.sdOwnerEnvelope(prior));});
test('actual screenplay change gets fresh authenticated ciphertext even if timestamp matches',async()=>{const prior=stored(project()),f=saveFixture(prior),p=project(1,'edited');assert(await f.run(p));assert.equal(f.state.seal,1);assert.notEqual(f.state.prior.ct,prior.ct);assert.deepEqual(E.openProject([O.sdOwnerEnvelope(f.state.prior)],key),p);});
test('changed root timestamp or corrupt prior is not reused',async()=>{const prior=stored(project()),f=saveFixture(prior);assert(await f.run(project(2)));assert.equal(f.state.seal,1);const corrupt={...prior,ct:'A'.repeat(24)},g=saveFixture(corrupt);assert(await g.run(project()));assert.equal(g.state.seal,1);});
test('account switch or OTP key removal during prior read prevents storage',async()=>{for(const change of [(ga)=>{ga.user={sub:'other'}},(_ga,keys)=>{delete keys.p1}]){const f=saveFixture(stored(project()));f.state.onRead=change;assert.equal(await f.run(project()),false);assert.equal(f.state.writes,0);}});
function syncFixture(local,cloud,options={}){
 const state={local,cloud,options,account,compares:0,cloudWrites:0,localWrites:0};const st={m:{[col]:{[pid]:0}},rev:{[col]:{[pid]:{revision:'a'.repeat(64),localHash:'b'.repeat(64)}}}};
 const code=app.slice(app.indexOf('async function sdOwnerSyncOne('),app.indexOf('const csCol='));
 const run=new Function('state','st','O','account','pid','col',`
 const GA={user:account},LSKEY='account',otpLocalWrites=new Map(),sdOwnerPulls=new Map();
 let P=state.options.active?{id:pid}:null,otpOpening=false,otpClosing=false;
 const {sdOwnerHash,sdOwnerEnvelope,sdOwnerDecision,sdOwnerId,sdOwnerConflict}=O;
 const csBox=async()=>state.local,lsSet=(k,v)=>{state.localWrites++;if(k==='p.'+pid)state.local=v;return true},lsGet=k=>[];
 const IDB={get:async()=>state.options.savedBase||null,set:async(k,v)=>{if(k.startsWith('sd.owner.base.'))state.remembered=v;return true}},sdPublishOwnerTitle=()=>{};
 const fx={ownerRevisionSync:async(p,q)=>{
  if(q.action==='read')return state.cloud;
  if(q.action==='compare'){state.compares++;if(state.options.race)state.local=state.options.race;if(state.options.openDuringCompare)P={id:pid};if(state.options.switchAccount)GA.user={sub:'other'};return {equivalent:state.options.equivalent===true,revision:state.options.stale?'0'.repeat(64):state.cloud.revision};}
  state.cloudWrites++;if(q.action==='merge'&&state.options.merged){state.mergeRequest=q;if(state.options.raceDuringMerge)state.local=state.options.raceDuringMerge;return state.options.merged;}throw Error('Unexpected server mutation');
 }};
 ${code}
 return ()=>sdOwnerSyncOne(fx,col,pid,{id:pid,space:'o',title:'Dummy',updated:state.local.updated},null,st,account);`)(state,st,O,account,pid,col);
 return {state,st,run};
}
test('equivalent closed conflict adopts server encrypted copy without publishing local changes',async()=>{const l=stored(project(2)),r=await remote(project(3)),f=syncFixture(l,r,{equivalent:true});assert.equal(await f.run(),'pulled');assert.equal(f.state.compares,1);assert.equal(f.state.cloudWrites,0);assert.equal(O.sdOwnerEnvelope(f.state.local),r.envelope);assert.equal(f.st.rev[col][pid].revision,r.revision);});
test('genuine distinct conflict retains local and remote versions and baseline',async()=>{const l=stored(project(2,'local')),r=await remote(project(3,'cloud')),f=syncFixture(l,r);assert.equal(await f.run(),'conflict');assert.equal(f.state.local,l);assert.equal(f.state.localWrites,0);assert.equal(f.state.cloudWrites,0);assert.equal(f.st.rev[col][pid].revision,'a'.repeat(64));});
test('active editor or stale comparison does not reconcile',async()=>{const l=stored(project(2)),r=await remote(project(3));for(const options of [{equivalent:true,active:true},{equivalent:true,stale:true}]){const f=syncFixture(l,r,options);assert.equal(await f.run(),'conflict');assert.equal(f.state.localWrites,0);assert.equal(f.state.cloudWrites,0);}});
test('local edit or editor opening while comparison pending defers pull',async()=>{const l=stored(project(2)),r=await remote(project(3));for(const options of [{equivalent:true,race:stored(project(4,'new edit'))},{equivalent:true,openDuringCompare:true}]){const f=syncFixture(l,r,options);assert.equal(await f.run(),'defer');assert.equal(f.state.localWrites,0);assert.equal(f.state.cloudWrites,0);}});
test('account switch while comparing prevents mutation',async()=>{const l=stored(project(2)),r=await remote(project(3)),f=syncFixture(l,r,{equivalent:true,switchAccount:true});await assert.rejects(f.run(),/authorization changed/);assert.equal(f.state.localWrites,0);assert.equal(f.state.cloudWrites,0);});

test('owner accepted protected snapshot retains encrypted ancestor',async()=>{const l=stored(project(2)),r={meta:{u:2},protected:true,envelope:O.sdOwnerEnvelope(l),revision:await O.sdOwnerHash(O.sdOwnerEnvelope(l)),localHash:await O.sdOwnerHash(O.sdOwnerEnvelope(l))};const f=syncFixture(l,r);assert.equal(await f.run(),'ok');assert.equal(f.state.remembered.envelope,r.envelope);assert.equal(f.state.remembered.revision,r.revision);assert.equal(f.state.remembered.updated,2);});
test('closed conflict sends exact retained encrypted baseline then installs merged snapshot',async()=>{const l=stored(project(2,'local')),r=await remote(project(3,'cloud')),b=await remote(project(1)),merged=await remote(project(4,'merged'));const f=syncFixture(l,r,{savedBase:{revision:b.revision,localHash:b.localHash,updated:b.meta.u,envelope:b.envelope},merged});f.st.rev[col][pid]={revision:b.revision,localHash:b.localHash};assert.equal(await f.run(),'pulled');assert.equal(f.state.mergeRequest.expected,r.revision);assert.equal(f.state.mergeRequest.baseEnvelope,b.envelope);assert.equal(O.sdOwnerEnvelope(f.state.local),merged.envelope);assert.equal(f.state.remembered.revision,merged.revision);assert.equal(f.state.cloudWrites,1);});
test('unmatched baseline never attempts a merge',async()=>{const l=stored(project(2,'local')),r=await remote(project(3,'cloud')),b=await remote(project(1));const f=syncFixture(l,r,{savedBase:{revision:b.revision,localHash:b.localHash,updated:b.meta.u,envelope:b.envelope}});assert.equal(await f.run(),'conflict');assert.equal(f.state.cloudWrites,0);});
test('local edit during merge keeps the newer local snapshot and original baseline',async()=>{const l=stored(project(2,'local')),r=await remote(project(3,'cloud')),b=await remote(project(1)),merged=await remote(project(4,'merged')),newer=stored(project(5,'new local'));const f=syncFixture(l,r,{savedBase:{revision:b.revision,localHash:b.localHash,updated:b.meta.u,envelope:b.envelope},merged,raceDuringMerge:newer});f.st.rev[col][pid]={revision:b.revision,localHash:b.localHash};assert.equal(await f.run(),'defer');assert.equal(f.state.local,newer);assert.equal(f.st.rev[col][pid].revision,b.revision);});
