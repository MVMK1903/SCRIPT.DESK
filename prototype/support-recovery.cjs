'use strict';
// Internal local support operation. Not a callable endpoint. Never import into a public handler.
const crypto = require('node:crypto');
const localRequire = require('node:module').createRequire(require('node:path').join(__dirname, '../functions/package.json'));
const { getFirestore } = localRequire('firebase-admin/firestore');
const { limitRef, state } = require('../functions/loginlock');
function assertLocal() {
  if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8182' ||
      process.env.GCLOUD_PROJECT !== 'scriptdesk-local-prototype' ||
      process.env.GOOGLE_CLOUD_PROJECT !== 'scriptdesk-local-prototype') {
    throw new Error('Support recovery is restricted to the ScriptDesk local emulator.');
  }
}
async function unlockAccount({ uid, ticket, operator, identityVerified }, authorizeInTransaction = null, completeInTransaction = null) {
  assertLocal();
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new Error('Invalid account UID.');
  if (typeof ticket !== 'string' || !/^[A-Za-z0-9_-]{3,80}$/.test(ticket)) throw new Error('A valid support ticket reference is required.');
  if (typeof operator !== 'string' || !operator.trim() || operator.length > 128 || identityVerified !== true) throw new Error('Operator and identity verification confirmation required.');
  const db = getFirestore();
  const limit = limitRef(uid), code = db.doc(`loginCodes/${uid}`);
  const auditId = crypto.randomUUID();
  const audit = db.doc(`supportRecoveryAudit/${auditId}`);
  return db.runTransaction(async tx => {
    if (authorizeInTransaction) await authorizeInTransaction(tx);
    const raw = (await tx.get(limit)).data();
    const previousCode = (await tx.get(code)).data() || {};
    const now = Date.now(), s = state(raw, now);
    if (s.lockedUntil <= now) return { unlocked: false, reason: 'not-locked' };
    const generation = s.generation + 1;
    tx.set(limit, { tries: 0, lockedUntil: 0, generation });
    // Invalidate any previously sent email code, while retaining delivery throttling.
    tx.set(code, { sends: previousCode.sends || [] });
    tx.set(audit, { action: 'support-unlock', uid, ticket, operator, identityVerified: true,
      at: now, previousLockedUntil: s.lockedUntil, generation });
    const result = { unlocked: true, auditId, generation };
    if (completeInTransaction) completeInTransaction(tx,result,now);
    return result;
  });
}
module.exports = { assertLocal, unlockAccount };
