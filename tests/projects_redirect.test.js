/* The Projects page is gone: anything that used to open it opens the scripts shelf, and a new script starts from the shelf */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const errs=[];let ok=true;const t=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(x?' '+x:''));if(!c)ok=false};
const pg=await (await b.newContext({viewport:{width:1280,height:800}})).newPage();pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());if(typeof shelfClose==='function')shelfClose()});
await pg.evaluate(()=>{P=sampleProject();page='projects';render()});await pg.waitForTimeout(600);
t('Projects page redirects to the home page',await pg.evaluate(()=>page==='home'));
t('scripts shelf opens',await pg.isVisible('#shelf'));
t('no Projects list on screen',!(await pg.$('#plist'))&&!(await pg.evaluate(()=>/Write a new script/.test(document.querySelector('#content').textContent))));
t('top button says Scripts',(await pg.textContent('#bProjects')).trim()==='Scripts');
// no script open: still lands on the welcome page, not a Projects page
await pg.evaluate(()=>{shelfClose();P=null;page='slo';render()});await pg.waitForTimeout(300);
t('no script open shows the welcome page',await pg.evaluate(()=>page==='home'&&!document.querySelector('#plist')));
// new script from the shelf
await pg.evaluate(()=>{P=sampleProject();render();shelfOpen()});await pg.waitForTimeout(500);
await pg.click('#shelf [data-sh-act="new"]');await pg.click('.sh-newm [data-sh-act="write"]');await pg.waitForTimeout(800);
t('Write a new script starts a new script',await pg.evaluate(()=>!!P&&P.title==='Untitled script'),await pg.evaluate(()=>P&&P.title));
// opening a script from the shelf lands on Home, Overview
await pg.evaluate(async()=>{P=null;page='write';render();const idx=lsGet('index')||[];window.__id=(idx[0]||{}).id;if(!window.__id){const q=sampleProject();P=q;saveLocal();window.__id=q.id;P=null}page='write';render();await openProject(window.__id)});await pg.waitForTimeout(600);
t('opening a script lands on Home',await pg.evaluate(()=>page==='home'),await pg.evaluate(()=>page));
t('Overview is shown',await pg.evaluate(()=>/Overview/.test(document.querySelector('#content').textContent)));
t('no page errors',!errs.length,errs.join(' | '));
await b.close();console.log(ok?'PASS projects_redirect':'FAIL projects_redirect');process.exit(ok?0:1)})();
