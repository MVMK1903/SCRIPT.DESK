'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { unlockAccount } = require('../../prototype/support-recovery.cjs');
const { sessionGeneration } = require('../loginlock');
const { receiptMatches } = require('../../prototype/login-session.cjs');
const { loginOtpVerify, loginOtpSend } = require('../loginotp');
const input = { uid:'u1', ticket:'LOCAL-001', operator:'test-operator', identityVerified:true };
const env = { FIRESTORE_EMULATOR_HOST:'127.0.0.1:8082', GCLOUD_PROJECT:'scriptdesk-local-prototype', GOOGLE_CLOUD_PROJECT:'scriptdesk-local-prototype' };
const auth = {uid:'u1',token:{email:'a@b.com',auth_time:1000}};
const call = (fn,data={})=>fn({auth,data});
const code = ()=> /is (\d{6})/.exec(h.mails.at(-1).text)[1];
function lock() { h.store.set('loginOtpLimits/u1',{tries:3,lockedUntil:Date.now()+21600000,generation:1}); }
const audits=()=>[...h.store.entries()].filter(([k])=>k.startsWith('supportRecoveryAudit/'));
test.beforeEach(()=>{h.reset();Object.assign(process.env,env);});
test('recovery refuses a nonlocal database configuration',async()=>{
  lock(); process.env.GCLOUD_PROJECT='other'; await assert.rejects(unlockAccount(input),/restricted/);
  assert.equal(h.store.get('loginOtpLimits/u1').tries,3);assert.equal(audits().length,0);
});
test('recovery requires identity confirmation and valid ticket',async()=>{
  lock();await assert.rejects(unlockAccount({...input,identityVerified:false}),/confirmation/);
  await assert.rejects(unlockAccount({...input,ticket:''}),/ticket/);assert.equal(audits().length,0);
});
test('recovery clears only targeted lock, records audit and rejects old receipts',async()=>{
  lock();h.store.set('loginOtpLimits/u2',{tries:3,lockedUntil:Date.now()+21600000,generation:7});
  const r=await unlockAccount(input);assert.equal(r.unlocked,true);assert.equal(await sessionGeneration('u1'),2);
  await assert.rejects(sessionGeneration('u2'),{code:'resource-exhausted'});
  assert.equal(receiptMatches({email:'a@b.com',expires:Date.now()+10000,generation:1},'a@b.com',2,Date.now()),false);
  const a=h.store.get('supportRecoveryAudit/'+r.auditId);assert.equal(a.ticket,input.ticket);assert.equal(a.operator,input.operator);assert.equal(a.uid,'u1');assert.equal(a.generation,2);
});
test('old email code invalidated; fresh code required and send limit preserved',async()=>{
  await call(loginOtpSend); const old=code(); const sends=h.store.get('loginCodes/u1').sends;
  lock();await unlockAccount(input);assert.deepEqual(h.store.get('loginCodes/u1'),{sends});
  await assert.rejects(call(loginOtpVerify,{code:old}),{code:'deadline-exceeded'});
  await call(loginOtpSend);assert.equal((await call(loginOtpVerify,{code:code()})).ok,true);assert.equal(await sessionGeneration('u1'),2);
});
test('duplicate recovery does not reset counters or create duplicate audit',async()=>{
  lock();const r=await Promise.all([unlockAccount(input),unlockAccount(input)]);
  assert.equal(r.filter(x=>x.unlocked).length,1);assert.equal(audits().length,1);
  assert.equal((await unlockAccount(input)).unlocked,false);assert.equal(await sessionGeneration('u1'),2);
});
