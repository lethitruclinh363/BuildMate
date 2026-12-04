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

describe('Critical Bug Fix: Contractor -> Customer -> Saved Material List -> Chat Sync', () => {
  it('TC01-TC03 & Bug 1: All MRL UI i18n keys used by Contractor and Customer sections exist in VI and EN locales (no missing-key "—")', () => {
    const namespaces = ['common', 'auth', 'dashboard', 'marketplace', 'chat', 'quotation', 'orders', 'finance', 'ekyc'];
    const PREFIX_NS = {
      brand: 'common', common: 'common', role: 'common', status: 'common', storeType: 'common',
      itemType: 'common', category: 'common', serviceCatalog: 'common', nav: 'common', header: 'common',
      errors: 'common', notify: 'common', docType: 'common', language: 'common', pagination: 'common',
      auth: 'auth', customerHome: 'dashboard', contractorHome: 'dashboard', verify: 'dashboard',
      publicProfile: 'dashboard', storePublic: 'dashboard', deliveryPolicy: 'dashboard', activation: 'dashboard',
      storePage: 'dashboard', servicePage: 'dashboard', materialPage: 'dashboard', contractorRequests: 'dashboard',
      forms: 'dashboard', hours: 'dashboard', settings: 'dashboard', landing: 'marketplace', explore: 'marketplace',
      map: 'marketplace', public: 'marketplace', request: 'marketplace', materialRequest: 'marketplace',
      materialSearch: 'marketplace', chat: 'chat', quote: 'quotation', quotation: 'quotation', orders: 'orders',
      materialOrder: 'orders', pay: 'finance', paymentStatus: 'finance', review: 'finance', stars: 'finance',
      complaint: 'finance', complaintStatus: 'finance', complaintReason: 'finance', earn: 'finance',
      analytics: 'finance', toast: 'finance', ekyc: 'ekyc', mrl: 'common',
    };
    function resolveKey(keyPath) {
      const first = keyPath.split('.')[0];
      const ns = PREFIX_NS[first] ?? 'common';
      if (!keyPath.includes('.')) return { ns, key: keyPath };
      if (first === ns) return { ns, key: keyPath.slice(first.length + 1) };
      if (first === 'quote') return { ns, key: keyPath.slice(first.length + 1) };
      return { ns, key: keyPath };
    }
    function getNested(obj, dotted) {
      return dotted.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
    }

    const locales = { vi: {}, en: {} };
    for (const lang of ['vi', 'en']) {
      for (const ns of namespaces) {
        locales[lang][ns] = JSON.parse(readFe(`locales/${lang}/${ns}.json`));
      }
    }

    const targetFiles = [
      'features/orders/components/ContractorMaterialRequirementSection.tsx',
      'features/orders/components/CustomerMaterialRequirementSection.tsx',
      'pages/customer/CustomerMaterialListPage.tsx',
      'pages/customer/CustomerMaterialListsPage.tsx',
      'features/chat/components/MaterialListPicker.tsx',
      'features/chat/components/MaterialChatCard.tsx',
    ];

    const missing = [];
    for (const rel of targetFiles) {
      const content = readFe(rel);
      const re = /\bt\(\s*['"]([a-zA-Z0-9_.]+)['"]/g;
      let match;
      while ((match = re.exec(content))) {
        const raw = match[1];
        if (raw.endsWith('.')) continue;
        const { ns, key } = resolveKey(raw);
        if (getNested(locales.vi[ns], key) === undefined || getNested(locales.en[ns], key) === undefined) {
          missing.push(`${rel}: ${raw}`);
        }
      }
    }
    assert.deepEqual(missing, [], `Missing i18n keys cause "—" rendering: ${missing.join(', ')}`);

    // Ensure CustomerMaterialRequirementSection passes { n } to mrl.itemsCount
    const custSection = readFe('features/orders/components/CustomerMaterialRequirementSection.tsx');
    assert.match(custSection, /t\('mrl\.itemsCount',\s*\{\s*n:\s*items\.length\s*\}\)/);
    assert.doesNotMatch(custSection, /list\.contractorId/);
  });

  it('TC04-TC07 & Bug 2: Backend allows Customer access to SAVED (DRAFT) lists while still blocking unsent SOURCE (DRAFT) lists', () => {
    const service = readBe('services/material-requirement.service.js');
    const repo = readBe('repositories/materialRequirement.postgres.js');

    // loadOwnedList must only block SOURCE in DRAFT, not SAVED in DRAFT
    assert.match(
      service,
      /if\s*\(\s*list\.kind\s*===\s*['"]SOURCE['"]\s*&&\s*list\.status\s*===\s*MRL_STATUS\.DRAFT\s*\)/,
      'loadOwnedList must block only SOURCE DRAFT lists, allowing customer SAVED DRAFT lists'
    );

    // listMine must include SAVED lists (not filter out status !== DRAFT unconditionally)
    assert.match(
      service,
      /else\s+if\s*\(\s*!\(\s*item\.kind\s*===\s*['"]SOURCE['"]\s*&&\s*item\.status\s*===\s*MRL_STATUS\.DRAFT\s*\)\s*\)/,
      'listMine must keep customer SAVED DRAFT lists after deposit payment'
    );

    // listByCustomer keeps SOURCE visible when repairRequestId is filtered (for OrderDetail after F5)
    assert.match(repo, /if\s*\(\s*!repairRequestId\s*\)/, 'listByCustomer must only dedupe SOURCE when !repairRequestId');
    assert.match(repo, /order_code\s+AS\s+order_code/, 'listSelect must expose related order_code');
    assert.match(repo, /contractor_name/, 'listSelect must expose contractor_name');
  });

  it('TC08-TC11 & Bug 3: MaterialListPicker strictly shows saved lists and displays empty state when none saved', () => {
    const picker = readFe('features/chat/components/MaterialListPicker.tsx');
    assert.match(picker, /row\.kind\s*===\s*['"]SAVED['"]/, 'MaterialListPicker must filter for SAVED lists');
    assert.match(picker, /row\.status\s*===\s*['"]DRAFT['"]/, 'MaterialListPicker must filter for active SAVED DRAFT lists');
    assert.match(picker, /mrl\.pickerEmpty/, 'MaterialListPicker must show empty notice when no saved lists exist');
    assert.match(picker, /MaterialItemLines/, 'MaterialListPicker must preview full items');

    const viCommon = JSON.parse(readFe('locales/vi/common.json'));
    assert.doesNotMatch(
      viCommon.mrl.pickerEmpty,
      /báo giá thi công/i,
      'pickerEmpty must not reference outdated construction quotation save flow'
    );
  });

  it('TC12: Preserves 15% deposit payment gate and blocks pre-deposit access', () => {
    const service = readBe('services/material-requirement.service.js');
    const custSection = readFe('features/orders/components/CustomerMaterialRequirementSection.tsx');
    const contSection = readFe('features/orders/components/ContractorMaterialRequirementSection.tsx');

    assert.match(service, /isDepositPaidForRequest\(list\.requestId\)/);
    assert.match(service, /15% deposit must be paid to access this material list/);
    assert.match(custSection, /if\s*\(\s*!isDepositPaid\s*\)\s*return\s*null/);
    assert.match(contSection, /if\s*\(\s*!isDepositPaid\s*\)/);
  });
});
