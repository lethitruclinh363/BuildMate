const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

describe('Admin Escrow Release Confirmation Modal Requirements', () => {
  const adminSrc = path.join(__dirname, '../../../admin/src');

  it('1. EscrowReleaseModal exists and renders custom dialog without simulation text', () => {
    const modalPath = path.join(adminSrc, 'finance/EscrowReleaseModal.tsx');
    assert.ok(fs.existsSync(modalPath), 'EscrowReleaseModal.tsx must exist');
    const content = fs.readFileSync(modalPath, 'utf8');

    assert.ok(content.includes('releaseModalTitle'), 'Must reference releaseModalTitle');
    assert.ok(content.includes('releaseModalQuestion'), 'Must reference releaseModalQuestion');
    assert.ok(content.includes('releaseOrderCode'), 'Must display order code');
    assert.ok(content.includes('releaseContractor'), 'Must display contractor name');
    assert.ok(content.includes('releaseQuoteTotal'), 'Must display total quote amount');
    assert.ok(content.includes('releaseHoldAmount'), 'Must display 5% hold release amount');
    assert.ok(content.includes('btnConfirmRelease'), 'Must have confirm release action button');
    assert.ok(!content.includes('window.confirm'), 'Must not call window.confirm');
    assert.ok(!content.includes('window.alert'), 'Must not call window.alert');
    assert.ok(!content.includes('mô phỏng') && !content.includes('mock') && !content.includes('Mock'), 'Modal must not contain mock disclaimers');
  });

  it('2. OrderDetailPage uses EscrowReleaseModal and has NO window.confirm or (mock) text', () => {
    const pagePath = path.join(adminSrc, 'orders/OrderDetailPage.tsx');
    const content = fs.readFileSync(pagePath, 'utf8');

    assert.ok(!content.includes('window.confirm'), 'OrderDetailPage must not use window.confirm');
    assert.ok(!content.includes('window.alert'), 'OrderDetailPage must not use window.alert');
    assert.ok(content.includes('EscrowReleaseModal'), 'OrderDetailPage must import and use EscrowReleaseModal');
    assert.ok(content.includes('handleConfirmRelease'), 'OrderDetailPage must handle confirm release');
    assert.ok(!content.includes('mockWarning'), 'OrderDetailPage must not display mockWarning banner or alert');
  });

  it('3. EscrowPage uses EscrowReleaseModal, removed simulation banner, and has NO window.confirm', () => {
    const pagePath = path.join(adminSrc, 'finance/EscrowPage.tsx');
    const content = fs.readFileSync(pagePath, 'utf8');

    assert.ok(!content.includes('window.confirm'), 'EscrowPage must not use window.confirm');
    assert.ok(!content.includes('confirmMock'), 'EscrowPage must not have confirmMock helper');
    assert.ok(content.includes('EscrowReleaseModal'), 'EscrowPage must import and use EscrowReleaseModal');
    assert.ok(content.includes('handleOpenReleaseModal'), 'EscrowPage must open release modal');
    assert.ok(content.includes('handleConfirmRelease'), 'EscrowPage must handle release confirmation');
    assert.ok(!content.includes('pages.mockWarning'), 'EscrowPage must remove mock warning banner');
  });

  it('4. Localization files contain updated clean button label without (mock)', () => {
    const viPath = path.join(adminSrc, 'locales/vi.json');
    const enPath = path.join(adminSrc, 'locales/en.json');
    const vi = JSON.parse(fs.readFileSync(viPath, 'utf8'));
    const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));

    assert.equal(vi.pages.payout10, 'Giải ngân 5%');
    assert.equal(en.pages.payout10, 'Payout 5%');
    assert.equal(vi.escrow.releaseSuccessToast, 'Đã ghi nhận giải ngân 5% cho đội thợ thành công.');
    assert.equal(en.escrow.releaseSuccessToast, 'Successfully recorded 5% payout to contractor.');
    assert.equal(vi.escrow.releaseModalTitle, 'Xác nhận giải ngân');
    assert.equal(vi.escrow.btnConfirmRelease, 'Xác nhận giải ngân');
  });
});
