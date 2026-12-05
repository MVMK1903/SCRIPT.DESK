'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../src/app.html'),'utf8');
const start=source.indexOf('// SD_TEAM_ACTIVITY_PREVIEW_V1:'),end=source.indexOf('const SD_SHARED_FILTERS=',start);
const code=source.slice(start,end);
function fixture(){
 const account={sub:'director'},project={id:'p1',space:'o'},event={actorName:'<b>Reddy</b>',at:100,changes:[{tool:'write',scenes:[{id:'s1',number:'1'}],sceneCount:1}]};
 const elements=[];let calls=0,resolve;
 const slot={append(x){elements.push(x);}};
 const document={hidden:false,createElement:()=>({style:{},dataset:{},remove(){const i=elements.indexOf(this);if(i>=0)elements.splice(i,1);}}),querySelector:()=>elements.find(x=>x.dataset.sdOwnerActivity)};
 const ctx={FB_LOCAL:true,GA:{user:account},P:project,OTPK:{p1:{}},otpClosing:false,otpOpening:false,sdSharedWorkspace:null,page:'write',document,sdToolForPage:p=>p==='write'?'write':null,fmtWhen:()=> 'Test time', $:()=>slot,setInterval:()=>0,fbInit:async()=>({ownerRevisionSync:async()=>{calls++;return new Promise(r=>resolve=r);}})};
 vm.createContext(ctx);vm.runInContext(code,ctx);
 return {ctx,elements,event,calls:()=>calls,resolve:()=>resolve({activity:event}),poll:()=>vm.runInContext('sdOwnerTeamActivity()',ctx)};
}
test('owner activity uses text only, never modifies screenplay',async()=>{const f=fixture(),p=f.poll();await new Promise(setImmediate);f.resolve();await p;assert.equal(f.elements.length,1);assert.equal(f.elements[0].textContent,'Last change · <b>Reddy</b> · Scene 1');assert(!('innerHTML' in f.elements[0]));assert.deepEqual(f.ctx.P,{id:'p1',space:'o'});});
test('owner activity discarded when account changes while read is pending',async()=>{const f=fixture(),p=f.poll();await new Promise(setImmediate);f.ctx.GA.user={sub:'other'};f.resolve();await p;assert.equal(f.elements.length,0);});
test('owner polling does not request locked, private or shared projects',async()=>{const f=fixture();delete f.ctx.OTPK.p1;await f.poll();assert.equal(f.calls(),0);f.ctx.OTPK.p1={};f.ctx.P.space='me';await f.poll();assert.equal(f.calls(),0);f.ctx.P.space='o';f.ctx.sdSharedWorkspace={};await f.poll();assert.equal(f.calls(),0);});
test('owner activity cleared on tool or project change',async()=>{const f=fixture(),p=f.poll();await new Promise(setImmediate);f.resolve();await p;assert.equal(f.elements.length,1);f.ctx.page='projects';await f.poll();assert.equal(f.elements.length,0);});
test('recent history displays both editors and scene numbers as text, not markup',()=>{const make=tag=>({tag,style:{},dataset:{},children:[],append(...x){this.children.push(...x);}});const document={createElement:make,createTextNode:s=>({textContent:s})};const ctx={document,fmtWhen:()=> 'Now'};vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('function sdTeamActivityLabel('),source.indexOf('let sdOwnerActivityBusy=')),ctx);const ev=(name,number)=>({actorName:name,at:1,changes:[{tool:'write',scenes:[{id:'s'+number,number}],sceneCount:1}]});ctx.events=[ev('<b>Reddy</b>','1'),ev('Member 2','2')];const d=vm.runInContext("sdTeamActivityHistory(events,'write',true)",ctx);assert.equal(d.tag,'details');assert.equal(d.open,true);assert.equal(d.children[1].children.length,2);assert.equal(d.children[1].children[0].textContent,'<b>Reddy</b> · Scene 1 · Now');assert.equal(d.children[1].children[1].textContent,'Member 2 · Scene 2 · Now');assert(!('innerHTML'in d.children[1].children[0]));assert.equal(vm.runInContext("sdTeamActivityHistory(events,'budget')",ctx),null);});
