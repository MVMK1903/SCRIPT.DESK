/* A scene Bibo cannot write the first time is retried one by one, then rewritten, and the finished run is cross-checked. */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const errs=[];let ok=true;const t=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(x?' '+x:''));if(!c)ok=false};
const pg=await (await b.newContext()).newPage();pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
const r=await pg.evaluate(async()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());
  P=sampleProject();P.scenes.forEach(s=>{s.status='new'});const target=P.scenes[1].id;
  AI.sample={};window.noAI=()=>{};
  const labels=[];const seen={rewrite:0,check:0,tries:0};
  window.ask=async(prompt,o)=>{
    if(/cross-?check|double-check|CHECK/i.test(prompt.slice(0,400))&&!/SCRIPT BREAKDOWN/.test(prompt)){seen.check++;return {scenes:[]}}
    const ids=[...P.scenes.map(s=>s.id)].filter(id=>prompt.includes(id));
    if(prompt.startsWith('Your earlier reply'))seen.rewrite++;
    const out=[];for(const id of ids){if(id===target){seen.tries++;if(seen.tries<4)continue}out.push({id,description:'ok',props:['rope']})}
    return {scenes:out}};
  const t0=startJob;window.startJob=function(){const r=t0.apply(this,arguments);return r};
  const rj=window.renderJob;window.renderJob=function(){try{if(JOB)labels.push(JOB.label)}catch(e){}return rj.apply(this,arguments)};
  await runAll({});window.renderJob=rj;
  return {status:P.scenes.find(s=>s.id===target).status,all:P.scenes.every(s=>s.status==='done'),seen,labels:[...new Set(labels)]}});
t('every scene finally written',r.all,JSON.stringify(r.status));
t('Bibo rewrote the stubborn scene',r.seen.rewrite>=1,JSON.stringify(r.seen));
t('progress says Bibo, not AI',r.labels.some(l=>/Bibo is (retrying|rewriting)/.test(l))&&!r.labels.some(l=>/\bAI\b/.test(l)),JSON.stringify(r.labels));
t('no page errors',!errs.length,errs.join(' | '));
await b.close();console.log(ok?'PASS bibo_rewrites':'FAIL bibo_rewrites');process.exit(ok?0:1)})();
