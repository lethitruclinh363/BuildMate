const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  snapshotContractorQuote,
  defaultEscrowRecord,
  applyDepositCaptured,
  releaseEscrow,
  roundVnd,
  DEPOSIT_RATE,
  PLATFORM_FEE_RATE,
  CONTRACTOR_HOLD_RATE,
  ESCROW_STATUS,
  PAYOUT_STATUS,
} = require('../utils/contractor-finance');
const escrowService = require('../services/escrowService');

describe('Contractor 5% Hold Release Calculation (5% of Order Total)', () => {
  const TEST_TABLE = [
    { orderTotal: 315_000, deposit15: 47_250, platform10: 31_500, hold5: 15_750, wrongHold: 2_363 },
    { orderTotal: 520_000, deposit15: 78_000, platform10: 52_000, hold5: 26_000, wrongHold: 3_900 },
    { orderTotal: 1_000_000, deposit15: 150_000, platform10: 100_000, hold5: 50_000, wrongHold: 7_500 },
    { orderTotal: 2_000_000, deposit15: 300_000, platform10: 200_000, hold5: 100_000, wrongHold: 15_000 },
    { orderTotal: 5_000_000, deposit15: 750_000, platform10: 500_000, hold5: 250_000, wrongHold: 37_500 },
  ];

  it('1. Verifies exact formula: depositAmount = orderTotal * 15%, platformCommission = orderTotal * 10%, contractorHold = depositAmount - platformCommission', () => {
    assert.equal(DEPOSIT_RATE, 0.15, 'Deposit rate must remain 15%');
    assert.equal(PLATFORM_FEE_RATE, 0.10, 'Platform fee rate must remain 10%');
    assert.equal(CONTRACTOR_HOLD_RATE, 0.05, 'Contractor hold rate must be 5% of total order');

    for (const item of TEST_TABLE) {
      const snap = snapshotContractorQuote(item.orderTotal);
      assert.equal(snap.ok, true, `Snapshot ok for ${item.orderTotal}`);
      assert.equal(snap.totalAmount, item.orderTotal);
      assert.equal(snap.depositAmount, item.deposit15, `Deposit mismatch for ${item.orderTotal}`);
      assert.equal(snap.platformFee, item.platform10, `Platform fee mismatch for ${item.orderTotal}`);
      assert.equal(snap.contractorHold, item.hold5, `Hold mismatch for ${item.orderTotal}`);
      assert.notEqual(snap.contractorHold, item.wrongHold, `Hold must NOT be old 5% of deposit (${item.wrongHold})`);
      assert.equal(snap.contractorHold, snap.depositAmount - snap.platformFee);
      assert.equal(snap.remainingAmount, item.orderTotal - item.deposit15);
    }
  });

  it('2. Specifically verifies 520,000 VND yields 26,000 VND and 315,000 VND yields 15,750 VND', () => {
    const snap520 = snapshotContractorQuote(520_000);
    assert.equal(snap520.depositAmount, 78_000);
    assert.equal(snap520.platformFee, 52_000);
    assert.equal(snap520.contractorHold, 26_000);
    assert.notEqual(snap520.contractorHold, 3_900);
    assert.equal(snap520.remainingAmount, 442_000);
    assert.equal(snap520.contractorTotalEarning, 468_000);

    const snap315 = snapshotContractorQuote(315_000);
    assert.equal(snap315.depositAmount, 47_250);
    assert.equal(snap315.platformFee, 31_500);
    assert.equal(snap315.contractorHold, 15_750);
    assert.notEqual(snap315.contractorHold, 2_363);
    assert.equal(snap315.remainingAmount, 267_750);
    assert.equal(snap315.contractorTotalEarning, 283_500);
  });

  it('3. Verifies escrowService.financeOf normalizes old buggy contractorHold to 5% of order total', () => {
    const mockPaymentWithOldHold = {
      amount: 78_000,
      metadata: {
        finance: {
          totalAmount: 520_000,
          depositAmount: 78_000,
          platformFee: 52_000,
          contractorHold: 3_900, // old buggy 5% of deposit
          remainingAmount: 442_000,
        },
        escrow: {
          status: 'HELD',
          grossAmount: 78_000,
          contractorHoldAmount: 3_900, // old buggy value
        },
      },
    };

    const { finance, escrow } = escrowService.financeOf(mockPaymentWithOldHold);
    assert.equal(finance.depositAmount, 78_000);
    assert.equal(finance.contractorHold, 26_000, 'Must normalize contractorHold to 26,000');
    assert.equal(escrow.contractorHoldAmount, 26_000, 'Must normalize escrow holdAmount to 26,000');
  });

  it('4. Verifies releaseEscrow state machine releases exactly 5% of order total', () => {
    const snap = snapshotContractorQuote(520_000);
    const initialEscrow = defaultEscrowRecord(snap);
    const held = applyDepositCaptured(initialEscrow);
    assert.equal(held.ok, true);

    const released = releaseEscrow(held.escrow);
    assert.equal(released.ok, true);
    assert.equal(released.escrow.status, ESCROW_STATUS.RELEASED);
    assert.equal(released.escrow.payoutStatus, PAYOUT_STATUS.PAID);
    assert.equal(released.escrow.releasedAmount, 26_000, 'Released amount must be 26,000');
    assert.equal(released.escrow.payoutAmount, 26_000, 'Payout amount must be 26,000');
  });

  it('5. Verifies frontend and admin code have no depositAmount * 0.05 formulas for hold amount', () => {
    const adminModal = fs.readFileSync(path.join(__dirname, '../../../admin/src/finance/EscrowReleaseModal.tsx'), 'utf8');
    const adminEscrow = fs.readFileSync(path.join(__dirname, '../../../admin/src/finance/EscrowPage.tsx'), 'utf8');
    const adminOrder = fs.readFileSync(path.join(__dirname, '../../../admin/src/orders/OrderDetailPage.tsx'), 'utf8');
    const feFinance = fs.readFileSync(path.join(__dirname, '../../../frontend/src/lib/contractor-finance.ts'), 'utf8');
    const feOrderDetail = fs.readFileSync(path.join(__dirname, '../../../frontend/src/pages/contractor/ContractorOrderDetailPage.tsx'), 'utf8');

    assert.ok(!adminModal.includes('depositAmount * 0.05'), 'EscrowReleaseModal must not calculate hold from depositAmount * 0.05');
    assert.ok(adminModal.includes('depositAmount - platformFee'), 'EscrowReleaseModal must calculate hold from depositAmount - platformFee');

    assert.ok(!adminEscrow.includes('deposit * 0.05'), 'EscrowPage must not calculate hold from deposit * 0.05');
    assert.ok(!adminOrder.includes('order.amount * 0.15 * 0.05'), 'OrderDetailPage must not calculate hold from deposit * 0.05');

    assert.ok(!feFinance.includes('depositAmount * 0.05'), 'Frontend contractor-finance must not calculate hold from depositAmount * 0.05');
    assert.ok(feFinance.includes('depositAmount - platformFee'), 'Frontend contractor-finance must calculate hold from depositAmount - platformFee');

    assert.ok(!feOrderDetail.includes('deposit * 0.05'), 'Frontend ContractorOrderDetailPage must not use deposit * 0.05');
  });

  it('6. Preserves actual historical payoutAmount on already-RELEASED escrows while reporting expected 5% order total', () => {
    const paymentPaidHistorical = {
      amount: 78_000,
      metadata: {
        finance: {
          totalAmount: 520_000,
          depositAmount: 78_000,
          platformFee: 52_000,
          contractorHold: 3_900,
          remainingAmount: 442_000,
        },
        escrow: {
          status: 'RELEASED',
          payoutStatus: 'PAID',
          grossAmount: 78_000,
          contractorHoldAmount: 3_900,
          releasedAmount: 3_900,
          payoutAmount: 3_900,
        },
      },
    };
    const { finance, escrow } = escrowService.financeOf(paymentPaidHistorical);
    assert.equal(finance.contractorHold, 26_000);
    assert.equal(escrow.releasedAmount, 3_900);
    assert.equal(escrow.payoutAmount, 3_900);
  });

  it('7. Verifies admin/frontend locales have common.cancel, alreadyPaidOut="Đã giải ngân", and zero 5%-of-deposit labels', () => {
    const adminVi = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../admin/src/locales/vi.json'), 'utf8'));
    const adminEn = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../admin/src/locales/en.json'), 'utf8'));
    const feViFinance = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../frontend/src/locales/vi/finance.json'), 'utf8'));
    const feEnFinance = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../frontend/src/locales/en/finance.json'), 'utf8'));
    const feViQuote = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../frontend/src/locales/vi/quotation.json'), 'utf8'));
    const feEnQuote = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../frontend/src/locales/en/quotation.json'), 'utf8'));

    assert.equal(adminVi.common.cancel, 'Hủy');
    assert.equal(adminEn.common.cancel, 'Cancel');
    assert.equal(adminVi.escrow.alreadyPaidOut, 'Đã giải ngân');
    assert.equal(adminEn.escrow.alreadyPaidOut, 'Paid out');
    assert.equal(adminVi.escrow.releaseHoldAmount, 'Giải ngân cho đội thợ (5% giá trị đơn hàng)');
    assert.equal(adminEn.escrow.releaseHoldAmount, 'Contractor payout (5% of order total)');
    assert.match(feViFinance.earn.shareDesc, /Đội thợ nhận 5% tổng giá trị đơn hàng từ khoản tiền đặt cọc 15% do BuildMate quản lý/);

    for (const [name, obj] of Object.entries({ adminVi, adminEn, feViFinance, feEnFinance, feViQuote, feEnQuote })) {
      const txt = JSON.stringify(obj);
      assert.equal(/5% tiền cọc|5% of deposit/i.test(txt), false, `Found stale 5%-of-deposit text in ${name}`);
    }
  });
});
