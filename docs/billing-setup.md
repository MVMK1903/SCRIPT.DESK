# ScriptDesk Pro: switching on subscriptions

Two plans, each monthly or yearly (two months free), taxes included:

| Plan | Monthly | Yearly | Scripts | Team members besides the owner |
| --- | --- | --- | --- | --- |
| Pro | ₹3,000 | ₹30,000 | 1 | 2 |
| Ultra Pro | ₹6,000 | ₹60,000 | 3 | 5 |

Every new account gets a **7-day free trial of Pro** (no card) with **3 free document downloads**. Prices and limits live in `PLANS` in `src/app.html`; the
amounts charged come from the Razorpay plans, so change both together.

The script limit counts the owner's own scripts (not the sample, not team scripts) and stops new scripts, imports and
opened backups past it. The team limit stops invitations in the app, and the database rules refuse a team larger than
the owner's plan allows.

Until the steps below are done, every build stays fully open: the plan screen says "Payments open soon" and nothing is
locked. The Claude preview always stays open.

## What happens after the trial

Scripts stay open to read, and their backup file is always free. Report downloads (any Excel, PDF or other file, and
emails with attachments) use the 3 free downloads, counted on the server (`useDownload`) across the trial and after it,
until the person subscribes. Writing, imports and Bibo ask for a plan. A failed renewal keeps
Pro open for 3 days while Razorpay retries. Cancelling keeps Pro to the end of the paid period; cancelling during the
trial stops the subscription and nothing is charged. Moving between plans or periods happens at the next renewal;
Razorpay cannot change a UPI Autopay subscription, so those people cancel and subscribe to the other plan.

## Steps

1. **Firebase Blaze plan** (already pending for the OTP lock): server functions need it to reach Razorpay.
2. **Razorpay account**: sign up at razorpay.com and complete KYC. Razorpay checks the website for these pages, which are
   in the app and on the start screen: Terms of service, Privacy policy, Refunds and cancellation, Contact. Razorpay also
   asks for a **business address** on the contact page: add it to `POLICY.contact` in `src/app.html` first. The website
   was paused on 10 Nov 2026; it has to be live again for KYC.
3. **Enable Subscriptions** in the Razorpay dashboard (Subscriptions may need a request to Razorpay support).
4. **Create four plans** (Subscriptions → Plans): Pro monthly ₹3,000, Pro yearly ₹30,000, Ultra Pro monthly ₹6,000 and
   Ultra Pro yearly ₹60,000, each with interval 1. Copy the four plan ids (`plan_…`).
5. **API keys** (Account & Settings → API keys): generate a key pair. Test mode first.
6. **Server settings**: in the `functions` folder
   - `npx -y firebase-tools@latest functions:secrets:set RZP_KEY_ID`
   - `npx -y firebase-tools@latest functions:secrets:set RZP_KEY_SECRET`
   - `npx -y firebase-tools@latest functions:secrets:set RZP_WEBHOOK_SECRET` (any long random text; use the same in step 8)
   - put the plan ids in `functions/.env`: `RZP_PLAN_PRO_MONTH`, `RZP_PLAN_PRO_YEAR`, `RZP_PLAN_ULTRA_MONTH`,
     `RZP_PLAN_ULTRA_YEAR`
7. **Deploy**: run the "Deploy ScriptDesk server (Firebase)" workflow, or `firebase deploy --only functions,firestore:rules`.
   New functions: `subStatus`, `useDownload`, `subCreate`, `subVerify`, `subCancel`, `subChange`, `subInvoices`, `rzpWebhook`.
8. **Webhook** (Account & Settings → Webhooks → Add): URL
   `https://asia-south1-scriptdesk-3bed2.cloudfunctions.net/rzpWebhook`, the secret from step 6, and these events:
   subscription.authenticated, activated, charged, pending, halted, cancelled, completed, paused, resumed, updated.
9. **Switch it on**: in `config/firebase.public.json` set `"server": true` and `"billing": true`, rebuild, and test with
   Razorpay test cards and test UPI. Then switch the keys and plans to live mode.

## Where things are

- Server: `functions/billing.js`, tests in `functions/test/billing.test.js` (`npm test`).
- Plan state: `profiles/{uid}.bill`, written only by the server (database rules block the app).
- App: plan screen `planOpen()`, top-bar chip `#bPlan`, banner `billBanner()`, lock `billLocked()`, policies `POLICY`.
- App test: `tests/billing_plan.test.js`.

The policy texts are a starting point written for this app, not legal advice. Have them checked before going live.
