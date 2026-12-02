/* The tucked menu is above the toolbars, and it closes when any page or document is opened. */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const pg=await (await b.newContext({viewport:{width:1440,height:860}})).newPage();const er=[];pg.on('pageerror',x=>er.push(x.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();saveLocal();go('write')});await pg.waitForTimeout(1200);
await pg.click('#wrMenuTop');await pg.waitForTimeout(400);
const top=await pg.evaluate(()=>{const r=document.querySelector('.side').getBoundingClientRect();return [[100,r.top+40],[100,r.top+81],[250,r.top+81]].every(([x,y])=>!!document.elementFromPoint(x,y).closest('.side'))});
await pg.click('.side [data-page="locations"]');await pg.waitForTimeout(500);
const a=await pg.evaluate(()=>document.body.classList.contains('wr-menuopen'));
await pg.click('#wrMenuTop');await pg.waitForTimeout(300);const reopened=await pg.evaluate(()=>document.body.classList.contains('wr-menuopen'));
await pg.evaluate(()=>go('write'));await pg.waitForTimeout(500);
const c=await pg.evaluate(()=>document.body.classList.contains('wr-menuopen'));
await b.close();
const ok=top&&!a&&reopened&&!c&&!er.length;console.log(ok?'ok menu closes on open':'FAIL',JSON.stringify({top,a,reopened,c}),er);process.exit(ok?0:1)})();
