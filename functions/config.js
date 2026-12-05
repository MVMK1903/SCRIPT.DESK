'use strict';
// Settings shared by every ScriptDesk server function.
const { defineSecret, defineString } = require('firebase-functions/params');

module.exports = {
  OPTS: { region: 'asia-south1', maxInstances: 10 },
  GMAIL_USER: defineSecret('GMAIL_USER'),
  GMAIL_APP_PASSWORD: defineSecret('GMAIL_APP_PASSWORD'),
  // Razorpay (subscriptions). The key id is not secret but the server needs it with the secret for API calls.
  RZP_KEY_ID: defineSecret('RZP_KEY_ID'),
  RZP_KEY_SECRET: defineSecret('RZP_KEY_SECRET'),
  RZP_WEBHOOK_SECRET: defineSecret('RZP_WEBHOOK_SECRET'),
  // Plan ids from the Razorpay dashboard (Subscriptions > Plans): Pro and Ultra Pro, each monthly and yearly.
  RZP_PLAN_PRO_MONTH: defineString('RZP_PLAN_PRO_MONTH', { default: '' }),
  RZP_PLAN_PRO_YEAR: defineString('RZP_PLAN_PRO_YEAR', { default: '' }),
  RZP_PLAN_ULTRA_MONTH: defineString('RZP_PLAN_ULTRA_MONTH', { default: '' }),
  RZP_PLAN_ULTRA_YEAR: defineString('RZP_PLAN_ULTRA_YEAR', { default: '' })
};
