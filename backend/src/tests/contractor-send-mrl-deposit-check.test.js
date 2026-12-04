const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { isDepositPaidForRequest, isMaterialListUnlocked } = require('../utils/quotation-materials');
const { PAYMENT_TYPE, PAYMENT_STATUS, ORDER_STATUS } = require('../utils/order.rules');

describe('Contractor Send MRL Deposit Check & Payment Invariants', () => {
  it('1. order.rules exports PAYMENT_TYPE and PAYMENT_STATUS correctly', () => {
    assert.ok(PAYMENT_TYPE, 'PAYMENT_TYPE must be exported from order.rules');
    assert.equal(PAYMENT_TYPE.DEPOSIT, 'DEPOSIT');
    assert.ok(PAYMENT_STATUS, 'PAYMENT_STATUS must be exported from order.rules');
    assert.equal(PAYMENT_STATUS.PAID, 'PAID');
    assert.equal(PAYMENT_STATUS.UNPAID, 'UNPAID');
    assert.equal(PAYMENT_STATUS.PENDING, 'PENDING');
  });

  it('2. isDepositPaidForRequest does not throw TypeError on undefined PAYMENT_TYPE', async () => {
    // Calling with empty or invalid IDs must return false cleanly without uncaught TypeError
    const res = await isDepositPaidForRequest('dummy_req_id_never_throws');
    assert.equal(res, false, 'Invalid request returns false gracefully');
  });

  it('3. isDepositPaidForRequest returns true for actual paid deposit order', async () => {
    // Order 1298 with paid deposit of 47,250 on 315,000 (15%)
    const res = await isDepositPaidForRequest('5834267fea1a9b607d8644d4');
    assert.equal(res, true, 'Paid deposit of 15% must return true');
  });

  it('4. isDepositPaidForRequest supports numeric request ID and numeric quotation ID', async () => {
    const resReq = await isDepositPaidForRequest('1301');
    assert.equal(resReq, true, 'Numeric request ID 1301 resolves and returns true');

    const resQuote = await isDepositPaidForRequest(null, '1287');
    assert.equal(resQuote, true, 'Numeric quote ID 1287 resolves and returns true');
  });

  it('5. isDepositPaidForRequest rejects null and empty inputs', async () => {
    assert.equal(await isDepositPaidForRequest(null, null), false);
    assert.equal(await isDepositPaidForRequest('', ''), false);
  });
});
