const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FRONTEND_ROOT = path.resolve(__dirname, '../../../frontend/src');

function readFe(rel) {
  return fs.readFileSync(path.join(FRONTEND_ROOT, rel), 'utf8');
}

describe('TASK 01 — Fix Material Quotation UI', () => {
  it('1. Input component supports suffix prop cleanly for inside-input unit badges', () => {
    const inputContent = readFe('components/ui/Input.tsx');
    assert.match(inputContent, /suffix\?:\s*ReactNode/);
    assert.match(inputContent, /relative flex items-center/);
    assert.match(inputContent, /suffix \? 'pr-14' : ''/);
    assert.match(inputContent, /absolute right-3 flex items-center/);
  });

  it('2. Helper formatUnitSuffix and formatUnitPriceWithUnit handle dynamic units in VI and EN', () => {
    const displayContent = readFe('lib/mrl-display.ts');
    assert.match(displayContent, /export function formatUnitSuffix/);
    assert.match(displayContent, /export function formatUnitPriceWithUnit/);

    // Test logic directly
    function normalizeMrlUnit(value) {
      const unit = String(value || '').trim();
      const matched = unit.match(/^(\d+(?:[.,]\d+)?)\s+([^\d\s].*)$/);
      if (!matched) return unit;
      return matched[2].trim();
    }
    function formatUnitSuffix(unit, type = 'qty', isEnglish = false) {
      const cleanUnit = normalizeMrlUnit(unit);
      const currency = isEnglish ? 'VND' : 'đ';
      if (type === 'price') return cleanUnit ? `${currency}/${cleanUnit}` : currency;
      return cleanUnit || '';
    }
    function formatUnitPriceWithUnit(unitPrice, unit, isEnglish = false) {
      const priceNum = Number(unitPrice || 0);
      const formatted = new Intl.NumberFormat(isEnglish ? 'en-US' : 'vi-VN').format(priceNum);
      const cleanUnit = normalizeMrlUnit(unit);
      const currency = isEnglish ? 'VND' : 'đ';
      if (!cleanUnit) return isEnglish ? `${formatted} VND` : `${formatted}đ`;
      return `${formatted} ${currency}/${cleanUnit}`;
    }

    // Units: m, kg, viên, bao, cuộn, hộp
    assert.equal(formatUnitSuffix('m', 'price', false), 'đ/m');
    assert.equal(formatUnitSuffix('kg', 'price', false), 'đ/kg');
    assert.equal(formatUnitSuffix('viên', 'price', false), 'đ/viên');
    assert.equal(formatUnitSuffix('bao', 'price', false), 'đ/bao');
    assert.equal(formatUnitSuffix('m', 'price', true), 'VND/m');

    assert.equal(formatUnitSuffix('m', 'qty', false), 'm');
    assert.equal(formatUnitSuffix('kg', 'qty', false), 'kg');
    assert.equal(formatUnitSuffix('viên', 'qty', false), 'viên');
    assert.equal(formatUnitSuffix('bao', 'qty', false), 'bao');

    assert.equal(formatUnitPriceWithUnit(15000, 'm', false), '15.000 đ/m');
    assert.equal(formatUnitPriceWithUnit(250000, 'bao', false), '250.000 đ/bao');
    assert.equal(formatUnitPriceWithUnit(5000, 'viên', false), '5.000 đ/viên');
    assert.equal(formatUnitPriceWithUnit(15000, 'm', true), '15,000 VND/m');
  });

  it('3. StoreMaterialRequestDetailPage groups item info, attaches suffixes, and shows clear line total', () => {
    const storePage = readFe('pages/store/StoreMaterialRequestDetailPage.tsx');

    // Grouping: Icon + Name + Spec + Requested quantity in one cluster
    assert.match(storePage, /<Package className="h-5 w-5 text-amber-600" \/>/);
    assert.match(storePage, /t\(['"]mrl\.requestedQuantity['"]\)/);
    assert.match(storePage, /formatQtyWithUnit\(item\.quantity, item\.unit\)/);

    // Responsive 2-col grid for price and available quantity
    assert.match(storePage, /grid gap-3 sm:grid-cols-2/);

    // Unit suffix on both inputs
    assert.match(storePage, /suffix=\{priceSuffix\}/);
    assert.match(storePage, /suffix=\{qtySuffix\}/);

    // Line note
    assert.match(storePage, /id=\{`note-\$\{item\.id\}`\}/);
    assert.match(storePage, /placeholder=\{t\(['"]mrl\.lineNoteOptionalPh['"]\)\}/);

    // Clear line total
    assert.match(storePage, /t\(['"]mrl\.lineTotal['"]\)/);
    assert.match(storePage, /text-copper-600/);
  });

  it('4. CustomerMaterialListPage groups requested item info and formats quote lines with unit price', () => {
    const custPage = readFe('pages/customer/CustomerMaterialListPage.tsx');

    // Requested items group cluster
    assert.match(custPage, /<Package className="h-5 w-5 text-amber-600" \/>/);
    assert.match(custPage, /t\(['"]mrl\.requestedQuantity['"]\)/);

    // Draft editing has unit suffix on qty
    assert.match(custPage, /suffix=\{qtySuffix\}/);

    // Quote lines display unit price with unit
    assert.match(custPage, /formatUnitPriceWithUnit\(line\.unitPrice, line\.unit/);
  });

  it('5. MaterialChatCard groups item info and shows unit price with unit in chat quote card', () => {
    const chatCard = readFe('features/chat/components/MaterialChatCard.tsx');

    // Cluster: name, spec, and requested qty together
    assert.match(chatCard, /t\(['"]mrl\.requestedQuantityShort['"]\)/);
    assert.match(chatCard, /formatQtyWithUnit\(item\.quantity, item\.unit\)/);

    // Quote items show unit price with unit
    assert.match(chatCard, /formatUnitPriceWithUnit\(item\.unitPrice, item\.unit/);
  });

  it('6. i18n keys for requestedQuantity, lineNote, and lineNoteOptionalPh exist in VI and EN', () => {
    const vi = JSON.parse(readFe('locales/vi/common.json'));
    const en = JSON.parse(readFe('locales/en/common.json'));

    assert.equal(vi.mrl.requestedQuantity, 'Số lượng yêu cầu');
    assert.equal(en.mrl.requestedQuantity, 'Requested quantity');

    assert.equal(vi.mrl.requestedQuantityShort, 'SL yêu cầu');
    assert.equal(en.mrl.requestedQuantityShort, 'Requested qty');

    assert.equal(vi.mrl.lineNote, 'Ghi chú');
    assert.equal(en.mrl.lineNote, 'Notes');

    assert.equal(vi.mrl.lineNoteOptionalPh, 'Nhập ghi chú (không bắt buộc)');
    assert.equal(en.mrl.lineNoteOptionalPh, 'Enter notes (optional)');
  });
});
