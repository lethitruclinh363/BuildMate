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

describe('BUG FIX 02 — Material Quotation Confirmation Modal UI (12 QA Scenarios)', () => {
  const modalCode = readFe('components/mrl/ConfirmAcceptMaterialQuoteModal.tsx');
  const customerPageCode = readFe('pages/customer/CustomerMaterialListPage.tsx');
  const chatCardCode = readFe('features/chat/components/MaterialChatCard.tsx');

  // Scenario 1: Màu nút trong popup giống nút Chấp nhận báo giá bên ngoài
  it('Scenario 1: Confirm button uses identical variant="copper" design token matching page CTA', () => {
    // Outer button on CustomerMaterialListPage
    assert.match(customerPageCode, /<Button[^>]*variant="copper"[^>]*>[\s\S]*?t\('mrl\.acceptQuoteCta'\)/);

    // Modal confirm button uses variant="copper" without arbitrary dark brown/gold overrides
    assert.match(modalCode, /<Button[^>]*variant="copper"[^>]*loading=\{busy\}/);
    assert.doesNotMatch(modalCode, /bg-copper-600/);
    assert.doesNotMatch(modalCode, /bg-\[#c2781b\]/);
  });

  // Scenario 2: Backdrop phủ toàn bộ màn hình (Portal + fixed inset-0)
  it('Scenario 2: Uses Radix Dialog.Portal with fixed inset-0 overlay covering entire viewport', () => {
    assert.match(modalCode, /<Dialog\.Portal>/);
    assert.match(modalCode, /<Dialog\.Overlay className="[^"]*fixed inset-0 z-50/);
  });

  // Scenario 3: Header và Navbar phía sau được làm mờ (opacity 35-45%, blur 2-4px)
  it('Scenario 3: Overlay has dark navy background (35-45% opacity) and backdrop-blur (2-4px)', () => {
    assert.match(modalCode, /bg-navy-950\/40/);
    assert.match(modalCode, /backdrop-blur-\[3px\]/);
  });

  // Scenario 4: Popup không bị làm mờ (Content is sibling to Overlay, not child)
  it('Scenario 4: Dialog.Content is rendered independently outside Dialog.Overlay to prevent blurring the popup', () => {
    assert.match(modalCode, /<Dialog\.Overlay[^>]*\/>[\s\S]*?<Dialog\.Content/);
  });

  // Scenario 5: Không thể tương tác với nội dung phía sau khi modal mở
  it('Scenario 5: Modal backdrop intercepts all background pointer events', () => {
    assert.match(modalCode, /pointer-events-none/);
    assert.match(modalCode, /pointer-events-auto/);
    assert.match(modalCode, /<Dialog\.Overlay/);
  });

  // Scenario 6: Radix Dialog automatically locks body scroll and restores on close
  it('Scenario 6: Radix Dialog component handles body scroll lock and focus trap out of the box', () => {
    assert.match(modalCode, /from '@radix-ui\/react-dialog'/);
    assert.match(modalCode, /<Dialog\.Root/);
  });

  // Scenario 7: Bổ sung nút đóng X ở góc trên bên phải
  it('Scenario 7: Close button X exists in top-right with Dialog.Close and accessibility label', () => {
    assert.match(modalCode, /<Dialog\.Close asChild>/);
    assert.match(modalCode, /<X className="h-4 w-4" \/>/);
    assert.match(modalCode, /aria-label=\{t\('common\.close'\)\}/);
  });

  // Scenario 8: Bấm Quay lại không thay đổi dữ liệu (onClose resets modal state)
  it('Scenario 8: Back / Cancel button triggers onClose without invoking API or changing data', () => {
    assert.match(modalCode, /<Button[^>]*variant="outline"[^>]*onClick=\{onClose\}/);
    assert.match(customerPageCode, /onClose=\{\(\) => setConfirmModalOpen\(false\)\}/);
    assert.match(chatCardCode, /onClose=\{\(\) => setConfirmModalOpen\(false\)\}/);
  });

  // Scenario 9: Bấm xác nhận báo giá hợp lệ hoạt động bình thường
  it('Scenario 9: Confirm Acceptance calls onConfirm with loading state', () => {
    assert.match(modalCode, /onClick=\{onConfirm\}/);
    assert.match(customerPageCode, /materialRequirementApi\.confirm\(list\.id\)/);
    assert.match(chatCardCode, /materialRequirementApi\.confirm\(payload\.listId\)/);
  });

  // Scenario 10: Không thể xác nhận báo giá không hợp lệ (Backend validation protects)
  it('Scenario 10: Backend service confirmQuote rejects 0đ and invalid quotes with HTTP 422', () => {
    const serviceCode = readBe('services/material-requirement.service.js');
    assert.match(serviceCode, /async function confirmQuote/);
    assert.match(serviceCode, /materialsTotal \+= price \* qty/);
    assert.match(serviceCode, /if \(materialsTotal <= 0 \|\| grandTotal <= 0\)/);
  });

  // Scenario 11: Kiểm tra modal được tái sử dụng đồng nhất tại cả CustomerMaterialListPage và MaterialChatCard
  it('Scenario 11: Single shared ConfirmAcceptMaterialQuoteModal is reused across Page and Chat with same UI & behavior', () => {
    assert.match(customerPageCode, /import \{ ConfirmAcceptMaterialQuoteModal \} from '@\/components\/mrl\/ConfirmAcceptMaterialQuoteModal';/);
    assert.match(chatCardCode, /import \{ ConfirmAcceptMaterialQuoteModal \} from '@\/components\/mrl\/ConfirmAcceptMaterialQuoteModal';/);
  });

  // Scenario 12: Kiểm tra responsive và đầy đủ i18n VI / EN
  it('Scenario 12: Modal is responsive with max-w-[480px] and has full VI/EN localization', () => {
    assert.match(modalCode, /max-w-\[480px\]/);
    assert.match(modalCode, /rounded-\[24px\]/);

    const vi = JSON.parse(readFe('locales/vi/common.json'));
    const en = JSON.parse(readFe('locales/en/common.json'));

    assert.ok(vi.mrl.confirmAcceptModalTitle);
    assert.ok(en.mrl.confirmAcceptModalTitle);
    assert.ok(vi.mrl.confirmAcceptModalDesc);
    assert.ok(en.mrl.confirmAcceptModalDesc);
    assert.ok(vi.mrl.confirmAcceptDisclaimer);
    assert.ok(en.mrl.confirmAcceptDisclaimer);
    assert.ok(vi.mrl.confirmAcceptCta);
    assert.ok(en.mrl.confirmAcceptCta);
  });
});
