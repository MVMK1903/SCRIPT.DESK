/* The ScriptDesk mark is on every PDF, Excel, script text file and email, and cannot be switched off */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const errs=[];let ok=true;const t=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(x?' '+x:''));if(!c)ok=false};
const pg=await (await b.newContext()).newPage();pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
const r=await pg.evaluate(()=>{const out={};
  // PDF: stand-in library that records what is drawn
  class FakePdf{constructor(){this.texts=[];this.pages=2;this.internal={pageSize:{getWidth:()=>600,getHeight:()=>800}};this.GState=function(o){return o};this.output=()=>new ArrayBuffer(1);this.save=()=>{}}
    getNumberOfPages(){return this.pages}setPage(){}saveGraphicsState(){}restoreGraphicsState(){}setGState(){}setTextColor(){}setFont(){}setFontSize(){}getTextWidth(){return 100}text(t){this.texts.push(t)}}
  window.jspdf={jsPDF:FakePdf};sdPatchPdf();const d=new window.jspdf.jsPDF();d.output('arraybuffer');d.output('arraybuffer');
  out.pdfFooters=d.texts.filter(x=>x===SD_MARK).length;out.pdfDiag=d.texts.filter(x=>x==='ScriptDesk').length;
  const d2=new window.jspdf.jsPDF();d2.save('x.pdf');out.saveStamped=d2.texts.includes(SD_MARK);
  // Excel
  const added=[];window.XLSX={utils:{sheet_add_aoa:(ws,rows)=>added.push(rows)},write:wb=>wb};
  const wb={SheetNames:['A','B'],Sheets:{A:{},B:{}}};const w=xlsxOut(wb);out.xlsxRows=added.length;out.xlsxText=JSON.stringify(added).includes(SD_MARK);out.xlsxProps=w.Props&&w.Props.Comments===SD_MARK;
  // Script files
  const enc=s=>new TextEncoder().encode(s),dec=u=>new TextDecoder().decode(u);
  out.txt=dec(sdMarkFile('a.txt',enc('INT. ROOM')));out.fdx=dec(sdMarkFile('a.fdx',enc('<FinalDraft></FinalDraft>')));out.fountain=dec(sdMarkFile('a.fountain',enc('INT. ROOM')));
  out.twice=dec(sdMarkFile('a.txt',enc(out.txt)))===out.txt;
  out.codes=dec(sdMarkFile('ScriptDesk-backup-codes.txt',enc('codes')));out.json=sdMarkFile('b.json','{"a":1}');
  out.mail0=sdMsg('');out.mail1=sdMsg('Hi');
  return out});
t('PDF footer on every page, once',r.pdfFooters===2,r.pdfFooters);t('PDF diagonal mark on every page',r.pdfDiag===2);t('PDF save() also stamped',r.saveStamped);
t('Excel footer row on every sheet',r.xlsxRows===2&&r.xlsxText);t('Excel file properties carry the mark',r.xlsxProps);
t('text file marked',/Made with ScriptDesk/.test(r.txt));t('Final Draft stays valid XML (comment after root)',/<\/FinalDraft>\s*<!-- Made with ScriptDesk -->/.test(r.fdx));t('Fountain note',/\[\[Made with ScriptDesk\]\]/.test(r.fountain));
t('mark added only once',r.twice);t('backup codes and project backups left alone',r.codes==='codes'&&r.json==='{"a":1}');
t('email text always has the footer',/Made with ScriptDesk$/.test(r.mail0)&&/^Hi\n\n/.test(r.mail1)&&/Made with ScriptDesk$/.test(r.mail1));
t('no page errors',!errs.length,errs.join(' | '));
await b.close();console.log(ok?'PASS watermark':'FAIL watermark');process.exit(ok?0:1)})();
