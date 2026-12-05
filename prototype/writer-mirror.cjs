'use strict';
const {parseDraft}=require('./writer-parser.cjs');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const key=s=>String(s||'').trim().toUpperCase();
const shape=s=>[key(s.no),s.ie,s.time,key(s.loc),s.text,s.cues||[]];
const hash=s=>{let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return (h>>>0).toString(36)+'.'+s.length;};
// Only existing nonempty dialogue/action blocks in fully mirrored drafts.
// Never add, delete, renumber or rename scenes/cues from this operation.
function applyWriterText(p,index,value,now,fail){
 const reject=()=>fail('failed-precondition','Writer and scene reports must be synchronized before this edit.');
 const d=p.draft,els=d?.els;
 if(!Array.isArray(els)||!els.length||els.length>50000||!Number.isSafeInteger(d.at)||!Number.isSafeInteger(d.syncedAt)||d.at!==d.syncedAt||!d.syncedAt||d.lock||d.revs?.mode)reject();
 if(!Number.isSafeInteger(index)||index<0||index>=els.length)fail('invalid-argument','Invalid writer line.');
 if(typeof value!=='string'||!value.trim()||/[\r\n\t\u0000\u200b\ufeff\u00a0]/.test(value))fail('invalid-argument','Enter one nonempty writer line.');
 const e=els[index];if(!e||!['a','d'].includes(e.t)||typeof e.x!=='string'||!e.x.trim()||/[\r\n\t\u0000\u200b\ufeff\u00a0]/.test(e.x)||e.dual||e.om||e.rev)reject();
 let hi=index;while(hi>=0&&els[hi]?.t!=='h')hi--;
 if(hi<0||els[hi].om||!els[hi].n)reject();
 if(els.some(x=>!x||typeof x.x!=='string'||(x.t==='h'&&(!x.n||x.om))))reject();
 const before=parseDraft(els);if(before.back||before.removed||before.scenes.length!==p.scenes.length||!before.scenes.length)reject();
 const ids=new Set(),nums=new Set();
 for(let i=0;i<p.scenes.length;i++){const sc=p.scenes[i];if(!sc.id||ids.has(sc.id)||nums.has(key(sc.no))||!eq(shape(sc),shape(before.scenes[i])))reject();ids.add(sc.id);nums.add(key(sc.no));}
 const si=p.scenes.findIndex(s=>key(s.no)===key(els[hi].n));if(si<0)reject();
 // Validate the old mirror and the new parse before mutating any scene.
 e.x=value;
 const after=parseDraft(els);
 if(after.back||after.removed||after.scenes.length!==before.scenes.length||after.front!==before.front||!eq(before.roles,after.roles))reject();
 for(let i=0;i<before.scenes.length;i++){
   const a=shape(before.scenes[i]),b=shape(after.scenes[i]);
   if(i===si){if(!eq(a.slice(0,4),b.slice(0,4))||!eq(a[5],b[5]))reject();}
   else if(!eq(a,b))reject();
 }
 const sc=p.scenes[si],next=after.scenes[si];
 if(sc.text!==next.text){sc.text=next.text;sc.status='stale';
   // Preserve the old translation for owner recovery but invalidate its review and projection.
   if(sc.tr&&typeof sc.tr==='object'){sc.tr.ck=false;sc.tr.h='stale:'+hash(String(sc.tr.h||''));}
 }
 d.at=now;d.syncedAt=now;
}
module.exports={applyWriterText};
