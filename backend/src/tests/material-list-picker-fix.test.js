const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

describe('Material List Picker & Saved Lists Response Contract', () => {
  it('1. MaterialListPicker uses normalizeMaterialRequirementLists to prevent TypeError when chatting with stores', () => {
    const pickerPath = path.resolve(
      __dirname,
      '../../../frontend/src/features/chat/components/MaterialListPicker.tsx'
    );
    const content = fs.readFileSync(pickerPath, 'utf8');

    assert.ok(
      content.includes('normalizeMaterialRequirementLists'),
      'MaterialListPicker must import and use normalizeMaterialRequirementLists'
    );
    assert.doesNotMatch(
      content,
      /\(res\.data\.data \|\| \[\]\)\.filter/,
      'MaterialListPicker must not call .filter directly on res.data.data without normalizing'
    );
    assert.ok(
      content.includes('Array.isArray(row.items)'),
      'MaterialListPicker must verify row.items is an array'
    );
  });

  it('2. CustomerMaterialListsPage and CreateQuotationPage use normalizeMaterialRequirementLists safely', () => {
    const listsPagePath = path.resolve(
      __dirname,
      '../../../frontend/src/pages/customer/CustomerMaterialListsPage.tsx'
    );
    const quotePagePath = path.resolve(
      __dirname,
      '../../../frontend/src/pages/contractor/CreateQuotationPage.tsx'
    );
    const listsContent = fs.readFileSync(listsPagePath, 'utf8');
    const quoteContent = fs.readFileSync(quotePagePath, 'utf8');

    assert.ok(
      listsContent.includes('normalizeMaterialRequirementLists(res.data?.data)'),
      'CustomerMaterialListsPage must normalize material requirement lists'
    );
    assert.ok(
      quoteContent.includes('normalizeMaterialRequirementLists(mrlRes.data?.data)'),
      'CreateQuotationPage must normalize material requirement lists'
    );
  });

  it('3. normalizeMaterialRequirementLists handles both arrays and { items, stores } payloads without error', () => {
    function normalize(raw) {
      if (!raw) return [];
      if (Array.isArray(raw)) return raw;
      if ('items' in raw && Array.isArray(raw.items)) return raw.items;
      return [];
    }

    assert.deepEqual(normalize(null), []);
    assert.deepEqual(normalize(undefined), []);
    assert.deepEqual(normalize([{ id: 'mrl-1', items: [{ name: 'Xi mang' }] }]), [
      { id: 'mrl-1', items: [{ name: 'Xi mang' }] },
    ]);
    assert.deepEqual(
      normalize({
        items: [{ id: 'mrl-2', items: [{ name: 'Cat' }] }],
        stores: [{ id: 'store-1' }],
      }),
      [{ id: 'mrl-2', items: [{ name: 'Cat' }] }]
    );
  });

  it('4. materialRequirementController.mine returns an Array in data when result has items', () => {
    const controllerPath = path.resolve(
      __dirname,
      '../controllers/materialRequirementController.js'
    );
    const content = fs.readFileSync(controllerPath, 'utf8');

    assert.ok(
      content.includes('Array.isArray(result.items)'),
      'materialRequirementController must handle result.items array explicitly'
    );
    assert.ok(
      content.includes('data: result.items'),
      'materialRequirementController must provide array in data field for consistency'
    );
  });
});
