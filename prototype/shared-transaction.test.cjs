'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {sealProject,openProject,revisionOf}=require('./shared-edit.cjs');
const {TOOLS}=require('./shared-view.cjs');
const source=fs.readFileSync(path.join(__dirname,'server.cjs'),'utf8');
const start=source.indexOf('handlers.sdSharedRead = {'),end=source.indexOf('\n};',start)+3;
const baseHandler=source.slice(start,end);
const p={id:'p1',space:'o',title:'Dummy',updated:100,scenes:[{id:'s1',no:'1',loc:'OFFICE',text:'PRIVATE_DIALOGUE',desc:'Old',shots:[{id:'sh1',size:'Wide'}],props:['Cup'],tr:{src:'en',tgt:'te',t:['తెలుగు'],ck:true}}],draft:{els:[{t:'d',x:'PRIVATE_DIALOGUE'}]},artists:[{id:'a1',name:'NINA',actor:'Old',phone:'PRIVATE_PHONE'}],beats:{cards:[{id:'b1',title:'Old'}]},sched:{days:[{id:'d1',type:'shoot',cs:{instr:'Old'}}]},budget:{heads:[{id:'h1',n:'Camera',items:[{id:'i1',r:'500'}]}]}};
let h=0;for(let i=0;i<p.scenes[0].text.length;i++)h=(h*31+p.scenes[0].text.charCodeAt(i))|0;p.scenes[0].tr.h=(h>>>0).toString(36)+'.'+p.scenes[0].text.length;
const paths={grant:'sdProjectPermissions/owner/projects/p1',meta:'users/owner/projects/p1',member:'sdTeamMemberships/recipient'};
function fixture(perms,enabled=true,project=p){
 const key=crypto.randomBytes(32),sealed=sealProject(project,key);
 const records=new Map([['sdCollaborativeLocks/owner/projects/p1',{owner:'owner',projectId:'p1',protected:true}],[paths.grant,{owner:'owner',projectId:'p1',grants:[{uid:'recipient',membershipEpoch:'epoch1',approvedSpace:'o',permissions:perms,updatedAt:123}]}],[paths.meta,{sp:'o',by:'owner',n:sealed.chunks.length,u:project.updated,rev:sealed.revision,z:1}],[paths.member,{owner:'owner',membershipId:'epoch1'}],['sdDirectorTeams/owner',{owner:'owner',members:[{uid:'recipient'}]}],['otpKeys/owner_p1',{owner:'owner',pid:'p1',key:key.toString('base64')}]]);
 sealed.chunks.forEach((d,i)=>records.set(paths.meta+'/c/'+i,{d}));
 const ref=p=>({p,id:p.split('/').at(-1),doc:id=>ref(p+'/'+id),collection:id=>ref(p+'/'+id)});
 let writes=0,failCommit=false,verified=true;
 const doc=r=>({id:r.id,exists:records.has(r.p),data:()=>structuredClone(records.get(r.p))});
 const db={doc:ref,collection:ref,runTransaction:async fn=>{const pending=[];const tx={get:async r=>doc(r),getAll:async(...r)=>r.map(doc),set:(r,d)=>pending.push([r.p,structuredClone(d)]),delete:r=>pending.push([r.p,null])};const out=await fn(tx);if(failCommit)throw Error('Simulated commit failure');for(const [k,v] of pending){if(v===null)records.delete(k);else records.set(k,v);writes++;}return out;}};
 class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
 const handlers={};const ctx={handlers,db,HttpsError,getAuth:()=>({getUser:async()=>({disabled:false,emailVerified:verified})}),process:{env:{FIRESTORE_EMULATOR_HOST:'127.0.0.1:8182',GCLOUD_PROJECT:'scriptdesk-local-prototype',GOOGLE_CLOUD_PROJECT:'scriptdesk-local-prototype',SD_COLLAB_TEST_PROJECT_ID:enabled?'p1':''}},require,Buffer};
 vm.runInNewContext(baseHandler,ctx);
 const call=(action,tool,extra={},auth={uid:'recipient'})=>handlers.sdSharedRead.run({auth,data:{action,tool,projectId:'p1',...extra}});
 const grant=()=>records.get(paths.grant).grants[0];
 const read=t=>call('read',t);
 const edit=(t,r,op,extra={})=>call('edit',t,{expectedRevision:r.revision,grantVersion:r.grantVersion,operations:[op],...extra});
 const open=()=>openProject(Array.from({length:records.get(paths.meta).n},(_,i)=>records.get(paths.meta+'/c/'+i).d),key);
 return {records,grant,read,edit,call,open,writes:()=>writes,failCommit:()=>{failCommit=true},unverify:()=>{verified=false}};
}
const ops={story:[{target:'beat',id:'b1',field:'title',value:'New'},p=>p.beats.cards[0].title,'New'],characters:[{target:'artist',id:'a1',field:'actor',value:'New'},p=>p.artists[0].actor,'New'],breakdown:[{target:'scene',id:'s1',field:'props',value:['Lamp']},p=>p.scenes[0].props,['Lamp']],locations:[{target:'scene',id:'s1',field:'loc',value:'studio'},p=>p.scenes[0].loc,'STUDIO'],singleLine:[{target:'scene',id:'s1',field:'desc',value:'New'},p=>p.scenes[0].desc,'New'],plan:[{target:'shot',id:'sh1',parent:'s1',field:'size',value:'Close'},p=>p.scenes[0].shots[0].size,'Close'],shootDay:[{target:'callSheet',id:'d1',field:'instr',value:'New'},p=>p.sched.days[0].cs.instr,'New'],budget:[{target:'budgetItem',id:'i1',parent:'h1',field:'r',value:'1000'},p=>p.budget.heads[0].items[0].r,'1000'],translation:[{target:'translationLine',id:'s1',field:'t',index:0,value:'నమస్కారం'},p=>p.scenes[0].tr.t[0],'నమస్కారం']};
for(const [tool,[op,get,value]] of Object.entries(ops))test(tool+' actual gated handler: scoped edit and revision update',async()=>{const f=fixture({[tool]:'edit'});const r=await f.read(tool);const out=await f.edit(tool,r,op);assert.notEqual(out.revision,r.revision);assert.deepEqual(get(f.open()),value);assert.equal(f.open().scenes[0].text,'PRIVATE_DIALOGUE');assert.equal(f.open().artists[0].phone,'PRIVATE_PHONE');assert(!JSON.stringify(out).includes('PRIVATE_DIALOGUE'));assert(!JSON.stringify(out).includes('PRIVATE_PHONE'));assert.equal(f.records.get(paths.meta).rev,out.revision);const current=await f.read(tool);assert.equal(current.revision,out.revision);});
test('shipped gate remains disabled, no revision token or writes',async()=>{const f=fixture({locations:'edit'},false);const r=await f.read('locations');assert(!('revision'in r));await assert.rejects(f.edit('locations',r,ops.locations[0]),e=>e.code==='failed-precondition');assert.equal(f.writes(),0);});
test('unsynchronized writer rejected by scene mirror',async()=>{const f=fixture({write:'edit'});await assert.rejects(f.edit('write',await f.read('write'),{target:'draftLine',index:0,field:'x',value:'new'}),e=>e.code==='failed-precondition');assert.equal(f.writes(),0);});
test('View permission cannot mutate',async()=>{const f=fixture({locations:'view'});await assert.rejects(f.edit('locations',await f.read('locations'),ops.locations[0]),e=>e.code==='permission-denied');assert.equal(f.writes(),0);});
test('revoked or changed grant invalidates old request',async()=>{const f=fixture({locations:'edit'});const r=await f.read('locations');f.grant().permissions.locations='none';await assert.rejects(f.edit('locations',r,ops.locations[0]),e=>e.code==='permission-denied');f.grant().permissions.locations='edit';f.grant().updatedAt++;await assert.rejects(f.edit('locations',r,ops.locations[0]),e=>e.code==='aborted');assert.equal(f.writes(),0);});
test('stale concurrent edits to independent fields merge without manual retry',async()=>{const f=fixture({locations:'edit',budget:'edit'});const a=await f.read('locations'),b=await f.read('budget');await f.edit('locations',a,ops.locations[0]);await f.edit('budget',b,ops.budget[0]);assert.equal(f.open().scenes[0].loc,'STUDIO');assert.equal(f.open().budget.heads[0].items[0].r,'1000');});
test('old owner writer and unknown operation fields fail closed',async()=>{const f=fixture({locations:'edit'});const r=await f.read('locations');await assert.rejects(f.edit('locations',r,ops.locations[0],{owner:'different'}),e=>e.code==='invalid-argument');delete f.records.get(paths.meta).rev;await assert.rejects(f.edit('locations',r,ops.locations[0]),e=>e.code==='failed-precondition');assert.equal(f.writes(),0);});
test('membership and account checks still apply',async()=>{const f=fixture({locations:'edit'});const r=await f.read('locations');f.records.get(paths.member).membershipId='epoch2';await assert.rejects(f.edit('locations',r,ops.locations[0]),e=>e.code==='permission-denied');f.unverify();await assert.rejects(f.edit('locations',r,ops.locations[0]),e=>e.code==='permission-denied');assert.equal(f.writes(),0);});
test('failed commit leaves all encrypted records unchanged',async()=>{const f=fixture({locations:'edit'});const r=await f.read('locations');f.failCommit();await assert.rejects(f.edit('locations',r,ops.locations[0]));assert.equal(f.writes(),0);assert.equal(f.open().scenes[0].loc,'OFFICE');});

test('recipient write refuses project without server protection marker',async()=>{const f=fixture({locations:'edit'});const r=await f.read('locations');f.records.delete('sdCollaborativeLocks/owner/projects/p1');await assert.rejects(f.edit('locations',r,ops.locations[0]),e=>e.code==='failed-precondition');assert.equal(f.writes(),0);});

test('actual gated writer handler commits synchronized draft and reports; no private fields',async()=>{const project=structuredClone(p);project.draft={at:100,syncedAt:100,els:[{t:'h',n:'1',x:'INT. OFFICE - DAY'},{t:'a',x:'Private dialogue.'}]};Object.assign(project.scenes[0],{ie:'INT',time:'DAY',text:'Private dialogue.',cues:[]});const f=fixture({write:'edit'},true,project),r=await f.read('write');const next=await f.edit('write',r,{target:'draftLine',index:1,field:'x',value:'New action.'});const saved=f.open();assert.equal(saved.scenes[0].text,'New action.');assert.equal(saved.draft.els[1].x,'New action.');assert.equal(saved.scenes[0].id,'s1');assert.deepEqual(saved.scenes[0].props,project.scenes[0].props);assert(!JSON.stringify(next).includes('PRIVATE_PHONE'));assert.notEqual(next.revision,r.revision);await assert.rejects(f.edit('write',r,{target:'draftLine',index:1,field:'x',value:'Stale action.'}),e=>e.code==='aborted');});

test('read advertises editing only for exact protected revision',async()=>{const f=fixture({locations:'edit'});assert.equal((await f.read('locations')).editable,true);f.records.delete('sdCollaborativeLocks/owner/projects/p1');assert.equal((await f.read('locations')).editable,false);});
test('read does not advertise editing for stale owner revision metadata',async()=>{const f=fixture({locations:'edit'});f.records.get(paths.meta).rev='b'.repeat(64);assert.equal((await f.read('locations')).editable,false);});

test('one team edit reaches two independently authorized recipients with same actor and scene',async()=>{
 const f=fixture({locations:'edit'});
 f.records.get('sdDirectorTeams/owner').members.push({uid:'member2'},{uid:'member3'});
 for(const uid of ['member2','member3']){
  f.records.set('sdTeamMemberships/'+uid,{owner:'owner',membershipId:'epoch-'+uid});
  f.records.get(paths.grant).grants.push({uid,membershipEpoch:'epoch-'+uid,approvedSpace:'o',permissions:{locations:uid==='member2'?'view':'edit'},updatedAt:123});
 }
 const r=await f.read('locations');await f.edit('locations',r,ops.locations[0]);
 for(const uid of ['member2','member3']){
  const a=await f.call('read','locations',{}, {uid});
  assert.equal(a.project.scenes[0].loc,'STUDIO');assert.equal(a.activity.actorUid,'recipient');assert.equal(a.activity.changes[0].scenes[0].number,'1');
  assert.deepEqual(a.activity.changes.map(c=>c.tool),['locations']);
  assert(!JSON.stringify(a.activity).includes('PRIVATE_DIALOGUE'));
 }
 const g=f.records.get(paths.grant).grants.find(x=>x.uid==='member2');g.permissions.locations='none';
 await assert.rejects(f.call('read','locations',{}, {uid:'member2'}),e=>e.code==='permission-denied');
});
test('latest activity excludes old grant history and denied tools',async()=>{
 const f=fixture({locations:'edit',budget:'edit'});await f.edit('budget',await f.read('budget'),ops.budget[0]);
 assert.equal((await f.read('locations')).activity,null);
 assert.equal((await f.read('budget')).activity.actorUid,'recipient');
 f.grant().updatedAt=Date.now()+10000;assert.equal((await f.read('budget')).activity,null);
});

test('two actual recipient handlers edit separate screenplay scenes from the same revision',async()=>{
 const {parseDraft}=require('./writer-parser.cjs');const project=structuredClone(p);
 const els=[{t:'h',n:'1',x:'INT. OFFICE - DAY'},{t:'a',x:'Mira opens the door.'},{t:'h',n:'2',x:'EXT. STREET - NIGHT'},{t:'a',x:'The rain falls.'}];
 project.draft={at:100,syncedAt:100,els};project.scenes=parseDraft(els).scenes.map((s,i)=>({...s,id:'s'+(i+1)}));
 const f=fixture({write:'edit'},true,project);
 for(const uid of ['member2','member3']){f.records.get('sdDirectorTeams/owner').members.push({uid});f.records.set('sdTeamMemberships/'+uid,{owner:'owner',membershipId:'epoch-'+uid});f.records.get(paths.grant).grants.push({uid,membershipEpoch:'epoch-'+uid,approvedSpace:'o',permissions:{write:uid==='member2'?'edit':'view'},updatedAt:123});}
 const a=await f.read('write'),b=await f.call('read','write',{}, {uid:'member2'});
 await f.edit('write',a,{target:'draftLine',index:1,field:'x',value:'Mira closes the door.'});
 await f.call('edit','write',{expectedRevision:b.revision,grantVersion:b.grantVersion,operations:[{target:'draftLine',index:3,field:'x',value:'The wind rises.'}]},{uid:'member2'});
 const r=await f.call('read','write',{}, {uid:'member3'});
 assert.equal(r.project.draft.els[1].x,'Mira closes the door.');assert.equal(r.project.draft.els[3].x,'The wind rises.');assert.equal(r.activity.actorUid,'member2');
 assert.deepEqual(r.activities.map(e=>e.actorUid),['member2','recipient']);
 for(const uid of ['recipient','member2','member3']){const response=await f.call('read','write',{}, {uid});assert.deepEqual(response.activities.map(e=>e.actorUid),['member2','recipient']);}
 assert.equal([...f.records.keys()].filter(k=>k.includes('/events/')).length,2);
});
test('stale unknown base fails closed',async()=>{const f=fixture({locations:'edit'});const a=await f.read('locations');await assert.rejects(f.edit('locations',{...a,revision:'f'.repeat(64)},ops.locations[0]),e=>e.code==='aborted');assert.equal(f.writes(),0);});
