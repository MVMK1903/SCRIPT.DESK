'use strict';
// ScriptDesk subscriptions with Razorpay: Pro (1 script, 2 team members) and Ultra Pro (3 scripts, 5 team members),
// each monthly or yearly.
//
// The plan lives only on the server, in profiles/{uid}.bill, which the database rules stop every app from writing. The app
// reads it to decide what is open. Every new account gets a 7-day trial with no card, with 3 free
// document downloads (counted here, so they cannot be reset on the device). Subscribing during the trial sets
// up the payment mandate now and charges from the day the trial ends. After the trial or a lapsed subscription, the app
// keeps scripts open to read and download; only writing and Bibo need Pro.
//
// Razorpay docs used: Subscriptions API (POST /v1/subscriptions, GET /v1/subscriptions/:id, POST .../cancel,
// PATCH /v1/subscriptions/:id, GET /v1/invoices?subscription_id=), checkout verification
// hmac_sha256(payment_id + "|" + subscription_id, key_secret), and webhooks signed with hmac_sha256(raw body, webhook secret).
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const logger = require('firebase-functions/logger');
const crypto = require('crypto');
const { OPTS, RZP_KEY_ID, RZP_KEY_SECRET, RZP_WEBHOOK_SECRET, RZP_PLAN_PRO_MONTH, RZP_PLAN_PRO_YEAR, RZP_PLAN_ULTRA_MONTH, RZP_PLAN_ULTRA_YEAR } = require('./config');
const { db, signedIn } = require('./common');

const DAY = 86400000;
const TRIAL_DAYS = 7;
const FREE_DOWNLOADS = 3;    // during the trial and after it, until the person subscribes
const GRACE_DAYS = 3;          // a failed renewal keeps Pro open this long while Razorpay retries
const CYCLES = { month: 120, year: 10 }; // ten years; the person can cancel any time
const API = 'https://api.razorpay.com/v1';
const KEYS = [RZP_KEY_ID, RZP_KEY_SECRET];
const prof = (uid) => db().doc(`profiles/${uid}`);
const PLAN_IDS = () => ({ pro: { month: RZP_PLAN_PRO_MONTH.value(), year: RZP_PLAN_PRO_YEAR.value() }, ultra: { month: RZP_PLAN_ULTRA_MONTH.value(), year: RZP_PLAN_ULTRA_YEAR.value() } });
const planId = (tier, period) => PLAN_IDS()[tier][period];
// which plan a Razorpay plan id is; an unknown id counts as Pro monthly
function planOf(id) {
  const ids = PLAN_IDS();
  for (const tier of ['pro', 'ultra']) for (const period of ['month', 'year']) if (id && ids[tier][period] === id) return { tier, period };
  return { tier: 'pro', period: 'month' };
}
function choice(d) {
  const tier = d && d.tier, period = d && d.period;
  if (tier !== 'pro' && tier !== 'ultra') throw new HttpsError('invalid-argument', 'Choose Pro or Ultra Pro.');
  if (period !== 'month' && period !== 'year') throw new HttpsError('invalid-argument', 'Choose monthly or yearly.');
  return { tier, period };
}

// What the app is told: plain fields, never a key or a payment detail.
function view(b, now = Date.now()) {
  b = b || {};
  const end = b.periodEnd || 0;
  let pro = false;
  if (b.status === 'trial') pro = now < (b.trialEnds || 0);
  else if (b.status === 'authenticated') pro = true; // subscribed during the trial; the first charge is on its way
  else if (b.status === 'active') pro = !end || now < end + GRACE_DAYS * DAY;
  else if (b.status === 'pending') pro = now < Math.max(end, b.failedAt || 0) + GRACE_DAYS * DAY;
  else if (b.status === 'cancelled' || b.status === 'completed') pro = now < end;
  return {
    status: b.status || 'none', pro, tier: b.tier || 'pro', period: b.period || null, switchTo: b.switchTo || null, trialEnds: b.trialEnds || null, periodEnd: end || null,
    chargeAt: b.chargeAt || null, cancelAtEnd: !!b.cancelAtEnd, checkedAt: now,
    freeDownloadsLeft: Math.max(0, FREE_DOWNLOADS - (b.freeDownloads || 0))
  };
}

async function rzp(method, path, body) {
  const auth = Buffer.from(`${RZP_KEY_ID.value()}:${RZP_KEY_SECRET.value()}`).toString('base64');
  const r = await fetch(API + path, {
    method, headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    logger.warn('razorpay error', { path: path.split('?')[0].replace(/sub_\w+/, 'sub_*'), status: r.status, code: j && j.error && j.error.code });
    throw new HttpsError('unavailable', 'The payment service did not answer. Try again in a minute.');
  }
  return j;
}

// The account's plan, starting the trial the first time it is asked for.
async function billOf(uid) {
  const ref = prof(uid);
  return db().runTransaction(async (tx) => {
    const d = await tx.get(ref);
    const p = d.exists ? d.data() : {};
    if (p.bill) return p.bill;
    const bill = { status: 'trial', trialEnds: Date.now() + TRIAL_DAYS * DAY, updated: Date.now() };
    if (d.exists) tx.update(ref, { bill, plan: 'trial' });
    else tx.set(ref, { plan: 'trial', prefs: {}, createdAt: Date.now(), bill });
    return bill;
  });
}
async function saveBill(uid, bill) {
  const v = view(bill);
  await prof(uid).update({ bill, plan: v.pro ? (bill.status === 'trial' ? 'trial' : 'pro') : 'free' });
  return v;
}
// Copy what Razorpay says about the subscription onto the account.
function merge(bill, s, at) {
  const pl = planOf(s.plan_id);
  const out = { ...bill, subId: s.id, status: s.status, tier: pl.tier, period: pl.period, updated: Date.now(), lastEventAt: at || bill.lastEventAt || 0 };
  if (s.current_end) out.periodEnd = s.current_end * 1000;
  out.chargeAt = s.charge_at ? s.charge_at * 1000 : null;
  if (s.status === 'pending' && bill.status !== 'pending') out.failedAt = Date.now();
  if (s.status === 'authenticated' && bill.trialEnds) out.periodEnd = Math.max(out.periodEnd || 0, bill.trialEnds);
  if (s.status === 'cancelled' || s.status === 'completed') out.cancelAtEnd = false;
  delete out.pendingSubId;
  return out;
}

exports.subStatus = onCall(OPTS, async (req) => view(await billOf(signedIn(req).uid)));

// A subscriber downloads freely. Anyone else (on the trial, or after it) uses one of FREE_DOWNLOADS, counted once each.
exports.useDownload = onCall(OPTS, async (req) => {
  const { uid } = signedIn(req);
  await billOf(uid);
  return db().runTransaction(async (tx) => {
    const d = await tx.get(prof(uid));
    const bill = (d.exists && d.data().bill) || {};
    const v = view(bill);
    if (v.pro && bill.status !== 'trial') return { ok: true, unlimited: true };
    const used = bill.freeDownloads || 0;
    if (used >= FREE_DOWNLOADS) return { ok: false, left: 0 };
    tx.update(prof(uid), { bill: { ...bill, freeDownloads: used + 1 } });
    return { ok: true, left: FREE_DOWNLOADS - used - 1 };
  });
});

// Start a subscription. Returns the id Razorpay Checkout needs; nothing is charged until the person pays there.
exports.subCreate = onCall({ ...OPTS, secrets: KEYS }, async (req) => {
  const { uid } = signedIn(req);
  const { tier, period } = choice(req.data);
  const pid = planId(tier, period);
  if (!pid) throw new HttpsError('failed-precondition', 'Payments are not set up yet.');
  const bill = await billOf(uid);
  if (['active', 'authenticated', 'pending'].includes(bill.status) && bill.subId) throw new HttpsError('already-exists', 'You already have a subscription. Manage it from Plan and billing.');
  const now = Date.now();
  if (bill.pendingSubId && bill.pendingPlan === pid && now - (bill.pendingAt || 0) < 30 * 60000) return { subId: bill.pendingSubId, keyId: RZP_KEY_ID.value() };
  const body = { plan_id: pid, total_count: CYCLES[period], quantity: 1, customer_notify: 1, notes: { uid } };
  if (bill.status === 'trial' && bill.trialEnds > now + 5 * 60000) body.start_at = Math.floor(bill.trialEnds / 1000); // charge from the end of the trial
  const s = await rzp('POST', '/subscriptions', body);
  await prof(uid).update({ bill: { ...bill, pendingSubId: s.id, pendingPlan: pid, pendingAt: now } });
  logger.info('subscription started', { uid, tier, period });
  return { subId: s.id, keyId: RZP_KEY_ID.value() };
});

// Checkout came back: check its signature with our own subscription id, then read the subscription from Razorpay.
exports.subVerify = onCall({ ...OPTS, secrets: KEYS }, async (req) => {
  const { uid } = signedIn(req);
  const d = req.data || {};
  const pay = String(d.paymentId || ''), sig = String(d.signature || '');
  if (!/^pay_\w{6,40}$/.test(pay) || !/^[a-f0-9]{64}$/.test(sig)) throw new HttpsError('invalid-argument', 'That payment reply is not valid.');
  const bill = await billOf(uid);
  const subId = bill.pendingSubId || bill.subId;
  if (!subId) throw new HttpsError('failed-precondition', 'No subscription is waiting for payment.');
  const want = crypto.createHmac('sha256', RZP_KEY_SECRET.value()).update(`${pay}|${subId}`).digest();
  const got = Buffer.from(sig, 'hex');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) {
    logger.warn('subscription signature mismatch', { uid });
    throw new HttpsError('permission-denied', 'The payment could not be confirmed. If money was taken, it is refunded automatically.');
  }
  const s = await rzp('GET', `/subscriptions/${subId}`);
  return saveBill(uid, merge(bill, s));
});

// Cancel: a subscription that has started stays open to the end of the paid period; one set up during the trial stops now.
exports.subCancel = onCall({ ...OPTS, secrets: KEYS }, async (req) => {
  const { uid } = signedIn(req);
  const bill = await billOf(uid);
  if (!bill.subId || !['active', 'authenticated', 'pending'].includes(bill.status)) throw new HttpsError('failed-precondition', 'There is no subscription to cancel.');
  const now = bill.status === 'authenticated';
  const s = await rzp('POST', `/subscriptions/${bill.subId}/cancel`, { cancel_at_cycle_end: now ? 0 : 1 });
  if (now) return saveBill(uid, { ...bill, status: 'trial', subId: null, tier: 'pro', period: null, chargeAt: null, cancelAtEnd: false, updated: Date.now() });
  return saveBill(uid, { ...merge(bill, s), status: s.status === 'cancelled' ? 'cancelled' : bill.status, cancelAtEnd: true });
});

// Another plan or period (Pro <-> Ultra Pro, monthly <-> yearly), from the next renewal. Razorpay cannot change a UPI
// Autopay or e-mandate subscription; then the person cancels and subscribes to the other plan when this one ends.
exports.subChange = onCall({ ...OPTS, secrets: KEYS }, async (req) => {
  const { uid } = signedIn(req);
  const { tier, period } = choice(req.data);
  const bill = await billOf(uid);
  if (!bill.subId || bill.status !== 'active') throw new HttpsError('failed-precondition', 'Only an active subscription can switch.');
  if ((bill.tier || 'pro') === tier && bill.period === period) return view(bill);
  try {
    await rzp('PATCH', `/subscriptions/${bill.subId}`, { plan_id: planId(tier, period), remaining_count: CYCLES[period], schedule_change_at: 'cycle_end', customer_notify: 1 });
  } catch (e) {
    throw new HttpsError('failed-precondition', 'This payment method cannot switch plans. Cancel, then subscribe to the other plan when this period ends.');
  }
  return saveBill(uid, { ...bill, switchTo: { tier, period }, updated: Date.now() });
});

// Receipts for this account's subscription.
exports.subInvoices = onCall({ ...OPTS, secrets: KEYS }, async (req) => {
  const { uid } = signedIn(req);
  const bill = await billOf(uid);
  const sid = bill.subId || bill.pendingSubId;
  if (!sid) return { items: [] };
  const r = await rzp('GET', `/invoices?subscription_id=${encodeURIComponent(sid)}&count=24`);
  const items = (r.items || []).map((i) => ({ id: i.id, at: (i.paid_at || i.issued_at || i.date || 0) * 1000, amount: i.amount_paid || i.amount || 0, status: i.status, url: /^https:\/\//.test(i.short_url || '') ? i.short_url : null }));
  return { items };
});

// Razorpay tells the server about renewals, failures and cancellations. Signed with the webhook secret over the raw body;
// each event is handled once; an older event never overwrites a newer one.
const EVENTS = new Set(['subscription.authenticated', 'subscription.activated', 'subscription.charged', 'subscription.pending', 'subscription.halted', 'subscription.cancelled', 'subscription.completed', 'subscription.paused', 'subscription.resumed', 'subscription.updated']);
exports.rzpWebhook = onRequest({ ...OPTS, secrets: [RZP_WEBHOOK_SECRET] }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).send('POST only'); return; }
  const raw = req.rawBody;
  const sig = String(req.get('x-razorpay-signature') || '');
  const want = crypto.createHmac('sha256', RZP_WEBHOOK_SECRET.value()).update(raw || '').digest();
  const got = /^[a-f0-9]{64}$/.test(sig) ? Buffer.from(sig, 'hex') : Buffer.alloc(0);
  if (!raw || got.length !== want.length || !crypto.timingSafeEqual(got, want)) { logger.warn('webhook signature mismatch'); res.status(401).send('bad signature'); return; }
  let ev;
  try { ev = JSON.parse(raw.toString('utf8')); } catch (e) { res.status(400).send('bad json'); return; }
  if (!EVENTS.has(ev.event)) { res.status(200).send('ignored'); return; }
  const s = ev.payload && ev.payload.subscription && ev.payload.subscription.entity;
  const uid = s && s.notes && typeof s.notes.uid === 'string' && /^[\w-]{1,128}$/.test(s.notes.uid) ? s.notes.uid : null;
  if (!s || !uid) { res.status(200).send('no account'); return; }
  const id = String(req.get('x-razorpay-event-id') || crypto.createHash('sha256').update(raw).digest('hex')).slice(0, 80);
  const at = Number(ev.created_at || 0);
  await db().runTransaction(async (tx) => {
    const seen = db().doc(`rzpEvents/${id}`);
    const [first, d] = [await tx.get(seen), await tx.get(prof(uid))]; // every read before any write
    if (first.exists) return;
    tx.set(seen, { at: Date.now(), event: ev.event, uid });
    const bill = (d.exists && d.data().bill) || {};
    if ((bill.subId || bill.pendingSubId) && bill.subId !== s.id && bill.pendingSubId !== s.id) return; // not this account's current one
    if (at && bill.lastEventAt && at < bill.lastEventAt) return;
    const nb = merge(bill, s, at);
    if (ev.event === 'subscription.charged' && nb.switchTo && nb.switchTo.tier === nb.tier && nb.switchTo.period === nb.period) delete nb.switchTo;
    const v = view(nb);
    if (d.exists) tx.update(prof(uid), { bill: nb, plan: v.pro ? 'pro' : 'free' });
    else tx.set(prof(uid), { prefs: {}, createdAt: Date.now(), bill: nb, plan: v.pro ? 'pro' : 'free' });
  });
  logger.info('subscription event', { uid, event: ev.event });
  res.status(200).send('ok');
});

exports._view = view; // for tests
