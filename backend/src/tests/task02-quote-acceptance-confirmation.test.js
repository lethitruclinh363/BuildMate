const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FRONTEND_ROOT = path.resolve(__dirname, '../../../frontend/src');
const BACKEND_ROOT = path.resolve(__dirname, '..');

function readFe(rel) {
  return fs.readFileSync(path.join(FRONTEND_ROOT, rel), 'utf8');
}

function readBe(rel) {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8');
}

describe('TASK 02 — Material Quotation Acceptance Confirmation', () => {
  it('1. Reusable ConfirmAcceptMaterialQuoteModal component contains all required elements', () => {
    const modal = readFe('components/mrl/ConfirmAcceptMaterialQuoteModal.tsx');

    // Store name, materialsTotal, deliveryFee, grandTotal props
    assert.match(modal, /storeName\?: string/);
    assert.match(modal, /materialsTotal: number/);
    assert.match(modal, /deliveryFee\?: number/);
    assert.match(modal, /grandTotal: number/);
    assert.match(modal, /busy\?: boolean/);
    assert.match(modal, /onConfirm: \(\) => void/);
    assert.match(modal, /onClose: \(\) => void/);

    // Disclaimer regarding external delivery and payment
    assert.match(modal, /t\(['"]mrl\.confirmAcceptDisclaimer['"]\)/);

    // Cancel and Confirm Acceptance buttons with busy protection
    assert.match(modal, /t\(['"]common\.back['"]\)/);
    assert.match(modal, /t\(['"]mrl\.confirmAcceptCta['"]\)/);
    assert.match(modal, /disabled=\{busy\}/);
  });

  it('2. CustomerMaterialListPage: Accept button only opens modal without calling API directly', () => {
    const page = readFe('pages/customer/CustomerMaterialListPage.tsx');

    // Accept button triggers modal open, not direct API call
    assert.match(
      page,
      /<Button[^>]*onClick=\{\(\) => setConfirmModalOpen\(true\)\}[^>]*>[\s\S]*?\{busy \? t\('common\.loading'\) : t\('mrl\.acceptQuoteCta'\)\}/,
      'Accept button must open modal'
    );

    // Modal renders with onConfirm triggering API and onClose resetting modal
    assert.match(page, /<ConfirmAcceptMaterialQuoteModal/);
    assert.match(page, /onClose=\{\(\) => setConfirmModalOpen\(false\)\}/);
    assert.match(page, /materialRequirementApi\.confirm\(list\.id\)/);
  });

  it('3. MaterialChatCard: Accept button only opens modal with anti-double-click protection', () => {
    const card = readFe('features/chat/components/MaterialChatCard.tsx');

    // Accept button triggers modal open
    assert.match(
      card,
      /onClick=\{\(\) => setConfirmModalOpen\(true\)\}/,
      'Chat card accept button must open modal'
    );

    // Double-click protection via ref
    assert.match(card, /confirmingRef = useRef\(false\)/);
    assert.match(card, /if\s*\(confirmingRef\.current \|\| actionBusy \|\| !payload\.listId\)\s*return/);

    // Modal renders with props and dismiss handler
    assert.match(card, /<ConfirmAcceptMaterialQuoteModal/);
    assert.match(card, /onClose=\{\(\) => setConfirmModalOpen\(false\)\}/);
    assert.match(card, /onConfirm=\{\(\) => void handleConfirm\(\)\}/);
  });

  it('4. Backend confirmQuote checks customer ownership, valid quote state, and uses atomic lock', () => {
    const service = readBe('services/material-requirement.service.js');

    // Role gate
    assert.match(service, /if \(user\.role !== ROLES\.CUSTOMER\) throw new ApiError\(403/);

    // Atomic lock per list
    assert.match(service, /withLock\(`confirm:\$\{id\}`/);

    // Valid state check
    assert.match(service, /if \(!quote \|\| !canConfirmQuote\(list\.status, quote\.status\)\)/);

    // Real-time synchronization: store notification, store chat message, and WebSocket broadcast
    assert.match(service, /postStoreChat\(latest, user\.id, confirmedPayload\(latest\)/);
    assert.match(service, /emitMrlUpdate\(latest\)/);
  });

  it('5. Backend records exact confirmation timestamp (confirmed_at / accepted_at)', () => {
    const service = readBe('services/material-requirement.service.js');
    const repo = readBe('repositories/materialRequirement.postgres.js');

    // Service passes confirmedAt
    assert.match(service, /updateList\(listPk, \{ status: MRL_STATUS\.CONFIRMED, confirmedAt: new Date\(\) \}\)/);

    // Repo updates accepted_at on quote and confirmed_at on list
    assert.match(repo, /accepted_at = CASE WHEN \$\{status\} = 'ACCEPTED' THEN now\(\) ELSE accepted_at END/);
    assert.match(repo, /confirmed_at = CASE/);

    // Schema adds confirmed_at and accepted_at columns
    assert.match(repo, /ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ\(6\)/);
    assert.match(repo, /ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ\(6\)/);

    // Public DTOs expose confirmedAt and acceptedAt
    assert.match(repo, /confirmedAt: row\.confirmed_at/);
    assert.match(repo, /acceptedAt: row\.accepted_at/);
  });

  it('6. i18n keys for confirmation modal are complete in both VI and EN', () => {
    const vi = JSON.parse(readFe('locales/vi/common.json'));
    const en = JSON.parse(readFe('locales/en/common.json'));

    assert.equal(vi.mrl.confirmAcceptModalTitle, 'Xác nhận chấp nhận báo giá');
    assert.equal(en.mrl.confirmAcceptModalTitle, 'Confirm quotation acceptance');

    assert.equal(vi.mrl.confirmAcceptModalDesc, 'Bạn có chắc chắn muốn chấp nhận báo giá vật liệu từ cửa hàng này không?');
    assert.equal(en.mrl.confirmAcceptModalDesc, 'Are you sure you want to accept the material quotation from this store?');

    assert.equal(vi.mrl.totalQuote, 'Tổng báo giá');
    assert.equal(en.mrl.totalQuote, 'Total quote');

    assert.equal(
      vi.mrl.confirmAcceptDisclaimer,
      'Việc giao nhận và thanh toán được thực hiện trực tiếp giữa bạn và cửa hàng vật liệu.'
    );
    assert.equal(
      en.mrl.confirmAcceptDisclaimer,
      'Delivery and payment are handled directly between you and the material store.'
    );

    assert.equal(vi.mrl.confirmAcceptCta, 'Xác nhận chấp nhận');
    assert.equal(en.mrl.confirmAcceptCta, 'Confirm acceptance');
  });
});
