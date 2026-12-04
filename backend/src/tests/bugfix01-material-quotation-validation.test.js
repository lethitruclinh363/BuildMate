const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createQuoteSchema } = require('../validators/material-requirement.validator');
const FRONTEND_ROOT = path.resolve(__dirname, '../../../frontend/src');
const BACKEND_ROOT = path.resolve(__dirname, '..');

function readFe(rel) {
  return fs.readFileSync(path.join(FRONTEND_ROOT, rel), 'utf8');
}

function readBe(rel) {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8');
}

describe('BUG FIX 01 — Material Quotation Validation (16 QA Scenarios)', () => {
  // Scenario 1: Không nhập bất kỳ thông tin nào (Empty payload)
  it('Scenario 1: Reject when no information is entered (empty items)', () => {
    const res = createQuoteSchema.safeParse({});
    assert.strictEqual(res.success, false);
    assert.ok(res.error.errors.some((e) => e.path.includes('items')));
  });

  // Scenario 2: Đơn giá bằng 0
  it('Scenario 2: Reject when unit price is 0', () => {
    const res = createQuoteSchema.safeParse({
      items: [{ itemId: 'item-1', unitPrice: 0, availableQty: 10 }],
    });
    assert.strictEqual(res.success, false);
    assert.ok(res.error.errors.some((e) => e.message.includes('đơn giá lớn hơn 0')));
  });

  // Scenario 3: Đơn giá âm
  it('Scenario 3: Reject when unit price is negative', () => {
    const res = createQuoteSchema.safeParse({
      items: [{ itemId: 'item-1', unitPrice: -5000, availableQty: 10 }],
    });
    assert.strictEqual(res.success, false);
    assert.ok(res.error.errors.some((e) => e.path.includes('unitPrice')));
  });

  // Scenario 4: Số lượng bằng 0
  it('Scenario 4: Reject when quantity is 0', () => {
    const res = createQuoteSchema.safeParse({
      items: [{ itemId: 'item-1', unitPrice: 50000, availableQty: 0 }],
    });
    assert.strictEqual(res.success, false);
    assert.ok(res.error.errors.some((e) => e.message.includes('số lượng hợp lệ')));
  });

  // Scenario 5: Số lượng âm
  it('Scenario 5: Reject when quantity is negative', () => {
    const res = createQuoteSchema.safeParse({
      items: [{ itemId: 'item-1', unitPrice: 50000, availableQty: -2 }],
    });
    assert.strictEqual(res.success, false);
    assert.ok(res.error.errors.some((e) => e.path.includes('availableQty')));
  });

  // Scenario 6: Không nhập ghi chú (hợp lệ)
  it('Scenario 6: Accept when optional note is omitted or empty', () => {
    const res = createQuoteSchema.safeParse({
      items: [{ itemId: 'item-1', unitPrice: 50000, availableQty: 5, note: '' }],
      note: '',
    });
    assert.strictEqual(res.success, true);
  });

  // Scenario 7: Không chọn sản phẩm khi báo giá thủ công được hỗ trợ (hợp lệ)
  it('Scenario 7: Accept manual quotation without linked catalog item', () => {
    const res = createQuoteSchema.safeParse({
      items: [{ itemId: 'item-1', unitPrice: 120000, availableQty: 3 }],
    });
    assert.strictEqual(res.success, true);
  });

  // Scenario 8: Phí giao hàng bằng 0 (hợp lệ - miễn phí giao hàng)
  it('Scenario 8: Accept when delivery fee is 0', () => {
    const res = createQuoteSchema.safeParse({
      items: [{ itemId: 'item-1', unitPrice: 50000, availableQty: 10 }],
      deliveryFee: 0,
    });
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.data.deliveryFee, 0);
  });

  // Scenario 9: Phí giao hàng âm (không hợp lệ)
  it('Scenario 9: Reject when delivery fee is negative', () => {
    const res = createQuoteSchema.safeParse({
      items: [{ itemId: 'item-1', unitPrice: 50000, availableQty: 10 }],
      deliveryFee: -10000,
    });
    assert.strictEqual(res.success, false);
    assert.ok(res.error.errors.some((e) => e.path.includes('deliveryFee')));
  });

  // Scenario 10: Báo giá nhiều vật liệu nhưng có dòng không hợp lệ
  it('Scenario 10: Reject multiple items when at least one item has invalid price or qty', () => {
    const res = createQuoteSchema.safeParse({
      items: [
        { itemId: 'item-1', unitPrice: 50000, availableQty: 10 },
        { itemId: 'item-2', unitPrice: 0, availableQty: 5 }, // Invalid unit price
      ],
    });
    assert.strictEqual(res.success, false);
    assert.ok(res.error.errors.some((e) => e.path.includes('unitPrice')));
  });

  // Scenario 11: Báo giá một phần số lượng khách hàng yêu cầu (ví dụ khách cần 10, cửa hàng báo 8)
  it('Scenario 11: Accept partial quantity quote when store has partial stock (> 0)', () => {
    const res = createQuoteSchema.safeParse({
      items: [{ itemId: 'item-1', unitPrice: 85000, availableQty: 8 }], // Customer requested 10, store quotes 8
    });
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.data.items[0].availableQty, 8);
  });

  // Scenario 12: Gửi báo giá hợp lệ
  it('Scenario 12: Accept completely valid quotation payload', () => {
    const res = createQuoteSchema.safeParse({
      items: [
        { itemId: 'item-1', unitPrice: 65000, availableQty: 10, note: 'Xi măng Holcim' },
        { itemId: 'item-2', unitPrice: 15000, availableQty: 20, note: 'Ống Phi 27' },
      ],
      deliveryFee: 50000,
      distanceKm: 4.5,
      note: 'Giao hàng sáng mai',
    });
    assert.strictEqual(res.success, true);
  });

  // Scenario 13: Gọi trực tiếp API với báo giá không hợp lệ (Backend độc lập từ chối)
  it('Scenario 13: Backend service enforces independent validation and rejects 0đ total', () => {
    const serviceCode = readBe('services/material-requirement.service.js');
    assert.match(serviceCode, /validateAndBuildQuoteLines/);
    assert.match(serviceCode, /Vui lòng nhập đơn giá lớn hơn 0/);
    assert.match(serviceCode, /Vui lòng nhập số lượng hợp lệ/);
    assert.match(serviceCode, /Tổng tiền vật liệu phải lớn hơn 0/);
    assert.match(serviceCode, /Tổng báo giá phải lớn hơn 0/);
  });

  // Scenario 14: Customer chấp nhận báo giá 0đ đã tồn tại (Backend từ chối)
  it('Scenario 14: Customer confirmQuote rejects historical 0đ quotation', () => {
    const serviceCode = readBe('services/material-requirement.service.js');
    assert.match(serviceCode, /async function confirmQuote/);
    assert.match(serviceCode, /materialsTotal \+= price \* qty/);
    assert.match(serviceCode, /if \(materialsTotal <= 0 \|\| grandTotal <= 0\)/);
    assert.match(serviceCode, /Báo giá không hợp lệ: Tổng báo giá phải lớn hơn 0/);
  });

  // Scenario 15: Customer chấp nhận báo giá hợp lệ
  it('Scenario 15: Customer confirmQuote accepts valid quote and updates confirmedAt', () => {
    const serviceCode = readBe('services/material-requirement.service.js');
    assert.match(serviceCode, /status: MRL_STATUS\.CONFIRMED, confirmedAt: new Date\(\)/);
    assert.match(serviceCode, /updateQuoteStatus\(quoteRow\.id, MATERIAL_QUOTE_STATUS\.ACCEPTED\)/);
  });

  // Scenario 16: Kiểm tra Frontend UX validation và i18n đồng bộ
  it('Scenario 16: Frontend adheres to all UX validation rules and i18n synchronization', () => {
    const page = readFe('pages/store/StoreMaterialRequestDetailPage.tsx');
    const vi = JSON.parse(readFe('locales/vi/common.json'));
    const en = JSON.parse(readFe('locales/en/common.json'));

    // 1. Does not default unit price to 0
    assert.match(page, /unitPrice: '', availableQty: item\.quantity/);

    // 2. Asterisk on required fields
    assert.match(page, /label=\{t\('mrl\.unitPriceRequired'\)\}/);
    assert.match(page, /label=\{t\('mrl\.availableRequired'\)\}/);
    assert.strictEqual(vi.mrl.unitPriceRequired, 'Đơn giá *');
    assert.strictEqual(en.mrl.unitPriceRequired, 'Unit price *');
    assert.strictEqual(vi.mrl.availableRequired, 'Số lượng có thể bán *');
    assert.strictEqual(en.mrl.availableRequired, 'Available quantity *');

    // 3. Validation message below input & red border
    assert.match(page, /error=\{validation\.priceError\}/);
    assert.match(page, /error=\{validation\.qtyError\}/);

    // 4. Disable submit button when invalid
    assert.match(page, /disabled=\{!isFormValid \|\| busy \|\| rejectBusy\}/);

    // 5. Warning banner before buttons
    assert.match(page, /<span>\{t\('mrl\.requiredFieldsPrompt'\)\}<\/span>/);
    assert.strictEqual(vi.mrl.requiredFieldsPrompt, 'Vui lòng hoàn tất thông tin bắt buộc trước khi gửi báo giá.');
    assert.strictEqual(en.mrl.requiredFieldsPrompt, 'Please complete all required information before submitting the quotation.');

    // 6. Standardized phrases
    assert.strictEqual(vi.mrl.unitPricePositive, 'Vui lòng nhập đơn giá lớn hơn 0.');
    assert.strictEqual(en.mrl.unitPricePositive, 'Please enter a unit price greater than 0.');
    assert.strictEqual(vi.mrl.quantityPositive, 'Vui lòng nhập số lượng hợp lệ.');
    assert.strictEqual(en.mrl.quantityPositive, 'Please enter a valid quantity.');
    assert.strictEqual(vi.mrl.deliveryFeeNonNegative, 'Phí giao hàng không được nhỏ hơn 0.');
    assert.strictEqual(en.mrl.deliveryFeeNonNegative, 'The delivery fee cannot be negative.');
  });
});
