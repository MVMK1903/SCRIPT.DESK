/* Calm top bar: film title with its production line, one filled action, quiet icon buttons */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const pg=await (await b.newContext({viewport:{width:1280,height:720}})).newPage();const er=[];pg.on('pageerror',x=>er.push(x.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1200);
await pg.evaluate(async()=>{document.getElementById('galock')?.remove();P=sampleProject();go('breakdown');render();await new Promise(r=>setTimeout(r,500))});
const r=await pg.evaluate(()=>{const t=document.getElementById('abTitle'),w=id=>Math.round(document.getElementById(id).getBoundingClientRect().width),bg=id=>getComputedStyle(document.getElementById(id)).backgroundColor;
return{prod:getComputedStyle(t,'::after').content,secW:['bHl','bUndo','bProjects','bMail','bAll'].map(w),runBg:bg('bRun'),mailBg:bg('bMail'),h:Math.round(document.querySelector('.appbar').getBoundingClientRect().height)}});
await b.close();
const ok=/Sample Productions/.test(r.prod)&&r.secW.every(x=>x<=40)&&r.runBg!==r.mailBg&&r.runBg!=='rgba(0, 0, 0, 0)'&&r.h<=56&&!er.length;
console.log(ok?'ok calm header':'FAIL',JSON.stringify(r),er);process.exit(ok?0:1)})();
