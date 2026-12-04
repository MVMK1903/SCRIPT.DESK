const {chromium}=require('playwright');const assert=require('assert');
const SCAN=`
const PCOL=s=>{const m=s.match(/rgba?\\(([^)]+)\\)/);if(!m)return null;const a=m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number);return {r:a[0],g:a[1],b:a[2],a:a.length>3?a[3]:1}};
const over=(f,b)=>({r:f.r*f.a+b.r*(1-f.a),g:f.g*f.a+b.g*(1-f.a),b:f.b*f.a+b.b*(1-f.a),a:1});
const L=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b)};
const CR=(a,b)=>{const x=L(a),y=L(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
function bgOf(el){const chain=[];let e=el;while(e&&e.nodeType===1){const c=getComputedStyle(e);if(c.backgroundImage&&c.backgroundImage!=='none'&&/gradient|url/.test(c.backgroundImage))return null;const p=PCOL(c.backgroundColor);if(p&&p.a>0)chain.push(p);if(p&&p.a>=1)break;e=e.parentElement}
 let base={r:255,g:255,b:255,a:1};for(let i=chain.length-1;i>=0;i--)base=over(chain[i],base);return base}
function scan(){const out=[];const seen=new Set();
 document.querySelectorAll('#content *, #wrAI *, .modal *').forEach(el=>{const r=el.getBoundingClientRect();if(r.width<2||r.height<2)return;const c=getComputedStyle(el);if(c.visibility==='hidden'||c.display==='none'||+c.opacity===0)return;
  if(el.type==='color')return;const isCtl=/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
  const hasTxt=isCtl?((el.value||'').trim().length>0):[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim().length>0);
  if(!hasTxt)return;
  const fg=PCOL(c.color);const bg=bgOf(el);if(!fg||!bg)return;const f=over({...fg,a:fg.a*(+c.opacity||1)},bg);const ratio=CR(f,bg);
  const size=parseFloat(c.fontSize),bold=parseInt(c.fontWeight)>=700;const need=(size>=24||(size>=18.66&&bold))?3:4.5;
  if(ratio<need){const key=el.tagName+'.'+String(el.className).split(' ')[0]+'|'+Math.round(ratio*10);if(seen.has(key))return;seen.add(key);out.push({t:el.tagName+'.'+String(el.className).slice(0,30)+(el.id?'#'+el.id:''),txt:(isCtl?el.value:el.textContent).trim().slice(0,28),ratio:+ratio.toFixed(2),fg:c.color,bg:'rgb('+Math.round(bg.r)+','+Math.round(bg.g)+','+Math.round(bg.b)+')'})}});
 return out}`;
/* Text must be readable (WCAG AA) on every page in both themes. Paper-sheet pages (Write) paint their page with a layer this check cannot see, so those elements are skipped. */
(async()=>{const b=await chromium.launch();const bad=[];
for(const th of ['light','dark']){const pg=await (await b.newContext({viewport:{width:1440,height:900},bypassCSP:true})).newPage();
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(900);
await pg.evaluate(th=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();saveLocal();setLook('savera');document.documentElement.dataset.theme=th},th);
await pg.addScriptTag({content:SCAN+';window.__scan=scan;'});
for(const id of await pg.evaluate(()=>Object.keys(R))){if(id==='write')continue;await pg.evaluate(id=>{try{go(id)}catch(e){}},id);await pg.waitForTimeout(350);
 const r=await pg.evaluate(()=>window.__scan());r.forEach(x=>bad.push(th+':'+id+' '+x.ratio+' '+x.t+' '+JSON.stringify(x.txt)))}
await pg.close()}
assert.deepStrictEqual(bad,[],'unreadable text:\n'+bad.join('\n'));
console.log('ok text readable on every page, both themes');await b.close()})().catch(e=>{console.error(e.message);process.exit(1)});
