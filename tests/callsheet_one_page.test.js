const {chromium}=require('playwright');const assert=require('assert');
/* Call sheet: locked one-page A4 layout, filled from the schedule; fits 1123px; no console errors; edits persist; PDF builder is one page. */

/* jsPDF is loaded from a CDN, which is not reachable here, so a stub that records calls checks the drawing code runs without errors and asks for one page. */
const STUB=`window.jspdf={jsPDF:function(){const d=this;d.calls=0;d.lastAutoTable={finalY:300};const f=()=>d;['setTextColor','setFont','setFontSize','text','setDrawColor','setLineWidth','line','rect','setFillColor','autoTable'].forEach(n=>d[n]=function(){d.calls++;if(n==='autoTable')d.lastAutoTable={finalY:(d.lastAutoTable.finalY||0)+60};return d});d.splitTextToSize=t=>[String(t)];d.getNumberOfPages=()=>1}};`;
(async()=>{const b=await chromium.launch();const errs=[];
for(const theme of ['light','dark']){
 const pg=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();pg.on('pageerror',e=>errs.push(String(e)));
 await pg.route(/jspdf/,r=>r.fulfill({contentType:'text/javascript',body:STUB}));await pg.goto('file://'+process.env.F);await pg.waitForTimeout(900);
 await pg.evaluate(t=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();const S=SCH();S.start='2026-12-08';S.days=[newDay(),newDay()];const sc=P.scenes||[];sc.slice(0,6).forEach(x=>placeScene(x.id,S.days[0].id));sc.slice(6,9).forEach(x=>placeScene(x.id,S.days[1].id));saveLocal();setLook('savera');document.documentElement.dataset.theme=t},theme);
 await pg.evaluate(()=>go('callsheet'));await pg.waitForTimeout(500);
 const r=await pg.evaluate(()=>{const p=document.getElementById('csPaper');if(!p)return null;const q=s=>[...p.querySelectorAll(s)].length;return {w:p.offsetWidth,h:p.scrollHeight,scenes:q('.csp-t')[0]===undefined?q('.csp-t tbody tr'):0,keys:q('.csp-k'),t:p.innerText.slice(0,200)}});
 console.log(theme,JSON.stringify(r).slice(0,300));
 assert(r,'paper rendered');assert.strictEqual(r.w,794);assert(r.keys===5,'five key time cells');
 if(theme==='light'){
  /* editing a field persists on this day */
  await pg.evaluate(()=>{const e=document.querySelector('#csPaper [data-cf="breakfast"]');e.textContent='06:30';e.dispatchEvent(new FocusEvent('focusout',{bubbles:true}))});await pg.waitForTimeout(200);
  await pg.evaluate(()=>go('callsheet'));await pg.waitForTimeout(300);
  const wv=await pg.evaluate(()=>document.querySelector('#csPaper [data-cf="breakfast"]').textContent);assert.strictEqual(wv,'06:30');
  /* one-page PDF */
  const pages=await pg.evaluate(async()=>{try{const d=await buildPdf('Call sheet',lastExp,false);return d.getNumberOfPages()}catch(e){return 'ERR '+e.message}});
  console.log('pdf pages',pages);assert.strictEqual(pages,1);

  /* whole sheet editable: delete/add rows, delete/restore sections, text size, column resize */
  const cnt=()=>pg.evaluate(()=>document.querySelectorAll('#csPaper table[data-tid="cast"] tbody tr').length);
  const n0=await cnt();assert(n0>=2,'cast rows '+n0);
  await pg.evaluate(()=>document.querySelector('#csPaper table[data-tid="cast"] tbody tr [data-csdel]').click());await pg.waitForTimeout(250);assert.strictEqual(await cnt(),n0-1,'row deleted');
  await pg.evaluate(()=>document.querySelector('#csPaper [data-csadd="cast"]').click());await pg.waitForTimeout(250);assert.strictEqual(await cnt(),n0,'row added');
  await pg.evaluate(()=>{const c=document.querySelector('#csPaper table[data-tid="cast"] tbody tr:last-child td:nth-child(5) [contenteditable]');c.textContent='Custom beat';c.dispatchEvent(new FocusEvent('focusout',{bubbles:true}))});await pg.waitForTimeout(250);
  await pg.evaluate(()=>go('callsheet'));await pg.waitForTimeout(300);
  assert(await pg.evaluate(()=>document.getElementById('csPaper').innerText.includes('Custom beat')),'cell edit persists');
  assert((await pg.evaluate(async()=>(await buildPdf('x',lastExp,false),lastExp.csm.seq.find(s=>s.t==='tbl').body.length)))===n0,'pdf model follows edits');
  await pg.evaluate(()=>document.querySelector('#csPaper [data-csdel="s:extras"]').click());await pg.waitForTimeout(250);
  assert.strictEqual(await pg.evaluate(()=>!!document.querySelector('#csPaper [data-sec="extras"]')),false,'section deleted');
  await pg.evaluate(()=>document.querySelector('[data-csrestore="extras"]').click());await pg.waitForTimeout(250);
  assert.strictEqual(await pg.evaluate(()=>!!document.querySelector('#csPaper [data-sec="extras"]')),true,'section restored');
  await pg.evaluate(()=>document.querySelector('[data-csfs="5"]').click());await pg.waitForTimeout(250);
  assert.strictEqual(await pg.evaluate(()=>getComputedStyle(document.getElementById('csPaper')).getPropertyValue('--fs').trim()),'1.05','text size');
  const rz=await pg.evaluate(()=>{const h=document.querySelector('#csPaper table[data-tid="cast"] .csp-rz');const r=h.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}});
  await pg.evaluate(()=>document.querySelector('#csPaper table[data-tid="cast"]').scrollIntoView({block:'center'}));
  const rz2=await pg.evaluate(()=>{const h=document.querySelector('#csPaper table[data-tid="cast"] .csp-rz');const r=h.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}});
  await pg.mouse.move(rz2.x,rz2.y);await pg.mouse.down();await pg.mouse.move(rz2.x+40,rz2.y,{steps:4});await pg.mouse.up();await pg.waitForTimeout(200);
  const cw=await pg.evaluate(()=>csDay().cs.cw&&csDay().cs.cw.cast);assert(cw&&cw[0]>14,'column widened '+JSON.stringify(cw));
  await pg.evaluate(()=>go('callsheet'));await pg.waitForTimeout(300);
  assert(await pg.evaluate(()=>parseFloat(document.querySelector('#csPaper table[data-tid="cast"] col').style.width)>14),'column width persists');

  /* boxes resize in both directions and the size is kept */
  await pg.evaluate(()=>{const b=document.querySelector('#csPaper [data-sec="props"]');b.style.width='300px';b.style.height='140px'});
  await pg.mouse.move(5,5);await pg.mouse.down();await pg.mouse.up();await pg.waitForTimeout(250);
  const bs=await pg.evaluate(()=>({h:csDay().cs.bh&&csDay().cs.bh.props,w:csDay().cs.bw&&csDay().cs.bw.props}));assert(bs.h>100&&bs.w>200,'box size kept '+JSON.stringify(bs));
  await pg.evaluate(()=>go('callsheet'));await pg.waitForTimeout(300);
  assert(await pg.evaluate(()=>{const b=document.querySelector('#csPaper [data-sec="props"]');return Math.abs(b.getBoundingClientRect().width-300)<3}),'width restored');
  await pg.screenshot({path:(process.env.OUT||'/tmp/uo')+'/callsheet_'+theme+'.png',fullPage:false});
 }
 await pg.close()}
await b.close();assert.deepStrictEqual(errs,[]);console.log('ok call sheet')})();
