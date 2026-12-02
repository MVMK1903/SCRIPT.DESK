/* Write page: the film-title block is gone, the page starts high, "Fit page" shrinks the sheet, "100%" restores it, typing still works. */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const pg=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();const er=[];pg.on('pageerror',x=>er.push(x.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();saveLocal();go('write')});await pg.waitForTimeout(1200);
const q=()=>pg.evaluate(()=>{const p=document.getElementById('wrPaper'),r=p.getBoundingClientRect(),t=document.querySelector('.top').getBoundingClientRect();return{top:Math.round(r.top),w:Math.round(r.width),topH:t.height,pz:document.documentElement.style.getPropertyValue('--pz'),fit:document.querySelector('[data-wrzoom=fit]').getAttribute('aria-pressed'),menuBtn:getComputedStyle(document.getElementById('wrMenuBtn')).display}});
const def=await q();
await pg.click('[data-wrzoom="fit"]');await pg.waitForTimeout(300);const a=await q();
await pg.click('[data-wrzoom="100"]');await pg.waitForTimeout(300);const full=await q();
await pg.click('[data-wrzoom="fit"]');await pg.waitForTimeout(300);const again=await q();
await pg.click('#wrDoc p, #wrDoc div');await pg.keyboard.type('ZZ');await pg.waitForTimeout(300);
const typed=await pg.evaluate(()=>document.getElementById('wrDoc').textContent.includes('ZZ'));
await pg.setViewportSize({width:1440,height:1100});await pg.waitForTimeout(400);const tall=await q();
await b.close();
const ok=def.pz===''&&def.w===816&&def.fit==='false'&&a.topH===0&&a.top<230&&+a.pz<1&&+a.pz>=.72&&a.fit==='true'&&full.pz===''&&full.w===816&&full.fit==='false'&&again.pz===a.pz&&typed&&+tall.pz>+a.pz&&!er.length;
console.log(ok?'ok Write page fits a full page':'FAIL',JSON.stringify({def,a,full,again,typed,tall}),er);process.exit(ok?0:1)})();
