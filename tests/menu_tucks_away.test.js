const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const pg=await (await b.newContext({viewport:{width:1440,height:800}})).newPage();const er=[];pg.on('pageerror',x=>er.push(x.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();go('home')});await pg.waitForTimeout(300);
const side=()=>pg.evaluate(()=>getComputedStyle(document.querySelector('.side')).display!=='none');
const mb=()=>pg.evaluate(()=>getComputedStyle(document.getElementById('wrMenuTop')).display!=='none');
const r={};r.homeSide=await side();r.homeBtn=await mb();
for(const id of ['write','characters','slo','sched','budget']){await pg.evaluate(i=>go(i),id);await pg.waitForTimeout(250);r[id]=[await side(),await mb()]}
await pg.evaluate(()=>go('slo'));await pg.waitForTimeout(250);
const w=await pg.evaluate(()=>document.querySelector('.main').getBoundingClientRect().width);
await pg.click('#wrMenuTop');await pg.waitForTimeout(200);r.open=await side();
await pg.locator('.side button[data-sec="home"]').click();await pg.waitForTimeout(300);r.back=[await side(),await pg.evaluate(()=>page)];
await b.close();
const ok=r.homeSide&&!r.homeBtn&&['write','characters','slo','sched','budget'].every(k=>!r[k][0]&&r[k][1])&&w>1400&&r.open&&r.back[0]&&r.back[1]==='home'&&!er.length;
console.log(ok?'ok menu tucks away off Home, opens from Menu button':'FAIL',JSON.stringify(r),w,er);process.exit(ok?0:1)})();
