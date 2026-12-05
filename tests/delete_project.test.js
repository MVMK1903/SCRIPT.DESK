const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const pg=await b.newPage({viewport:{width:1280,height:800}});const errs=[];pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(900);
const r=await pg.evaluate(async()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());
 const o={};P=sampleProject();P.sample=false;P.id='del1';wrFromProject();saveLocal();
 o.before=(lsGet('index')||[]).some(x=>x.id==='del1');
 // fake cloud: 1200 scenes, 5ms per call, first commit fails once
 let scenes=1200,calls=0,failed=false,docGone=false,idx=[{id:'del1',updated:1}];
 const idxDoc={get:async()=>({exists:true,data:()=>({projects:idx})}),set:async(v)=>{idx=v.projects||idx}};
 const scenesCol={limit:(k)=>({get:async()=>{await new Promise(r=>setTimeout(r,5));const n=Math.min(k,scenes);return {empty:n===0,docs:Array.from({length:n},(_,i)=>({id:'s'+i,ref:{i}}))}}})};
 const pDoc={collection:()=>scenesCol,delete:async()=>{docGone=true}};
 const mk=()=>({collection:()=>({doc:(n)=>n==='index'?idxDoc:pDoc}),batch:()=>{const q=[];return {delete:d=>q.push(d),commit:async()=>{calls++;if(!failed){failed=true;throw new Error('net')}scenes-=q.length}}}});
 DB=mk();cloudOK=true;
 const t0=performance.now();await deleteProject('del1');o.ms=Math.round(performance.now()-t0);
 o.localGone=!(lsGet('index')||[]).some(x=>x.id==='del1')&&!lsGet('p.del1');
 o.pending=CDEL.has('del1');o.listHides=!(await listProjects()).some(x=>x.id==='del1');
 await new Promise(r=>setTimeout(r,300));o.afterFail={calls,scenes,pending:CDEL.has('del1')};
 CDEL.busy=false;await CDEL.run();o.final={calls,scenes,docGone,pending:CDEL.has('del1')};return o});
await b.close();const ok=r.localGone&&r.ms<500&&r.listHides&&r.afterFail.pending&&r.final.scenes===0&&r.final.docGone&&!r.final.pending&&!errs.length;console.log(ok?'ok delete project':'FAIL',JSON.stringify(r),errs);process.exit(ok?0:1)})()
