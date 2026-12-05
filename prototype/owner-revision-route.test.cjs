'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const E=require('./shared-edit.cjs');
const O=require('./owner-revision.cjs');
const source=fs.readFileSync(require.resolve('./server.cjs'),'utf8');
const start=source.indexOf('handlers.sdOwnerRevisionSync = {'),end=source.indexOf('\n};',start)+3;
function fixture(){
 const uid='director',pid='p1',projectPath='users/director/projects/p1',marker='sdCollaborativeLocks/director/projects/p1';
 const key=crypto.randomBytes(32);const project={id:pid,space:'o',updated:100,title:'Dummy',scenes:[{id:'s1',text:'DUMMY_PRIVATE',loc:'OFFICE'}]};
 const records=new Map([['otpKeys/director_p1',{owner:uid,pid,key:key.toString('base64')}]]);let writes=0,verified=true,failCommit=false;
 const ref=p=>({p});const doc=r=>({exists:records.has(r.p),data:()=>structuredClone(records.get(r.p))});
 const db={doc:ref,runTransaction:async fn=>{const pending=[];const tx={get:async r=>{assert.equal(pending.length,0,'reads before writes');return doc(r)},set:(r,v)=>pending.push([r.p,structuredClone(v)]),delete:r=>pending.push([r.p,null])};const out=await fn(tx);if(failCommit)throw Error('commit failed');for(const [k,v] of pending){if(v===null)records.delete(k);else records.set(k,v);writes++;}return out;}};
 class HttpsError extends Error{constructor(code,msg){super(msg);this.code=code;}}
 const handlers={};vm.runInNewContext(source.slice(start,end),{handlers,db,HttpsError,getAuth:()=>({getUser:async()=>({disabled:false,emailVerified:verified})}),require,Buffer,process:{env:{FIRESTORE_EMULATOR_HOST:'127.0.0.1:8182',GCLOUD_PROJECT:'scriptdesk-local-prototype',GOOGLE_CLOUD_PROJECT:'scriptdesk-local-prototype'}}});
 const call=(action,extra={},auth={uid})=>handlers.sdOwnerRevisionSync.run({auth,data:{action,projectId:pid,...extra}});
 const request=(p=project,expected=null,k=key)=>({expected,updated:p.updated,envelope:E.sealProject(p,k).chunks.join('')});
 const save=(p=project,expected=null)=>call('write',request(p,expected));
 const protect=r=>call('protect',{expected:r.revision});
 return {uid,pid,projectPath,marker,records,project,key,call,request,save,protect,writes:()=>writes,unverify:()=>{verified=false},failCommit:()=>{failCommit=true}};
}
test('protected owner route uses account OTP protected middleware',()=>{assert.match(source,/const protectedCalls = new Set\(\[[\s\S]*?'sdOwnerRevisionSync'/);});
test('owner route creates encrypted snapshot, reads no plaintext or key',async()=>{const f=fixture();const r=await f.save();const x=await f.call('read');assert.equal(x.revision,r.revision);assert.equal(x.protected,false);assert(!JSON.stringify(x).includes('DUMMY_PRIVATE'));assert(!JSON.stringify(x).includes(f.key.toString('base64')));assert.equal(E.openProject([x.envelope],f.key).id,f.pid);});
test('explicit protection requires exact revision, never automatic',async()=>{const f=fixture();const r=await f.save();assert(!f.records.has(f.marker));await assert.rejects(f.call('protect',{expected:'0'.repeat(64)}),e=>e.code==='aborted');assert(!f.records.has(f.marker));await f.protect(r);assert.equal(f.records.get(f.marker).protected,true);assert.equal((await f.call('read')).protected,true);});
test('protected owner writes work and stale saves fail',async()=>{const f=fixture();const r=await f.save();await f.protect(r);const p={...f.project,updated:101,title:'New'};const next=await f.save(p,r.revision);assert.notEqual(next.revision,r.revision);const n=f.writes();await assert.rejects(f.save(p,r.revision),e=>e.code==='aborted');assert.equal(f.writes(),n);assert.equal((await f.call('read')).revision,next.revision);});
test('wrong encryption key and mismatched timestamp denied',async()=>{const f=fixture();await assert.rejects(f.call('write',f.request(f.project,null,crypto.randomBytes(32))),e=>e.code==='failed-precondition');await assert.rejects(f.call('write',{...f.request(),updated:101}),e=>e.code==='failed-precondition');assert.equal(f.writes(),0);});
test('ciphertext for another project denied',async()=>{const f=fixture();await assert.rejects(f.call('write',f.request({...f.project,id:'other'})),e=>e.code==='failed-precondition');assert.equal(f.writes(),0);});
test('unverified owner and unauthenticated calls rejected',async()=>{const f=fixture();await assert.rejects(f.call('read',{},null),e=>e.code==='unauthenticated');f.unverify();await assert.rejects(f.save(),e=>e.code==='permission-denied');assert.equal(f.writes(),0);});
test('other account cannot read or write owner project',async()=>{const f=fixture();await f.save();assert.equal(await f.call('read',{}, {uid:'other'}),null);const n=f.writes();await assert.rejects(f.call('write',f.request(),{uid:'other'}),e=>e.code==='permission-denied');assert.equal(f.writes(),n);});
test('unknown properties and path traversal denied',async()=>{const f=fixture();await assert.rejects(f.call('read',{owner:'other'}),e=>e.code==='invalid-argument');await assert.rejects(f.call('read',{projectId:'../p1'}),e=>e.code==='invalid-argument');assert.equal(f.writes(),0);});
test('protected delete blocked; legacy delete revision checked',async()=>{const f=fixture();const r=await f.save();await f.protect(r);const n=f.writes();await assert.rejects(f.call('delete',{expected:r.revision}),e=>e.code==='failed-precondition');assert.equal(f.writes(),n);const g=fixture();const a=await g.save();await assert.rejects(g.call('delete',{expected:'0'.repeat(64)}),e=>e.code==='aborted');await g.call('delete',{expected:a.revision});assert.equal(await g.call('read'),null);});
test('failed transaction leaves ciphertext and protection unchanged',async()=>{const f=fixture();const r=await f.save();f.failCommit();await assert.rejects(f.protect(r),e=>e.code==='failed-precondition');assert(!f.records.has(f.marker));assert.equal(f.records.get(f.projectPath).rev,r.revision);});
test('director activity committed with protected save, identity derived from session',async()=>{
 const f=fixture();const r=await f.save();await f.protect(r);
 const p=structuredClone(f.project);p.updated=101;p.scenes[0].text='New dialogue';p.scenes[0].no='1';
 await f.save(p,r.revision);const out=await f.call('activity',{tool:'write'});
 assert.equal(out.activity.actorUid,'director');assert.equal(out.activity.changes[0].scenes[0].number,'1');
 assert(!JSON.stringify(out).includes('New dialogue'));assert(!JSON.stringify(out).includes('DUMMY_PRIVATE'));
 await assert.rejects(f.call('activity',{tool:'write'},{uid:'other'}));
});
test('failed owner save does not create an activity record',async()=>{
 const f=fixture();const r=await f.save();await f.protect(r);f.failCommit();
 const p=structuredClone(f.project);p.updated=101;p.scenes[0].text='new';
 await assert.rejects(f.save(p,r.revision));assert.equal([...f.records.keys()].filter(k=>k.startsWith('sdTeamActivity/')).length,0);
});

test('compare accepts independently encrypted equal content and ignores only root update time, no writes',async()=>{
 const f=fixture(),r=await f.save();await f.protect(r);const n=f.writes();
 const req=f.request({...f.project,updated:102},r.revision);
 assert.notEqual(req.envelope,r.envelope);
 const c=await f.call('compare',req);assert.equal(c.equivalent,true);assert.equal(c.revision,r.revision);
 assert.equal(Object.keys(c).sort().join(','),'equivalent,revision');assert.equal(f.writes(),n);
});
test('compare refuses substantive difference, including private fields and nested timestamps',async()=>{
 const f=fixture(),r=await f.save();await f.protect(r);const n=f.writes();
 for(const patch of [{title:'Different'},{scenes:[{...f.project.scenes[0],text:'other'}]},{draft:{at:102}},{notepad:'private'}]){
  assert.equal((await f.call('compare',f.request({...f.project,...patch,updated:102},r.revision))).equivalent,false);
 }
 assert.equal(f.writes(),n);
});
test('compare requires current protected snapshot and refuses wrong key, owner, revision or timestamp',async()=>{
 const f=fixture(),r=await f.save(),q=f.request(f.project,r.revision);
 await assert.rejects(f.call('compare',q));await f.protect(r);const n=f.writes();
 await assert.rejects(f.call('compare',{...q,expected:'0'.repeat(64)}),e=>e.code==='aborted');
 await assert.rejects(f.call('compare',q,{uid:'other'}));
 await assert.rejects(f.call('compare',q,null));
 await assert.rejects(f.call('compare',f.request(f.project,r.revision,crypto.randomBytes(32))));
 await assert.rejects(f.call('compare',{...q,updated:999}));
 assert.equal(f.writes(),n);
});
test('compare and protected owner activity support multi-chunk encrypted snapshots',async()=>{
 const f=fixture();const p={...f.project,scenes:[{...f.project.scenes[0],text:crypto.randomBytes(760000).toString('base64')}]};
 const r=await f.save(p);assert(r.meta.n>1);await f.protect(r);
 assert.equal((await f.call('compare',f.request({...p,updated:101},r.revision))).equivalent,true);
 const next=await f.save({...p,updated:102,title:'updated'},r.revision);assert(next.meta.n>1);
 assert.equal((await f.call('read')).revision,next.revision);
});
test('owner merge uses verified encrypted ancestor, commits both changes and new activity',async()=>{
 const f=fixture(),p=structuredClone(f.project);p.scenes.push({id:'s2',no:'2',text:'SECOND'});p.scenes[0].no='1';const base=await f.save(p);await f.protect(base);
 const remote=structuredClone(p);remote.updated=101;remote.scenes[1].text='TEAM';const current=await f.save(remote,base.revision);
 const local=structuredClone(p);local.updated=102;local.scenes[0].text='DIRECTOR';
 const result=await f.call('merge',{...f.request(local,current.revision),baseRevision:base.revision,baseEnvelope:base.envelope,baseUpdated:p.updated});
 const merged=E.openProject([result.envelope],f.key);assert.equal(merged.scenes[0].text,'DIRECTOR');assert.equal(merged.scenes[1].text,'TEAM');
 assert.equal((await f.call('read')).revision,result.revision);const event=await f.call('activity',{tool:'write'});assert.equal(event.activity.actorUid,'director');
});
test('merge rejects unknown base digest, stale remote, overlapping scene and wrong account without writes',async()=>{
 const f=fixture(),base=await f.save();await f.protect(base);const remote=structuredClone(f.project);remote.updated=101;remote.scenes[0].text='TEAM';const current=await f.save(remote,base.revision);const local=structuredClone(f.project);local.updated=102;local.scenes[0].text='DIRECTOR';const q={...f.request(local,current.revision),baseRevision:base.revision,baseEnvelope:base.envelope,baseUpdated:f.project.updated};const writes=f.writes();for(const patch of [{},{baseRevision:'f'.repeat(64)},{expected:base.revision},{baseUpdated:999}])await assert.rejects(f.call('merge',{...q,...patch}));await assert.rejects(f.call('merge',q,{uid:'other'}));assert.equal(f.writes(),writes);
});
