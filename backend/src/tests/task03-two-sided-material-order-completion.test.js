const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  MRL_STATUS,
  canStoreComplete,
  canCustomerComplete,
} = require('../utils/material-requirement.rules');

const FRONTEND_ROOT = path.resolve(__dirname, '../../../frontend/src');
const BACKEND_ROOT = path.resolve(__dirname, '..');

function readFe(rel) {
  return fs.readFileSync(path.join(FRONTEND_ROOT, rel), 'utf8');
}

function readBe(rel) {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8');
}

describe('TASK 03 — Two-Sided Material Order Completion QA Suite', () => {
  // Test 1: canStoreComplete rules
  it('1. canStoreComplete returns true only when status is CONFIRMED', () => {
    assert.strictEqual(canStoreComplete(MRL_STATUS.CONFIRMED), true);
    assert.strictEqual(canStoreComplete(MRL_STATUS.SENT), false);
    assert.strictEqual(canStoreComplete(MRL_STATUS.QUOTED), false);
    assert.strictEqual(canStoreComplete(MRL_STATUS.DELIVERED), false);
    assert.strictEqual(canStoreComplete(MRL_STATUS.COMPLETED), false);
    assert.strictEqual(canStoreComplete(MRL_STATUS.CANCELLED), false);
    assert.strictEqual(canStoreComplete(MRL_STATUS.REJECTED), false);
  });

  // Test 2: canCustomerComplete rules
  it('2. canCustomerComplete returns true only when status is DELIVERED', () => {
    assert.strictEqual(canCustomerComplete(MRL_STATUS.DELIVERED), true);
    assert.strictEqual(canCustomerComplete(MRL_STATUS.CONFIRMED), false, 'Customer cannot confirm before Store completes');
    assert.strictEqual(canCustomerComplete(MRL_STATUS.SENT), false);
    assert.strictEqual(canCustomerComplete(MRL_STATUS.QUOTED), false);
    assert.strictEqual(canCustomerComplete(MRL_STATUS.COMPLETED), false);
    assert.strictEqual(canCustomerComplete(MRL_STATUS.CANCELLED), false);
    assert.strictEqual(canCustomerComplete(MRL_STATUS.REJECTED), false);
  });

  // Test 3: Backend Routes authorization
  it('3. Backend routes enforce role separation for completion endpoints', () => {
    const routesSrc = readBe('routes/materialRequirementRoutes.js');
    assert.ok(
      routesSrc.includes("router.post(\n  '/:id/store-complete',\n  authenticate,\n  authorize(ROLES.MATERIAL_STORE_OWNER)") ||
      routesSrc.includes("'/:id/store-complete',") && routesSrc.includes("authorize(ROLES.MATERIAL_STORE_OWNER)"),
      'Store complete endpoint must require MATERIAL_STORE_OWNER role'
    );
    assert.ok(
      routesSrc.includes("router.post(\n  '/:id/customer-complete',\n  authenticate,\n  authorize(ROLES.CUSTOMER)") ||
      routesSrc.includes("'/:id/customer-complete',") && routesSrc.includes("authorize(ROLES.CUSTOMER)"),
      'Customer complete endpoint must require CUSTOMER role'
    );
  });

  // Test 4: Controller exports methods
  it('4. Controller exports storeComplete and customerComplete', () => {
    const controllerSrc = readBe('controllers/materialRequirementController.js');
    assert.ok(controllerSrc.includes('const storeComplete = asyncHandler('));
    assert.ok(controllerSrc.includes('const customerComplete = asyncHandler('));
    assert.ok(controllerSrc.includes('storeComplete,'));
    assert.ok(controllerSrc.includes('customerComplete,'));
  });

  // Test 5: Service implementation details
  it('5. Service updates store_completed_at, store_confirm_method, customer_completed_at, and completed_at', () => {
    const serviceSrc = readBe('services/material-requirement.service.js');
    assert.ok(serviceSrc.includes('async function storeComplete('));
    assert.ok(serviceSrc.includes('async function customerComplete('));
    assert.ok(serviceSrc.includes("storeConfirmMethod: 'MANUAL'") || serviceSrc.includes('CONFIRM_METHOD.MANUAL'));
    assert.ok(serviceSrc.includes("customerConfirmMethod: 'MANUAL'") || serviceSrc.includes('CONFIRM_METHOD.MANUAL'));
    assert.ok(serviceSrc.includes('status: MRL_STATUS.DELIVERED') || serviceSrc.includes('atomicTransitionStoreComplete'));
    assert.ok(serviceSrc.includes('status: MRL_STATUS.COMPLETED') || serviceSrc.includes('atomicTransitionCustomerComplete'));
  });

  // Test 6: Repository supports completion columns
  it('6. Repository handles completion columns in schema, update, and public output', () => {
    const repoSrc = readBe('repositories/materialRequirement.postgres.js');
    assert.ok(repoSrc.includes('store_completed_at'));
    assert.ok(repoSrc.includes('store_confirm_method'));
    assert.ok(repoSrc.includes('customer_completed_at'));
    assert.ok(repoSrc.includes('customer_confirm_method'));
    assert.ok(repoSrc.includes('completed_at'));
    assert.ok(repoSrc.includes('storeCompletedAt:'));
    assert.ok(repoSrc.includes('customerCompletedAt:'));
    assert.ok(repoSrc.includes('completedAt:'));
  });

  // Test 7: Frontend API defines completion endpoints
  it('7. Frontend API defines storeComplete and customerComplete methods', () => {
    const apiSrc = readFe('lib/material-requirement-api.ts');
    assert.ok(apiSrc.includes('storeCompletedAt?: string | null;'));
    assert.ok(apiSrc.includes('customerCompletedAt?: string | null;'));
    assert.ok(apiSrc.includes('completedAt?: string | null;'));
    assert.ok(apiSrc.includes('storeComplete: (id: string) =>'));
    assert.ok(apiSrc.includes('customerComplete: (id: string) =>'));
  });

  // Test 8: Confirmation Modal UI implementation
  it('8. ConfirmMaterialCompletionModal uses Radix Dialog with proper backdrop blur and copper variant', () => {
    const modalSrc = readFe('components/mrl/ConfirmMaterialCompletionModal.tsx');
    assert.ok(modalSrc.includes("@radix-ui/react-dialog"), 'Must use Radix Dialog');
    assert.ok(modalSrc.includes("Dialog.Overlay"), 'Must render Dialog.Overlay backdrop');
    assert.ok(modalSrc.includes("backdrop-blur-"), 'Must have backdrop blur');
    assert.ok(modalSrc.includes("bg-navy-950/40"), 'Must use standard navy backdrop color');
    assert.ok(modalSrc.includes('variant="copper"'), 'Must use primary copper button variant');
    assert.ok(modalSrc.includes('variant="outline"'), 'Must use outline back/cancel button');
  });

  // Test 9: Store Request Detail Page UI
  it('9. Store Material Request Detail Page renders completion section and modal', () => {
    const pageSrc = readFe('pages/store/StoreMaterialRequestDetailPage.tsx');
    assert.ok(pageSrc.includes('ConfirmMaterialCompletionModal'), 'Must import ConfirmMaterialCompletionModal');
    assert.ok(pageSrc.includes("list.status === 'CONFIRMED'"), 'Must check CONFIRMED status for completion button');
    assert.ok(pageSrc.includes("t('mrl.confirmOrderCompletionBtn')"), 'Must render completion button');
    assert.ok(pageSrc.includes("list.status === 'DELIVERED'"), 'Must handle DELIVERED status');
    assert.ok(pageSrc.includes("list.status === 'COMPLETED'"), 'Must handle COMPLETED status');
  });

  // Test 10: Customer Material List Page UI
  it('10. Customer Material List Page renders receipt card and review CTA upon completion', () => {
    const pageSrc = readFe('pages/customer/CustomerMaterialListPage.tsx');
    assert.ok(pageSrc.includes('ConfirmMaterialCompletionModal'), 'Must import ConfirmMaterialCompletionModal');
    assert.ok(pageSrc.includes("list.status === 'DELIVERED'"), 'Must render receipt card when DELIVERED');
    assert.ok(pageSrc.includes("t('mrl.confirmReceiptCta')"), 'Must render confirm receipt button');
    assert.ok(pageSrc.includes("list.status === 'COMPLETED'"), 'Must handle COMPLETED status');
    assert.ok(pageSrc.includes("t('mrl.reviewStoreCta')"), 'Must render Material Store Review CTA');
  });

  // Test 11: Chat Card displays standardized statuses
  it('11. MaterialChatCard displays DELIVERED and COMPLETED statuses with appropriate tones', () => {
    const chatCardSrc = readFe('features/chat/components/MaterialChatCard.tsx');
    assert.ok(chatCardSrc.includes("status === 'DELIVERED'"));
    assert.ok(chatCardSrc.includes("status === 'COMPLETED'"));
    assert.ok(chatCardSrc.includes("text-amber-600"));
    assert.ok(chatCardSrc.includes("text-emerald-600"));
  });

  // Test 12: VI and EN Locales completeness
  it('12. Both VI and EN locales contain all required completion keys', () => {
    const vi = JSON.parse(readFe('locales/vi/common.json'));
    const en = JSON.parse(readFe('locales/en/common.json'));

    const requiredKeys = [
      'awaitingCustomerConfirmBadge',
      'storeCompleteSectionTitle',
      'storeCompleteSectionDesc',
      'confirmOrderCompletionBtn',
      'confirmStoreCompleteModalTitle',
      'confirmStoreCompleteModalDesc',
      'confirmStoreCompleteDisclaimer',
      'confirmStoreCompleteBtn',
      'storeCompleteSuccessToast',
      'awaitingCustomerConfirmationTitle',
      'awaitingCustomerConfirmationDesc',
      'confirmReceiptTitle',
      'confirmReceiptDesc',
      'confirmReceiptCta',
      'confirmCustomerReceiptModalTitle',
      'confirmCustomerReceiptModalDesc',
      'confirmCustomerReceiptDisclaimer',
      'confirmReceiptBtn',
      'customerReceiptSuccessToast',
      'completedNoticeTitle',
      'completedNoticeDesc',
      'reviewStoreCta',
    ];

    for (const key of requiredKeys) {
      assert.ok(vi.mrl[key], `vi.mrl.${key} is missing`);
      assert.ok(en.mrl[key], `en.mrl.${key} is missing`);
    }

    assert.strictEqual(vi.mrl.status.DELIVERED, 'Chờ khách hàng xác nhận');
    assert.strictEqual(en.mrl.status.DELIVERED, 'Awaiting Customer Confirmation');
    assert.strictEqual(vi.mrl.status.COMPLETED, 'Đã hoàn thành');
    assert.strictEqual(en.mrl.status.COMPLETED, 'Completed');
  });
});
