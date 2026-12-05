'use strict';
// Offline candidate only. Base chunks must be loaded by a trusted server from
// revision history, never from a recipient request. Current grant and current
// encrypted snapshot must be read in the same transaction as the writes.
const E=require('./shared-edit.cjs');
const A=require('./team-activity.cjs');
const {isDeepStrictEqual:eq}=require('node:util');
const fail=(code,msg)=>{throw new E.EditError(code,msg)};
const conflict=()=>fail('aborted','Affected content changed. Keep the pending edit for review.');
function record(rows,id){const found=Array.isArray(rows)?rows.filter(r=>r?.id===id):[];if(found.length!==1)conflict();return found[0];}
function writerScope(p,index){
 const d=p.draft,els=d?.els;
 if(!Array.isArray(els)||!els[index])conflict();
 let start=index;while(start>=0&&els[start]?.t!=='h')start--;
 if(start<0)conflict();let end=start+1;while(end<els.length&&els[end]?.t!=='h')end++;
 const no=String(els[start].n||'');const scenes=p.scenes.filter(s=>String(s.no)===no);
 if(scenes.length!==1)conflict();const s=scenes[0];
 // Index-based draft operations may not be replayed after structure changes.
 // Compare target scene in full and all scene/line identities and headings.
 return {layout:els.map(e=>[e.t,e.id??null,e.t==='h'?[e.n,e.x]:e.t==='c'?e.x:null]),sceneLayout:p.scenes.map(s=>[s.id,s.no]),target:els.slice(start,end),scene:[s.id,s.no,s.ie,s.time,s.loc,s.text,s.cues,s.tr],lock:d.lock,rev:d.revs?.mode};
}
function scope(p,op){const {target,id,parent,index,field:k}=op;
 const scene=()=>record(p.scenes,id);
 switch(target){
 case 'draftLine': return writerScope(p,index);
 case 'beat':return record(p.beats?.cards,id)[k];
 case 'structure':return p.structure?.[k];
 // No stable IDs for structure parts in the current contract: conservative.
 case 'structurePart':return p.structure?.parts;
 case 'artist':return record(p.artists,id)[k];
 case 'profile':return p.profiles?.[id]?.[k];
 case 'scene':{const s=scene();return [s[k],s.locked?.[k]];}
 case 'shot':return record(record(p.scenes,parent).shots,id)[k];
 case 'scheduleDay':return record(p.sched?.days,id)[k];
 case 'callSheet':{const d=record(p.sched?.days,id);return [d.type,d.cs?.[k]];}
 case 'budgetItem':return record(record(p.budget?.heads,parent).items,id)[k];
 case 'budgetHead':return record(p.budget?.heads,id)[k];
 case 'translationLine':{const s=scene();return [s.text,s.tr];}
 default:fail('invalid-argument','Unsupported rebase target.');
 }
}
function rebase({baseChunks,currentChunks,key,expectedRevision,actualRevision,tool,grant,operations,now=Date.now()}){
 // Hash checks bind both decrypted snapshots to the actual revision IDs.
 E.validateRevision(expectedRevision,E.revisionOf(baseChunks));
 E.validateRevision(actualRevision,E.revisionOf(currentChunks));
 const base=E.openProject(baseChunks,key),current=E.openProject(currentChunks,key);
 if(base.id!==current.id||base.space!=='o'||current.space!=='o'||base.updated>current.updated)conflict();
 // Validate against the ORIGINAL snapshot first, including tool scope.
 E.prepareEdit({project:base,tool,grant,expectedRevision,actualRevision:expectedRevision,operations,now});
 if(expectedRevision!==actualRevision){
   for(const op of operations)if(!eq(scope(base,op),scope(current,op)))conflict();
 }
 // Never merge arbitrary plaintext: replay only previously permitted operations.
 return E.prepareEdit({project:current,tool,grant,expectedRevision:actualRevision,actualRevision,operations,now});
}
function stageRebasedEdit({tx,db,projectRef,meta,key,baseChunks,chunks,grant,tool,expectedRevision,operations,owner,actorUid,actorName,heads,now=Date.now()}){
 const actualRevision=E.revisionOf(chunks);
 E.validateRevision(meta.rev,actualRevision);
 if(meta.by!==owner||meta.sp!=='o'||meta.n!==chunks.length)fail('permission-denied','Invalid project owner.');
 const before=E.openProject(chunks,key);
 if(before.id!==projectRef.id||before.updated!==meta.u)fail('failed-precondition','Invalid current snapshot.');
 const next=rebase({baseChunks,currentChunks:chunks,key,expectedRevision,actualRevision,tool,grant,operations,now});
 // Stage the activity before staging project writes, so oversized/malformed
 // events cannot accidentally leave staged project writes in a test adapter.
 // In production the entire callback MUST abort on any error.
 const sealed=E.sealProject(next,key);
 if(chunks.join('').length+sealed.chunks.join('').length>8000000)fail('resource-exhausted','Snapshot exceeds atomic sync limit.');
 A.stageActivity({tx,db,key,heads,before,after:next,owner,actorUid,actorName,previousRevision:actualRevision,revision:sealed.revision,at:now});
 const ref=i=>projectRef.collection('c').doc(String(i));
 sealed.chunks.forEach((d,i)=>tx.set(ref(i),{d}));
 for(let i=sealed.chunks.length;i<meta.n;i++)tx.delete(ref(i));
 tx.set(projectRef,{...meta,n:sealed.chunks.length,u:next.updated,z:1,rev:sealed.revision});
 return {project:next,revision:sealed.revision,updated:next.updated};
}
module.exports={rebase,stageRebasedEdit};
