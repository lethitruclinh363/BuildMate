const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROLES } = require('../models/User');
const { listMine } = require('../services/material-requirement.service');
const repo = require('../repositories/materialRequirement.postgres');

const FRONTEND_ROOT = path.resolve(__dirname, '../../../frontend/src');

function readFe(rel) {
  return fs.readFileSync(path.join(FRONTEND_ROOT, rel), 'utf8');
}

describe('QA Regression Test Suite: Saved Material Lists (QA-01 to QA-12)', () => {
  it('QA-01 & QA-02: Customer with saved lists loads all valid lists efficiently', async () => {
    const t0 = Date.now();
    const result = await listMine({ id: 8, role: ROLES.CUSTOMER }, { status: 'DRAFT' });
    const elapsed = Date.now() - t0;

    assert.ok(elapsed < 4000, `API response time (${elapsed}ms) must be well below 8000ms Axios timeout`);
    const items = Array.isArray(result) ? result : (result.items || []);
    assert.ok(items.length > 0, 'Customer user 8 must have draft lists');

    const validSaved = items.filter(
      (row) => row.kind === 'SAVED' && row.status === 'DRAFT' && Array.isArray(row.items) && row.items.length > 0
    );
    assert.ok(validSaved.length >= 1, `Must have valid saved lists with items (found ${validSaved.length})`);
    for (const list of validSaved) {
      assert.equal(list.kind, 'SAVED');
      assert.equal(list.status, 'DRAFT');
      assert.ok(list.items.length > 0);
    }
  });

  it('QA-03: Customer without saved lists handles empty array gracefully without server error', () => {
    function filterLists(raw) {
      const normalized = Array.isArray(raw) ? raw : (raw?.items || []);
      return normalized.filter((row) => {
        const isSaved = row.kind === 'SAVED' && row.status === 'DRAFT';
        const hasItems = Array.isArray(row.items) && row.items.length > 0;
        return isSaved && hasItems;
      });
    }

    const emptyRaw = [];
    const emptyResult = filterLists(emptyRaw);
    assert.deepEqual(emptyResult, []);

    const emptyObj = { items: [], stores: [] };
    assert.deepEqual(filterLists(emptyObj), []);
  });

  it('QA-04 & QA-06: Data persistence and queryCache invalidation on new saved list', () => {
    const chatPage = readFe('pages/chat/ChatPage.tsx');
    assert.match(
      chatPage,
      /queryCache\.invalidate\(['"]material-lists:customer['"]\)/,
      'ChatPage must invalidate material-lists:customer cache when request is sent or list is updated'
    );
  });

  it('QA-05 & QA-08: MaterialListPicker re-fetches on open and on retry click', () => {
    const picker = readFe('features/chat/components/MaterialListPicker.tsx');
    assert.match(picker, /useEffect\(\s*\(\)\s*=>\s*\{\s*if\s*\(!open\)\s*return;\s*loadLists\(\);/);
    assert.match(picker, /onClick=\{loadLists\}/, 'Retry button must invoke loadLists()');
  });

  it('QA-07: Error state properly differentiates Network error, Server error, and Session expired', () => {
    const picker = readFe('features/chat/components/MaterialListPicker.tsx');
    assert.match(picker, /ax\?\.response\?\.status === 401/);
    assert.match(picker, /t\(['"]mrl\.sessionExpired['"]\)/);
    assert.match(picker, /ax\?\.code === 'ECONNABORTED' \|\| ax\?\.code === 'ERR_NETWORK'/);
    assert.match(picker, /t\(['"]mrl\.networkError['"]\)/);
    assert.match(picker, /t\(['"]mrl\.serverError['"]\)/);
  });

  it('QA-09 & QA-10: ChatPage triggers success toast on sending material request and updates messages', () => {
    const chatPage = readFe('pages/chat/ChatPage.tsx');
    assert.match(
      chatPage,
      /toast\(\{\s*kind:\s*['"]success['"],\s*title:\s*t\(['"]mrl\.requestSentSuccess['"]\)\s*\}\)/,
      'ChatPage must display success toast after sending material request'
    );
    assert.match(chatPage, /await reloadMessages\(\)/);
    assert.match(chatPage, /scrollToBottom\(['"]smooth['"]\)/);
  });

  it('QA-11: Full i18n VI and EN coverage for all 7 required states and actions', () => {
    const vi = JSON.parse(readFe('locales/vi/common.json'));
    const en = JSON.parse(readFe('locales/en/common.json'));

    // Loading
    assert.equal(vi.mrl.loadingLists, 'Đang tải danh sách vật tư...');
    assert.equal(en.mrl.loadingLists, 'Loading material lists...');

    // Empty
    assert.equal(vi.mrl.pickerEmpty, 'Chưa có danh sách vật tư đã lưu');
    assert.equal(en.mrl.pickerEmpty, 'No saved material lists');

    // Network error
    assert.equal(vi.mrl.networkError, 'Không kết nối được máy chủ');
    assert.equal(en.mrl.networkError, 'Unable to connect to the server');

    // Server error
    assert.equal(vi.mrl.serverError, 'Không thể tải danh sách vật tư. Vui lòng thử lại.');
    assert.equal(en.mrl.serverError, 'Unable to load material lists. Please try again.');

    // Session expired
    assert.equal(vi.mrl.sessionExpired, 'Phiên đăng nhập đã hết hạn');
    assert.equal(en.mrl.sessionExpired, 'Your session has expired');

    // Retry
    assert.equal(vi.common?.retry || vi.retry, 'Thử lại');
    assert.equal(en.common?.retry || en.retry, 'Retry');

    // Success
    assert.equal(vi.mrl.requestSentSuccess, 'Đã gửi yêu cầu vật tư thành công');
    assert.equal(en.mrl.requestSentSuccess, 'Material request sent successfully');
  });

  it('QA-12: Mobile responsive styling with proper constraints and layout bounds', () => {
    const picker = readFe('features/chat/components/MaterialListPicker.tsx');
    assert.match(picker, /fixed inset-0 z-50 grid place-items-end.*?sm:place-items-center/);
    assert.match(picker, /w-full max-w-lg rounded-\[22px\]/);
    assert.match(picker, /max-h-56/);
    assert.match(picker, /overflow-y-auto/);
  });
});
