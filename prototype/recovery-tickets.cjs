'use strict';
const crypto = require('node:crypto');
const localRequire = require('node:module').createRequire(require('node:path').join(__dirname,'../functions/package.json'));
const {getFirestore} = localRequire('firebase-admin/firestore');
const {HttpsError} = localRequire('firebase-functions/v2/https');
const {limitRef,state} = require('../functions/loginlock');
const {assertLocal,unlockAccount} = require('./support-recovery.cjs');
const {authorize} = require('./admin-core.cjs');
const uidOk = s => typeof s==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(s);
const ticketOk = s => typeof s==='string' && /^SD-[a-f0-9]{32}$/.test(s);
const ticketRef = id => getFirestore().doc('localRecoveryTickets/'+id);
const pointerRef = uid => getFirestore().doc('localRecoveryTicketPointers/'+uid);
const error = () => new Error('Ticket is unavailable or no longer matches an active lockout.');
const urgencyRank = {normal:1,urgent:2,critical:3};
const reasons = new Set(['shoot','deadline','revision','meeting','otp','other']);
function validated(input) {
  const urgency=input?.urgency, reason=input?.reason, message=typeof input?.message==='string'?input.message.trim():'';
  if(!Object.hasOwn(urgencyRank,urgency)||!reasons.has(reason)||message.length<20||message.length>1000)
    throw new HttpsError('invalid-argument','Choose an urgency and reason, and enter a message of 20 to 1000 characters.');
  return {urgency,reason,message};
}
function account(auth) {
  if(!auth||!uidOk(auth.uid)||auth.token?.email_verified!==true||typeof auth.token.email!=='string'||auth.token.email.length>320||!auth.token.email.includes('@'))
    throw new HttpsError('unauthenticated','Verify your account first.');
  return auth.uid;
}
const view = (id,d) => ({ticket:id,uid:d.uid,createdAt:d.createdAt,lockedUntil:d.lockedUntil,status:d.status,urgency:d.urgency||'normal',reason:d.reason||'',message:d.message||'',email:d.email||'',detailsComplete:!!d.message&&reasons.has(d.reason)&&Object.hasOwn(urgencyRank,d.urgency)});
const customerView = (id,d,status=d.status) => ({ticket:id,status,createdAt:d.createdAt,approvedAt:d.approvedAt||0});
async function requestRecovery(auth,input) {
  assertLocal();
  const uid=account(auth), fields=validated(input), db=getFirestore(), ptr=pointerRef(uid), id='SD-'+crypto.randomBytes(16).toString('hex');
  return db.runTransaction(async tx=>{
    const raw=(await tx.get(limitRef(uid))).data(), p=(await tx.get(ptr)).data();
    const now=Date.now(), s=state(raw,now);
    if(s.lockedUntil<=now)throw new HttpsError('failed-precondition','No active account lockout. Check account status.');
    if(p?.generation===s.generation){
      if(!ticketOk(p.ticket))throw new HttpsError('internal','Recovery request unavailable.');
      const old=(await tx.get(ticketRef(p.ticket))).data();
      if(!old||old.uid!==uid||old.generation!==s.generation||old.status!=='pending')throw new HttpsError('internal','Recovery request unavailable.');
      if(!view(p.ticket,old).detailsComplete){tx.update(ticketRef(p.ticket),{...fields,email:auth.token.email});return customerView(p.ticket,old);}
      return customerView(p.ticket,old);
    }
    const d={uid,generation:s.generation,lockedUntil:s.lockedUntil,status:'pending',createdAt:now,email:auth.token.email,...fields};
    tx.set(ticketRef(id),d);tx.set(ptr,{ticket:id,generation:s.generation});return customerView(id,d);
  });
}
async function recoveryStatus(auth){
  assertLocal();const uid=account(auth);
  return getFirestore().runTransaction(async tx=>{
    const p=(await tx.get(pointerRef(uid))).data();
    const raw=(await tx.get(limitRef(uid))).data();
    if(!p||!ticketOk(p.ticket))return {status:'none'};
    const d=(await tx.get(ticketRef(p.ticket))).data(), now=Date.now(), s=state(raw,now);
    if(!d||d.uid!==uid||d.generation!==p.generation)return {status:'none'};
    if(d.status==='approved'&&s.lockedUntil===0&&s.generation===d.generation+1)return customerView(p.ticket,d);
    if(d.status==='pending'&&s.lockedUntil>now&&s.generation===d.generation&&s.lockedUntil===d.lockedUntil)return {...customerView(p.ticket,d),detailsComplete:view(p.ticket,d).detailsComplete};
    return {status:'none'};
  });
}
async function listTickets(session){
  assertLocal();await authorize(session);
  const snap=await getFirestore().collection('localRecoveryTickets').where('status','==','pending').limit(100).get();
  const out=[];
  for(const doc of snap.docs){const d=doc.data();if(!uidOk(d.uid))continue;const now=Date.now(),s=state((await limitRef(d.uid).get()).data(),now);if(s.lockedUntil>now&&s.generation===d.generation&&s.lockedUntil===d.lockedUntil)out.push(view(doc.id,d));}
  return out.sort((a,b)=>(urgencyRank[b.urgency]||0)-(urgencyRank[a.urgency]||0)||a.createdAt-b.createdAt);
}
async function approveTicket(session,input){
  assertLocal();
  if(!input||!ticketOk(input.ticket)||input.identityVerified!==true)throw new Error('A valid recovery ticket and identity confirmation are required.');
  await authorize(session);
  const ref=ticketRef(input.ticket), initial=(await ref.get()).data();
  if(!initial||!uidOk(initial.uid)||initial.status!=='pending')throw error();
  const uid=initial.uid;
  // Existing helper performs the lockout and audit write. Both ticket and staff are checked in the same transaction.
  return unlockAccount({uid,ticket:input.ticket,operator:'staff:'+session.name,identityVerified:true},async tx=>{
    await authorize(session,tx,uid);
    const d=(await tx.get(ref)).data();
    const p=(await tx.get(pointerRef(uid))).data();
    const now=Date.now(),s=state((await tx.get(limitRef(uid))).data(),now);
    if(!d||d.uid!==uid||d.status!=='pending'||!view(input.ticket,d).detailsComplete||d.generation!==s.generation||d.lockedUntil!==s.lockedUntil||s.lockedUntil<=now||p?.ticket!==input.ticket||p.generation!==s.generation)throw error();
  },(tx,result,now)=>{
    tx.update(ref,{status:'approved',approvedAt:now,approvedBy:'staff:'+session.name,auditId:result.auditId});
  });
}
module.exports={requestRecovery,recoveryStatus,listTickets,approveTicket};
