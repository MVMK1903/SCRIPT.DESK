/* A cut-off or slightly broken AI reply is repaired or retried, and spelling variants of one name match. */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const errs=[];let ok=true;const t=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(x?' '+x:''));if(!c)ok=false};
const pg=await (await b.newContext()).newPage();pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1500);
const r=await pg.evaluate(async()=>{const o={};
  o.comma=parseLooseJSON('Sure! {"scenes":[{"id":"a","props":["x","y",]},],}');
  o.cut=parseLooseJSON('{"scenes":[{"id":"s1","props":["bag"]},{"id":"s2","props":["cl');
  o.cutIds=(o.cut.scenes||[]).map(x=>x.id);
  o.none=(()=>{try{parseLooseJSON('no json at all');return 'parsed'}catch(e){return e.code}})();
  // retry: first reply truncated, second fine
  let n=0;const orig=window.aiCall;window.aiCall=async()=>{n++;return n===1?{text:'{"scenes":[{"id":"s1"',truncated:true}:{text:'{"scenes":[{"id":"s1"},{"id":"s2"}]}'}};
  const f=standaloneSampler();o.retry=(await f.json('x')).scenes.length;o.calls=n;
  n=0;window.aiCall=async()=>{n++;return {text:'{"scenes":[{"id":"s1"},{"id":"s2","p":"cu',truncated:true}};
  o.partial=(await f.json('x')).scenes.length;o.calls2=n;
  n=0;window.aiCall=async()=>{n++;return {text:'garbage'}};try{await f.json('x');o.bad='ok'}catch(e){o.bad=e.code;o.calls3=n}
  window.aiCall=orig;
  // names
  P={artists:[{id:'a1',name:'J.P SINGH',aliases:[]},{id:'a2',name:'RAVI',aliases:['RV']}],scenes:[]};
  o.v1=(findArtist('JP SINGH')||{}).id;o.v2=(findArtist('J. P. SINGH')||{}).id;o.v3=(findArtist('ravi')||{}).id;o.v4=findArtist('JP SINGHAL');
  return o});
t('trailing commas tolerated',r.comma&&r.comma.scenes[0].props.length===2);
t('cut-off reply keeps complete scenes',r.cutIds.includes('s1'),JSON.stringify(r.cutIds));
t('non-JSON still reports invalid_json',r.none==='invalid_json');
t('truncated reply is asked again once',r.retry===2&&r.calls===2);
t('second truncation keeps the complete part',r.partial===1&&r.calls2===2);
t('unreadable reply fails after one retry with a clear code',r.bad==='invalid_json'&&r.calls3===2);
t('spelling variants of a name match',r.v1==='a1'&&r.v2==='a1'&&r.v3==='a2'&&r.v4===null);
t('no page errors',!errs.length,errs.join(' | '));
await b.close();console.log(ok?'PASS ai_repair':'FAIL ai_repair');process.exit(ok?0:1)})();
