'use strict';
const localRequire=require('node:module').createRequire(require('node:path').join(__dirname,'../functions/package.json'));
const {assertLocal}=require('./support-recovery.cjs');
const {createStaff,revokeStaff}=require('./admin-core.cjs');
async function main(){assertLocal();localRequire('firebase-admin/app').initializeApp({projectId:'scriptdesk-local-prototype'});const [action,name,uid,...rest]=process.argv.slice(2);
if(action==='create'&&name&&uid&&!rest.length){const r=await createStaff(name,uid);console.log('LOCAL STAFF CREATED. Keep these credentials private.');console.log('Staff login:',name);console.log('Password:',r.password);console.log('Authenticator setup key (time-based, 6 digits):',r.secret);return;}
if(action==='revoke'&&name&&!uid){await revokeStaff(name);console.log('LOCAL STAFF REVOKED');return;}throw new Error('Usage: create <staff-login> <linked-UID> OR revoke <staff-login>');}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
