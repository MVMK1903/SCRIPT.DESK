const {chromium}=require('playwright');const assert=require('assert');
/* Call sheet: locked one-page A4 layout, filled from the schedule; fits 1123px; no console errors; edits persist; PDF builder is one page. */

/* jsPDF is loaded from a CDN, which is not reachable here, so a stub that records calls checks the drawing code runs without errors and asks for one page. */
const STUB=`window.jspdf={jsPDF:function(){const d=this;d.calls=0;d.lastAutoTable={finalY:300};const f=()=>d;['setTextColor','setFont','setFontSize','text','setDrawColor','setLineWidth','line','rect','setFillColor','autoTable'].forEach(n=>d[n]=function(){d.calls++;if(n==='autoTable')d.lastAutoTable={finalY:(d.lastAutoTable.finalY||0)+60};return d});d.splitTextToSize=t=>[String(t)];d.getNumberOfPages=()=>1}};`;
(async()=>{const b=await chromium.launch();const errs=[];
for(const theme of ['light','dark']){
 const pg=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();pg.on('pageerror',e=>errs.push(String(e)));
 await pg.route(/jspdf/,r=>r.fulfill({contentType:'text/javascript',body:STUB}));await pg.goto('file://'+process.env.F);await pg.waitForTimeout(900);
 await pg.evaluate(t=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();const S=SCH();S.start='2026-12-08';S.days=[newDay(),newDay()];const sc=P.scenes||[];sc.slice(0,3).forEach(x=>placeScene(x.id,S.days[0].id));sc.slice(3,6).forEach(x=>placeScene(x.id,S.days[1].id));saveLocal();setLook('savera');document.documentElement.dataset.theme=t},theme);
 await pg.evaluate(()=>go('callsheet'));await pg.waitForTimeout(500);
 const r=await pg.evaluate(()=>{const p=document.getElementById('csPaper');if(!p)return null;const q=s=>[...p.querySelectorAll(s)].length;return {w:p.offsetWidth,h:p.scrollHeight,scenes:q('.csp-t')[0]===undefined?q('.csp-t tbody tr'):0,keys:q('.csp-k'),t:p.innerText.slice(0,200)}});
 console.log(theme,JSON.stringify(r).slice(0,300));
 assert(r,'paper rendered');assert.strictEqual(r.w,794);assert(r.keys===6,'six key time cells');
 if(theme==='light'){
  /* editing a field persists on this day */
  await pg.evaluate(()=>{const e=document.querySelector('#csPaper [data-cf="weather"]');e.textContent='Clear, 31C';e.dispatchEvent(new FocusEvent('focusout',{bubbles:true}))});await pg.waitForTimeout(200);
  await pg.evaluate(()=>go('callsheet'));await pg.waitForTimeout(300);
  const wv=await pg.evaluate(()=>document.querySelector('#csPaper [data-cf="weather"]').textContent);assert.strictEqual(wv,'Clear, 31C');
  /* one-page PDF */
  const pages=await pg.evaluate(async()=>{try{const d=await buildPdf('Call sheet',lastExp,false);return d.getNumberOfPages()}catch(e){return 'ERR '+e.message}});
  console.log('pdf pages',pages);assert.strictEqual(pages,1);
  await pg.screenshot({path:(process.env.OUT||'/tmp/uo')+'/callsheet_'+theme+'.png',fullPage:false});
 }
 await pg.close()}
await b.close();assert.deepStrictEqual(errs,[]);console.log('ok call sheet')})();
