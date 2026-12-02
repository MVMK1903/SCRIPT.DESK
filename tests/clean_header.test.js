/* Slim top bar shows the film title, the old title block is gone on wide screens, the title can be edited from the bar, Bibo opens from a side tab. */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const pg=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();const er=[];pg.on('pageerror',x=>er.push(x.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();saveLocal();go('write')});await pg.waitForTimeout(1200);
const r={};
r.title=await pg.evaluate(()=>document.getElementById('abTitle').textContent);
r.appbar=await pg.evaluate(()=>Math.round(document.querySelector('.appbar').getBoundingClientRect().height));
r.film=await pg.evaluate(()=>getComputedStyle(document.querySelector('.film')).display);
r.panelClosed=await pg.evaluate(()=>document.getElementById('wrAI').getBoundingClientRect().left>=innerWidth-2);
await pg.click('#waTab');await pg.waitForTimeout(500);
r.panelOpen=await pg.evaluate(()=>document.getElementById('wrAI').getBoundingClientRect().right<=innerWidth+1&&document.body.classList.contains('wa-open'));
await pg.click('#waClose');await pg.waitForTimeout(400);
r.closedAgain=!(await pg.evaluate(()=>document.body.classList.contains('wa-open')));
await pg.click('#abTitle');await pg.fill('#feT','Renamed Film');await pg.click('#feOk');await pg.waitForTimeout(400);
r.renamed=await pg.evaluate(()=>[P.title,document.getElementById('abTitle').textContent]);
await b.close();
const ok=r.title==='The Last Ferry'&&r.appbar<=48&&r.film==='none'&&r.panelClosed&&r.panelOpen&&r.closedAgain&&r.renamed[0]==='Renamed Film'&&r.renamed[1]==='Renamed Film'&&!er.length;
console.log(ok?'ok clean header':'FAIL',JSON.stringify(r),er);process.exit(ok?0:1)})();
