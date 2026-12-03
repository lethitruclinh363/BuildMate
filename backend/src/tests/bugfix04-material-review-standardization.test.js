import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../..');

describe('BUG FIX 04 — Material Order Review Label & Action Standardization', () => {
  const viCommonPath = path.join(rootDir, 'frontend/src/locales/vi/common.json');
  const enCommonPath = path.join(rootDir, 'frontend/src/locales/en/common.json');
  const viFinancePath = path.join(rootDir, 'frontend/src/locales/vi/finance.json');
  const enFinancePath = path.join(rootDir, 'frontend/src/locales/en/finance.json');
  const listPagePath = path.join(rootDir, 'frontend/src/pages/customer/CustomerMaterialListPage.tsx');
  const reviewPagePath = path.join(rootDir, 'frontend/src/features/reviews/pages/CustomerMaterialReviewPage.tsx');
  const adminModalPath = path.join(rootDir, 'admin/src/orders/MaterialOrderDetailModal.tsx');
  const backendServicePath = path.join(rootDir, 'backend/src/services/material-requirement.service.js');

  const viCommon = JSON.parse(fs.readFileSync(viCommonPath, 'utf8'));
  const enCommon = JSON.parse(fs.readFileSync(enCommonPath, 'utf8'));
  const viFinance = JSON.parse(fs.readFileSync(viFinancePath, 'utf8'));
  const enFinance = JSON.parse(fs.readFileSync(enFinancePath, 'utf8'));
  const listPageContent = fs.readFileSync(listPagePath, 'utf8');
  const reviewPageContent = fs.readFileSync(reviewPagePath, 'utf8');
  const adminModalContent = fs.readFileSync(adminModalPath, 'utf8');
  const backendServiceContent = fs.readFileSync(backendServicePath, 'utf8');

  it('1. VI locale should standardize review CTA and remove "Mở quyền đánh giá"', () => {
    assert.equal(viCommon.mrl.reviewStoreCta, 'Viết đánh giá');
    assert.equal(viCommon.mrl.reviewPageTitle, 'Đánh giá đơn vật liệu');
    assert.equal(viCommon.mrl.statusReviewed, 'Đã đánh giá');
    assert.equal(viCommon.mrl.viewReviewBtn, 'Xem đánh giá');
    assert.equal(viCommon.mrl.myReviewsBtn, 'Đánh giá của tôi');
    assert.equal(
      viCommon.mrl.completedNoticeDesc,
      'Đơn vật liệu đã hoàn thành. Hãy chia sẻ trải nghiệm của bạn về chất lượng vật liệu và dịch vụ của cửa hàng.'
    );
    assert.equal(
      viCommon.mrl.completedReviewedDesc,
      'Bạn đã gửi đánh giá cho đơn vật liệu này. Cảm ơn bạn đã chia sẻ trải nghiệm.'
    );
  });

  it('2. EN locale should standardize review CTA and titles', () => {
    assert.equal(enCommon.mrl.reviewStoreCta, 'Write a Review');
    assert.equal(enCommon.mrl.reviewPageTitle, 'Material Order Review');
    assert.equal(enCommon.mrl.statusReviewed, 'Reviewed');
    assert.equal(enCommon.mrl.viewReviewBtn, 'View Review');
    assert.equal(enCommon.mrl.myReviewsBtn, 'My Reviews');
    assert.equal(
      enCommon.mrl.completedNoticeDesc,
      'Your material order has been completed. Share your experience with the material quality and store service.'
    );
    assert.equal(
      enCommon.mrl.completedReviewedDesc,
      'You have already reviewed this material order. Thank you for sharing your experience.'
    );
  });

  it('3. Disclaimer banner should be updated to direct arrangement text in both VI and EN', () => {
    assert.equal(
      viCommon.mrl.advisoryQuoteHint,
      'Việc giao nhận và thanh toán vật liệu được thực hiện trực tiếp giữa khách hàng và cửa hàng.'
    );
    assert.equal(
      enCommon.mrl.advisoryQuoteHint,
      'Material delivery and payment are arranged directly between the customer and the material store.'
    );
    // Ensure old advisory text is gone from common.json
    assert.ok(!JSON.stringify(viCommon).includes('Báo giá mang tính tư vấn'));
    assert.ok(!JSON.stringify(enCommon).includes('This quote is advisory'));
  });

  it('4. Ensure finance locale contains standardized review keys', () => {
    assert.equal(viFinance.review.writeCta, 'Viết đánh giá');
    assert.equal(viFinance.review.viewReview, 'Xem đánh giá');
    assert.equal(viFinance.review.myReviews, 'Đánh giá của tôi');
    assert.equal(viFinance.review.statusReviewed, 'Đã đánh giá');

    assert.equal(enFinance.review.writeCta, 'Write a Review');
    assert.equal(enFinance.review.viewReview, 'View Review');
    assert.equal(enFinance.review.myReviews, 'My Reviews');
    assert.equal(enFinance.review.statusReviewed, 'Reviewed');
  });

  it('5. CustomerMaterialListPage should render appropriate actions for unreviewed and reviewed states', () => {
    // Should import Eye icon for "Xem đánh giá"
    assert.ok(listPageContent.includes('Eye'), 'Must import Eye icon');
    // Should reference statusReviewed, viewReviewBtn, reviewStoreCta, myReviewsBtn
    assert.ok(listPageContent.includes("t('mrl.statusReviewed')"), 'Must display reviewed status badge');
    assert.ok(listPageContent.includes("t('mrl.viewReviewBtn')"), 'Must display View Review action');
    assert.ok(listPageContent.includes("t('mrl.reviewStoreCta')"), 'Must display Write Review CTA');
    assert.ok(listPageContent.includes("t('mrl.myReviewsBtn')"), 'Must display My Reviews button');
    // Primary review button uses copper styling
    assert.ok(listPageContent.includes('bg-copper-600'), 'Must use copper variant for primary review button');
    // No occurrences of old label
    assert.ok(!listPageContent.includes('Mở quyền đánh giá'), 'Should not contain old label');
  });

  it('6. CustomerMaterialReviewPage should display standardized title and 3 required sub-items', () => {
    // Title
    assert.ok(
      reviewPageContent.includes("t('mrl.reviewPageTitle')"),
      'Must render standardized page title'
    );
    // Sub-items
    assert.ok(reviewPageContent.includes('requestCode'), 'Must display material request code');
    assert.ok(reviewPageContent.includes('storeName'), 'Must display store name');
    assert.ok(reviewPageContent.includes('list.title'), 'Must display list title');
    // Anti-duplicate protection: renders existingReviews when submitted
    assert.ok(reviewPageContent.includes('existingReviews.length > 0'), 'Must guard against duplicate review submissions');
  });

  it('7. Admin modal should not contain "chưa mở quyền đánh giá"', () => {
    assert.ok(!adminModalContent.includes('chưa mở quyền đánh giá'), 'Admin modal should not mention unlocking review permission');
  });

  it('8. Backend material requirement service should hydrate hasReviewed and review for completed lists', () => {
    assert.ok(backendServiceContent.includes('hasReviewed = Boolean(review)'), 'Backend service must populate hasReviewed');
    assert.ok(backendServiceContent.includes('material_requirement_list_id: listPk'), 'Backend service must look up review by list id');
  });
});
