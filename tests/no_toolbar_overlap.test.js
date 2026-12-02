/* With the writing tools, the View row, the Scenes list and Bibo all open, no bar or panel covers another. */
const {chromium}=require('playwright');
const rects=pg=>pg.evaluate(()=>{const g=s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return{s,t:r.top,b:r.bottom,l:r.left,r:r.right}};
  return['.appbar','.sbar','.wr-main .wx-tools','.wr-main .wr-bar','.wr>.wr-side','#wrAI'].map(g).filter(Boolean)});
(async()=>{const b=await chromium.launch();const out={};const er=[];
for(const [w,h] of [[1440,860],[1100,700],[1680,900]]){
  const pg=await (await b.newContext({viewport:{width:w,height:h}})).newPage();pg.on('pageerror',x=>er.push(x.message));
  await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1400);
  await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();saveLocal();go('write')});await pg.waitForTimeout(1100);
  await pg.click('#wrScBtn');await pg.click('[data-wxview]');await pg.click('#wrDoc p, #wrDoc div');await pg.click('#waTab');await pg.waitForTimeout(700);
  const rs=await rects(pg);const bad=[];
  for(let i=0;i<rs.length;i++)for(let j=i+1;j<rs.length;j++){const a=rs[i],c=rs[j];
    if(a.t<c.b-1&&c.t<a.b-1&&a.l<c.r-1&&c.l<a.r-1)bad.push(a.s+' over '+c.s)}
  const narrow=rs.find(x=>x.s==='.wr>.wr-side');
  out[w]={bad,sideW:narrow?Math.round(narrow.r-narrow.l):0,n:rs.length};
  await pg.close();
}
await b.close();
const ok=Object.values(out).every(x=>x.bad.length===0&&x.sideW>=240&&x.n===6)&&!er.length;
console.log(ok?'ok no toolbar overlap':'FAIL',JSON.stringify(out),er);process.exit(ok?0:1)})();
