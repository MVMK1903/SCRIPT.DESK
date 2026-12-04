const {chromium}=require('playwright');const assert=require('assert');
/* Unslop polish: type weights stay 400-600, sidebar icons share one colour, small text is never tightened, no `transition: all`, and the phone stat grid leaves no empty cell. */
(async()=>{const b=await chromium.launch();const bad=[];
const open=async(w,h)=>{const pg=await (await b.newContext({viewport:{width:w,height:h}})).newPage();
 await pg.goto('file://'+process.env.F);await pg.waitForTimeout(900);
 await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();saveLocal();setLook('savera')});return pg};
const pg=await open(1440,900);
for(const id of ['home','slo','breakdown','costume','tasks','catalog']){await pg.evaluate(id=>go(id),id);await pg.waitForTimeout(300);
 const r=await pg.evaluate(()=>{const o=[];document.querySelectorAll('#content *').forEach(e=>{const cs=getComputedStyle(e);if(!e.offsetParent)return;
  const txt=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
  if(txt&&+cs.fontWeight>600&&!/Courier/.test(cs.fontFamily))o.push('weight '+cs.fontWeight+' '+e.className);
  if(txt&&parseFloat(cs.fontSize)<16&&parseFloat(cs.letterSpacing)<-0.1)o.push('tracking '+cs.letterSpacing+' '+e.className);
  if(cs.transitionProperty==='all'&&parseFloat(cs.transitionDuration)>0)o.push('transition-all '+e.className)});return o.slice(0,5)});
 r.forEach(x=>bad.push(id+': '+x))}
await pg.evaluate(()=>go('home'));
const icons=await pg.evaluate(()=>[...document.querySelectorAll('#nav button[data-sec]:not([aria-current=page]) .ic-b .ic')].map(e=>getComputedStyle(e).color));
if(new Set(icons).size!==1)bad.push('sidebar icons use '+new Set(icons).size+' colours');
const ph=await open(390,844);await ph.evaluate(()=>go('home'));await ph.waitForTimeout(300);
const span=await ph.evaluate(()=>{const l=document.querySelector('.hx-stats').lastElementChild.getBoundingClientRect(),g=document.querySelector('.hx-stats').getBoundingClientRect();return l.width/g.width});
if(span<0.95)bad.push('phone stat grid leaves an empty cell ('+span.toFixed(2)+')');
await b.close();
console.log(bad.length?'polish issues:\n'+bad.join('\n'):'ok unslop polish holds');assert.deepStrictEqual(bad,[])})();
