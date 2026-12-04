'use strict';
// Run only from the developer's local terminal. No production access or public route.
const os = require('node:os');
const localRequire = require('node:module').createRequire(require('node:path').join(__dirname, '../functions/package.json'));
const { assertLocal, unlockAccount } = require('./support-recovery.cjs');
async function main() {
  assertLocal();
  const { initializeApp } = localRequire('firebase-admin/app');
  const { getFirestore } = localRequire('firebase-admin/firestore');
  initializeApp({ projectId: 'scriptdesk-local-prototype' });
  const [action, uid, ticket, confirmation, ...extra] = process.argv.slice(2);
  if (action === 'list' && !uid) {
    const result = await getFirestore().collection('loginOtpLimits').where('lockedUntil', '>', Date.now()).get();
    console.log('Currently locked local accounts (UID only):');
    for (const doc of result.docs) console.log(doc.id, new Date(doc.data().lockedUntil).toISOString());
    if (result.empty) console.log('None');
    return;
  }
  if (action !== 'unlock' || confirmation !== '--identity-verified' || extra.length || !uid || !ticket) {
    throw new Error('Usage: list OR unlock <UID> <TICKET> --identity-verified');
  }
  const out = await unlockAccount({ uid, ticket, operator: os.userInfo().username, identityVerified: true });
  if (!out.unlocked) { console.log('No active lockout; no changes made.'); return; }
  console.log('LOCAL ACCOUNT UNLOCKED. Fresh sign-in verification required.');
  console.log('Audit reference:', out.auditId);
}
main().catch(e => { console.error('Recovery failed:', e.message); process.exitCode = 1; });
