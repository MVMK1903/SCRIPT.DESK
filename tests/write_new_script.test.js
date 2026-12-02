/* From the Write page, after a script was opened or imported, "New script" starts a blank one and keeps the first. */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const pg=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();const er=[];pg.on('pageerror',x=>er.push(x.message));pg.on('dialog',d=>d.accept());
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;P.title='Imported Film';wrFromProject();saveLocal();go('write')});await pg.waitForTimeout(600);
const before=await pg.evaluate(()=>({id:P.id,els:draft().els.length}));
await pg.locator('[data-act="wrNew"]:visible').first().click();await pg.waitForTimeout(900);
const r=await pg.evaluate(async(id)=>{const idx=lsGet('index')||[];return{page,newId:P.id!==id,title:P.title,els:draft().els.length,oldKept:idx.some(x=>x.id===id),writer:!!document.getElementById('wrDoc')}},before.id);
await b.close();
const ok=before.els>1&&r.page==='write'&&r.newId&&r.title==='Untitled script'&&r.els===1&&r.oldKept&&r.writer&&!er.length;
console.log(ok?'ok New script from the Write page keeps the imported script':'FAIL',JSON.stringify([before,r]),er);process.exit(ok?0:1)})();
