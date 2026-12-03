import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../..');

describe('BUG FIX 05 — Contractor Service Loading & False Empty State', () => {
  const viMarketplacePath = path.join(rootDir, 'frontend/src/locales/vi/marketplace.json');
  const enMarketplacePath = path.join(rootDir, 'frontend/src/locales/en/marketplace.json');
  const createPagePath = path.join(rootDir, 'frontend/src/pages/customer/CreateRepairRequestPage.tsx');
  const publicPagePath = path.join(rootDir, 'frontend/src/pages/public/ContractorPublicPage.tsx');
  const repairServicePath = path.join(rootDir, 'backend/src/services/repairService.js');

  const viMarketplace = JSON.parse(fs.readFileSync(viMarketplacePath, 'utf8'));
  const enMarketplace = JSON.parse(fs.readFileSync(enMarketplacePath, 'utf8'));
  const createPageContent = fs.readFileSync(createPagePath, 'utf8');
  const publicPageContent = fs.readFileSync(publicPagePath, 'utf8');
  const repairServiceContent = fs.readFileSync(repairServicePath, 'utf8');

  it('1. VI locale standardizes loading, error, empty, and retry labels', () => {
    assert.equal(viMarketplace.request.loadingServices, 'Đang tải danh sách dịch vụ...');
    assert.equal(viMarketplace.request.loadServicesError, 'Không thể tải danh sách dịch vụ. Vui lòng thử lại.');
    assert.equal(viMarketplace.request.noContractorServices, 'Đội thợ hiện chưa cung cấp dịch vụ nào.');
    assert.equal(viMarketplace.request.retry, 'Thử lại.');
    // Old misleading warning must not exist in request section
    assert.ok(!viMarketplace.request.noContractorServices.includes('Đơn vị này hiện chưa cập nhật dịch vụ'));
  });

  it('2. EN locale standardizes loading, error, empty, and retry labels', () => {
    assert.equal(enMarketplace.request.loadingServices, 'Loading available services...');
    assert.equal(enMarketplace.request.loadServicesError, 'Unable to load available services. Please try again.');
    assert.equal(enMarketplace.request.noContractorServices, 'This contractor currently offers no services.');
    assert.equal(enMarketplace.request.retry, 'Retry.');
    // Old warning must not exist in request section
    assert.ok(!enMarketplace.request.noContractorServices.includes('has not published the services'));
  });

  it('3. CreateRepairRequestPage defines explicit ServiceLoadState supporting loading, success, empty, and error', () => {
    assert.ok(
      createPageContent.includes("type ServiceLoadState = 'loading' | 'success' | 'empty' | 'error'") ||
      createPageContent.includes("'loading' | 'success' | 'empty' | 'error'"),
      'Must define distinct 4-state ServiceLoadState'
    );
    assert.ok(createPageContent.includes('serviceStatus'), 'Must track serviceStatus state');
    assert.ok(createPageContent.includes('setServiceStatus'), 'Must provide setServiceStatus updater');
  });

  it('4. CreateRepairRequestPage renders loading skeleton and NEVER shows empty warning during loading', () => {
    // Skeletons when loading
    assert.ok(createPageContent.includes("serviceStatus === 'loading'"), 'Must handle loading state');
    assert.ok(createPageContent.includes("t('request.loadingServices')"), 'Must display loadingServices text');
    assert.ok(createPageContent.includes('animate-pulse'), 'Must render animated skeleton during loading');
    // Guard empty state so it only renders when serviceStatus === 'empty'
    assert.ok(createPageContent.includes("serviceStatus === 'empty'"), 'Must strictly isolate empty state');
  });

  it('5. CreateRepairRequestPage renders error state with retry mechanism', () => {
    assert.ok(createPageContent.includes("serviceStatus === 'error'"), 'Must handle error state');
    assert.ok(createPageContent.includes("t('request.loadServicesError')"), 'Must display loadServicesError text');
    assert.ok(createPageContent.includes('RotateCcw'), 'Must import and use RotateCcw icon for retry button');
    assert.ok(createPageContent.includes('setRetryCount'), 'Must support retry trigger');
  });

  it('6. CreateRepairRequestPage disables submit when services are not in valid success state', () => {
    assert.ok(
      createPageContent.includes("disabled={isSubmitting || serviceStatus !== 'success'}"),
      'Submit button must be disabled until services are successfully loaded'
    );
  });

  it('7. ContractorPublicPage and CreateRepairRequestPage integrate queryCache for instant loading', () => {
    // Public page caches contractor details
    assert.ok(publicPageContent.includes('queryCache.set'), 'Public page must populate queryCache');
    assert.ok(publicPageContent.includes('contractor:'), 'Public page must use contractor: key namespace');

    // Create page checks cache immediately on mount
    assert.ok(createPageContent.includes('queryCache.get'), 'Create page must read queryCache');
    assert.ok(createPageContent.includes('contractorId ? queryCache.get'), 'Create page must key cache by contractorId');
    assert.ok(createPageContent.includes('extractContractorServices'), 'Must extract services helper');
  });

  it('8. Backend repairService enforces contractor offers the requested service', () => {
    assert.ok(
      repairServiceContent.includes('assertContractorOffersCatalog'),
      'Backend must validate contractor offers catalog service'
    );
  });
});
