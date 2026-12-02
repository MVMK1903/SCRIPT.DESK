/* A4 sheet pages (costume sheet, art sheet): title block hidden, Fit page shrinks the sheet, 100% restores it. */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const pg=await (await b.newContext({viewport:{width:1440,height:860}})).newPage();const er=[];pg.on('pageerror',x=>er.push(x.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();saveLocal();try{localStorage.removeItem('scriptdesk.wrZoom')}catch(e){}VIEW.apmode='sheet';go('artprops')});await pg.waitForTimeout(1500);
const q=()=>pg.evaluate(()=>{const a=document.querySelector('#content .a4');return a?{w:Math.round(a.getBoundingClientRect().width),az:document.documentElement.style.getPropertyValue('--az'),top:document.querySelector('.top').getBoundingClientRect().height,bar:!!document.querySelector('.a4-zoom')}:null});
const f=await q();await pg.click('.a4-zoom [data-wrzoom="fit"]');await pg.waitForTimeout(300);const a=await q();
await b.close();
const ok=a&&a.bar&&a.top===0&&+a.az<1&&+a.az>=.72&&a.w<794&&f.az===''&&f.w===794&&!er.length;
console.log(ok?'ok A4 sheet fits':'FAIL',JSON.stringify([a,f]),er);process.exit(ok?0:1)})();
