const {chromium}=require('playwright');const assert=require('assert');
/* Script breakdown: scene sheet (default), matrix and all-cards views; opening a scene from the list or matrix; editing still saves. */
(async()=>{const b=await chromium.launch();const errs=[];
const pg=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();pg.on('pageerror',e=>errs.push(String(e)));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(900);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();saveLocal();setLook('savera')});
await pg.evaluate(()=>go('breakdown'));await pg.waitForTimeout(400);
const q=(s)=>pg.evaluate(s=>document.querySelectorAll(s).length,s);
assert(await q('.bd-li')>=4,'scene list');assert(await q('#bdPaper .bdx-cat')===16,'16 category boxes');assert(await q('.bd-strip>div')===6,'summary strip');
await pg.evaluate(()=>document.querySelectorAll('.bd-li')[2].click());await pg.waitForTimeout(300);
assert.strictEqual(await pg.evaluate(()=>document.querySelector('.bd-li.on b').textContent),await pg.evaluate(()=>P.scenes[2].no),'opens clicked scene');
await pg.evaluate(()=>{const e=document.querySelector('#bdPaper [data-f="props"]');e.textContent='Lantern, Rope';e.dispatchEvent(new FocusEvent('focusout',{bubbles:true}))});await pg.waitForTimeout(300);
assert((await pg.evaluate(()=>P.scenes[2].props.join('|'))).includes('Lantern'),'edit saved');
await pg.evaluate(()=>document.querySelector('[data-seg="bdmode"][data-v="matrix"]').click());await pg.waitForTimeout(300);
assert(await q('.bd-mx tbody tr')===await pg.evaluate(()=>P.scenes.length),'matrix rows');
await pg.evaluate(()=>document.querySelectorAll('.bd-mx tbody tr')[0].click());await pg.waitForTimeout(300);assert(await q('#bdPaper')===1,'matrix row opens sheet');
assert.strictEqual(await q('[data-seg="bdmode"][data-v="cards"]'),0,'all cards removed');
await pg.evaluate(()=>document.querySelector('[data-seg="bdmode"][data-v="desk"]').click());await pg.waitForTimeout(300);
/* boxes size to their content; a long list goes two columns wide */
await pg.evaluate(()=>{const s=P.scenes.find(x=>x.id===VIEW.bdsel);s.props=Array.from({length:12},(_,i)=>'Prop item '+(i+1));render(true)});await pg.waitForTimeout(300);
const fit=await pg.evaluate(()=>{const g=[...document.querySelectorAll('#bdPaper .bdx-cat')];const pr=g.find(b=>/Props/.test(b.querySelector('h3').textContent));const vf=g.find(b=>/^VFX/.test(b.querySelector('h3').textContent.trim()));return {wide:pr.classList.contains('wide'),ph:pr.getBoundingClientRect().height,vh:vf.getBoundingClientRect().height,overlap:g.some((a,i)=>g.some((b,j)=>{if(i>=j)return false;const r=a.getBoundingClientRect(),q=b.getBoundingClientRect();return r.left<q.right-1&&q.left<r.right-1&&r.top<q.bottom-1&&q.top<r.bottom-1}))}});
console.log(JSON.stringify(fit));assert(fit.wide&&fit.ph>fit.vh*1.5&&!fit.overlap,'boxes fit content');
await pg.screenshot({path:(process.env.OUT||'/tmp/uo')+'/breakdown.png'});
await b.close();assert.deepStrictEqual(errs,[]);console.log('ok breakdown views')})();
