'use strict';
// Account-level sign-in OTP failures. This record is server-only and independent of code expiry.
const { HttpsError } = require('firebase-functions/v2/https');
const { getFirestore } = require('firebase-admin/firestore');
const MAX_TRIES = 3;
const LOCK_MS = 6 * 60 * 60 * 1000;
const limitRef = uid => getFirestore().doc(`loginOtpLimits/${uid}`);
function state(data, now) {
  const d = data || {};
  const generation = Number.isSafeInteger(d.generation) && d.generation >= 0 ? d.generation : 0;
  if (d.lockedUntil && d.lockedUntil <= now) return { tries: 0, lockedUntil: 0, generation };
  return { tries: Math.min(MAX_TRIES, Math.max(0, Number(d.tries) || 0)), lockedUntil: Number(d.lockedUntil) || 0, generation };
}
function details(s, now) {
  return { maxAttempts: MAX_TRIES, remainingAttempts: s.lockedUntil > now ? 0 : MAX_TRIES - s.tries, lockedUntil: s.lockedUntil > now ? s.lockedUntil : 0, serverNow: now };
}
function lockedError(info) {
  return new HttpsError('resource-exhausted', 'Account temporarily locked for security. Contact Support if you need urgent access.', info);
}
async function requireUnlocked(uid) {
  const now = Date.now();
  const s = state((await limitRef(uid).get()).data(), now);
  const info = details(s, now);
  if (info.lockedUntil) throw lockedError(info);
  return info;
}
async function sessionGeneration(uid) {
  const raw = (await limitRef(uid).get()).data();
  const now = Date.now(), s = state(raw, now), info = details(s, now);
  if (info.lockedUntil) throw lockedError(info);
  return s.generation;
}
module.exports = { MAX_TRIES, LOCK_MS, limitRef, state, details, lockedError, requireUnlocked, sessionGeneration };
