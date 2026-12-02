const {chromium}=require('playwright');const zlib=require('zlib'),fs=require('fs');
function png(){const w=40,h=30,raw=Buffer.alloc((w*3+1)*h);for(let y=0;y<h;y++){raw[y*(w*3+1)]=0;for(let x=0;x<w;x++){const o=y*(w*3+1)+1+x*3;raw[o]=200;raw[o+1]=60;raw[o+2]=20}}
const crc=(b)=>{let c,t=[];for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}let r=0xffffffff;for(const x of b)r=t[(r^x)&255]^(r>>>8);return(r^0xffffffff)>>>0};
const ch=(ty,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(ty),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c])};
const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=2;
return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),ch('IHDR',ih),ch('IDAT',zlib.deflateSync(raw)),ch('IEND',Buffer.alloc(0))])}
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1440,height:800}});const pg=await ctx.newPage();const er=[];pg.on('pageerror',x=>er.push(x.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();render()});
const r={};
r.btn=await pg.locator('#bProfile').isVisible();
await pg.click('#bProfile');await pg.waitForSelector('#pfName');
await pg.fill('#pfName','Bhargav Madasu');await pg.selectOption('#pfRole','Director');await pg.fill('#pfStudio','Primeshow Entertainments');await pg.fill('#pfEmail','bad');
await pg.click('#pfSave');r.badEmailBlocked=await pg.locator('#pfName').isVisible();
await pg.fill('#pfEmail','b@example.com');await pg.fill('#pfCity','Hyderabad');await pg.fill('#pfLangs','Telugu, English');
fs.writeFileSync('/tmp/pf.png',png());await pg.setInputFiles('#pfFile','/tmp/pf.png');await pg.waitForTimeout(500);
r.photoShown=await pg.locator('#pfAv img').count();
await pg.click('#pfSave');await pg.waitForTimeout(400);
r.saved=await pg.evaluate(()=>{const p=lsGet('profile');return[p.name,p.role,p.studio,p.photo.slice(0,22)]});
r.avatarImg=await pg.locator('#bProfile img').count();
await pg.reload();await pg.waitForTimeout(1500);await pg.evaluate(()=>document.querySelectorAll('#galock').forEach(x=>x.remove()));
r.afterReload=await pg.locator('#bProfile img').count();
r.newProd=await pg.evaluate(()=>newProject({}).production);
await pg.click('#bProfile');await pg.waitForSelector('#pfName');r.prefill=await pg.inputValue('#pfName');
await pg.screenshot({path:process.env.SHOT||'/tmp/pf.png'});
await pg.click('#pfRm');await pg.click('#pfSave');await pg.waitForTimeout(300);r.removed=await pg.locator('#bProfile img').count();
await b.close();
const ok=r.btn&&r.badEmailBlocked&&r.photoShown===1&&r.saved[0]==='Bhargav Madasu'&&r.saved[1]==='Director'&&r.saved[3]==='data:image/jpeg;base64'&&r.avatarImg===1&&r.afterReload===1&&r.newProd==='Primeshow Entertainments'&&r.prefill==='Bhargav Madasu'&&r.removed===0&&!er.length;
console.log(ok?'ok profile saves, persists, offline':'FAIL',JSON.stringify(r),er);process.exit(ok?0:1)})();
