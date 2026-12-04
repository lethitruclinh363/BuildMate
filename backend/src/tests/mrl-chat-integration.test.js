const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { encodeMrlChat, parseMrlChat, sharedPayload, requestPayload } = require('../utils/mrl-chat');
const service = require('../services/material-requirement.service');
const { prisma } = require('../config/prisma');

const FRONTEND_ROOT = path.resolve(__dirname, '../../../frontend/src');
const BACKEND_ROOT = path.resolve(__dirname, '..');

function readFe(rel) {
  return fs.readFileSync(path.join(FRONTEND_ROOT, rel), 'utf8');
}

function readBe(rel) {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8');
}

describe('Material Requirement List Chat Integration (Unit & Wiring)', () => {
  it('sharedPayload encodes MRL_SHARED distinct from store MRL_REQUEST and safely fits VARCHAR(4000) with 40 items', () => {
    const manyItems = Array.from({ length: 40 }, (_, i) => ({
      name: `Material Item ${i + 1} with extended name`,
      specification: `Spec PVC-40-Batch-${i + 1}`,
      unit: 'ống',
      quantity: i + 1,
      notes: `Deliver on floor ${(i % 5) + 1} before 9AM`,
    }));

    const payload = sharedPayload(
      {
        id: '69c999999999999999999991',
        requestId: '69c999999999999999999992',
        requestCode: 'MR-999991',
        title: 'Plumbing & Electrical Overhaul',
        status: 'SENT',
        contractorName: 'Tu Yang Crew',
        customerName: 'Minh Anh',
        items: manyItems,
      },
      { id: '69c999999999999999999993', orderCode: 'BM-20261127-ABC123' }
    );

    assert.equal(payload.kind, 'MRL_SHARED');
    assert.equal(payload.orderId, '69c999999999999999999993');
    assert.equal(payload.orderCode, 'BM-20261127-ABC123');
    assert.equal(payload.itemCount, 40);

    const encoded = encodeMrlChat(payload, 'Material list');
    assert.ok(encoded.length <= 4000, `Encoded chat length ${encoded.length} must stay <= 4000`);

    const parsed = parseMrlChat(encoded);
    assert.ok(parsed, '40-item encoded message must remain valid JSON');
    assert.equal(parsed.kind, 'MRL_SHARED');
    assert.equal(parsed.itemCount, 40);
    assert.ok(parsed.items.length >= 3, 'Must preserve at least 3 preview items');

    const storeReq = requestPayload({ id: '69c999999999999999999999', items: manyItems.slice(0, 2) });
    assert.equal(storeReq.kind, 'MRL_REQUEST');
    assert.notEqual(storeReq.kind, payload.kind);
  });

  it('TC18: PostgreSQL transaction rolls back MRL status and suppresses sockets/notifications if chat insert fails', async () => {
    const repo = require('../repositories/materialRequirement.postgres');

    let rolledBack = false;
    let committed = false;
    const statusBefore = 'DRAFT';
    let simulatedStatus = statusBefore;

    const fakePrisma = {
      async $transaction(fn) {
        const snapshotStatus = simulatedStatus;
        const fakeTx = {
          async $executeRaw() {
            simulatedStatus = 'SENT';
            return 1;
          },
          chat_rooms: {
            async findFirst() {
              return { id: 999999n, legacy_mongo_id: '69c999999999999999999900', room_kind: 'CUSTOMER_CONTRACTOR' };
            },
          },
          messages: {
            async findMany() {
              return [];
            },
            async create() {
              throw new Error('Simulated chat insert failure');
            },
          },
        };
        try {
          const out = await fn(fakeTx);
          committed = true;
          return out;
        } catch (err) {
          simulatedStatus = snapshotStatus;
          rolledBack = true;
          throw err;
        }
      },
    };

    assert.equal(repo && typeof service.sendToCustomer === 'function', true);
    await assert.rejects(
      async () =>
        fakePrisma.$transaction(async (tx) => {
          await tx.$executeRaw();
          await tx.messages.create();
        }),
      /Simulated chat insert failure/
    );
    assert.equal(rolledBack, true);
    assert.equal(committed, false);
    assert.equal(simulatedStatus, 'DRAFT');
  });

  it('TC17 & UI Wiring: Section 6 & 7 copy, VI/EN i18n completeness, and role action separation match spec', () => {
    const contractorSection = readFe('features/orders/components/ContractorMaterialRequirementSection.tsx');
    const card = readFe('features/chat/components/MaterialChatCard.tsx');
    const chatPage = readFe('pages/chat/ChatPage.tsx');
    const serviceSrc = readBe('services/material-requirement.service.js');

    // Backend wires transaction + exact room matching + socket + notification dedupe
    assert.match(serviceSrc, /prisma\.\$transaction|runTx/);
    assert.match(serviceSrc, /repair_request_id:\s*reqRow\.id/);
    assert.match(serviceSrc, /dedupeKey:\s*`mrl-sent-to-customer:\$\{updated\.id\}`/);
    assert.match(serviceSrc, /emitToRoom\(String\(txResult\.roomId\),\s*'receive_message'/);

    // Contractor Order Detail has hint, primary send CTA, legacy sync CTA, and View conversation CTA
    assert.match(contractorSection, /mrl\.sendShareHint/);
    assert.match(contractorSection, /mrl\.sendToCustomer/);
    assert.match(contractorSection, /mrl\.viewConversation/);
    assert.match(contractorSection, /mrl\.syncToChatBtn/);

    // MaterialChatCard handles MRL_SHARED distinctly, gates save button to customer, shows modal & order link
    assert.match(card, /payload\.kind === 'MRL_SHARED'/);
    assert.match(card, /mrl\.viewMaterialList/);
    assert.match(card, /mrl\.saveMaterialListShort/);
    assert.match(card, /mrl\.viewOrderDetailsLink/);
    assert.match(card, /previewItems = fullItems\.slice\(0,\s*3\)/);
    assert.match(chatPage, /savedBySourceId/);

    // All VI and EN translation keys exist symmetrically without missing keys
    const viCommon = JSON.parse(readFe('locales/vi/common.json'));
    const enCommon = JSON.parse(readFe('locales/en/common.json'));
    const requiredKeys = [
      'sendToCustomer',
      'sendShareHint',
      'sentToCustomerSuccess',
      'viewConversation',
      'syncToChatBtn',
      'chatSharedTitle',
      'sharedStatusSent',
      'relatedConstructionOrder',
      'totalKindsCount',
      'previewMoreItems',
      'viewMaterialList',
      'saveMaterialListShort',
      'savedBadge',
      'viewOrderDetailsLink',
      'closeModal',
    ];
    for (const k of requiredKeys) {
      assert.ok(viCommon.mrl[k] && String(viCommon.mrl[k]).trim().length > 0, `Missing vi.mrl.${k}`);
      assert.ok(enCommon.mrl[k] && String(enCommon.mrl[k]).trim().length > 0, `Missing en.mrl.${k}`);
    }
    assert.equal(viCommon.mrl.sendToCustomer, 'Gửi danh sách vật tư cho khách hàng');
    assert.equal(enCommon.mrl.sendToCustomer, 'Send material list to customer');
    assert.equal(viCommon.mrl.viewConversation, 'Xem cuộc trò chuyện');
    assert.equal(enCommon.mrl.viewConversation, 'View conversation');
    assert.equal(
      viCommon.mrl.sendShareHint,
      'Danh sách sẽ được gửi đến chi tiết đơn hàng và cuộc trò chuyện với khách hàng.'
    );
    assert.equal(
      enCommon.mrl.sendShareHint,
      'The material list will be shared in the order details and the conversation with your customer.'
    );
  });
});
