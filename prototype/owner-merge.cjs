'use strict';
const {isDeepStrictEqual:eq}=require('node:util');
const {parseDraft}=require('./writer-parser.cjs');
const fail=()=>{throw Object.assign(Error('Overlapping or unsupported changes. Both copies retained.'),{code:'sd/revision-conflict'});};
const copy=x=>x===undefined?undefined:structuredClone(x);
function choose(b,l,r){if(eq(l,r))return copy(l);if(eq(l,b))return copy(r);if(eq(r,b))return copy(l);fail();}
function fields(b,l,r,skip=new Set()){
 const result=Object.create(null);
 for(const k of new Set([...Object.keys(b||{}),...Object.keys(l||{}),...Object.keys(r||{})])){
   if(skip.has(k))continue;
   if(['__proto__','constructor','prototype'].includes(k))fail();
   const v=choose(b?.[k],l?.[k],r?.[k]);if(v!==undefined)result[k]=v;
 }
 return {...result};
}
function sceneLayout(p){if(!Array.isArray(p.scenes))fail();const ids=p.scenes.map(s=>s?.id);if(ids.some(x=>typeof x!=='string'||!x)||new Set(ids).size!==ids.length)fail();return p.scenes.map(s=>[s.id,s.no]);}
function blocks(d){if(!Array.isArray(d?.els)||!d.els.length)fail();let out=[[]];for(const e of d.els){if(e?.t==='h')out.push([]);out.at(-1).push(e);}return out;}
function layout(d){return blocks(d).map((block,i)=>[i?block[0].n:null,block.map(e=>[e.t,e.id??null,e.t==='h'||e.t==='c'?e.x:null])]);}
const shape=s=>[String(s.no||'').trim().toUpperCase(),s.ie,s.time,String(s.loc||'').trim().toUpperCase(),s.text,s.cues||[]];
function mirrored(p){const d=p.draft;if(!d||!d.syncedAt||d.at!==d.syncedAt||d.lock||d.revs?.mode)fail();const parsed=parseDraft(d.els);if(parsed.back||parsed.removed||parsed.scenes.length!==p.scenes.length||!parsed.scenes.length||!parsed.scenes.every((s,i)=>eq(shape(s),shape(p.scenes[i]))))fail();}
function merge(base,local,remote,now=Date.now()){
 for(const p of [base,local,remote])if(!p||p.id!==base.id||p.space!=='o'||!Number.isSafeInteger(p.updated))fail();
 if(base.updated>local.updated||base.updated>remote.updated)fail();
 const root=fields(base,local,remote,new Set(['updated','draft','scenes']));
 const lw=!eq(base.draft,local.draft),rw=!eq(base.draft,remote.draft);
 const ls=!eq(base.scenes,local.scenes),rs=!eq(base.scenes,remote.scenes);
 // If either side touches the coupled writer/scene data, require stable scene
 // identities for concurrent changes. Disjoint non-writer fields remain atomic.
 if((lw||ls)&&(rw||rs)){
   const ids=sceneLayout(base);if(!eq(ids,sceneLayout(local))||!eq(ids,sceneLayout(remote)))fail();
   root.scenes=base.scenes.map((s,i)=>choose(s,local.scenes[i],remote.scenes[i]));
   if(lw&&rw){
     for(const p of [base,local,remote])mirrored(p);
     const d=layout(base.draft);if(!eq(d,layout(local.draft))||!eq(d,layout(remote.draft)))fail();
     const bb=blocks(base.draft),ll=blocks(local.draft),rr=blocks(remote.draft);
     // Keep the draft and scene report together: never merge two edits in one scene.
     for(let i=1;i<bb.length;i++)if((!eq(bb[i],ll[i])||!eq(base.scenes[i-1],local.scenes[i-1]))&&(!eq(bb[i],rr[i])||!eq(base.scenes[i-1],remote.scenes[i-1]))&&(!eq(ll[i],rr[i])||!eq(local.scenes[i-1],remote.scenes[i-1])))fail();
     root.draft=fields(base.draft,local.draft,remote.draft,new Set(['els','at','syncedAt']));
     root.draft.els=bb.flatMap((b,i)=>choose(b,ll[i],rr[i]));
     root.draft.at=root.draft.syncedAt=Math.max(now,local.updated,remote.updated+1);
   }else root.draft=choose(base.draft,local.draft,remote.draft);
   if(lw||rw)mirrored(root);
 }else{
   root.scenes=choose(base.scenes,local.scenes,remote.scenes);
   const draft=choose(base.draft,local.draft,remote.draft);if(draft!==undefined)root.draft=draft;
 }
 root.updated=Math.max(now,local.updated,remote.updated+1);if(!Number.isSafeInteger(root.updated))fail();
 return root;
}
module.exports={merge};
