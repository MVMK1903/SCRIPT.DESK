const {chromium}=require('playwright');const assert=require('assert');
/* Bibo intelligence: continuity check, permissions and safety, scene costs, schedule check. */
(async()=>{const b=await chromium.launch();const errs=[];const pg=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();pg.on('pageerror',e=>errs.push(String(e)));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(900);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();saveLocal();setLook('savera')});
const r=await pg.evaluate(()=>{const o={};const sc=n=>P.scenes.find(s=>s.no===n);
  /* continuity: remove the bandage in sc 6 -> injury from 5A must be flagged */
  sc('6').makeup=[];o.inj=contRules().some(x=>x.kind==='Injury'&&x.scs.join()==='5A,6');
  go('continuity');o.contRows=document.querySelectorAll('#content table tbody tr').length;
  const k=contRules().find(x=>x.kind==='Injury').key;document.querySelector(`[data-contok="${k}"]`).click();o.resolved=(P.contOK||[]).includes(k);
  /* permissions */
  sc('2').child=['Young Leo (8)'];sc('3').weapons=['Service pistol'];
  go('permits');const txt=document.getElementById('content').innerText;o.perm=['Fire and pyrotechnics','Animals: AWBI pre-shoot permission','Child artists: District Magistrate permission','Weapons and blank firing','Location shooting permission'].every(t=>txt.includes(t));
  o.fireScenes=PERMITS.find(p=>p.id==='fire')&&P.scenes.filter(s=>PERMITS.find(p=>p.id==='fire').test(s)).map(s=>s.no).join();
  /* costs: 4 firefighters at B grade */
  const c5=sceneCost(sc('5'));o.jr=c5.lines.find(l=>l[0]==='Junior artists');
  SCOST().cast[P.artists[0].id]='100000';SCOST().day='300000';o.c5=Math.round(sceneCost(sc('5')).total);
  go('scost');o.costPage=/Scene costs/.test(document.querySelector('#content h1').textContent)&&document.querySelectorAll('#content table').length>=1;
  /* schedule check: one heavy day with the child scene, dated tomorrow */
  const S=SCH();const d=newDay();const t=new Date(Date.now()+864e5);d.date=t.toISOString().slice(0,10);S.days=[d];P.scenes.forEach(s=>placeScene(s.id,d.id));sc('2').pages8=60;
  o.issues=schedIssues().map(x=>x[2]);go('sched');o.box=!!document.querySelector('.sx-box');
  /* Bibo planner gets the new rules and flags */
  o.lines=schedLines(P.scenes).join('\n');
  return o});
console.log(JSON.stringify(r).slice(0,900));
assert(r.inj,'injury carried over is checked');assert(r.contRows>0,'continuity rows');assert(r.resolved,'mark resolved');
assert(r.perm,'permissions listed');assert(/5/.test(r.fireScenes),'fire scene found');
assert(r.jr&&r.jr[2]===4080,'4 firefighters at B grade 1020');assert(r.c5>4080,'cast fee and overhead added');assert(r.costPage,'cost page');
assert(r.issues.some(t=>/Child artists work/.test(t)),'child hours flagged');assert(r.issues.some(t=>/pages planned/.test(t)),'overloaded day flagged');assert(r.issues.some(t=>/location permission/.test(t)),'permission lead time flagged');assert(r.box,'schedule check shown');
assert(/child/.test(r.lines)&&/weapons/.test(r.lines),'planner sees child and weapon scenes');
await b.close();assert.deepStrictEqual(errs,[]);console.log('ok smart bibo')})();
