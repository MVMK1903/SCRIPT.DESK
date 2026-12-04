'use strict';
// Sign-in code: after the password (or Google), the app asks for a one-time code on every sign-in. The code goes to
// the account's own email (Gmail) or comes as an SMS checked by Firebase phone sign-in. Nothing here hands over a key:
// the answer is only "yes, this person holds the mailbox / phone", which the app needs before it opens.
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const logger = require('firebase-functions/logger');
const { getAuth } = require('firebase-admin/auth');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { OPTS, GMAIL_USER, GMAIL_APP_PASSWORD } = require('./config');

const CODE_MINUTES = 5;
const MAX_SENDS = 5;            // codes per account per 15 minutes
const SMS_FRESH_SECONDS = 300;  // the SMS check must be this recent
const { db, signedIn, log, markOtp } = require('./common');
const { MAX_TRIES, LOCK_MS, limitRef, state, details, lockedError, requireUnlocked } = require('./loginlock');
const codeRef = (uid) => db().doc(`loginCodes/${uid}`);
const hash = (salt, code) => crypto.createHash('sha256').update(salt + code).digest();
const mask = (email) => String(email).replace(/^(.)[^@]*(@.*)$/, '$1•••$2');
exports.loginOtpSend = onCall({ ...OPTS, secrets: [GMAIL_USER, GMAIL_APP_PASSWORD] }, async (req) => {
  const tok = signedIn(req); const uid = tok.uid;
  const email = tok.token.email;
  if (!email) throw new HttpsError('failed-precondition', 'This account has no email address.');
  const ref = codeRef(uid);
  const limit = limitRef(uid);
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const salt = crypto.randomBytes(16).toString('hex');
  const info = await db().runTransaction(async tx => {
    const prev = (await tx.get(ref)).data() || {};
    const raw = (await tx.get(limit)).data();
    const now = Date.now();
    const s = state(raw, now), info = details(s, now);
    if (info.lockedUntil) throw lockedError(info);
    const sends = (prev.sends || []).filter(t => now - t < 15 * 60000);
    if (sends.length >= MAX_SENDS) throw new HttpsError('resource-exhausted', 'Too many codes asked for. Wait 15 minutes.', info);
    tx.set(ref, { h: hash(salt, code).toString('hex'), salt, exp: now + CODE_MINUTES * 60000, sends: [...sends, now] });
    tx.set(limit, s);
    return info;
  });
  const mail = nodemailer.createTransport({ service: 'gmail', auth: { user: GMAIL_USER.value(), pass: GMAIL_APP_PASSWORD.value() } });
  await mail.sendMail({
    from: `ScriptDesk <${GMAIL_USER.value()}>`,
    to: email,
    subject: `ScriptDesk sign-in code: ${code}`,
    text: `Your ScriptDesk sign-in code is ${code}\n\nIt works for ${CODE_MINUTES} minutes and only once.\n\nIf you did not just sign in, someone may know your password: change it in ScriptDesk now.`
  });
  await log(uid, 'loginsend', 'email');
  return { to: mask(email), minutes: CODE_MINUTES, ...info };
});

exports.loginOtpVerify = onCall(OPTS, async (req) => {
  const tok = signedIn(req); const uid = tok.uid;
  const code = String((req.data && req.data.code) || '').replace(/\D/g, '');
  const ref = codeRef(uid);
  const limit = limitRef(uid);
  const result = await db().runTransaction(async tx => {
    const d = (await tx.get(ref)).data();
    const raw = (await tx.get(limit)).data();
    const now = Date.now();
    const s = state(raw, now);
    const info = details(s, now);
    if (info.lockedUntil) return { verdict: 'locked', info };
    if (!d || !d.h || !d.salt || now >= d.exp) return { verdict: 'expired', info };
    const ok = code.length === 6 && crypto.timingSafeEqual(hash(d.salt, code), Buffer.from(d.h, 'hex'));
    if (ok) {
      tx.set(ref, { sends: d.sends || [] }); // consume the code; retain the send rate limit
      tx.set(limit, { tries: 0, lockedUntil: 0, generation: s.generation });
      return { verdict: 'ok' };
    }
    const tries = Math.min(MAX_TRIES, s.tries + 1);
    const next = { tries, lockedUntil: tries >= MAX_TRIES ? now + LOCK_MS : 0, generation: s.generation + (tries >= MAX_TRIES ? 1 : 0) };
    tx.set(limit, next);
    if (next.lockedUntil) tx.set(ref, { sends: d.sends || [] }); // invalidate the last code
    return { verdict: next.lockedUntil ? 'new-lock' : 'wrong', info: details(next, now) };
  });
  if (result.verdict === 'expired') throw new HttpsError('deadline-exceeded', 'The code has expired. Send a new one.', result.info);
  if (result.verdict === 'locked') throw lockedError(result.info);
  if (result.verdict === 'new-lock') {
    await log(uid, 'loginlock', 'email');
    throw lockedError(result.info);
  }
  if (result.verdict === 'wrong') {
    await log(uid, 'loginfail', 'email');
    const n = result.info.remainingAttempts;
    throw new HttpsError('permission-denied', `Incorrect verification code. ${n} ${n === 1 ? 'attempt' : 'attempts'} remaining.${n === 1 ? ' One more incorrect attempt will lock your account for 6 hours.' : ''}`, result.info);
  }
  await markOtp(tok);
  await log(uid, 'loginok', 'email');
  return { ok: true };
});

exports.loginOtpStatus = onCall(OPTS, async req => {
  const { uid } = signedIn(req);
  const now = Date.now();
  return details(state((await limitRef(uid).get()).data(), now), now);
});

exports.loginOtpSms = onCall(OPTS, async (req) => {
  const tok = signedIn(req); const uid = tok.uid;
  await requireUnlocked(uid);
  const user = await getAuth().getUser(uid);
  const fresh = Date.now() / 1000 - Number(tok.token.auth_time || 0) <= SMS_FRESH_SECONDS;
  if (!user.phoneNumber || tok.token.phone_number !== user.phoneNumber || tok.token.firebase.sign_in_provider !== 'phone' || !fresh) {
    await log(uid, 'loginfail', 'sms');
    throw new HttpsError('permission-denied', 'Confirm the SMS code first.');
  }
  await markOtp(tok);
  await log(uid, 'loginok', 'sms');
  return { ok: true };
});
