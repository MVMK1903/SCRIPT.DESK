const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const pg=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();const er=[];pg.on('pageerror',x=>er.push(x.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();render()});
const bad=[];
const ids=await pg.evaluate(()=>Object.keys(PG).filter(k=>k!=='projects'));
for(const id of ids){await pg.evaluate(i=>go(i),id);await pg.waitForTimeout(150);
 const t=await pg.evaluate(()=>[...document.querySelectorAll('button,a,h1,h2,h3,p,label,small,span,th,td,option,[title],[aria-label]')].filter(e=>e.getBoundingClientRect().width>0).map(e=>(e.textContent||'')+' '+(e.title||'')+' '+(e.getAttribute('aria-label')||'')).join('\n'));
 const m=t.match(/(^|[^A-Za-z.])(AI|A\.I\.)([^A-Za-z]|$)/g);if(m)bad.push(id+': '+[...new Set(m)].join('|'))}
await b.close();
if(bad.length||er.length){console.log('FAIL words',bad,er);process.exit(1)}console.log('ok no AI wording on any page ('+ids.length+' pages)')})();
