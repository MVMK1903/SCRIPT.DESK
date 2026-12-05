const {chromium}=require('playwright');
/* Voice typing in Bibo chat: mic hidden without a server, records, posts to /transcribe with the token and language, puts the text in the box. Mic, recorder and server are faked. */
(async()=>{const b=await chromium.launch();const pg=await b.newPage({viewport:{width:1280,height:800}});const er=[];pg.on('pageerror',e=>er.push(e.message));
await pg.addInitScript(()=>{
  navigator.mediaDevices.getUserMedia=async()=>({getTracks:()=>[{stop(){window.__stopped=(window.__stopped||0)+1}}]});
  window.MediaRecorder=class{constructor(s,o){this.mimeType=(o&&o.mimeType)||'audio/webm';this.state='inactive'}static isTypeSupported(t){return /webm/.test(t)}
    start(){this.state='recording'}stop(){this.state='inactive';this.ondataavailable({data:new Blob([new Uint8Array(4000)],{type:this.mimeType})});this.onstop()}};
  const real=window.fetch;window.fetch=async(u,o)=>{if(String(u).endsWith('/transcribe')){window.__req={u:String(u),auth:o.headers.Authorization,lang:o.body.get('lang'),size:o.body.get('audio').size};
    if(window.__fail)return new Response(JSON.stringify({error:{code:'plan',message:'Voice typing is part of ScriptDesk Pro.'}}),{status:402});
    return new Response(JSON.stringify({text:'సీన్ 2 లో నీనా కాస్ట్యూమ్ మార్చు',lang:'te'}),{status:200})}return real(u,o)}});
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(900);
const r={};
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;wrFromProject();saveLocal();go('home');render();bcOpen(true)});
r.hiddenWithoutServer=await pg.evaluate(()=>!document.querySelector('#bcForm .stt'));
await pg.evaluate(()=>{bcOpen(false);window.__STT_FAKE={url:'https://stt.example.com'};lsSet('profile',{name:'B',langs:'Telugu, English'});bcOpen(true)});
r.mic=await pg.isVisible('.stt-mic');r.lang=await pg.$eval('.stt-lang',s=>s.value);
await pg.click('.stt-mic');r.rec=await pg.$eval('.stt-mic',b=>b.dataset.state);
await pg.click('.stt-mic');await pg.waitForTimeout(300);
r.req=await pg.evaluate(()=>window.__req);r.box=await pg.$eval('#bcIn',i=>i.value);r.state=await pg.$eval('.stt-mic',b=>b.dataset.state||'');r.stopped=await pg.evaluate(()=>window.__stopped);
await pg.selectOption('.stt-lang','hi');await pg.evaluate(()=>{window.__fail=1});await pg.click('.stt-mic');await pg.click('.stt-mic');await pg.waitForTimeout(300);
r.fail={lang:await pg.evaluate(()=>window.__req.lang),saved:await pg.evaluate(()=>lsGet('sttLang')),box:await pg.$eval('#bcIn',i=>i.value),toast:await pg.evaluate(()=>document.body.innerText.includes('Voice typing is part of ScriptDesk Pro.'))};
await b.close();
const ok=r.hiddenWithoutServer&&r.mic&&r.lang==='te'&&r.rec==='rec'&&r.req.u==='https://stt.example.com/transcribe'&&r.req.auth==='Bearer test'&&r.req.lang==='te'&&r.req.size===4000&&/నీనా/.test(r.box)&&r.state===''&&r.stopped===1&&r.fail.lang==='hi'&&r.fail.saved==='hi'&&r.fail.box===r.box&&r.fail.toast&&!er.length;
console.log(ok?'ok voice typing':'FAIL',JSON.stringify(r),er);process.exit(ok?0:1)})();
