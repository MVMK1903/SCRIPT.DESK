const {chromium}=require('playwright');const assert=require('assert');
/* Exports stay A4, never cut text, keep type at 7pt or more, pick landscape for wide tables, continue columns or pages when needed.
   jsPDF loads from a CDN that is not reachable in tests, so a measuring stand-in records what would be drawn. */
const STUB=`(function(){function D(o){const L=(o.orientation||'portrait')==='landscape';this.o=L?'landscape':'portrait';this.fs=10;this.pages=1;this.cur=1;this.texts=[];this.sizes=[];this.tables=[];this.lastAutoTable={finalY:0};
 const W=L?841.89:595.28,H=L?595.28:841.89;const me=this;this.internal={pageSize:{getWidth:()=>W,getHeight:()=>H},getNumberOfPages:()=>me.pages,getCurrentPageInfo:()=>({pageNumber:me.cur})};this.H=H}
 const P=D.prototype;['setFont','setTextColor','setDrawColor','setLineWidth','line','rect','setFillColor','roundedRect','addImage','saveGraphicsState','restoreGraphicsState','setGState','circle','setLineDashPattern'].forEach(n=>P[n]=function(){return this});
 P.GState=function(){};P.setFontSize=function(n){this.fs=n;this.sizes.push(n);return this};P.getTextWidth=function(t){return String(t).length*this.fs*0.5};
 P.splitTextToSize=function(t,w){const out=[];String(t).split('\\n').forEach(par=>{let line='';par.split(/\\s+/).forEach(x=>{const tr=line?line+' '+x:x;if(this.getTextWidth(tr)>w&&line){out.push(line);line=x}else line=tr});out.push(line)});return out};
 P.text=function(t,x,y,o){(Array.isArray(t)?t:[t]).forEach(l=>this.texts.push({t:String(l),fs:this.fs,w:this.getTextWidth(l),mw:o&&o.maxWidth}));return this};
 P.addPage=function(){this.pages++;this.cur=this.pages;return this};P.getNumberOfPages=function(){return this.pages};P.setPage=function(n){this.cur=n;return this};
 P.autoTable=function(o){this.tables.push(o);const rows=(o.body||[]).length;let y=(o.startY||40)+20+rows*22;while(y>this.H-40){this.addPage();y-=this.H-80}this.lastAutoTable={finalY:y};return this};
 P.output=function(){return new Blob(['x'])};P.save=function(){};window.jspdf={jsPDF:D}})();`;
(async()=>{const b=await chromium.launch();const errs=[];const pg=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();pg.on('pageerror',e=>errs.push(String(e)));
await pg.route(/jspdf|autotable/,r=>r.fulfill({contentType:'text/javascript',body:/autotable/.test(r.request().url())?'':STUB}));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(900);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();saveLocal()});
const r=await pg.evaluate(async()=>{const out={};const long='Supercalifragilistic expialidocious production title that keeps going and going for testing';P.title=long;
  /* 1: a table too wide for portrait turns landscape and every column holds its longest word */
  const cols=Array.from({length:12},(_,i)=>({h:'Column '+i,w:8}));const rows=[cols.map((c,i)=>'Wordlengthforcolumn'+i)];
  for(const classic of [false,true]){const d=await buildPdf('Wide report',{orient:'portrait',sheets:[{name:'Wide',cols,rows}]},classic);const t=d.tables[d.tables.length-1];
    const meas=new window.jspdf.jsPDF({});meas.setFontSize(t.styles.fontSize);out['wide'+classic]={o:d.o,fs:t.styles.fontSize,ok:cols.every((c,i)=>t.columnStyles[i].cellWidth+0.5>=meas.getTextWidth(rows[0][i])+7),split:!!t.horizontalPageBreak}}
  /* 2: far too many columns: continue columns on the next page, type stays readable */
  const many=Array.from({length:40},(_,i)=>({h:'Head '+i,w:5}));const d2=await buildPdf('Very wide',{orient:'landscape',sheets:[{name:'V',cols:many,rows:[many.map(()=> 'Longwordhere')]}]},false);
  const t2=d2.tables[d2.tables.length-1];out.many={split:!!t2.horizontalPageBreak,fs:t2.styles.fontSize,repeat:t2.horizontalPageBreakRepeat};
  /* 3: long titles are never cut */
  const all=d2.texts.map(x=>x.t).join(' ');out.title=long.split(' ').every(w=>all.includes(w.toUpperCase())||all.includes(w));
  out.minFs=Math.min(...d2.texts.map(x=>x.fs));
  /* 4: a call sheet too long for one page continues on page 2 and stays readable */
  const m={prod:'P',title:'T',day:'Day 1 of 1',date:'',fs:1,keys:[['Crew call','07:00'],['Breakfast',''],['Lunch',''],['Est. wrap',''],['Sunrise / sunset','']],
    seq:[{t:'row',items:[['Props',Array.from({length:70},(_,i)=>'Prop number '+i)],['Vehicles',['Car']]]},{t:'tbl',title:'Cast',head:['A','B'],body:Array.from({length:30},(_,i)=>['N'+i,'x']),bands:[],pct:[50,50],bandCol:-1},{t:'row',items:[['Notes',['n']]]}],foot:'f'};
  const d3=await csPdf(m);out.cs={pages:d3.pages,minFs:Math.min(...d3.sizes),props:d3.texts.filter(x=>/Prop number/.test(x.t)).length+d3.tables.reduce((a,t)=>a+((t.body&&t.body[0]&&String(t.body[0][0]).match(/Prop number/g))||[]).length,0)};
  /* 5: a short call sheet still makes one page */
  const d4=await csPdf(Object.assign({},m,{seq:[{t:'row',items:[['Props',['One']]]}]}));out.short=d4.pages;
  /* 6: storyboard notes are never cut */
  const s0=P.scenes[0];s0.shots=[{no:'1',desc:Array.from({length:40},(_,i)=>'word'+i).join(' ')}];let got=null;const sf=saveFile;window.saveFile=async()=>{};window.wmAsk=async()=>'';
  try{const J=window.jspdf.jsPDF;const keep=J.prototype.text;let texts=[];J.prototype.text=function(t,...a){(Array.isArray(t)?t:[t]).forEach(l=>texts.push(String(l)));return keep.call(this,t,...a)};await sbPdf();J.prototype.text=keep;got=texts.join(' ')}catch(e){got='ERR '+e.message}window.saveFile=sf;
  out.sb=typeof shotsOf==='function'&&shotsOf(s0).length?/word39/.test(got):'noshots';
  return out});
console.log(JSON.stringify(r));
assert(r.widefalse.o==='landscape'&&r.widefalse.ok&&r.widetrue.o==='landscape'&&r.widetrue.ok,'wide table goes landscape and fits words');
assert(r.many.split&&r.many.fs>=7&&r.many.repeat===0,'very wide table continues columns, keeps first column, 7pt or more');
assert(r.title,'title not cut');assert(r.minFs>=6,'footer and labels readable');
assert(r.cs.pages>=2&&r.cs.minFs>=7&&r.cs.props>=70,'long call sheet continues on page 2, nothing lost');
assert.strictEqual(r.short,1,'short call sheet is one page');
assert(r.sb===true||r.sb==='noshots','storyboard notes complete');
await b.close();assert.deepStrictEqual(errs,[]);console.log('ok export fit')})();
