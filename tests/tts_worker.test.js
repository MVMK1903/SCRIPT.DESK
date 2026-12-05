const {chromium}=require('playwright');
/* Natural voices run in a background worker so the app never freezes while a sentence is made. */
(async()=>{const b=await chromium.launch();const pg=await b.newPage();const er=[];pg.on('pageerror',e=>er.push(e.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(800);const src=await pg.evaluate(()=>TTS_WORKER_SRC);
/* 1. the real worker code, with a stand-in model that takes 800 ms per sentence */
const p2=await b.newPage();require('fs').mkdirSync('/tmp/ttsw',{recursive:true});require('fs').writeFileSync('/tmp/ttsw/blank.html','<!doctype html><title>t</title>');await p2.goto('file:///tmp/ttsw/blank.html');
const w=await p2.evaluate(async src=>{const log=[];
 const fake=`export const KokoroTTS={from_pretrained:async(m,o)=>{o.progress_callback({progress:50});return {generate:async(t,o)=>{const s=Date.now();while(Date.now()-s<800){} return {audio:new Float32Array(240),sampling_rate:24000}}}}}`;
 const wk=new Worker(URL.createObjectURL(new Blob([src],{type:'text/javascript'})));wk.onmessage=e=>log.push(e.data.t+(e.data.data?':'+e.data.data.length:''));
 wk.postMessage({t:'load',url:'data:text/javascript;base64,'+btoa(fake),model:'x'});await new Promise(r=>setTimeout(r,1000));
 let ticks=0;const iv=setInterval(()=>ticks++,50);wk.postMessage({t:'gen',id:1,text:'hi',voice:'v',speed:1});await new Promise(r=>setTimeout(r,1200));clearInterval(iv);wk.terminate();return {log,ticks}},src).catch(e=>({err:e.message}));
/* 2. the app talks to the worker and turns replies into audio; errors fall back */
const a=await pg.evaluate(async()=>{const o={};window.ttsWorker=()=>({postMessage:m=>setTimeout(()=>{const k=m.t==='load'?'load':m.id;const p=TTS.wait.get(k);TTS.wait.delete(k);
   if(m.t==='load')p.res({t:'ready'});else if(m.text==='bad')p.rej(new Error('boom'));else p.res({t:'audio',data:new Float32Array(100),sr:24000})},20)});
 await ttsLoad();o.state=TTS.state;const s=await ttsSynth('Hello there.','bm_george',1);o.len=s.data.length;o.sr=s.sr;
 try{await ttsSynth('bad','bm_george',1)}catch(e){o.err=e.message}return o});
await b.close();
const ok=w.log&&w.log.join()==='prog,ready,audio:240'&&w.ticks>=20&&a.state==='ready'&&a.len===100&&a.sr===24000&&a.err==='boom'&&!er.length;
console.log(ok?'ok tts worker':'FAIL',JSON.stringify({w,a}),er);process.exit(ok?0:1)})();
