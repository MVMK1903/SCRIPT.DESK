/* The Write page side panel is called "Bibo assistance", has Rewrite / Scene / Check tabs, and no longer says "Writing assistant". */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const pg=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();const er=[];pg.on('pageerror',x=>er.push(x.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();saveLocal();go('write')});await pg.waitForTimeout(1200);
const r=await pg.evaluate(()=>{const a=document.getElementById('wrAI');const vis=k=>!document.querySelector(`[data-wapane=${k}]`).hidden;const t0=[vis('rw'),vis('sc'),vis('ck')];document.querySelector('[data-watab=sc]').click();const t1=[vis('rw'),vis('sc'),vis('ck')];return{title:a.querySelector('h3').textContent,label:a.getAttribute('aria-label'),old:/Writing assistant/i.test(a.textContent),t0,t1}});
await b.close();
const ok=r.title==='Bibo assistance'&&r.label==='Bibo assistance'&&!r.old&&r.t0.join()==='true,false,false'&&r.t1.join()==='false,true,false'&&!er.length;
console.log(ok?'ok Bibo assistance panel':'FAIL',JSON.stringify(r),er);process.exit(ok?0:1)})();
