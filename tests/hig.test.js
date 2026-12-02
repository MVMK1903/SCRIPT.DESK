/* Apple HIG checks on an iPhone: 44 pt touch targets, no zoom when a field is tapped, sheets slide up and close with a swipe, ⌘ shortcuts sheet */
const {chromium,devices}=require('playwright');
(async()=>{const b=await chromium.launch();const errs=[];let ok=true;const t=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(x?' '+x:''));if(!c)ok=false};
const pg=await (await b.newContext({...devices['iPhone 13']})).newPage();pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
await pg.evaluate(()=>document.querySelectorAll('#galock').forEach(x=>x.remove()));
for(const p of ['home','breakdown','notes','write']){
  const r=await pg.evaluate(async p=>{P=sampleProject();go(p);await new Promise(r=>setTimeout(r,500));const small=[],zoom=[];
    for(const el of document.querySelectorAll('button,.btn,input,select,textarea')){const cs=getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden')continue;const r=el.getBoundingClientRect();if(r.width<2||r.height<2)continue;
      if(r.height<44||r.width<44)small.push((el.id||el.className||el.tagName)+' '+Math.round(r.width)+'x'+Math.round(r.height));
      if(/INPUT|SELECT|TEXTAREA/.test(el.tagName)&&!/checkbox|radio|range|color/.test(el.type)&&parseFloat(cs.fontSize)<16)zoom.push(el.id||el.className)}
    return {small,zoom}},p);
  t(p+': touch targets at least 44 pt',!r.small.length,r.small.slice(0,5).join(', '));
  t(p+': fields 16 px or larger (no zoom on tap)',!r.zoom.length,r.zoom.join(', '))}
t('⌘ shown on Apple devices',await pg.evaluate(()=>IS_APPLE&&[...document.querySelectorAll('kbd')].every(k=>!/Ctrl/.test(k.textContent))));
await pg.evaluate(()=>shortcutsOpen());await pg.waitForTimeout(600);
const box=await pg.locator('.modal').boundingBox();
const vh=await pg.evaluate(()=>innerHeight);t('sheet sits on the bottom edge',Math.abs(box.y+box.height-vh)<2);
await pg.evaluate(({x,y})=>{const f=(type,yy)=>{const el=document.elementFromPoint(x,y);const tc=new Touch({identifier:1,target:el,clientX:x,clientY:yy});el.dispatchEvent(new TouchEvent(type,{touches:type==='touchend'?[]:[tc],changedTouches:[tc],bubbles:true}))};f('touchstart',y);f('touchmove',y+90);f('touchmove',y+180);f('touchend',y+180)},{x:box.x+box.width/2,y:box.y+20});
await pg.waitForTimeout(600);t('swipe down closes the sheet',await pg.evaluate(()=>!document.getElementById('ov')));
t('no page errors',!errs.length,errs.join(' | '));
await b.close();console.log(ok?'PASS hig':'FAIL hig');process.exit(ok?0:1)})();
