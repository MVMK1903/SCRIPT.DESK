'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { createRequire } = require('node:module');

const ROOT = path.resolve(__dirname, '..');
const WWW = path.join(ROOT, 'www');
const PROJECT = 'scriptdesk-local-prototype';
const PORT = 8789;
const ORIGIN = `http://localhost:${PORT}`;

const config = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, 'firebase-web.json'),
    'utf8'
  )
);

if (
  config.projectId !== PROJECT ||
  config.authDomain !== `${PROJECT}.firebaseapp.com`
) {
  throw new Error('Incorrect prototype Firebase project.');
}

if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Real Firebase authentication is required.');
}

if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
  throw new Error('Local Gmail credentials are missing.');
}

process.env.SD_LOCAL_PROTOTYPE = '1';
process.env.GCLOUD_PROJECT = PROJECT;
process.env.GOOGLE_CLOUD_PROJECT = PROJECT;
process.env.FIREBASE_CONFIG = JSON.stringify({
  projectId: PROJECT
});
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8182';
process.env.WEB_API_KEY = config.apiKey;

delete process.env.FUNCTIONS_EMULATOR;

const localRequire = createRequire(
  path.join(ROOT, 'functions', 'package.json')
);

const handlers = require('../functions/index.js');
const { getAuth } = localRequire('firebase-admin/auth');
const { getFirestore } = localRequire('firebase-admin/firestore');
const { HttpsError } = localRequire(
  'firebase-functions/v2/https'
);

const db = getFirestore();


// SD_PROFILE_FOUNDATION_V1

handlers.sdProfileEnsure = {
    async run(req) {

        if (
            process.env.FIRESTORE_EMULATOR_HOST
                !== '127.0.0.1:8182' ||
            process.env.GCLOUD_PROJECT
                !== 'scriptdesk-local-prototype' ||
            process.env.GOOGLE_CLOUD_PROJECT
                !== 'scriptdesk-local-prototype'
        ) {
            throw new HttpsError(
                'failed-precondition',
                'Local profile environment required.'
            );
        }

        if (!req.auth || !req.auth.uid) {
            throw new HttpsError(
                'unauthenticated',
                'Sign in first.'
            );
        }

        const uid = req.auth.uid;
        const account = await getAuth().getUser(uid);

        if (account.disabled || !account.emailVerified) {
            throw new HttpsError(
                'permission-denied',
                'Verify your account first.'
            );
        }

        const name = String(
            account.displayName || ''
        ).trim().slice(0, 120);

        const ref = db.doc(`profiles/${uid}`);

        await db.runTransaction(async tx => {

            const snapshot = await tx.get(ref);

            if (!snapshot.exists) {

                tx.create(ref, {
                    plan: 'free',
                    prefs: {},
                    createdAt: Date.now(),
                    displayName: name || null,
                    profileVersion: 1
                });

            } else {

                tx.set(ref, {
                    displayName: name || null,
                    profileVersion: 1
                }, { merge: true });

            }

        });

        return {
            ok: true,
            needsName: !name,
            profileVersion: 1
        };
    }
};



const publicCalls = new Set(['loginGate', 'signupGate']);

const beforeLoginOTP = new Set([
  'loginOtpSession',
  'loginOtpEnd',
  'loginOtpSend',
  'loginOtpVerify',
  'loginOtpStatus',
  'requestRecoveryTicket',
  'recoveryTicketStatus',
  'totpStatus',
  'totpVerify'
]);



// SD_SECURE_TEAM_V1

handlers.sdTeamManage = {

    async run(req) {

        if (
            process.env.FIRESTORE_EMULATOR_HOST
                !== '127.0.0.1:8182' ||
            process.env.GCLOUD_PROJECT
                !== 'scriptdesk-local-prototype' ||
            process.env.GOOGLE_CLOUD_PROJECT
                !== 'scriptdesk-local-prototype'
        ) {
            throw new HttpsError(
                'failed-precondition',
                'Local environment required.'
            );
        }

        const fail = (code, message) => {
            throw new HttpsError(code, message);
        };

        if (!req.auth?.uid) {
            fail('unauthenticated', 'Sign in first.');
        }

        const uid = req.auth.uid;

        const user = await getAuth().getUser(uid);

        if (user.disabled || !user.emailVerified) {
            fail('permission-denied', 'Verify your account.');
        }

        const email = String(user.email || '')
            .trim().toLowerCase();

        const name = String(user.displayName || '')
            .trim().slice(0,120);

        const action = req.data?.action || 'state';

        const hash = value => require('node:crypto')
            .createHash('sha256')
            .update(value)
            .digest('hex');

        const teamRef = id =>
            db.collection('sdDirectorTeams').doc(id);

        const memberRef = id =>
            db.collection('sdTeamMemberships').doc(id);

        const inviteRef = address =>
            db.collection('sdTeamInvitations')
                .doc(hash(address));

        const now = Date.now();

        const self = {
            uid,
            name
        };

        const ownRef = teamRef(uid);
        const myMemberRef = memberRef(uid);
        const inboxRef = inviteRef(email);

        const emptyTeam = () => ({
            owner: uid,
            ownerName: name,
            members: [],
            pending: []
        });

        const activePending = team =>
            (team.pending || [])
                .filter(x => x.expiresAt > now);

        

        // SD_PROFILE_PHOTO_REMOVE_V1

        function validPhoto(value){

            if(typeof value!=='string' ||
               value.length>140000 ||
               !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)){
                return false;
            }

            const bytes=Buffer.from(
                value.split(',')[1],'base64'
            );

            return bytes.length>=4 &&
                   bytes.length<=100000 &&
                   bytes[0]===255 &&
                   bytes[1]===216 &&
                   bytes[2]===255 &&
                   bytes[bytes.length-2]===255 &&
                   bytes[bytes.length-1]===217;
        }

        // Batch authorized profile reads; never cache membership or photos.
        async function photosFor(tx,ids){
            const unique=[...new Set(ids)];
            const snaps=await tx.getAll(...unique.map(id=>db.doc(`profiles/${id}`)));
            return new Map(unique.map((id,i)=>{
                const photo=snaps[i].exists?snaps[i].data().photo:'';
                return [id,validPhoto(photo)?photo:''];
            }));
        }

        if(action==='photo'){

            const photo=req.data?.photo;

            if(!validPhoto(photo)){
                fail('invalid-argument',
                    'Invalid profile photo.');
            }

            await db.doc(`profiles/${uid}`).set({
                photo,
                photoUpdatedAt:now
            },{merge:true});

            return {ok:true};
        }

        if(action==='remove'){

            const target=String(req.data?.uid||'');

            if(!target ||
               target.length>128 ||
               target.includes('/') ||
               target===uid){

                fail('invalid-argument',
                    'Invalid member.');
            }

            return db.runTransaction(async tx=>{

                const own=await tx.get(ownRef);
                const caller=await tx.get(myMemberRef);
                const targetRef=memberRef(target);
                const membership=await tx.get(targetRef);

                if(caller.exists ||
                   !own.exists ||
                   own.data().owner!==uid){

                    fail('permission-denied',
                        'Director access required.');
                }

                const members=own.data().members||[];

                if(!membership.exists ||
                   membership.data().owner!==uid ||
                   !members.some(x=>x.uid===target)){

                    fail('not-found',
                        'Member unavailable.');
                }

                tx.update(ownRef,{
                    members:members.filter(
                        x=>x.uid!==target
                    )
                });

                tx.delete(targetRef);

                return {ok:true};
            });
        }


        if (action === 'state' || action === 'role') {
            // Single transaction, batched independent reads. Keep the same
            // authenticated membership validation for both projections.
            return db.runTransaction(async tx => {
                const [membership,own,inbox] = await tx.getAll(
                    myMemberRef,ownRef,inboxRef
                );
                if (membership.exists) {
                    const owner = membership.data().owner;
                    const snap = await tx.get(teamRef(owner));
                    if (!snap.exists) fail('failed-precondition','Team unavailable.');
                    const t=snap.data();
                    if (!(t.members||[]).some(x=>x.uid===uid))
                        fail('permission-denied','Membership unavailable.');
                    if(action==='role')return {role:'Assistant director'};
                    const photos=await photosFor(tx,[owner,...(t.members||[]).map(x=>x.uid)]);
                    return {
                        role:'Assistant director',
                        director:{uid:owner,name:t.ownerName,photo:photos.get(owner)},
                        members:(t.members||[]).map(x=>({uid:x.uid,name:x.uid===uid?name:x.name,photo:photos.get(x.uid)})),
                        pending:[],incoming:null
                    };
                }
                if(action==='role')return {role:'Director'};
                const t=own.exists?own.data():emptyTeam();
                const incoming=inbox.exists?inbox.data():null;
                const photos=await photosFor(tx,[uid,...(t.members||[]).map(x=>x.uid)]);
                return {
                    role:'Director',
                    director:{...self,photo:photos.get(uid)},
                    members:(t.members||[]).map(x=>({...x,photo:photos.get(x.uid)})),
                    pending:activePending(t),
                    incoming:incoming&&incoming.expiresAt>now?{director:incoming.ownerName}:null
                };
            });
        }

        if (action === 'invite') {

            const target = String(req.data?.email || '')
                .trim().toLowerCase();

            if (
                target.length > 254 ||
                !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(target)
            ) {
                fail('invalid-argument', 'Enter a valid email.');
            }

            if (target === email) {
                fail('invalid-argument',
                    'Enter the assistant email.');
            }

            if (!name) {
                fail('failed-precondition',
                    'Registered name required.');
            }

            const targetRef = inviteRef(target);

            await db.runTransaction(async tx => {

                const membership = await tx.get(myMemberRef);
                const snap = await tx.get(ownRef);
                const oldInvite = await tx.get(targetRef);

                if (membership.exists) {
                    fail('permission-denied',
                        'Director access required.');
                }

                const t = snap.exists
                    ? snap.data() : emptyTeam();

                const members = t.members || [];

                let pending = activePending(t);

                if (members.some(x => x.email === target)) {
                    fail('already-exists',
                        'Already on your team.');
                }

                const existing = pending.find(
                    x => x.email === target
                );

                // Four assistants plus the director.
                // Pending invitations reserve a slot.

                if (
                    !existing &&
                    members.length + pending.length >= 4
                ) {
                    fail('resource-exhausted',
                        'Unable to add another profile.');
                }

                if (
                    oldInvite.exists &&
                    oldInvite.data().expiresAt > now &&
                    oldInvite.data().owner !== uid
                ) {
                    fail('failed-precondition',
                        'Unable to send this invitation.');
                }

                if (now - (t.lastInviteAt || 0) < 30000) {
                    fail('resource-exhausted',
                        'Please wait before inviting again.');
                }

                const day = new Date(now)
                    .toISOString().slice(0,10);

                const dailyCount = t.inviteDay === day
                    ? (t.inviteCount || 0) : 0;

                if (dailyCount >= 12) {
                    fail('resource-exhausted',
                        'Invitation limit reached for today.');
                }

                const expiresAt = now + 7 * 86400000;

                pending = pending.filter(
                    x => x.email !== target
                );

                pending.push({
                    email: target,
                    expiresAt
                });

                tx.set(ownRef, {
                    owner: uid,
                    ownerName: name,
                    members,
                    pending,
                    lastInviteAt: now,
                    inviteDay: day,
                    inviteCount: dailyCount + 1
                }, {merge:true});

                tx.set(targetRef, {
                    owner: uid,
                    ownerName: name,
                    email: target,
                    createdAt: now,
                    expiresAt
                });
            });

            // Email is sent only after reserving the slot.

            let delivered = false;

            try {

                const nodemailer = localRequire('nodemailer');

                const sender = process.env.GMAIL_USER;
                const password = process.env.GMAIL_APP_PASSWORD;

                if (!sender || !password) {
                    throw new Error('Mail unavailable');
                }

                const transport = nodemailer.createTransport({
                    service: 'gmail',
                    auth: {
                        user: sender,
                        pass: password
                    }
                });

                await transport.sendMail({
                    from: `ScriptDesk <${sender}>`,
                    to: target,
                    subject: 'Your ScriptDesk team invitation',
                    text:
                        `${name} has invited you to join ` +
                        `ScriptDesk as an assistant director.\n\n` +
                        `Open ScriptDesk and sign in with ` +
                        `this email address. Complete your ` +
                        `verification and open Manage profiles ` +
                        `to accept the invitation.\n\n` +
                        `This invitation expires in seven days.\n\n` +
                        `If you were not expecting this invitation, ` +
                        `you can ignore this email.\n\nScriptDesk`
                });

                delivered = true;

            } catch(e) {

                console.warn(
                    '[ScriptDesk] Team invitation mail failed.'
                );

            }

            return {
                ok: true,
                delivered
            };
        }

        if (action === 'accept') {

            if (!name) {
                fail('failed-precondition',
                    'Registered name required.');
            }

            return db.runTransaction(async tx => {

                const invitation = await tx.get(inboxRef);
                const membership = await tx.get(myMemberRef);
                const own = await tx.get(ownRef);

                if (membership.exists) {
                    fail('already-exists',
                        'You already belong to a team.');
                }

                if (!invitation.exists) {
                    fail('not-found',
                        'Invitation unavailable.');
                }

                const inv = invitation.data();

                if (
                    inv.email !== email ||
                    inv.expiresAt <= now ||
                    inv.owner === uid
                ) {
                    fail('permission-denied',
                        'Invitation unavailable.');
                }

                if (own.exists && (
                    (own.data().members || []).length ||
                    activePending(own.data()).length
                )) {
                    fail('failed-precondition',
                        'Manage your existing team first.');
                }

                const ref = teamRef(inv.owner);
                const snap = await tx.get(ref);

                if (!snap.exists) {
                    fail('not-found', 'Team unavailable.');
                }

                const t = snap.data();
                const members = t.members || [];
                const pending = activePending(t);

                if (!pending.some(x => x.email === email)) {
                    fail('permission-denied',
                        'Invitation unavailable.');
                }

                if (members.length >= 4) {
                    fail('resource-exhausted',
                        'Unable to join this team.');
                }

                if (members.some(x => x.uid === uid)) {
                    fail('already-exists',
                        'Already on this team.');
                }

                tx.set(ref, {
                    members: [
                        ...members,
                        {
                            uid,
                            name,
                            email,
                            joinedAt: now
                        }
                    ],
                    pending: pending.filter(
                        x => x.email !== email
                    )
                }, {merge:true});

                tx.create(myMemberRef, {
                    membershipId:require('node:crypto').randomUUID(),
                    owner: inv.owner,
                    joinedAt: now
                });

                tx.delete(inboxRef);

                return {ok:true};
            });
        }

        if (action === 'cancel') {

            const target = String(req.data?.email || '')
                .trim().toLowerCase();

            const ref = inviteRef(target);

            return db.runTransaction(async tx => {

                const snap = await tx.get(ownRef);
                const inv = await tx.get(ref);

                if (!snap.exists) {
                    fail('permission-denied',
                        'Director access required.');
                }

                tx.set(ownRef, {
                    pending: activePending(snap.data())
                        .filter(x => x.email !== target)
                }, {merge:true});

                if (inv.exists && inv.data().owner === uid) {
                    tx.delete(ref);
                }

                return {ok:true};
            });
        }

        fail('invalid-argument', 'Unsupported action.');
    }
};




// SD_PROJECT_PERMISSIONS_V1

handlers.sdProjectAccess = {

    async run(req){

        const fail=(code,message)=>{
            throw new HttpsError(code,message);
        };

        if(
            process.env.FIRESTORE_EMULATOR_HOST
                !=='127.0.0.1:8182' ||
            process.env.GCLOUD_PROJECT
                !=='scriptdesk-local-prototype' ||
            process.env.GOOGLE_CLOUD_PROJECT
                !=='scriptdesk-local-prototype'
        ){
            fail('failed-precondition',
                'Local environment required.');
        }

        const owner=req.auth?.uid;

        if(!owner){
            fail('unauthenticated','Sign in first.');
        }

        const account=await getAuth().getUser(owner);

        if(account.disabled || !account.emailVerified){
            fail('permission-denied',
                'Verify your account first.');
        }

        const data=req.data||{};
        const action=data.action;

        const {TOOLS:tools}=require('./shared-view.cjs');

        const validId=x=>
            typeof x==='string' &&
            x.length>0 &&
            x.length<=128 &&
            !x.includes('/') &&
            x!=='.' &&
            x!=='..';

        const pid=data.projectId;

        if(!validId(pid)){
            fail('invalid-argument','Invalid project.');
        }

        if(!['get','save','send'].includes(action)){
            fail('invalid-argument','Invalid action.');
        }

        const projectRef=db
            .collection('users').doc(owner)
            .collection('projects').doc(pid);

        const teamRef=db.doc(
            `sdDirectorTeams/${owner}`
        );

        const callerRef=db.doc(
            `sdTeamMemberships/${owner}`
        );

        const grantRef=db
            .collection('sdProjectPermissions')
            .doc(owner)
            .collection('projects').doc(pid);

        const epoch=m=>
            m.membershipId ||
            (
                Number.isSafeInteger(m.joinedAt)
                    ?String(m.joinedAt):''
            );

        // SD_LOCKED_SHARE_APPROVAL_V1
        const crypto=require('node:crypto');

        const challengeRef=db.doc(
            `sdProjectShareApprovals/${owner}/projects/${pid}`
        );

        const rateRef=db.doc(
            `sdProjectShareApprovals/${owner}`
        );

        const approvalCode=action==='send'
            ?String(crypto.randomInt(0,1000000)).padStart(6,'0')
            :null;

        const salt=crypto.randomBytes(16).toString('hex');

        const digest=(code,s)=>
            crypto.createHash('sha256')
                .update(s+':'+code).digest('hex');

        const result=await db.runTransaction(async tx=>{

            const caller=await tx.get(callerRef);
            const project=await tx.get(projectRef);
            const team=await tx.get(teamRef);
            const saved=await tx.get(grantRef);

            if(caller.exists){
                fail('permission-denied',
                    'Director access required.');
            }

            if(!project.exists){
                fail('not-found',
                    'Sync the project before sharing.');
            }

            const meta=project.data();

            // Never bypass existing encryption or OTP.

            if(!['me','o'].includes(meta.sp)){
                fail('failed-precondition',
                    'This project requires additional security.');
            }

            const t=team.exists?team.data():null;

            if(t && t.owner!==owner){
                fail('permission-denied',
                    'Team unavailable.');
            }

            const members=t?.members||[];

            const active=[];

            for(const member of members){

                if(!validId(member.uid))continue;

                const membership=await tx.get(
                    db.doc(`sdTeamMemberships/${member.uid}`)
                );

                if(!membership.exists)continue;

                const m=membership.data();

                if(m.owner!==owner || !epoch(m))continue;

                active.push({
                    uid:member.uid,
                    name:String(member.name||''),
                    epoch:epoch(m)
                });
            }

            const existing=saved.exists
                ?saved.data().grants||[]
                :[];

            // Old grants become invalid when membership
            // is removed or replaced.

            let grants=existing.filter(g=>
                active.some(m=>
                    m.uid===g.uid &&
                    m.epoch===g.membershipEpoch
                )
            );

            if(action==='get'){

                return {
                    title:String(meta.t||
                        (meta.sp==='o'
                        ?'Locked screenplay':'Untitled')),
                    locked:meta.sp==='o',
                    members:active.map(m=>({
                        uid:m.uid,
                        name:m.name
                    })),
                    grants
                };
            }

            const target=data.memberUid;

            const member=active.find(
                m=>m.uid===target
            );

            if(!member){
                fail('permission-denied',
                    'Member unavailable.');
            }

            const supplied=data.permissions;

            if(
                !supplied ||
                typeof supplied!=='object' ||
                Array.isArray(supplied) ||
                Object.keys(supplied).length!==tools.length ||
                Object.keys(supplied).some(
                    k=>!tools.includes(k)
                )
            ){
                fail('invalid-argument',
                    'Invalid permissions.');
            }

            const permissions={};

            for(const tool of tools){

                const value=supplied[tool];

                if(!['none','view','edit'].includes(value)){
                    fail('invalid-argument',
                        'Invalid permission value.');
                }

                permissions[tool]=value;
            }

            if(typeof data.download!=='boolean'){
                fail('invalid-argument',
                    'Invalid download permission.');
            }

            const hasAccess=Object.values(
                permissions
            ).some(v=>v!=='none');

            if(data.download && permissions.write==='none'){
                fail('invalid-argument',
                    'Screenplay export requires Write access.');
            }

            const locked=meta.sp==='o';

            const binding=JSON.stringify([
                target,
                member.epoch,
                permissions,
                data.download
            ]);

            if(action==='send'){

                if(!locked||!account.email){
                    fail('failed-precondition',
                        'Approval unavailable.');
                }

                const rate=(await tx.get(rateRef)).data()||{};
                const now=Date.now();

                const sends=(Array.isArray(rate.sends)
                    ?rate.sends:[]).filter(
                    t=>Number.isFinite(t)&&now-t<3600000
                );

                if(sends.length>=8 ||
                   (sends.length &&
                    now-Math.max(...sends)<30000)){
                    fail('resource-exhausted',
                        'Approval code limit reached.');
                }

                tx.set(rateRef,{
                    sends:[...sends,now]
                });

                tx.set(challengeRef,{
                    owner,
                    projectId:pid,
                    binding,
                    salt,
                    hash:digest(approvalCode,salt),
                    expires:now+300000,
                    tries:0
                });

                return {sendApproval:true};
            }

            if(locked){

                const challenge=
                    (await tx.get(challengeRef)).data();

                // SD_SHARE_APPROVAL_DIAGNOSTIC_V1

                if(!challenge){
                    fail('permission-denied',
                        'APPROVAL_01: Approval record not found.');
                }

                if(challenge.owner!==owner){
                    fail('permission-denied',
                        'APPROVAL_02: Owner mismatch.');
                }

                if(challenge.projectId!==pid){
                    fail('permission-denied',
                        'APPROVAL_03: Project mismatch.');
                }

                if(challenge.binding!==binding){

                    let previous;

                    try{
                        previous=JSON.parse(
                            challenge.binding
                        );
                    }catch(e){
                        fail('permission-denied',
                            'APPROVAL_04: Invalid approval binding.');
                    }

                    const current=JSON.parse(binding);

                    if(!Array.isArray(previous) ||
                       previous.length!==4){
                        fail('permission-denied',
                            'APPROVAL_04: Invalid approval binding.');
                    }

                    if(previous[0]!==current[0]){
                        fail('permission-denied',
                            'APPROVAL_05: Recipient mismatch.');
                    }

                    if(previous[1]!==current[1]){
                        fail('permission-denied',
                            'APPROVAL_06: Membership mismatch.');
                    }

                    if(JSON.stringify(previous[2])!==
                       JSON.stringify(current[2])){
                        fail('permission-denied',
                            'APPROVAL_07: Tool permissions mismatch.');
                    }

                    if(previous[3]!==current[3]){
                        fail('permission-denied',
                            'APPROVAL_08: Download permission mismatch.');
                    }

                    fail('permission-denied',
                        'APPROVAL_09: Approval binding mismatch.');
                }

                if(challenge.expires<=Date.now()){
                    fail('permission-denied',
                        'APPROVAL_10: Approval code expired.');
                }

                if(challenge.tries>=5){
                    fail('permission-denied',
                        'APPROVAL_11: Maximum attempts reached.');
                }

                const code=data.shareCode;

                const valid=
                    typeof code==='string' &&
                    /^\d{6}$/.test(code) &&
                    /^[a-f0-9]{64}$/.test(challenge.hash) &&
                    crypto.timingSafeEqual(
                        Buffer.from(
                            digest(code,challenge.salt),'hex'
                        ),
                        Buffer.from(challenge.hash,'hex')
                    );

                if(!valid){
                    tx.update(challengeRef,{
                        tries:challenge.tries+1
                    });

                    return {wrongApproval:true};
                }

                tx.delete(challengeRef);
            }

            grants=grants.filter(g=>g.uid!==target);

            if(hasAccess){

                grants.push({
                    uid:target,
                    membershipEpoch:member.epoch,
                    approvedSpace:meta.sp,
                    permissions,
                    download:data.download,
                    updatedAt:Date.now()
                });

            }

            tx.set(grantRef,{
                owner,
                projectId:pid,
                grants,
                updatedAt:Date.now()
            });

            return {
                ok:true,
                revoked:!hasAccess
            };

        });

        if(result.wrongApproval){
            fail('permission-denied',
                'Incorrect approval code.');
        }

        if(result.sendApproval){

            const mail=localRequire('nodemailer')
                .createTransport({
                    service:'gmail',
                    auth:{
                        user:process.env.GMAIL_USER,
                        pass:process.env.GMAIL_APP_PASSWORD
                    }
                });

            await mail.sendMail({
                from:`ScriptDesk <${process.env.GMAIL_USER}>`,
                to:account.email,
                subject:'ScriptDesk sharing approval',
                text:
                    `Your project sharing approval code is ${approvalCode}.\n\n`+
                    'It expires in 5 minutes and works only once.\n'+
                    'Use it only to approve the permissions you selected.\n'+
                    'If you did not request this change, ignore this email.'
            });

            return {ok:true};
        }

        return result;
    }
};



// SD_SHARED_RECIPIENT_V1

handlers.sdSharedRead = {

    async run(req){

        const fail=(code,message)=>{
            throw new HttpsError(code,message);
        };

        if(
            process.env.FIRESTORE_EMULATOR_HOST
                !=='127.0.0.1:8182' ||
            process.env.GCLOUD_PROJECT
                !=='scriptdesk-local-prototype' ||
            process.env.GOOGLE_CLOUD_PROJECT
                !=='scriptdesk-local-prototype'
        ){
            fail('failed-precondition',
                'Local environment required.');
        }

        const uid=req.auth?.uid;

        if(!uid){
            fail('unauthenticated','Sign in first.');
        }

        const account=await getAuth().getUser(uid);

        if(account.disabled || !account.emailVerified){
            fail('permission-denied',
                'Verify your account first.');
        }

        const data=req.data||{};
        const action=data.action;
        // SD_COLLAB_TRANSACTION_CANDIDATE_V1. Intentionally OFF.
        // Test harness exercises the gated branch in an isolated VM only.
        // Do not enable before owner revision enforcement and UI integration.
        const SD_COLLAB_WRITES_ENABLED =
    process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8182' &&
    typeof process.env.SD_COLLAB_TEST_PROJECT_ID === 'string' &&
    /^[\w-]{1,128}$/.test(process.env.SD_COLLAB_TEST_PROJECT_ID) &&
    data.projectId === process.env.SD_COLLAB_TEST_PROJECT_ID;
        if(action==='edit' && !SD_COLLAB_WRITES_ENABLED){
            fail('failed-precondition','Collaborative editing is not enabled.');
        }

        // SD_DYNAMIC_TOOL_ACCESS_V1

        // SD_DYNAMIC_TOOL_ACCESS_V2

        // SD_DYNAMIC_TOOL_ACCESS_V3

        // SD_UNIFIED_WORKSPACE_V1
        const {TOOLS:supported,modes,projectView}=require('./shared-view.cjs');

        const tool=data.tool===undefined
            ?'write':data.tool;

        if(action!=='list' &&
           !supported.includes(tool)){
            fail('invalid-argument','Unsupported tool.');
        }

        const grantedTools=grant=>
            supported.filter(key=>
                ['view','edit'].includes(
                    grant?.permissions?.[key]
                )
            );

        if(!['list','read','status','edit'].includes(action)){
            fail('invalid-argument','Invalid action.');
        }

        const validId=x=>
            typeof x==='string' &&
            x.length>0 &&
            x.length<=128 &&
            !x.includes('/') &&
            x!=='.' &&
            x!=='..';

        if(['read','status','edit'].includes(action) &&
           !validId(data.projectId)){
            fail('invalid-argument','Invalid project.');
        }

        const epoch=m=>
            m.membershipId ||
            (
                Number.isSafeInteger(m.joinedAt)
                    ?String(m.joinedAt):''
            );

        return db.runTransaction(async tx=>{

            const deny=()=>{
                fail('permission-denied',
                    'Shared project unavailable.');
            };

            const membership=await tx.get(
                db.doc(`sdTeamMemberships/${uid}`)
            );

            if(!membership.exists){

                if(action==='list'){
                    return {
                        member:false,
                        projects:[]
                    };
                }

                deny();
            }

            const m=membership.data();
            const owner=m.owner;
            const generation=epoch(m);

            if(!validId(owner) ||
               owner===uid ||
               !generation)deny();

            const team=await tx.get(
                db.doc(`sdDirectorTeams/${owner}`)
            );

            const ownerMembership=await tx.get(
                db.doc(`sdTeamMemberships/${owner}`)
            );

            if(!team.exists ||
               team.data().owner!==owner ||
               ownerMembership.exists ||
               !(team.data().members||[])
                    .some(x=>x.uid===uid)){
                deny();
            }

            const grants=db
                .collection('sdProjectPermissions')
                .doc(owner)
                .collection('projects');

            const projects=db
                .collection('users')
                .doc(owner)
                .collection('projects');

            const activeGrant=doc=>{

                if(!doc.exists)return null;

                const record=doc.data();

                if(record.owner!==owner ||
                   record.projectId!==doc.id){
                    return null;
                }

                return (record.grants||[]).find(
                    g=>g.uid===uid &&
                       g.membershipEpoch===generation &&
                       Object.values(g.permissions||{})
                          .some(v=>v==='view'||v==='edit')
                )||null;
            };

            if(action==='list'){

                const saved=await tx.get(
                    grants.limit(201)
                );

                const eligible=saved.docs
                    .slice(0,200)
                    .filter(d=>
                        validId(d.id) &&
                        activeGrant(d)
                    );

                const results=[];

                if(eligible.length){

                    const metas=await tx.getAll(
                        ...eligible.map(d=>
                            projects.doc(d.id)
                        )
                    );

                    for(let i=0;i<metas.length;i++){

                        const project=metas[i];
                        const grant=activeGrant(
                            eligible[i]
                        );

                        if(!project.exists ||
                           project.data().sp!=='o' ||
                           project.data().by!==owner){
                            continue;
                        }

                        results.push({
                            id:project.id,
                            tools:grantedTools(grant),
                            write:grant.permissions?.write
                                ||'none',
                            approved:
                                grant.approvedSpace==='o',
                            updated:
                                Number(grant.updatedAt)||0
                        });
                    }
                }

                return {
                    member:true,
                    projects:results,
                    truncated:saved.size>200
                };
            }

            const pid=data.projectId;

            const saved=await tx.get(
                grants.doc(pid)
            );

            const grant=activeGrant(saved);

            if(!grant ||
               grant.approvedSpace!=='o'){
                deny();
            }

            const projectRef=projects.doc(pid);
            const project=await tx.get(projectRef);

            if(!project.exists)deny();

            const meta=project.data();

            if(meta.sp!=='o' ||
               meta.by!==owner)deny();

            // SD_SHARED_LIVE_ACCESS_V1

            // All existing authorization checks above
            // must pass before returning this status.

            const tools=grantedTools(grant);

            if(!tools.includes(tool)){

                if(action==='status'){
                    return {
                        authorized:false,
                        toolOnly:tools.length>0
                    };
                }

                deny();
            }

            if(action==='edit'){
                if(modes(grant)[tool]!=='edit')deny();
                const lock=await tx.get(db.doc(`sdCollaborativeLocks/${owner}/projects/${pid}`));
                if(!lock.exists||lock.data().protected!==true||lock.data().owner!==owner||lock.data().projectId!==pid)
                    fail('failed-precondition','Protected owner sync required.');
                // Writer operations are restricted by the synchronized draft/scene core.
                if(Object.keys(data).some(k=>!['action','tool','projectId','expectedRevision','grantVersion','operations'].includes(k)))
                    fail('invalid-argument','Unknown edit property.');
            }
            const grantVersion=()=>require('node:crypto').createHash('sha256').update(JSON.stringify([
                uid,generation,grant.updatedAt,grant.approvedSpace,modes(grant),grant.download===true
            ])).digest('hex');
            if(action==='status'){
                return {
                    authorized:true,
                    tools,
                    permissions:modes(grant)
                };
            }

            const n=meta.n;

            if(!Number.isInteger(n) ||
               n<1 || n>24){
                fail('failed-precondition',
                    'Unsupported screenplay size.');
            }

            const keyDoc=await tx.get(
                db.doc(`otpKeys/${owner}_${pid}`)
            );

            if(!keyDoc.exists ||
               keyDoc.data().owner!==owner ||
               keyDoc.data().pid!==pid){
                deny();
            }

            const chunks=await tx.getAll(
                ...Array.from(
                    {length:n},
                    (_,i)=>projectRef
                        .collection('c')
                        .doc(String(i))
                )
            );

            if(action==='edit'){
                const E=require('./shared-edit.cjs');
                try{
                    if(chunks.some(c=>!c.exists||typeof c.data().d!=='string'))
                        fail('failed-precondition','Encrypted project unavailable.');
                    const parts=chunks.map(c=>c.data().d);
                    const revision=E.revisionOf(parts);
                    // Legacy snapshots and direct writers without revision metadata
                    // cannot enter this candidate write path.
                    if(meta.rev!==revision)fail('failed-precondition','Owner revision sync required.');
                    if(!Number.isSafeInteger(grant.updatedAt)||grant.updatedAt<0||data.grantVersion!==grantVersion())
                        fail('aborted','Project permissions changed. Reload before editing.');
                    const key=Buffer.from(keyDoc.data().key,'base64');
                    const before=E.openProject(parts,key);
                    const heads=await require('./team-activity.cjs').readActivityHeads({tx,db,owner,projectId:pid});
                    let out;
                    if(data.expectedRevision===revision){
                        out=E.stageEdit({tx,projectRef,meta,key,chunks:parts,grant,tool,expectedRevision:data.expectedRevision,operations:data.operations});
                        require('./team-activity.cjs').stageActivity({tx,db,key,heads,before,after:out.project,owner,actorUid:uid,actorName:account.displayName,previousRevision:revision,revision:out.revision,at:Date.now()});
                    }else{
                        // Only a previously authorized server read can supply a stale base.
                        // No arbitrary client snapshot or automatic blind retry.
                        const baseChunks=require('./team-revision-cache.cjs').cache.get({owner,projectId:pid,uid,revision:data.expectedRevision,grantVersion:grantVersion()});
                        if(!baseChunks)fail('aborted','Earlier revision unavailable. Reload and review your edit.');
                        out=require('./team-rebase.cjs').stageRebasedEdit({tx,db,projectRef,meta,key,baseChunks,chunks:parts,grant,tool,expectedRevision:data.expectedRevision,operations:data.operations,owner,actorUid:uid,actorName:account.displayName,heads});
                    }
                    const permissions=modes(grant);
                    return {tool,tools,permissions,editable:true,revision:out.revision,grantVersion:grantVersion(),project:projectView(out.project,tool,permissions)};
                }catch(e){
                    if(e instanceof HttpsError)throw e;
                    if(e instanceof E.EditError)fail(e.code,e.message);
                    fail('failed-precondition','Encrypted edit unavailable.');
                }
            }
            try{

                if(chunks.some(c=>
                    !c.exists ||
                    typeof c.data().d!=='string'
                )){
                    throw new Error('Missing data');
                }

                const sealed=JSON.parse(
                    chunks.map(c=>c.data().d).join('')
                );

                if(![0,1].includes(sealed.z)){
                    throw new Error('Invalid format');
                }

                const crypto=require('node:crypto');
                const zlib=require('node:zlib');

                const key=Buffer.from(
                    keyDoc.data().key,'base64'
                );

                const iv=Buffer.from(
                    sealed.iv,'base64'
                );

                const ct=Buffer.from(
                    sealed.ct,'base64'
                );

                if(key.length!==32 ||
                   iv.length!==12 ||
                   ct.length<16 ||
                   ct.length>18000000){
                    throw new Error('Invalid format');
                }

                const decipher=crypto.createDecipheriv(
                    'aes-256-gcm',key,iv,
                    {authTagLength:16}
                );

                decipher.setAuthTag(
                    ct.subarray(ct.length-16)
                );

                let plain=Buffer.concat([
                    decipher.update(
                        ct.subarray(0,ct.length-16)
                    ),
                    decipher.final()
                ]);

                if(sealed.z===1){
                    plain=zlib.gunzipSync(plain,{
                        maxOutputLength:16000000
                    });
                }

                const p=JSON.parse(
                    plain.toString('utf8')
                );

                if(p.id!==pid ||
                   p.space!=='o' ||
                   !Array.isArray(p.scenes) ||
                   p.scenes.length>3000){
                    throw new Error('Invalid project');
                }

                const permissions=modes(grant);
                const response={
                    title:String(p.title||'Shared screenplay'),
                    tools,tool,permissions,
                    project:projectView(p,tool,permissions)
                };
                if(SD_COLLAB_WRITES_ENABLED){
                    const E=require('./shared-edit.cjs');
                    response.revision=E.revisionOf(chunks.map(c=>c.data().d));
                    response.grantVersion=grantVersion();
                    const lock=await tx.get(db.doc(`sdCollaborativeLocks/${owner}/projects/${pid}`));
                    response.editable=lock.exists&&lock.data().protected===true&&lock.data().owner===owner&&lock.data().projectId===pid&&meta.rev===response.revision;
                    if(response.editable){
                        response.activities=await require('./team-activity.cjs').recentActivity({tx,db,key,owner,projectId:pid,uid,grant,tool});
                        response.activity=response.activities[0]||null;
                        if(Number.isSafeInteger(grant.updatedAt)&&grant.updatedAt>=0&&Object.values(permissions).includes('edit'))
                            require('./team-revision-cache.cjs').cache.remember({owner,projectId:pid,uid,revision:response.revision,grantVersion:response.grantVersion},chunks.map(c=>c.data().d));
                    }
                }
                // SD_SHARED_PERFORMANCE_V1: warm only granted, tool-scoped projections
                // from this same authorized transaction. Never return the decrypted project.
                if(data.warm===true){
                    const views={};let bytes=2;
                    const limit=2*1024*1024;
                    for(const k of tools){
                        if(k===tool)continue;
                        try{
                            const v=projectView(p,k,permissions);
                            const size=Buffer.byteLength(JSON.stringify(v),'utf8')+k.length+8;
                            if(bytes+size>limit)continue;
                            views[k]=v;bytes+=size;
                        }catch(e){/* Optional prefetch: direct read remains available. */}
                    }
                    response.views=views;
                }
                return response;

            }catch(e){

                fail('failed-precondition',
                    'Screenplay unavailable. Ask the owner to sync it.');
            }
        }).catch(error=>{

            // SD_SHARED_REVOKE_NOTICE_V2

            if(action==='status' &&
               error.code==='permission-denied' &&
               error.message==='Shared project unavailable.'){
                return {authorized:false};
            }

            throw error;
        });
    }
};


// SD_PROTECTED_OWNER_SYNC_CANDIDATE_V1 — candidate only.
handlers.sdOwnerRevisionSync = {
    async run(req){
        const fail=(code,message)=>{throw new HttpsError(code,message);};
        if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8182'||
           process.env.GCLOUD_PROJECT!=='scriptdesk-local-prototype'||
           process.env.GOOGLE_CLOUD_PROJECT!=='scriptdesk-local-prototype')
            fail('failed-precondition','Local environment required.');
        const uid=req.auth?.uid;
        if(!uid)fail('unauthenticated','Sign in first.');
        const account=await getAuth().getUser(uid);
        if(account.disabled||!account.emailVerified)fail('permission-denied','Verify your account first.');
        const O=require('./owner-revision.cjs'),E=require('./shared-edit.cjs');
        const d=req.data||{},pid=d.projectId,action=d.action;
        if(!O.sdOwnerId(uid)||!O.sdOwnerId(pid)||!['read','write','protect','delete','activity','compare','merge'].includes(action))
            fail('invalid-argument','Invalid project sync request.');
        const fields={merge:['action','projectId','expected','updated','envelope','baseRevision','baseEnvelope','baseUpdated'],compare:['action','projectId','expected','updated','envelope'],activity:['action','projectId','tool'],read:['action','projectId'],write:['action','projectId','expected','updated','envelope'],protect:['action','projectId','expected'],delete:['action','projectId','expected']};
        if(Object.keys(d).some(k=>!fields[action].includes(k)))fail('invalid-argument','Unknown sync property.');
        const ref=`users/${uid}/projects/${pid}`;
        const marker=db.doc(`sdCollaborativeLocks/${uid}/projects/${pid}`);
        try{return await db.runTransaction(async raw=>{
            const lock=await raw.get(marker);
            if(lock.exists&&(lock.data().owner!==uid||lock.data().projectId!==pid||lock.data().protected!==true))
                fail('failed-precondition','Invalid project protection.');
            const tx={get:async path=>{const x=await raw.get(db.doc(path));return {exists:()=>x.exists,data:()=>x.data()};},set:(path,v)=>raw.set(db.doc(path),v),delete:path=>raw.delete(db.doc(path))};
            const remote=await O.sdOwnerSnapshot(tx,ref,uid);
            if(action==='read')return remote?{...remote,protected:lock.exists}:null;
            // Existing project OTP key is never returned. Verify encrypted input with that key.
            const k=await raw.get(db.doc(`otpKeys/${uid}_${pid}`));
            if(!k.exists||k.data().owner!==uid||k.data().pid!==pid)fail('permission-denied','Project lock unavailable.');
            const key=Buffer.from(k.data().key||'','base64');
            if(key.length!==32)fail('failed-precondition','Project encryption unavailable.');
            if(action==='activity'){
                if(!lock.exists||!remote||!require('./shared-view.cjs').TOOLS.includes(d.tool))fail('failed-precondition','Protected project activity unavailable.');
                const activities=await require('./team-activity.cjs').recentActivity({tx:raw,db,key,owner:uid,projectId:pid,uid,tool:d.tool});
                return {activity:activities[0]||null,activities};
            }
            const openEnvelope=envelope=>{
                const parts=[];for(let i=0;i<envelope.length;i+=700000)parts.push(envelope.slice(i,i+700000));
                return E.openProject(parts,key);
            };
            const validate=(envelope,updated)=>{
                if(typeof envelope!=='string'||envelope.length>8000000)fail('invalid-argument','Invalid encrypted snapshot.');
                const normalized=O.sdOwnerEnvelope(JSON.parse(envelope));
                const plain=openEnvelope(normalized);
                if(plain.id!==pid||plain.space!=='o'||plain.updated!==updated||!Array.isArray(plain.scenes)||plain.scenes.length>3000)
                    fail('failed-precondition','Project snapshot mismatch.');
                return normalized;
            };
            if(action==='compare'){
                // Read-only, owner-scoped, exact-revision comparison of authenticated snapshots.
                // No plaintext, key, or content fingerprint is returned or stored.
                if(!lock.exists||!remote||remote.meta.rev!==remote.revision)fail('failed-precondition','Protected project snapshot unavailable.');
                if(remote.revision!==d.expected)throw O.sdOwnerConflict();
                const localEnvelope=validate(d.envelope,d.updated);
                validate(remote.envelope,remote.meta.u);
                const {updated:localTime,...localContent}=openEnvelope(localEnvelope);
                const {updated:remoteTime,...remoteContent}=openEnvelope(remote.envelope);
                return {equivalent:require('node:util').isDeepStrictEqual(localContent,remoteContent),revision:remote.revision};
            }
            if(action==='protect'){
                // Explicit owner opt-in; no automatic activation and no recipient UI writes.
                if(!remote||remote.revision!==d.expected||remote.meta.rev!==remote.revision)throw O.sdOwnerConflict();
                validate(remote.envelope,remote.meta.u);
                if(!lock.exists)raw.set(marker,{owner:uid,projectId:pid,protected:true,created:Date.now()});
                return {protected:true,revision:remote.revision};
            }
            if(action==='delete'&&lock.exists)fail('failed-precondition','Protected project deletion is not enabled.');
            if(action==='merge'){
                if(!lock.exists||!remote||remote.meta.rev!==remote.revision||remote.revision!==d.expected)throw O.sdOwnerConflict();
                const baseEnvelope=validate(d.baseEnvelope,d.baseUpdated),localEnvelope=validate(d.envelope,d.updated);
                // Owner-only baseline, bound to an authenticated ciphertext digest. Both
                // historical serialization orders have been used by the app.
                const {iv,ct,z}=JSON.parse(baseEnvelope);
                const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
                if(![hash(baseEnvelope),hash(JSON.stringify({z,iv,ct}))].includes(d.baseRevision)||d.baseRevision===remote.revision)throw O.sdOwnerConflict();
                const before=openEnvelope(remote.envelope);
                const merged=require('./owner-merge.cjs').merge(openEnvelope(baseEnvelope),openEnvelope(localEnvelope),before);
                const heads=await require('./team-activity.cjs').readActivityHeads({tx:raw,db,owner:uid,projectId:pid});
                const envelope=O.sdOwnerEnvelope(JSON.parse(E.sealProject(merged,key).chunks.join('')));
                const saved=await O.sdOwnerTransaction(tx,ref,uid,{action:'write',expected:remote.revision,updated:merged.updated,envelope});
                require('./team-activity.cjs').stageActivity({tx:raw,db,key,heads,before,after:merged,owner:uid,actorUid:uid,actorName:account.displayName,previousRevision:remote.revision,revision:saved.revision,at:Date.now()});
                return saved;
            }
            if(action==='write'){
                const envelope=validate(d.envelope,d.updated);
                if(lock.exists&&!remote)fail('failed-precondition','Protected project snapshot unavailable.');
                if(lock.exists&&remote.meta.rev!==remote.revision)throw O.sdOwnerConflict();
                const heads=lock.exists&&remote?await require('./team-activity.cjs').readActivityHeads({tx:raw,db,owner:uid,projectId:pid}):null;
                const saved=await O.sdOwnerTransaction(tx,ref,uid,{action,expected:d.expected,updated:d.updated,envelope});
                if(lock.exists&&remote&&saved.revision!==remote.revision){
                    require('./team-activity.cjs').stageActivity({tx:raw,db,key,heads,before:openEnvelope(remote.envelope),after:openEnvelope(saved.envelope),owner:uid,actorUid:uid,actorName:account.displayName,previousRevision:remote.revision,revision:saved.revision,at:Date.now()});
                }
                return saved;
            }
            return O.sdOwnerTransaction(tx,ref,uid,{action,expected:d.expected});
        });}catch(e){
            if(e instanceof HttpsError)throw e;
            if(e.code==='sd/revision-conflict')fail('aborted','Project revision changed; encrypted local copy retained.');
            fail('failed-precondition','Encrypted project sync unavailable.');
        }
    }
};

// SD_OWNER_PROJECT_TITLE_V1

handlers.sdOwnerProjectTitles = {

    async run(req){

        const uid=req.auth?.uid;

        if(!uid){
            throw new HttpsError(
                'unauthenticated','Sign in first.'
            );
        }

        const account=await getAuth().getUser(uid);

        if(account.disabled || !account.emailVerified){
            throw new HttpsError(
                'permission-denied',
                'Account verification required.'
            );
        }

        const data=req.data||{};

        if(data.action==='list'){

            const saved=await db.collection('otpKeys')
                .where('owner','==',uid)
                .select('pid','ownerDisplayTitle')
                .get();

            return {
                titles:saved.docs.map(doc=>({

                    pid:doc.data().pid,
                    title:doc.data().ownerDisplayTitle

                })).filter(item=>

                    typeof item.pid==='string' &&
                    typeof item.title==='string' &&
                    item.title.length>0

                )
            };
        }

        if(data.action!=='save'){
            throw new HttpsError(
                'invalid-argument','Invalid action.'
            );
        }

        const pid=data.projectId;
        const title=data.title;

        if(typeof pid!=='string' ||
           !pid.length ||
           pid.length>128 ||
           pid.includes('/') ||
           pid==='.' || pid==='..' ||
           typeof title!=='string' ||
           !title.trim() ||
           title.length>512 ||
           !Number.isSafeInteger(data.updated)){

            throw new HttpsError(
                'invalid-argument',
                'Invalid project metadata.'
            );
        }

        const projectRef=db.doc(
            `users/${uid}/projects/${pid}`
        );

        const keyRef=db.doc(
            `otpKeys/${uid}_${pid}`
        );

        return db.runTransaction(async tx=>{

            const project=await tx.get(projectRef);
            const locked=await tx.get(keyRef);

            if(!project.exists ||
               !locked.exists ||
               project.data().sp!=='o' ||
               project.data().by!==uid ||
               locked.data().owner!==uid ||
               locked.data().pid!==pid){

                return {ok:false};
            }

            if(Number(project.data().u)!==data.updated){
                return {ok:false};
            }

            tx.update(keyRef,{
                ownerDisplayTitle:title
            });

            return {ok:true};
        });
    }
};

const protectedCalls = new Set([
  'sdOwnerProjectTitles',
  'sdOwnerRevisionSync',
  'sdSharedRead',
  'sdProjectAccess',
  'sdTeamManage',
  'sdProfileEnsure',
  'aiGenerate',
  'otpCreate',
  'otpSend',
  'otpVerify',
  'totpSetup',
  'totpConfirm',
  'totpNewBackups',
  'totpDisable'
]);

function json(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(value));
}

async function readBody(req, limit = 32768) {
  let size = 0;
  const chunks = [];

  for await (const chunk of req) {
    size += chunk.length;

    if (size > limit) {
      throw new HttpsError(
        'invalid-argument',
        'Request too large.'
      );
    }

    chunks.push(chunk);
  }

  try {
    return JSON.parse(
      Buffer.concat(chunks).toString('utf8')
    );
  } catch {
    throw new HttpsError(
      'invalid-argument',
      'Invalid request.'
    );
  }
}

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm'
};

async function serveFile(req, res, pathname) {
  const relative = pathname === '/'
    ? '/index.html'
    : decodeURIComponent(pathname);

  const file = path.resolve(WWW, '.' + relative);

  if (!file.startsWith(WWW + path.sep)) {
    return json(res, 403, { error: 'Forbidden' });
  }

  if (relative.split('/').some(p => p.startsWith('.'))) {
    return json(res, 403, { error: 'Forbidden' });
  }

  try {
    const contents = await fs.promises.readFile(file);

    res.writeHead(200, {
      'Content-Type':
        mime[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Cross-Origin-Opener-Policy':
        'same-origin-allow-popups'
    });

    res.end(req.method === 'HEAD' ? undefined : contents);
  } catch {
    json(res, 404, { error: 'File not found' });
  }
}

const sessionCrypto = require('node:crypto');
const { sessionGeneration } = require('../functions/loginlock');
const { receiptMatches } = require('./login-session.cjs');

function receiptRef(auth, receipt) {
  if (typeof receipt !== 'string' ||
      !/^[a-f0-9]{64}$/.test(receipt)) {
    return null;
  }

  const hash = sessionCrypto.createHash('sha256')
    .update(receipt).digest('hex');

  return db.doc(
    `prototypeSessions/${auth.uid}/sessions/` +
    `${auth.token.auth_time}/receipts/${hash}`
  );
}

async function validReceipt(auth, receipt) {
  const ref = receiptRef(auth, receipt);
  if (!ref) return false;

  const record = (await ref.get()).data();

  let generation;
  try { generation = await sessionGeneration(auth.uid); }
  catch (e) { if (e.code === 'resource-exhausted') return false; throw e; }
  return receiptMatches(record, auth.token.email, generation, Date.now());
}

async function api(req, res, name) {
  try {
    if (
      req.headers.origin !== ORIGIN ||
      !String(req.headers['content-type'] || '')
        .startsWith('application/json')
    ) {
      throw new HttpsError(
        'permission-denied',
        'Invalid request origin.'
      );
    }

    if (
      !publicCalls.has(name) &&
      !beforeLoginOTP.has(name) &&
      !protectedCalls.has(name)
    ) {
      throw new HttpsError(
        'failed-precondition',
        'This feature is not enabled in the local backend yet.'
      );
    }

    let auth;

    if (!publicCalls.has(name)) {
      const header = req.headers.authorization || '';

      if (!header.startsWith('Bearer ')) {
        throw new HttpsError(
          'unauthenticated',
          'Sign in first.'
        );
      }

      let token;

      try {
        token = await getAuth().verifyIdToken(
          header.slice(7)
        );
      } catch {
        throw new HttpsError(
          'unauthenticated',
          'Invalid or expired authentication.'
        );
      }

      if (
        token.email_verified !== true ||
        !token.email ||
        !Number.isSafeInteger(token.auth_time)
      ) {
        throw new HttpsError(
          'failed-precondition',
          'Verify your email first.'
        );
      }

      auth = { uid: token.uid, token };

      if (protectedCalls.has(name)) {
        await sessionGeneration(auth.uid);
        if (!(await validReceipt(
          auth, req.headers['x-sd-session']
        ))) {
          throw new HttpsError(
            'permission-denied',
            'Complete sign-in verification first.'
          );
        }
        const session = await db.doc(
          `prototypeSessions/${token.uid}/sessions/${token.auth_time}`
        ).get();

        const record = session.data();

        if (
          !record ||
          record.email !== token.email ||
          Date.now() - record.at > 12 * 3600000
        ) {
          throw new HttpsError(
            'permission-denied',
            'Complete sign-in verification first.'
          );
        }
      }
    }

    const body = await readBody(
      req, name === 'aiGenerate' ? 18 * 1024 * 1024 : name === 'sdOwnerRevisionSync' ? 8100000 : 32768
    );

    if (name === 'recoveryTicketStatus') {
      return json(res, 200, { data: await require('./recovery-tickets.cjs').recoveryStatus(auth) });
    }

    if (name === 'requestRecoveryTicket') {
      const result = await require('./recovery-tickets.cjs').requestRecovery(auth,body.data || {});
      return json(res, 200, { data: result });
    }

    if (name === 'loginOtpSession') {
      const active = await validReceipt(
        auth, req.headers['x-sd-session']
      );

      return json(res, 200, { data: { active } });
    }

    if (name === 'loginOtpEnd') {
      const ref = receiptRef(
        auth, req.headers['x-sd-session']
      );

      if (ref) await ref.delete();

      return json(res, 200, {
        data: { signedOut: true }
      });
    }

    if (name === 'aiGenerate') {
      const controller = new AbortController();

      res.once('close', () => controller.abort());

      const result = await require('./ai.cjs').generate(
        body.data, controller.signal
      );

      if (!res.destroyed)
        return json(res, 200, { data: result });

      return;
    }
    const handler = handlers[name];

    if (!handler || typeof handler.run !== 'function') {
      throw new HttpsError(
        'internal',
        'Local function unavailable.'
      );
    }

    const issuesReceipt = name === 'loginOtpVerify' || name === 'totpVerify';
    const generation = issuesReceipt ? await sessionGeneration(auth.uid) : null;
    const result = await handler.run({
      data: body.data || {},
      auth,
      rawRequest: {
        ip: req.socket.remoteAddress
      }
    });

    if (issuesReceipt) {
      if (generation !== await sessionGeneration(auth.uid)) {
        throw new HttpsError('permission-denied', 'Account security changed. Verify your sign-in again.');
      }

      const receipt = sessionCrypto
        .randomBytes(32).toString('hex');

      await receiptRef(auth, receipt).set({
        email: auth.token.email,
        expires: Date.now() + 12 * 3600000,
        generation
      });

      return json(res, 200, {
        data: { ...result, receipt }
      });
    }

    json(res, 200, { data: result });

  } catch (error) {
    if (error instanceof HttpsError) {
      return json(res, 400, {
        error: {
          code: `functions/${error.code}`,
          message: error.message
        }
      });
    }

    json(res, 500, {
      error: {
        code: 'functions/internal',
        message: 'Local server error.'
      }
    });
  }
}

const index = fs.readFileSync(
  path.join(WWW, 'index.html'),
  'utf8'
);

if (
  !index.includes('&quot;prototype&quot;:true') ||
  !index.includes(
    '&quot;projectId&quot;:&quot;scriptdesk-local-prototype&quot;'
  )
) {
  throw new Error('Build the prototype frontend first.');
}

http.createServer(async (req, res) => {
  if (req.headers.host !== `localhost:${PORT}`) {
    return json(res, 403, { error: 'Invalid host' });
  }

  const url = new URL(req.url, ORIGIN);

  if (req.method === 'GET' && url.pathname === '/health') {
    return json(res, 200, {
      status: 'running',
      project: PROJECT,
      database: '127.0.0.1:8182'
    });
  }

  if (
    req.method === 'POST' &&
    url.pathname.startsWith('/api/')
  ) {
    return api(req, res, url.pathname.slice(5));
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    return serveFile(req, res, url.pathname);
  }

  json(res, 405, { error: 'Method not allowed' });

}).listen(PORT, '127.0.0.1', () => {
  console.log('ScriptDesk Local Prototype is running');
  console.log(ORIGIN);
  console.log('Database: local Firestore port 8182');
  console.log('Authentication: real Firebase');
  console.log('Email delivery: Gmail configured');
});
