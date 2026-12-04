'use strict';
// Old receipts without a generation must be reverified once after this upgrade.
function receiptMatches(record, email, generation, now) {
  return !!record && record.email === email && record.expires > now &&
    Number.isSafeInteger(record.generation) && record.generation === generation;
}
module.exports = { receiptMatches };
