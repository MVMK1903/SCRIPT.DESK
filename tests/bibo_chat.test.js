const {chromium}=require('playwright');
/* Bibo chat: answers questions and applies changes the AI asks for, with one undo. AI is mocked. */
(async()=>{const b=await chromium.launch();const pg=await b.newPage({viewport:{width:1280,height:800}});const er=[];pg.on('pageerror',e=>er.push(e.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(900);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;P.id='c1';wrFromProject();saveLocal();go('home');render();
 window.__q=[];AI.sample={json:async(p)=>{window.__q.push(p);const u=p.slice(p.lastIndexOf('User: ')+6);
  if(/costume/i.test(u))return {reply:'Updated.',actions:[{type:'set_costume',scene:'2',artist:'NINA',costume:'Red raincoat'},{type:'rename_character',from:'SANTOS',to:'RAJU'},{type:'set_scene',scene:'1',field:'desc',value:'Nina waits at the pier.'},{type:'set_scene',scene:'999',field:'desc',value:'x'}]};
  return {reply:'There are 8 scenes.',actions:[]}}}});
r={};r.fab=await pg.isVisible('#bcFab');await pg.click('#bcFab');r.panel=await pg.isVisible('#bcPanel');
await pg.fill('#bcIn','How many scenes?');await pg.keyboard.press('Enter');await pg.waitForTimeout(300);
r.ctx=await pg.evaluate(()=>/SC 2 \|/.test(window.__q[0])&&/NINA/.test(window.__q[0]));
r.answer=await pg.evaluate(()=>document.getElementById('bcList').innerText.includes('There are 8 scenes.'));
await pg.fill('#bcIn','Change Nina costume in scene 2 to red raincoat, rename Santos to Raju');await pg.click('#bcForm button[type=submit]');await pg.waitForTimeout(400);
r.after=await pg.evaluate(()=>{const s2=P.scenes.find(s=>s.no==='2'),s1=P.scenes.find(s=>s.no==='1');const n=findArtist('NINA');return {cost:(s2.costumes.find(c=>c.a===n.id)||{}).c,raju:!!findArtist('RAJU')&&P.artists.some(a=>a.name==='RAJU'),desc:s1.desc,skip:document.querySelector('.bc-skip')?.innerText||'',hist:!!(P.changes[0]&&/Bibo/.test(P.changes[0].what))}});
await pg.click('[data-bcundo]');await pg.waitForTimeout(200);
r.undone=await pg.evaluate(()=>{const s2=P.scenes.find(s=>s.no==='2');const n=findArtist('NINA');return (s2.costumes.find(c=>c.a===n.id)||{}).c+' / '+P.artists.some(a=>a.name==='SANTOS')});
await b.close();
const ok=r.fab&&r.panel&&r.ctx&&r.answer&&r.after.cost==='Red raincoat'&&r.after.raju&&r.after.desc==='Nina waits at the pier.'&&/999/.test(r.after.skip)&&r.after.hist&&r.undone==='Oilskin coat / work boots / true'&&!er.length;
console.log(ok?'ok bibo chat':'FAIL',JSON.stringify(r),er);process.exit(ok?0:1)})();
