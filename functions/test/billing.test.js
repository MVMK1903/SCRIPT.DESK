'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const h = require('./helpers');
const b = require('../billing');

const DAY = 86400000;
const auth = (uid = 'u1') => ({ uid, token: { email: 'a@b.com', email_verified: true } });
const call = (fn, data, a) => fn({ data: data || {}, auth: a === null ? undefined : (a || auth()) });
const fails = async (p) => { try { await p; } catch (e) { return e; } assert.fail('expected a failure'); };
const hmac = (key, s) => crypto.createHmac('sha256', key).update(s).digest('hex');
const KEY = 'secret-RZP_KEY_SECRET', HOOK = 'secret-RZP_WEBHOOK_SECRET';

// a stand-in Razorpay API
let calls, subs, nextId;
const realFetch = global.fetch;
function fakeRzp() {
  calls = []; subs = new Map(); nextId = 1;
  global.fetch = async (url, init) => {
    const path = url.replace('https://api.razorpay.com/v1', ''); const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ method: init.method, path, body, auth: init.headers.Authorization });
    const ok = (j) => ({ ok: true, status: 200, json: async () => j });
    if (init.method === 'POST' && path === '/subscriptions') { const s = { id: 'sub_' + 'A'.repeat(13) + nextId++, plan_id: body.plan_id, status: 'created', notes: body.notes }; subs.set(s.id, s); return ok(s); }
    let m = path.match(/^\/subscriptions\/(sub_\w+)(\/cancel)?$/);
    if (m && init.method === 'GET') return ok(subs.get(m[1]));
    if (m && m[2]) { const s = subs.get(m[1]); if (!body.cancel_at_cycle_end) s.status = 'cancelled'; return ok(s); }
    if (m && init.method === 'PATCH') return ok(subs.get(m[1]));
    if (path.startsWith('/invoices')) return ok({ items: [{ id: 'inv_1', paid_at: 1700000000, amount_paid: 69900, status: 'paid', short_url: 'https://rzp.io/i/abc' }, { id: 'inv_2', amount: 69900, status: 'issued', short_url: 'javascript:alert(1)' }] });
    return { ok: false, status: 404, json: async () => ({ error: { code: 'NOT_FOUND' } }) };
  };
}
const hook = async (ev, sig, id = 'evt_' + Math.random()) => {
  const raw = Buffer.from(JSON.stringify(ev)); const headers = { 'x-razorpay-signature': sig === undefined ? hmac(HOOK, raw) : sig, 'x-razorpay-event-id': id };
  const res = { code: 0, status(c) { this.code = c; return this; }, send() { return this; } };
  await b.rzpWebhook({ method: 'POST', rawBody: raw, get: (k) => headers[k.toLowerCase()] }, res); return res.code;
};
const subEvent = (event, s, created_at = 100) => ({ event, created_at, payload: { subscription: { entity: s } } });

test.beforeEach(() => { h.reset(); fakeRzp(); });
test.after(() => { global.fetch = realFetch; });

test('first check starts a 7-day trial with Pro open; needs sign-in', async () => {
  assert.equal((await fails(call(b.subStatus, {}, null))).code, 'unauthenticated');
  const v = await call(b.subStatus);
  assert.equal(v.status, 'trial'); assert.equal(v.pro, true); assert.equal(v.trialEnds - h.state.now, 7 * DAY);
  h.state.now += 8 * DAY;
  const later = await call(b.subStatus);
  assert.equal(later.pro, false); assert.equal(later.trialEnds, v.trialEnds, 'the trial is not restarted');
});

test('the app cannot see keys or ids in the status', async () => {
  const v = await call(b.subStatus);
  assert.deepEqual(Object.keys(v).sort(), ['cancelAtEnd', 'chargeAt', 'checkedAt', 'freeDownloadsLeft', 'period', 'periodEnd', 'pro', 'status', 'switchTo', 'tier', 'trialEnds']);
});

test('subscribe during the trial: charges start when the trial ends', async () => {
  const st = await call(b.subStatus);
  const r = await call(b.subCreate, { tier: 'pro', period: 'month' });
  assert.match(r.subId, /^sub_/); assert.equal(r.keyId, 'secret-RZP_KEY_ID');
  const c = calls[0]; assert.equal(c.body.plan_id, 'plan_RZP_PLAN_PRO_MONTH'); assert.equal(c.body.total_count, 120);
  assert.equal(c.body.start_at, Math.floor(st.trialEnds / 1000)); assert.equal(c.body.notes.uid, 'u1');
  assert.equal(c.auth, 'Basic ' + Buffer.from('secret-RZP_KEY_ID:secret-RZP_KEY_SECRET').toString('base64'));
  assert.equal((await call(b.subCreate, { tier: 'pro', period: 'month' })).subId, r.subId, 'a second press reuses the same subscription');
  assert.equal(calls.length, 1);
});

test('yearly uses the yearly plan; bad period is refused', async () => {
  await call(b.subCreate, { tier: 'pro', period: 'year' });
  assert.equal(calls[0].body.plan_id, 'plan_RZP_PLAN_PRO_YEAR'); assert.equal(calls[0].body.total_count, 10);
  assert.equal((await fails(call(b.subCreate, { tier: 'pro', period: 'week' }))).code, 'invalid-argument');
});

test('checkout reply: only the right signature, made with our own subscription id, turns Pro on', async () => {
  const { subId } = await call(b.subCreate, { tier: 'pro', period: 'month' });
  subs.get(subId).status = 'authenticated';
  const pay = 'pay_ABCDEFGH12345';
  assert.equal((await fails(call(b.subVerify, { paymentId: pay, signature: hmac(KEY, `${pay}|sub_someoneelse`) }))).code, 'permission-denied');
  assert.equal((await fails(call(b.subVerify, { paymentId: pay, signature: 'zz' }))).code, 'invalid-argument');
  const v = await call(b.subVerify, { paymentId: pay, signature: hmac(KEY, `${pay}|${subId}`) });
  assert.equal(v.status, 'authenticated'); assert.equal(v.pro, true); assert.equal(v.period, 'month');
  assert.equal((await fails(call(b.subCreate, { tier: 'pro', period: 'month' }))).code, 'already-exists');
});

test('webhook: wrong signature refused, renewals and failures update the plan, replays and old events ignored', async () => {
  const { subId } = await call(b.subCreate, { tier: 'pro', period: 'month' });
  const end = Math.floor(h.state.now / 1000) + 30 * 86400;
  const s = { id: subId, plan_id: 'plan_RZP_PLAN_PRO_MONTH', status: 'active', current_end: end, charge_at: end, notes: { uid: 'u1' } };
  assert.equal(await hook(subEvent('subscription.charged', s), 'f'.repeat(64)), 401);
  assert.equal(await hook(subEvent('subscription.charged', s), ''), 401);
  assert.equal(await hook(subEvent('subscription.charged', s, 200), undefined, 'evt_1'), 200);
  let v = await call(b.subStatus); assert.equal(v.status, 'active'); assert.equal(v.pro, true); assert.equal(v.periodEnd, end * 1000);
  assert.equal(h.store.get('profiles/u1').plan, 'pro');
  // a failed renewal: still open during the grace days, then closed
  h.state.now = end * 1000 + DAY;
  await hook(subEvent('subscription.pending', { ...s, status: 'pending' }, 300));
  v = await call(b.subStatus); assert.equal(v.status, 'pending'); assert.equal(v.pro, true);
  h.state.now += 3 * DAY;
  await hook(subEvent('subscription.halted', { ...s, status: 'halted' }, 400));
  v = await call(b.subStatus); assert.equal(v.pro, false);
  // an older event arriving late changes nothing; the same event twice is handled once
  await hook(subEvent('subscription.charged', s, 250));
  assert.equal((await call(b.subStatus)).status, 'halted');
  await hook(subEvent('subscription.activated', s, 500), undefined, 'evt_1');
  assert.equal((await call(b.subStatus)).status, 'halted');
});

test('webhook ignores subscriptions that do not belong to the account and events with no account', async () => {
  await call(b.subCreate, { tier: 'pro', period: 'month' });
  assert.equal(await hook(subEvent('subscription.charged', { id: 'sub_OTHER', status: 'active', notes: { uid: 'u1' } })), 200);
  assert.equal((await call(b.subStatus)).status, 'trial');
  assert.equal(await hook(subEvent('subscription.charged', { id: 'sub_X', status: 'active', notes: {} })), 200);
  assert.equal(await hook({ event: 'payment.captured', payload: {} }), 200);
});

test('cancel during the trial stops now; cancel after it keeps Pro to the end of the paid period', async () => {
  const { subId } = await call(b.subCreate, { tier: 'pro', period: 'month' });
  subs.get(subId).status = 'authenticated';
  const pay = 'pay_ABCDEFGH12345';
  await call(b.subVerify, { paymentId: pay, signature: hmac(KEY, `${pay}|${subId}`) });
  let v = await call(b.subCancel);
  assert.equal(calls.at(-1).body.cancel_at_cycle_end, 0); assert.equal(v.status, 'trial'); assert.equal(v.pro, true);
  // now a running subscription
  const r2 = await call(b.subCreate, { tier: 'pro', period: 'year' }); const end = Math.floor(h.state.now / 1000) + 365 * 86400;
  await hook(subEvent('subscription.activated', { id: r2.subId, plan_id: 'plan_RZP_PLAN_PRO_YEAR', status: 'active', current_end: end, notes: { uid: 'u1' } }, 900));
  subs.get(r2.subId).status = 'active';
  v = await call(b.subCancel);
  assert.equal(calls.at(-1).body.cancel_at_cycle_end, 1); assert.equal(v.cancelAtEnd, true); assert.equal(v.pro, true); assert.equal(v.period, 'year');
  assert.equal((await fails(call(b.subCancel, {}, auth('u9')))).code, 'failed-precondition');
});

test('receipts only pass safe https links', async () => {
  assert.deepEqual((await call(b.subInvoices)).items, []);
  await call(b.subCreate, { tier: 'pro', period: 'month' });
  const { items } = await call(b.subInvoices);
  assert.equal(items.length, 2); assert.equal(items[0].url, 'https://rzp.io/i/abc'); assert.equal(items[1].url, null); assert.equal(items[0].amount, 69900);
});

test('Razorpay down: a plain message, nothing saved', async () => {
  global.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
  assert.equal((await fails(call(b.subCreate, { tier: 'pro', period: 'month' }))).code, 'unavailable');
  assert.equal(h.store.get('profiles/u1').bill.pendingSubId, undefined);
});

test('Ultra Pro: its own plan id, remembered as the tier; a bad tier is refused; switching asks Razorpay to change at renewal', async () => {
  assert.equal((await fails(call(b.subCreate, { tier: 'gold', period: 'month' }))).code, 'invalid-argument');
  const { subId } = await call(b.subCreate, { tier: 'ultra', period: 'month' });
  assert.equal(calls[0].body.plan_id, 'plan_RZP_PLAN_ULTRA_MONTH');
  const end = Math.floor(h.state.now / 1000) + 30 * 86400;
  await hook(subEvent('subscription.activated', { id: subId, plan_id: 'plan_RZP_PLAN_ULTRA_MONTH', status: 'active', current_end: end, notes: { uid: 'u1' } }, 50));
  let v = await call(b.subStatus); assert.equal(v.tier, 'ultra'); assert.equal(v.period, 'month');
  v = await call(b.subChange, { tier: 'pro', period: 'year' });
  assert.equal(calls.at(-1).method, 'PATCH'); assert.equal(calls.at(-1).body.plan_id, 'plan_RZP_PLAN_PRO_YEAR'); assert.equal(calls.at(-1).body.schedule_change_at, 'cycle_end');
  assert.deepEqual(v.switchTo, { tier: 'pro', period: 'year' }); assert.equal(v.tier, 'ultra');
  global.fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: { code: 'BAD_REQUEST_ERROR' } }) });
  assert.equal((await fails(call(b.subChange, { tier: 'ultra', period: 'year' }))).code, 'failed-precondition');
});

test('three free downloads on the trial and after it, counted on the server; a subscriber downloads freely', async () => {
  assert.equal((await fails(call(b.useDownload, {}, null))).code, 'unauthenticated');
  assert.deepEqual(await call(b.useDownload), { ok: true, left: 2 });
  assert.deepEqual(await call(b.useDownload), { ok: true, left: 1 });
  assert.deepEqual(await call(b.useDownload), { ok: true, left: 0 });
  assert.deepEqual(await call(b.useDownload), { ok: false, left: 0 });
  assert.equal((await call(b.subStatus)).freeDownloadsLeft, 0);
  h.state.now += 8 * DAY;
  assert.deepEqual(await call(b.useDownload), { ok: false, left: 0 }, 'still none after the trial');
  const { subId } = await call(b.subCreate, { tier: 'pro', period: 'month' });
  const end = Math.floor(h.state.now / 1000) + 30 * 86400;
  await hook(subEvent('subscription.activated', { id: subId, plan_id: 'plan_RZP_PLAN_PRO_MONTH', status: 'active', current_end: end, notes: { uid: 'u1' } }, 70));
  assert.deepEqual(await call(b.useDownload), { ok: true, unlimited: true });
});
