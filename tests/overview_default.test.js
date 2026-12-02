/* Every visit starts on Home, Overview; opening a script and closing the shelf also land there */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const errs=[];let ok=true;const t=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(x?' '+x:''));if(!c)ok=false};
const ctx=await b.newContext({viewport:{width:1280,height:800}});const pg=await ctx.newPage();pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();saveLocal();go('breakdown');lsSet('page','breakdown')});
t('now on Breakdown',await pg.evaluate(()=>page==='breakdown'));
await pg.reload();await pg.waitForTimeout(1800);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove())});
t('coming back starts on Home, not the last page',await pg.evaluate(()=>page==='home'),await pg.evaluate(()=>page));
await pg.evaluate(()=>{P=sampleProject();render()});await pg.waitForTimeout(300);
t('Overview is showing',await pg.evaluate(()=>/Overview/.test(document.querySelector('#content').textContent)));
await pg.evaluate(()=>{go('breakdown');shelfOpen()});await pg.waitForTimeout(500);
await pg.evaluate(()=>shelfClose());await pg.waitForTimeout(300);
t('closing the shelf goes to Overview',await pg.evaluate(()=>page==='home'));
await pg.evaluate(async()=>{go('locations');shelfOpen();const id=P.id;await openProject(id);shelfClose()});await pg.waitForTimeout(400);
t('opening a script lands on Overview',await pg.evaluate(()=>page==='home'));
t('no page errors',!errs.length,errs.join(' | '));
await b.close();console.log(ok?'PASS overview_default':'FAIL overview_default');process.exit(ok?0:1)})();
