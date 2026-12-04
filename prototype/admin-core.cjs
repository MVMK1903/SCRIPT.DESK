'use strict';
const crypto = require('node:crypto');
const localRequire = require('node:module').createRequire(require('node:path').join(__dirname, '../functions/package.json'));
const { getFirestore } = localRequire('firebase-admin/firestore');
const { assertLocal, unlockAccount } = require('./support-recovery.cjs');
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const staffName = s => typeof s === 'string' && /^[a-z][a-z0-9-]{2,39}$/.test(s);
const uidOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(s);
const ref = name => getFirestore().doc(`localAdminStaff/${name}`);
const fail = () => new Error('Access denied.');
function seed() { const b = crypto.randomBytes(20); let bits = Array.from(b, x=>x.toString(2).padStart(8,'0')).join(''); return bits.match(/.{5}/g).map(x=>B32[parseInt(x,2)]).join(''); }
function otp(secret, step) { const bits=Array.from(secret,c=>B32.indexOf(c).toString(2).padStart(5,'0')).join(''); const key=Buffer.from(bits.match(/.{8}/g).map(x=>parseInt(x,2)));const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(step));const h=crypto.createHmac('sha1',key).update(b).digest();return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1000000).padStart(6,'0'); }
const pwHash = (pw,salt)=>crypto.scryptSync(pw,salt,32).toString('hex');
const equal = (a,b) => typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
async function createStaff(name, linkedUid) {
  assertLocal(); if(!staffName(name)||!uidOk(linkedUid))throw new Error('Invalid staff login or linked UID.');
  const password=crypto.randomBytes(24).toString('base64url'), secret=seed(), salt=crypto.randomBytes(16).toString('hex');
  const d={enabled:true, role:'recovery', linkedUid, version:crypto.randomUUID(), salt, hash:pwHash(password,salt), secret, lastStep:-1, createdAt:Date.now()};
  await getFirestore().runTransaction(async tx=>{if((await tx.get(ref(name))).exists)throw new Error('Staff login already exists.');tx.set(ref(name),d);});
  return {password,secret};
}
async function revokeStaff(name) { assertLocal(); if(!staffName(name))throw fail();await getFirestore().runTransaction(async tx=>{const d=(await tx.get(ref(name))).data();if(!d)throw fail();tx.update(ref(name),{enabled:false,version:crypto.randomUUID()});}); }
async function authenticate(name,password,code) {
  assertLocal(); if(!staffName(name)||typeof password!=='string'||password.length>128||typeof code!=='string'||!/^\d{6}$/.test(code))throw fail();
  const d=(await ref(name).get()).data();const digest=pwHash(password,d?.salt||'00000000000000000000000000000000');
  if(!d||!d.enabled||d.role!=='recovery'||!equal(digest,d.hash))throw fail();
  const step=Math.floor(Date.now()/30000);let matched=-1;for(let s=step-1;s<=step+1;s++)if(s>=0&&equal(otp(d.secret,s),code))matched=s;
  if(matched<0)throw fail();
  return getFirestore().runTransaction(async tx=>{const current=(await tx.get(ref(name))).data();if(!current?.enabled||current.role!=='recovery'||current.version!==d.version||matched<=current.lastStep)throw fail();tx.update(ref(name),{lastStep:matched});return {name,version:d.version,expires:Date.now()+15*60000};});
}
async function authorize(session,tx=null,target=null) {
  assertLocal(); if(!session||!staffName(session.name)||session.expires<=Date.now())throw fail();
  const d=(await (tx?tx.get(ref(session.name)):ref(session.name).get())).data();
  if(!d?.enabled||d.role!=='recovery'||d.version!==session.version||!uidOk(d.linkedUid)||target===d.linkedUid)throw fail();
  return d;
}
async function listLocked(session) { await authorize(session);const snap=await getFirestore().collection('loginOtpLimits').where('lockedUntil','>',Date.now()).limit(100).get();return snap.docs.map(doc=>({uid:doc.id,lockedUntil:doc.data().lockedUntil})); }
async function recover(session,input) {
  if(!input||!uidOk(input.uid)||input.identityVerified!==true||typeof input.ticket!=='string'||!/^[A-Za-z0-9_-]{3,80}$/.test(input.ticket))throw new Error('Valid ticket and identity confirmation required.');
  await authorize(session,null,input.uid);
  return unlockAccount({uid:input.uid,ticket:input.ticket,operator:'staff:'+session.name,identityVerified:true}, async tx=>{await authorize(session,tx,input.uid);});
}
module.exports={createStaff,revokeStaff,authenticate,authorize,listLocked,recover,otp};
