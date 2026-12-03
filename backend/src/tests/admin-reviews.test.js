const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const jwt = require('jsonwebtoken');
const { prisma } = require('../config/prisma');
const adminReviewService = require('../services/adminReviewService');

describe('Admin Review Monitoring & Analytics (Prompt 11)', () => {
  it('TC01 & TC12: Admin summary totals match database records and list counts', async () => {
    const summary = await adminReviewService.getReviewSummary();
    const dbCount = await prisma.reviews.count();

    assert.equal(summary.total, dbCount, 'Summary total must equal DB count');
    assert.equal(
      summary.total,
      summary.contractor.total + summary.store.total,
      'Contractor + Store count must equal total reviews'
    );

    const listResult = await adminReviewService.listReviews({ limit: 100 });
    assert.equal(listResult.pagination.total, dbCount, 'List total must equal summary total');
  });

  it('TC02: Contractor average rating and distribution are accurate', async () => {
    const summary = await adminReviewService.getReviewSummary();
    const contractorCount = await prisma.reviews.count({ where: { target_type: 'CONTRACTOR' } });

    assert.equal(summary.contractor.total, contractorCount);
    if (contractorCount > 0) {
      assert.ok(summary.contractor.average >= 1 && summary.contractor.average <= 5);
      const sumDist = Object.values(summary.contractor.distribution.counts).reduce((a, b) => a + b, 0);
      assert.equal(sumDist, contractorCount, 'Distribution counts sum must equal total contractor reviews');
    }
  });

  it('TC03 & TC11: Material store average handles 0 reviews gracefully without NaN', async () => {
    const summary = await adminReviewService.getReviewSummary();
    const storeCount = await prisma.reviews.count({ where: { target_type: 'MATERIAL_STORE' } });

    assert.equal(summary.store.total, storeCount);
    if (storeCount === 0) {
      assert.equal(summary.store.average, 0, 'Average must be 0 when count is 0');
      assert.equal(Number.isNaN(summary.store.average), false, 'Average must not be NaN');
      assert.equal(summary.store.distribution.counts[5], 0);
      assert.equal(summary.store.distribution.percentages[5], 0);
    }
  });

  it('TC05 & TC06: Partner categories filter by CONTRACTOR and MATERIAL_STORE', async () => {
    const contractorList = await adminReviewService.listReviews({ targetType: 'CONTRACTOR' });
    contractorList.items.forEach((item) => {
      assert.equal(item.targetType, 'CONTRACTOR', 'Every item must have targetType CONTRACTOR');
    });

    const storeList = await adminReviewService.listReviews({ targetType: 'MATERIAL_STORE' });
    storeList.items.forEach((item) => {
      assert.equal(item.targetType, 'MATERIAL_STORE', 'Every item must have targetType MATERIAL_STORE');
    });
  });

  it('TC07: Review detail loads complete entity with customer, partner, and order', async () => {
    const sample = await prisma.reviews.findFirst({ select: { id: true } });
    if (!sample) return;

    const detail = await adminReviewService.getReviewDetail(sample.id);
    assert.ok(detail.id, 'Detail must have id');
    assert.ok(detail.customer.name, 'Customer must have name');
    assert.ok(detail.partner.name, 'Partner must have name');
    assert.ok(detail.rating >= 1 && detail.rating <= 5, 'Rating must be between 1 and 5');
    assert.ok(Array.isArray(detail.media), 'Media must be array');
  });

  it('TC08: Admin searches reviews by partner name, customer name, or order code', async () => {
    const sample = await prisma.reviews.findFirst({
      where: { service_orders: { isNot: null } },
      include: {
        service_orders: { select: { order_code: true } },
        users_reviews_target_user_idTousers: { select: { full_name: true } },
      },
    });

    if (sample && sample.service_orders?.order_code) {
      const code = sample.service_orders.order_code;
      const result = await adminReviewService.listReviews({ search: code });
      assert.ok(result.pagination.total >= 1, `Searching for ${code} must find at least 1 record`);
      assert.ok(
        result.items.some((item) => item.order?.orderCode === code),
        'Search result must include matching order code'
      );
    }
  });

  it('TC09: Admin filters reviews by star rating', async () => {
    const result5 = await adminReviewService.listReviews({ rating: 5 });
    result5.items.forEach((item) => {
      assert.equal(item.rating, 5, 'Every item in rating=5 filter must have rating 5');
    });
  });

  it('TC10: Admin review list supports pagination and custom limit', async () => {
    const page1 = await adminReviewService.listReviews({ page: 1, limit: 5 });
    assert.equal(page1.pagination.page, 1);
    assert.equal(page1.pagination.limit, 5);
    assert.ok(page1.items.length <= 5);

    if (page1.pagination.total > 5) {
      const page2 = await adminReviewService.listReviews({ page: 2, limit: 5 });
      assert.equal(page2.pagination.page, 2);
      assert.notEqual(page1.items[0]?.id, page2.items[0]?.id, 'Page 1 and Page 2 first items must differ');
    }
  });

  it('TC13: Admin review routes require authentication and ADMIN role', async (t) => {
    let unauthRes;
    try {
      unauthRes = await fetch('http://localhost:5000/api/admin/reviews/summary');
    } catch {
      if (typeof t?.skip === 'function') return t.skip('API server on port 5000 is not running');
      return;
    }
    assert.equal(unauthRes.status, 401, 'Unauthenticated request must be rejected with 401');

    const customerToken = jwt.sign(
      { userId: 'cust1', id: 'cust1', role: 'CUSTOMER', tokenVersion: 1 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const customerRes = await fetch('http://localhost:5000/api/admin/reviews/summary', {
      headers: { Authorization: 'Bearer ' + customerToken },
    });
    assert.ok([401, 403].includes(customerRes.status), 'Non-admin request must be rejected with 401 or 403');
  });

  it('TC14: Admin review localization keys are 100% synchronized in VI and EN', () => {
    const viPath = path.resolve(__dirname, '../../../admin/src/locales/vi.json');
    const enPath = path.resolve(__dirname, '../../../admin/src/locales/en.json');

    const vi = JSON.parse(fs.readFileSync(viPath, 'utf8'));
    const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));

    assert.ok(vi.adminReviews, 'vi.json must contain adminReviews');
    assert.ok(en.adminReviews, 'en.json must contain adminReviews');

    const viKeys = Object.keys(vi.adminReviews).sort();
    const enKeys = Object.keys(en.adminReviews).sort();

    assert.deepEqual(viKeys, enKeys, 'All keys in adminReviews must exist in both vi.json and en.json');

    viKeys.forEach((key) => {
      assert.ok(vi.adminReviews[key], `vi.adminReviews.${key} must not be empty`);
      assert.ok(en.adminReviews[key], `en.adminReviews.${key} must not be empty`);
    });
  });
});
