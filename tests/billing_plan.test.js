/* ScriptDesk Pro in the app: off and fully open without billing; with billing, trial chip and banner, plan card per state,
   the lock after the trial (reading open, typing/Bibo/import blocked), policies open, landing pricing is real. */
const {chromium}=require('playwright');
const OUT=process.env.OUT||'/tmp';
(async()=>{const b=await chromium.launch();const er=[];const r={};
const page=async(w,h)=>{const pg=await (await b.newContext({viewport:{width:w,height:h}})).newPage();pg.on('pageerror',x=>er.push(x.message+' @ '+(x.stack||'').split('\n').slice(1,4).join(' | ')));await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1200);return pg};
// 1. landing page pricing and policy (before sign-in)
let pg=await page(1366,800);
r.landing=await pg.evaluate(()=>fbGate.toString().includes('₹3,000 a month')&&fbGate.toString().includes('data-pol="refund"'));
await pg.evaluate(()=>{document.getElementById('galock')?.remove();const g=document.createElement('div');g.id='galock';g.className='lp';g.innerHTML='<button data-pol="refund">r</button>';document.body.appendChild(g)});
await pg.click('#galock [data-pol="refund"]');await pg.waitForTimeout(300);
r.polOver=await pg.evaluate(()=>{const m=document.querySelector('.modal');return !!m&&m.textContent.includes('Refunds and cancellation')&&document.elementFromPoint(innerWidth/2,innerHeight/2).closest('.modal')!==null});
// 2. billing off (this build): no chip, no lock, honest plan card
await pg.evaluate(()=>{document.getElementById('galock')?.remove();closeModal();P=sampleProject();P.sample=false;wrFromProject();saveLocal();go('write')});await pg.waitForTimeout(800);
r.off=await pg.evaluate(()=>({on:billOn(),chip:document.getElementById('bPlan').hidden,locked:billLocked()}));
await pg.evaluate(()=>planOpen());await pg.waitForTimeout(300);
r.offCard=await pg.evaluate(()=>document.querySelector('#plCard').textContent.includes('Payments open soon'));
await pg.screenshot({path:OUT+'/plan_off.png'});
// 3. billing on: states
const set=async v=>pg.evaluate(v=>{window.__FB_FAKE_BILL=true;BILL.v=v;BILL.inv=[];billApply();closeModal();planOpen();BILL.inv=[{at:Date.now()-864e5*20,amount:300000,status:'paid',url:'https://rzp.io/i/x'}];document.getElementById('plInv')&&(document.getElementById('plInv').innerHTML=planInvHtml())},v);
const D=864e5,now=Date.now();
await set({status:'trial',pro:true,trialEnds:now+9*D-1000,checkedAt:now});await pg.waitForTimeout(450);
r.trial=await pg.evaluate(()=>({chip:document.getElementById('bPlan').textContent,hidden:document.getElementById('bPlan').hidden,cta:document.querySelector('.pl-go').textContent,locked:billLocked()}));
await pg.screenshot({path:OUT+'/plan_trial.png'});
await pg.click('[data-plan="per"][data-per="year"]');r.year=await pg.evaluate(()=>document.querySelector('.pl-amt').textContent);
await pg.click('[data-plan="tier"][data-tier="ultra"]');r.ultra=await pg.evaluate(()=>({amt:document.querySelector('.pl-amt').textContent,line:document.querySelector('.pl-lab').textContent,cta:document.querySelector('.pl-go').textContent,cmp:document.querySelector('.pl-cmp').textContent}));
await pg.evaluate(()=>{BILL.tier='pro';BILL.per='month'});
r.limits=await pg.evaluate(()=>{const idx=lsGet('index')||[];lsSet('index',[{id:'a1',title:'Mine'}]);const one=billCanAddScript();BILL.v={...BILL.v,status:'active',tier:'ultra',pro:true,periodEnd:Date.now()+9e8};const ultraOne=billCanAddScript();lsSet('index',[{id:'a1'},{id:'a2'},{id:'a3'}]);const ultraThree=billCanAddScript();lsSet('index',idx);return {proAtOne:one,ultraAtOne:ultraOne,ultraAtThree:ultraThree}});
await set({status:'trial',pro:true,trialEnds:now+2*D,checkedAt:now});await pg.evaluate(()=>{closeModal();go('breakdown');render()});await pg.waitForTimeout(400);
r.banner=await pg.evaluate(()=>!!document.querySelector('.bill-bn')&&document.querySelector('.bill-bn').textContent.includes('in 2 days'));
await set({status:'active',pro:true,period:'month',periodEnd:now+20*D,chargeAt:now+20*D,checkedAt:now});await pg.waitForTimeout(450);
r.active=await pg.evaluate(()=>({chipHidden:document.getElementById('bPlan').hidden,cta:!!document.querySelector('.pl-go'),cancel:!!document.querySelector('[data-plan="cancel"]'),swap:!!document.querySelector('[data-plan="swap"]'),inv:document.querySelector('.pl-tab')?.textContent.includes('₹3,000')}));
await pg.screenshot({path:OUT+'/plan_active.png'});
await set({status:'pending',pro:true,period:'month',periodEnd:now-D,checkedAt:now});r.pending=await pg.evaluate(()=>document.querySelector('.pl-chip').textContent);
r.dl=await pg.evaluate(async()=>{let left=3;window.__FAKE_DL=async()=>left>0?{ok:true,left:--left}:{ok:false,left:0};BILL.v={status:'trial',pro:true,trialEnds:Date.now()+5*864e5,checkedAt:Date.now()};
  const a=[];for(let i=0;i<4;i++)a.push(await billDownloadOk('Report.pdf'));a.push(await billDownloadOk('Film_backup_2026.json'));
  BILL.v={status:'active',tier:'pro',pro:true,periodEnd:Date.now()+9e8,checkedAt:Date.now()};a.push(await billDownloadOk('Report.xlsx'));delete window.__FAKE_DL;closeModal();return a});
await pg.waitForTimeout(700);await pg.evaluate(()=>closeModal());await pg.waitForTimeout(250);
// 4. trial over: locked
await set({status:'trial',pro:false,trialEnds:now-D,checkedAt:now});await pg.evaluate(()=>{closeModal();go('write')});await pg.waitForTimeout(900);
r.ended=await pg.evaluate(()=>({chip:document.getElementById('bPlan').textContent,locked:billLocked(),cls:document.body.classList.contains('bill-lock')}));
const before=await pg.evaluate(()=>document.querySelector('.wr-doc .el')?.textContent);
await pg.click('.wr-doc .el');await pg.keyboard.type('XYZ');await pg.waitForTimeout(200);
r.typeBlocked=await pg.evaluate(b=>document.querySelector('.wr-doc .el')?.textContent===b,before);
r.nudge=await pg.evaluate(()=>[...document.querySelectorAll('.toast')].some(t=>t.textContent.includes('Reading and downloads stay open')));
r.biboBlocked=await pg.evaluate(async()=>{try{await ask('x');return false}catch(e){return e.code==='plan_locked'}});
await pg.evaluate(()=>closeModal());await pg.waitForTimeout(200);
await pg.evaluate(()=>{go('slo');render()});await pg.waitForTimeout(400);r.readOpen=await pg.evaluate(()=>document.querySelectorAll('#content table tr').length>3);
await pg.screenshot({path:OUT+'/plan_locked.png'});
// phone
const ph=await page(390,800);await ph.evaluate(()=>{document.getElementById('galock')?.remove();P=sampleProject();go('breakdown');render();window.__FB_FAKE_BILL=true;BILL.v={status:'trial',pro:true,trialEnds:Date.now()+9*864e5,checkedAt:Date.now()};billApply();planOpen()});await ph.waitForTimeout(500);
r.phoneFits=await ph.evaluate(()=>{const c=document.querySelector('.pl-card').getBoundingClientRect();return c.left>=0&&c.right<=innerWidth});
await ph.screenshot({path:OUT+'/plan_phone.png'});
await b.close();
const ok=r.landing===true&&r.polOver&&r.off.on===false&&r.off.chip&&!r.off.locked&&r.offCard&&r.trial.chip.startsWith('Trial · 9 days')&&!r.trial.hidden&&r.trial.cta==='Subscribe to Pro'&&!r.trial.locked&&/30,000/.test(r.year)&&r.banner&&r.active.chipHidden&&!r.active.cta&&r.active.cancel&&r.active.swap&&r.active.inv&&r.pending==='Payment failed'&&r.ended.chip==='Trial ended'&&r.ended.locked&&r.ended.cls&&r.typeBlocked&&r.nudge&&r.biboBlocked&&r.readOpen&&r.phoneFits&&JSON.stringify(r.dl)==='[true,true,true,false,true,true]'&&/60,000\/year/.test(r.ultra.amt)&&/3 scripts and 5 team members/.test(r.ultra.line)&&r.ultra.cta==='Subscribe to Ultra Pro'&&/60,000/.test(r.ultra.cmp)&&r.limits.proAtOne===false&&r.limits.ultraAtOne===true&&r.limits.ultraAtThree===false&&!er.length;
console.log(ok?'ok billing plan':'FAIL',JSON.stringify(r),er);process.exit(ok?0:1)})();
