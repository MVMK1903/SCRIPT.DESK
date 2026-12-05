/* Clickables respond to presses, icons act out their job, the Bibo panel animates in and while thinking; all of it stops with reduced motion */
const {chromium}=require('playwright');
async function run(b,reduce){const ctx=await b.newContext({viewport:{width:1366,height:800},reducedMotion:reduce?'reduce':'no-preference'});const pg=await ctx.newPage();const er=[];pg.on('pageerror',x=>er.push(x.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1200);
await pg.evaluate(()=>{document.getElementById('galock')?.remove();P=sampleProject();P.sample=false;wrFromProject();saveLocal();go('write')});await pg.waitForTimeout(1000);
const an=sel=>pg.evaluate(s=>{const e=document.querySelector(s);return e?getComputedStyle(e).animationName:'missing'},sel);
const r={};
r.fabPeek=await an('.wa-fab .bibo');
r.btnTrans=await pg.evaluate(()=>getComputedStyle(document.getElementById('bMail')).transitionProperty.includes('transform'));
await pg.hover('#bUndo');await pg.waitForTimeout(450);r.undoIcon=await pg.evaluate(()=>getComputedStyle(document.getElementById('bUndo'),'::before').transform);
await pg.click('#waTab');await pg.waitForTimeout(80);
r.panelIn=await an('#wrAI>.wa-cur');r.wave=await an('#wrAI .wa-hd .bibo');
if(!reduce)await pg.screenshot({path:(process.env.OUT||'/tmp')+'/motion_panel_open.png'});
await pg.waitForTimeout(900);
await pg.evaluate(()=>{document.getElementById('wrAIout').innerHTML='<div class="wa-think"><i></i><i></i><i></i><span>Bibo is thinking</span></div>'});await pg.waitForTimeout(60);
r.thinkBob=await an('#wrAI .wa-hd .bibo');r.sweep=await pg.evaluate(()=>getComputedStyle(document.querySelector('#wrAI .wa-res'),'::before').animationName);
await pg.evaluate(()=>{document.getElementById('wrAIout').innerHTML='<div class="wa-opt">One</div><div class="wa-opt">Two</div>'});await pg.waitForTimeout(60);
r.opt=await an('#wrAIout>.wa-opt:nth-child(2)');
if(!reduce)await pg.screenshot({path:(process.env.OUT||'/tmp')+'/motion_panel_answers.png'});
await ctx.close();r.er=er;return r}
(async()=>{const b=await chromium.launch();const on=await run(b,false),off=await run(b,true);await b.close();
const okOn=on.fabPeek==='biboPeek'&&on.btnTrans&&on.undoIcon!=='none'&&on.panelIn==='waIn'&&on.wave==='biboWave'&&on.thinkBob==='biboBob'&&on.sweep==='waSweep'&&on.opt==='waOpt'&&!on.er.length;
const okOff=['fabPeek','panelIn','wave','sweep','opt'].every(k=>off[k]==='none'||off[k]==='missing')&&off.undoIcon==='none'&&!off.er.length;
console.log(okOn&&okOff?'ok motion clickables':'FAIL',JSON.stringify({on,off}));process.exit(okOn&&okOff?0:1)})();
