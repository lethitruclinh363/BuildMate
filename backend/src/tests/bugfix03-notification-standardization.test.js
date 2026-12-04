const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  SEMANTIC_TYPE,
  resolveSemanticType,
} = require('../utils/notificationSemantic');
const { NOTIFICATION_TYPE } = require('../models/Notification');
const { notify } = require('../services/notificationService');

const FRONTEND_ROOT = path.resolve(__dirname, '../../../frontend/src');
const ADMIN_ROOT = path.resolve(__dirname, '../../../admin/src');

function readFrontend(relPath) {
  return fs.readFileSync(path.join(FRONTEND_ROOT, relPath), 'utf8');
}

function readAdmin(relPath) {
  return fs.readFileSync(path.join(ADMIN_ROOT, relPath), 'utf8');
}

describe('BUG FIX 03 — Global Notification Icon & Semantic Standardization (16 QA Scenarios)', () => {
  it('Scenario 1: SUCCESS events map to CheckCircle2 and SUCCESS semantic type', () => {
    const successTypes = [
      'PAYMENT_SUCCESS',
      'ORDER_COMPLETED',
      'CONTRACTOR_COMPLETED_JOB',
      'QUOTATION_ACCEPTED',
      'CONTRACTOR_ACCEPTED_JOB',
      'WELCOME',
    ];
    for (const type of successTypes) {
      assert.equal(resolveSemanticType({ type }), SEMANTIC_TYPE.SUCCESS);
    }
    // Also STATUS_UPDATE with COMPLETED or CONFIRMED
    assert.equal(
      resolveSemanticType({ type: 'STATUS_UPDATE', meta: { status: 'COMPLETED' } }),
      SEMANTIC_TYPE.SUCCESS
    );
    assert.equal(
      resolveSemanticType({ type: 'STATUS_UPDATE', meta: { status: 'CONFIRMED' } }),
      SEMANTIC_TYPE.SUCCESS
    );
  });

  it('Scenario 2: ERROR events map to XCircle and ERROR semantic type', () => {
    assert.equal(
      resolveSemanticType({ type: 'PAYMENT_FAILED' }),
      SEMANTIC_TYPE.ERROR
    );
    assert.equal(
      resolveSemanticType({ type: 'SOME_ERROR', meta: { semanticType: 'ERROR' } }),
      SEMANTIC_TYPE.ERROR
    );
  });

  it('Scenario 3: WARNING events map to AlertTriangle and WARNING semantic type', () => {
    assert.equal(
      resolveSemanticType({ type: 'QUOTATION_REJECTED' }),
      SEMANTIC_TYPE.WARNING
    );
    assert.equal(
      resolveSemanticType({ type: 'NEW_COMPLAINT' }),
      SEMANTIC_TYPE.WARNING
    );
    assert.equal(
      resolveSemanticType({ type: 'COMPLAINT_UPDATED' }),
      SEMANTIC_TYPE.WARNING
    );
    assert.equal(
      resolveSemanticType({ type: 'STATUS_UPDATE', meta: { status: 'CANCELLED' } }),
      SEMANTIC_TYPE.WARNING
    );
    assert.equal(
      resolveSemanticType({ type: 'STATUS_UPDATE', meta: { status: 'REJECTED' } }),
      SEMANTIC_TYPE.WARNING
    );
  });

  it('Scenario 4: INFO events map to Info and Blue color, NEVER defaulting to warning or copper', () => {
    assert.equal(
      resolveSemanticType({ type: 'PROGRESS_UPDATED' }),
      SEMANTIC_TYPE.INFO
    );
    assert.equal(
      resolveSemanticType({ type: 'CONTRACTOR_STARTED_JOB' }),
      SEMANTIC_TYPE.INFO
    );
    assert.equal(
      resolveSemanticType({ type: 'STATUS_UPDATE', meta: { status: 'UNKNOWN_CUSTOM' } }),
      SEMANTIC_TYPE.INFO
    );
    assert.equal(
      resolveSemanticType({ type: 'RANDOM_FALLBACK' }),
      SEMANTIC_TYPE.INFO
    );
  });

  it('Scenario 5: PENDING events map to Clock and PENDING semantic type', () => {
    assert.equal(resolveSemanticType({ type: 'QUOTATION' }), SEMANTIC_TYPE.PENDING);
    assert.equal(resolveSemanticType({ type: 'QUOTATION_MODIFY' }), SEMANTIC_TYPE.PENDING);
    assert.equal(resolveSemanticType({ type: 'REQUEST' }), SEMANTIC_TYPE.PENDING);
    assert.equal(
      resolveSemanticType({ type: 'STATUS_UPDATE', meta: { status: 'DELIVERED' } }),
      SEMANTIC_TYPE.PENDING
    );
    assert.equal(
      resolveSemanticType({ type: 'STATUS_UPDATE', meta: { status: 'SENT' } }),
      SEMANTIC_TYPE.PENDING
    );
  });

  it('Scenario 6: NEW_MESSAGE maps to MessageSquare and NEW_MESSAGE semantic type', () => {
    assert.equal(resolveSemanticType({ type: 'MESSAGE' }), SEMANTIC_TYPE.NEW_MESSAGE);
  });

  it('Scenario 7: NEW_REVIEW maps to Star and NEW_REVIEW semantic type', () => {
    assert.equal(resolveSemanticType({ type: 'NEW_REVIEW' }), SEMANTIC_TYPE.NEW_REVIEW);
  });

  it('Scenario 8: Explicit meta.semanticType takes highest precedence without text regex matching', () => {
    const payload = {
      type: 'STATUS_UPDATE',
      title: 'Cảnh báo hệ thống', // Text mentions warning
      message: 'Không có lỗi nào xảy ra', // Text mentions error
      meta: { semanticType: 'SUCCESS' },
    };
    assert.equal(resolveSemanticType(payload), SEMANTIC_TYPE.SUCCESS);
  });

  it('Scenario 9: Backend notify() automatically attaches semanticType to meta and returned payload', async () => {
    const { prisma } = require('../config/prisma');
    const sampleUser = await prisma.users.findFirst({ select: { legacy_mongo_id: true } });
    const targetUserId = sampleUser?.legacy_mongo_id || '0b6296b8b08fc182eb27b61b';

    const res = await notify({
      userId: targetUserId,
      title: 'Kiểm thử thông báo',
      message: 'Nội dung kiểm thử',
      type: NOTIFICATION_TYPE.ORDER_COMPLETED,
      meta: { dedupeKey: 'qa-test-notify-semantic' },
    });
    assert.ok(res);
    assert.equal(res.semanticType, 'SUCCESS');
    assert.equal(res.meta.semanticType, 'SUCCESS');
  });

  it('Scenario 10: Manual material order customer completion generates SUCCESS with exact title and message', () => {
    const mrlServiceCode = fs.readFileSync(
      path.join(__dirname, '../services/material-requirement.service.js'),
      'utf8'
    );
    assert.match(
      mrlServiceCode,
      /title\s*=\s*isAuto\s*\?\s*['"]Đơn vật liệu đã được hệ thống tự động hoàn thành['"]\s*:\s*['"]Đơn vật liệu đã hoàn thành['"]/,
      'Must use exact manual title: Đơn vật liệu đã hoàn thành'
    );
    assert.match(
      mrlServiceCode,
      /message\s*=\s*isAuto\s*\?\s*['"]Đơn vật liệu đã được hệ thống tự động hoàn thành\.['"]\s*:\s*['"]Bạn đã xác nhận nhận vật liệu thành công\.['"]/,
      'Must use exact manual message: Bạn đã xác nhận nhận vật liệu thành công.'
    );
    assert.match(
      mrlServiceCode,
      /semanticType:\s*['"]SUCCESS['"]/,
      'Must specify semanticType SUCCESS on customer completion'
    );
  });

  it('Scenario 11: Auto material order completion generates non-claiming message for customer', () => {
    const mrlServiceCode = fs.readFileSync(
      path.join(__dirname, '../services/material-requirement.service.js'),
      'utf8'
    );
    assert.match(
      mrlServiceCode,
      /Đơn vật liệu đã được hệ thống tự động hoàn thành\./,
      'Auto completion message must clearly state automated system completion'
    );
    assert.doesNotMatch(
      mrlServiceCode,
      /isAuto\s*\?\s*['"][^'"]*Bạn đã xác nhận[^'"]*['"]/,
      'Auto completion must NOT claim the customer manually confirmed'
    );
  });

  it('Scenario 12: Frontend toast.store enforces dedupeKey suppression within dedupe window', () => {
    const toastStoreCode = readFrontend('store/toast.store.ts');
    assert.match(toastStoreCode, /recentDedupeKeys/, 'toast.store must maintain recent dedupe keys map');
    assert.match(toastStoreCode, /DEDUPE_WINDOW_MS/, 'toast.store must have dedupe window');
    assert.match(toastStoreCode, /dedupeKey/, 'toast.store must accept and check dedupeKey');
  });

  it('Scenario 13: CustomerMaterialListPage passes exact dedupeKey on manual confirmation to prevent double toast', () => {
    const pageCode = readFrontend('pages/customer/CustomerMaterialListPage.tsx');
    assert.match(
      pageCode,
      /customer-complete-cust:\$\{list\.id\}:MANUAL/,
      'CustomerMaterialListPage must pass dedupeKey matching backend notification'
    );
  });

  it('Scenario 14: Frontend Toast.tsx uses SEMANTIC_CONFIG with blue for info and emerald for success', () => {
    const toastCode = readFrontend('components/feedback/Toast.tsx');
    assert.match(toastCode, /SEMANTIC_CONFIG/, 'Toast.tsx must use centralized SEMANTIC_CONFIG');
    assert.doesNotMatch(
      toastCode,
      /item\.kind === 'info' && 'text-copper-500'/,
      'Toast.tsx must NOT style info with orange copper'
    );

    const semanticModule = readFrontend('features/notification/notificationSemantic.ts');
    assert.match(semanticModule, /text-blue-600/, 'INFO must be styled in blue');
    assert.match(semanticModule, /text-emerald-600/, 'SUCCESS must be styled in emerald green');
    assert.match(semanticModule, /text-amber-600/, 'WARNING must be styled in amber');
    assert.match(semanticModule, /text-red-600/, 'ERROR must be styled in red');
    assert.match(semanticModule, /text-slate-500/, 'PENDING must be styled in slate');
    assert.match(semanticModule, /MessageSquare/, 'NEW_MESSAGE must use MessageSquare');
    assert.match(semanticModule, /Star/, 'NEW_REVIEW must use Star');
  });

  it('Scenario 15: Frontend NotificationsPage and NotificationBell render semantic badges', () => {
    const notifyPage = readFrontend('pages/notifications/NotificationsPage.tsx');
    assert.match(notifyPage, /resolveNotificationSemantic/, 'NotificationsPage must resolve semantic type');
    assert.match(notifyPage, /SEMANTIC_CONFIG/, 'NotificationsPage must use SEMANTIC_CONFIG');

    const bell = readFrontend('features/notification/components/NotificationBell.tsx');
    assert.match(bell, /resolveNotificationSemantic/, 'NotificationBell must resolve semantic type');
    assert.match(bell, /SEMANTIC_CONFIG/, 'NotificationBell must use SEMANTIC_CONFIG');
  });

  it('Scenario 16: Admin ToastViewport and NotificationCenter are synchronized with 7 semantic types', () => {
    const adminToast = readAdmin('components/ToastViewport.tsx');
    assert.match(adminToast, /SEMANTIC_CONFIG/, 'Admin ToastViewport must use SEMANTIC_CONFIG');
    assert.doesNotMatch(
      adminToast,
      /text-copper-500/,
      'Admin ToastViewport must NOT style info as copper-500'
    );

    const adminNotify = readAdmin('components/NotificationCenter.tsx');
    assert.match(adminNotify, /resolveNotificationSemantic/, 'Admin NotificationCenter must resolve semantic type');
    assert.match(adminNotify, /SEMANTIC_CONFIG/, 'Admin NotificationCenter must use SEMANTIC_CONFIG');
  });
});
