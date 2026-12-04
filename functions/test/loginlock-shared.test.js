'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const h = require('./helpers');
const { loginOtpSend, loginOtpVerify, loginOtpStatus } = require('../loginotp');
const { totpVerify, totpSetup, totpConfirm, totpDisable, totpNewBackups } = require('../totp');
const call = (fn, data={}, uid='u1') => fn({ data, auth: { uid, token: { email: 'test@example.com', email_verified: true, auth_time: Date.now()/1000, firebase: {sign_in_provider:'password'} } }, rawRequest: {ip:'1.2.3.4'} });
const failure = async (p, code) => { try { await p; } catch(e) { assert.equal(e.code, code); return e; } assert.fail('expected rejection'); };
const secret='JBSWY3DPEHPK3PXP';
const backup='abcde-fghij';
const wrongBackup='zzzzz-zzzzz';
const salt='test-only';
function setup(uid='u1') { h.store.set('totp/'+uid,{ secret, salt, backups:[crypto.createHash('sha256').update(salt+backup.replace('-','')).digest('hex')], lastStep:0, fails:[] }); }
function currentCode() {
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits=[...secret].map(c=>alphabet.indexOf(c).toString(2).padStart(5,'0')).join('');
  const key=Buffer.from(bits.match(/.{8}/g).map(b=>parseInt(b,2)));
  const msg=Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const mac=crypto.createHmac('sha1',key).update(msg).digest(); const off=mac[mac.length-1]&15;
  return String((mac.readUInt32BE(off)&0x7fffffff)%1000000).padStart(6,'0');
}
const status=uid=>call(loginOtpStatus,{},uid);
const wrongEmail=()=> /is (\d{6})/.exec(h.mails.at(-1).text)[1]==='000000'?'111111':'000000';
test.beforeEach(()=>h.reset());
test('mixed email and authenticator/backup failures share three attempts',async()=>{
  setup(); await call(loginOtpSend);
  await failure(call(loginOtpVerify,{code:wrongEmail()}),'permission-denied'); assert.equal((await status()).remainingAttempts,2);
  await failure(call(totpVerify,{code:wrongBackup}),'permission-denied'); assert.equal((await status()).remainingAttempts,1);
  await failure(call(totpVerify,{code:wrongBackup}),'resource-exhausted'); assert.equal((await status()).lockedUntil,Date.now()+21600000);
});
test('valid app and backup codes, email resend and settings changes refused while locked',async()=>{
  setup(); for(let i=0;i<3;i++)await failure(call(totpVerify,{code:wrongBackup}),i===2?'resource-exhausted':'permission-denied');
  await failure(call(totpVerify,{code:currentCode()}),'resource-exhausted');
  await failure(call(totpVerify,{code:backup}),'resource-exhausted');
  await failure(call(loginOtpSend),'resource-exhausted');
  await failure(call(totpDisable,{code:backup}),'resource-exhausted');
  await failure(call(totpNewBackups,{code:backup}),'resource-exhausted');
  await failure(call(totpSetup),'resource-exhausted');
  await failure(call(totpConfirm,{code:currentCode()}),'resource-exhausted');
  assert.equal(h.store.get('totp/u1').backups.length,1);
});
test('after six hours a valid app code passes and backup stays single-use',async()=>{
  setup(); for(let i=0;i<3;i++)await failure(call(totpVerify,{code:wrongBackup}),i===2?'resource-exhausted':'permission-denied');
  h.state.now+=21600000; assert.equal((await status()).remainingAttempts,3);
  assert.equal((await call(totpVerify,{code:currentCode()})).ok,true);
  assert.equal((await call(totpVerify,{code:backup})).ok,true);
  await failure(call(totpVerify,{code:backup}),'permission-denied'); assert.equal((await status()).remainingAttempts,2);
});
test('successful login resets failures; settings proof does not reset login failures',async()=>{
  setup(); await failure(call(totpVerify,{code:wrongBackup}),'permission-denied');
  await call(totpNewBackups,{code:currentCode()}); assert.equal((await status()).remainingAttempts,2);
  h.state.now+=60000; assert.equal((await call(totpVerify,{code:currentCode()})).ok,true); assert.equal((await status()).remainingAttempts,3);
});
test('concurrent failures lock exactly once and other UID stays unaffected',async()=>{
  setup();setup('u2');
  const out=await Promise.allSettled(Array.from({length:8},()=>call(totpVerify,{code:wrongBackup})));
  assert.equal(out.filter(x=>x.status==='rejected'&&x.reason.code==='permission-denied').length,2);
  assert.equal(out.filter(x=>x.status==='rejected'&&x.reason.code==='resource-exhausted').length,6);
  assert.equal((await status('u2')).remainingAttempts,3); assert.equal((await call(totpVerify,{code:backup},'u2')).ok,true);
});
