# ScriptDesk Pro: switching on subscriptions

ScriptDesk Pro is one plan: **₹3,000 a month** or **₹30,000 a year** (two months free), taxes included, with a
**14-day free trial** for every new account (no card). Prices live in `PRICE` in `src/app.html`; the amounts charged come
from the Razorpay plans, so change both together.

Until the steps below are done, every build stays fully open: the plan screen says "Payments open soon" and nothing is
locked. The Claude preview always stays open.

## What happens after the trial

Scripts stay open to read and download (Excel, PDF, email). Writing, imports and Bibo ask for Pro. A failed renewal keeps
Pro open for 3 days while Razorpay retries. Cancelling keeps Pro to the end of the paid period; cancelling during the
trial stops the subscription and nothing is charged.

## Steps

1. **Firebase Blaze plan** (already pending for the OTP lock): server functions need it to reach Razorpay.
2. **Razorpay account**: sign up at razorpay.com and complete KYC. Razorpay checks the website for these pages, which are
   in the app and on the start screen: Terms of service, Privacy policy, Refunds and cancellation, Contact. Razorpay also
   asks for a **business address** on the contact page: add it to `POLICY.contact` in `src/app.html` first. The website
   was paused on 10 Nov 2026; it has to be live again for KYC.
3. **Enable Subscriptions** in the Razorpay dashboard (Subscriptions may need a request to Razorpay support).
4. **Create two plans** (Subscriptions → Plans): "ScriptDesk Pro monthly", period monthly, interval 1, ₹3,000; "ScriptDesk
   Pro yearly", period yearly, interval 1, ₹30,000. Copy both plan ids (`plan_…`).
5. **API keys** (Account & Settings → API keys): generate a key pair. Test mode first.
6. **Server settings**: in the `functions` folder
   - `npx -y firebase-tools@latest functions:secrets:set RZP_KEY_ID`
   - `npx -y firebase-tools@latest functions:secrets:set RZP_KEY_SECRET`
   - `npx -y firebase-tools@latest functions:secrets:set RZP_WEBHOOK_SECRET` (any long random text; use the same in step 8)
   - put the plan ids in `functions/.env`: `RZP_PLAN_MONTH=plan_…` and `RZP_PLAN_YEAR=plan_…`
7. **Deploy**: run the "Deploy ScriptDesk server (Firebase)" workflow, or `firebase deploy --only functions,firestore:rules`.
   New functions: `subStatus`, `subCreate`, `subVerify`, `subCancel`, `subChange`, `subInvoices`, `rzpWebhook`.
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
