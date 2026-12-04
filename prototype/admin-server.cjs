'use strict';
const http=require('node:http'), fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const localRequire=require('node:module').createRequire(path.join(__dirname,'../functions/package.json'));
const {assertLocal}=require('./support-recovery.cjs');assertLocal();
localRequire('firebase-admin/app').initializeApp({projectId:'scriptdesk-local-prototype'});
const tickets=require('./recovery-tickets.cjs');
const core=require('./admin-core.cjs');const origin='http://127.0.0.1:8770', sessions=new Map();let attempts=[];
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"};
function json(res,status,data,extra={}){res.writeHead(status,{...headers,'Content-Type':'application/json',...extra});res.end(JSON.stringify(data));}
function token(req){const m=/(?:^|;\s*)sd_admin_local=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'');return m?crypto.createHash('sha256').update(m[1]).digest('hex'):'';}
const cookie=(t,age)=>`sd_admin_local=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}`;
async function body(req){let chunks=[],n=0;for await(const b of req){n+=b.length;if(n>8192)throw new Error('Request too large.');chunks.push(b);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
const assets={'/':['admin.html','text/html; charset=utf-8'],'/admin.js':['admin.js','text/javascript; charset=utf-8'],'/admin.css':['admin.css','text/css; charset=utf-8']};
const server=http.createServer(async(req,res)=>{try{
 if(req.headers.host!=='127.0.0.1:8770')return json(res,403,{error:'Access denied.'});
 const url=req.url;
 if(req.method==='GET'&&Object.hasOwn(assets,url)){const [file,type]=assets[url];res.writeHead(200,{...headers,'Content-Type':type});return res.end(fs.readFileSync(path.join(__dirname,file)));}
 if(req.method!=='POST'||req.headers.origin!==origin||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return json(res,403,{error:'Access denied.'});
 const data=await body(req), key=token(req);for(const [k,s] of sessions)if(s.expires<=Date.now())sessions.delete(k);
 if(url==='/api/login'){
  attempts=attempts.filter(t=>Date.now()-t<60000);if(attempts.length>=10)return json(res,429,{error:'Too many sign-in requests. Try again in one minute.'});attempts.push(Date.now());
  const session=await core.authenticate(data.name,data.password,data.code);sessions.delete(key);const raw=crypto.randomBytes(32).toString('hex');sessions.set(crypto.createHash('sha256').update(raw).digest('hex'),session);return json(res,200,{name:session.name},{'Set-Cookie':cookie(raw,900)});
 }
 if(url==='/api/logout'){sessions.delete(key);return json(res,200,{ok:true},{'Set-Cookie':cookie('',0)});}
 const session=sessions.get(key);await core.authorize(session);
 if(url==='/api/session')return json(res,200,{name:session.name});
 if(url==='/api/locked')return json(res,200,{accounts:await core.listLocked(session)});
 if(url==='/api/tickets')return json(res,200,{tickets:await tickets.listTickets(session)});
 if(url==='/api/recover'){const result=await tickets.approveTicket(session,data);return json(res,200,result);}
 return json(res,404,{error:'Not found.'});
 }catch(e){const safe=['Access denied.','Valid ticket and identity confirmation required.','Request too large.','A valid recovery ticket and identity confirmation are required.','Ticket is unavailable or no longer matches an active lockout.'];return json(res,e.message==='Access denied.'?403:400,{error:safe.includes(e.message)?e.message:'Request could not be completed. Check local server configuration.'});}});
server.requestTimeout=15000;server.headersTimeout=10000;server.listen(8770,'127.0.0.1',()=>console.log('ScriptDesk Admin LOCAL ONLY: '+origin));
