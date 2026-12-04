const {chromium}=require('playwright');const assert=require('assert');
/* Touch targets on a phone: tab rows are at least 40px tall and legend colour pickers at least 24px (WCAG 2.2 target size). */
(async()=>{const b=await chromium.launch();const bad=[];
const pg=await (await b.newContext({viewport:{width:390,height:844},hasTouch:true})).newPage();
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(900);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();saveLocal();setLook('savera')});
for(const id of ['catalog','dirdesk','translate','special','sloFight','slo','script']){await pg.evaluate(id=>go(id),id);await pg.waitForTimeout(250);
 const r=await pg.evaluate(()=>{const o=[];document.querySelectorAll('#content .seg button,#content .fs-tabs button,#content input.sb-pick').forEach(e=>{if(!e.offsetParent)return;const r=e.getBoundingClientRect();const need=e.matches('.sb-pick')?24:40;if(Math.min(r.width,r.height)<need-1)o.push(e.className+' '+Math.round(r.width)+'x'+Math.round(r.height)+' "'+(e.textContent||'').trim().slice(0,16)+'"')});return o.slice(0,4)});
 r.forEach(x=>bad.push(id+': '+x))}
await b.close();console.log(bad.length?'small targets:\n'+bad.join('\n'):'ok phone touch targets');assert.deepStrictEqual(bad,[])})();
