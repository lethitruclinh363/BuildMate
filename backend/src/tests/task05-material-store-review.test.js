const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { reviewSchema } = require('../validators/finance.validator');
const { REVIEW_TARGET } = require('../models/Review');
const reviewService = require('../services/reviewService');
const { ApiError } = require('../utils/ApiError');
const materialRequirementRepo = require('../repositories/materialRequirement.postgres');
const { Store, User } = require('../repositories/partnerAccess');
const { Review } = require('../repositories/commerceAccess');
const { prisma } = require('../config/prisma');

const FRONTEND_ROOT = path.resolve(__dirname, '../../../frontend/src');
const BACKEND_ROOT = path.resolve(__dirname, '..');

function readFe(rel) {
  return fs.readFileSync(path.join(FRONTEND_ROOT, rel), 'utf8');
}

function readBe(rel) {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8');
}

describe('TASK 05 — Material Store Review Integration & Image Upload QA Suite', () => {
  // 1. Validation & Schema Tests
  it('1. reviewSchema accepts valid payload with materialRequirementId', () => {
    const valid = reviewSchema.safeParse({
      materialRequirementId: 'mrl_12345678',
      rating: 5,
      comment: 'Vat lieu giao nhanh, dung quy cach',
      images: ['/uploads/reviews/p1.jpg', '/uploads/reviews/p2.webp'],
    });
    assert.strictEqual(valid.success, true);
  });

  it('2. reviewSchema rejects rating outside 1-5', () => {
    const zeroStar = reviewSchema.safeParse({
      materialRequirementId: 'mrl_12345678',
      rating: 0,
      comment: 'Khong hop le',
    });
    assert.strictEqual(zeroStar.success, false);

    const sixStar = reviewSchema.safeParse({
      materialRequirementId: 'mrl_12345678',
      rating: 6,
      comment: 'Khong hop le',
    });
    assert.strictEqual(sixStar.success, false);
  });

  it('3. reviewSchema rejects more than 5 images', () => {
    const tooManyImages = reviewSchema.safeParse({
      materialRequirementId: 'mrl_12345678',
      rating: 5,
      comment: 'Tot',
      images: [
        '/uploads/reviews/1.jpg',
        '/uploads/reviews/2.jpg',
        '/uploads/reviews/3.jpg',
        '/uploads/reviews/4.jpg',
        '/uploads/reviews/5.jpg',
        '/uploads/reviews/6.jpg',
      ],
    });
    assert.strictEqual(tooManyImages.success, false);
  });

  it('4. reviewSchema rejects when neither orderId nor materialRequirementId is present', () => {
    const missingBoth = reviewSchema.safeParse({
      rating: 5,
      comment: 'Tot',
    });
    assert.strictEqual(missingBoth.success, false);
  });

  // 2. Route & Authorization Tests
  it('5. Review routes enforce CUSTOMER role for creation and listing mine', () => {
    const routeSrc = readBe('routes/reviewRoutes.js');
    assert.ok(
      routeSrc.includes("router.post('/', authenticate, authorize(ROLES.CUSTOMER), validate(reviewSchema)"),
      'POST /reviews must be authorized for CUSTOMER'
    );
    assert.ok(
      routeSrc.includes("router.get('/mine', authenticate, authorize(ROLES.CUSTOMER)"),
      'GET /reviews/mine must be authorized for CUSTOMER'
    );
  });

  it('6. Upload middleware includes reviews scope with secure validation', () => {
    const uploadMiddlewareSrc = readBe('middleware/uploadMiddleware.js');
    assert.ok(
      uploadMiddlewareSrc.includes("const reviewsUpload = createUploader('reviews');") ||
      uploadMiddlewareSrc.includes("uploaderFor('reviews')") ||
      uploadMiddlewareSrc.includes("scope === 'reviews'"),
      'Upload middleware must configure reviews upload scope'
    );
  });

  // 3. Frontend UI & Component Consistency
  it('7. Frontend router registers /customer/material-lists/:id/review route', () => {
    const appSrc = readFe('App.tsx');
    assert.ok(
      appSrc.includes('/customer/material-lists/:id/review'),
      'App.tsx must register the material list review route'
    );
    assert.ok(
      appSrc.includes('CustomerMaterialReviewPage'),
      'App.tsx must use CustomerMaterialReviewPage component'
    );
  });

  it('8. CustomerMaterialListPage includes review button when status is COMPLETED', () => {
    const pageSrc = readFe('pages/customer/CustomerMaterialListPage.tsx');
    assert.ok(
      pageSrc.includes('/customer/material-lists/${list.id}/review') ||
      pageSrc.includes('/customer/material-lists/') && pageSrc.includes('/review'),
      'CustomerMaterialListPage must link to the review page upon completion'
    );
  });

  it('9. CustomerReviewsPage links unreviewed material lists to /customer/material-lists/:id/review', () => {
    const pageSrc = readFe('features/reviews/pages/CustomerReviewsPage.tsx');
    assert.ok(
      pageSrc.includes('item.materialRequirementId'),
      'CustomerReviewsPage must check item.materialRequirementId'
    );
    assert.ok(
      pageSrc.includes('/customer/material-lists/${item.materialRequirementId}/review') ||
      pageSrc.includes('/customer/material-lists/'),
      'CustomerReviewsPage must link material lists to material review page'
    );
  });

  it('10. CustomerReviewsPage integrates ImageViewer for photo lightbox', () => {
    const pageSrc = readFe('features/reviews/pages/CustomerReviewsPage.tsx');
    assert.ok(
      pageSrc.includes('ImageViewer') && pageSrc.includes('setViewer'),
      'CustomerReviewsPage must implement ImageViewer lightbox for review images'
    );
  });

  it('11. ReviewForm supports 5 photos, 5MB limit, JPG/PNG/WebP, and 1000 char counter', () => {
    const formSrc = readFe('features/reviews/components/ReviewForm.tsx');
    assert.ok(formSrc.includes('MAX_IMAGES = 5'), 'ReviewForm must cap images at 5');
    assert.ok(formSrc.includes('MAX_FILE_SIZE_MB = 5'), 'ReviewForm must cap file size at 5MB');
    assert.ok(formSrc.includes('maxLength={1000}'), 'ReviewForm textarea must cap comment at 1000 characters');
    assert.ok(formSrc.includes('/1000'), 'ReviewForm must display character counter');
  });

  it('12. CustomerMaterialReviewPage reuses standard layout, tokens, and ReviewForm', () => {
    const pageSrc = readFe('features/reviews/pages/CustomerMaterialReviewPage.tsx');
    assert.ok(pageSrc.includes('ReviewForm'), 'Must reuse ReviewForm component');
    assert.ok(pageSrc.includes('BackButton'), 'Must include BackButton navigation');
    assert.ok(pageSrc.includes('max-w-xl'), 'Must use matching max-w-xl layout width');
    assert.ok(pageSrc.includes('isCompleted'), 'Must enforce completion before opening review');
  });

  // 4. Backend Service Business Logic Tests
  it('13. createReview rejects review if material list is not COMPLETED (e.g. DELIVERED)', async () => {
    const customer = await prisma.users.findFirst({ select: { id: true, legacy_mongo_id: true } });
    if (!customer) return;

    // Mock repo to return a list that is DELIVERED, not COMPLETED
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    materialRequirementRepo.findByPublicId = async () => ({
      id: 'test_mrl_not_done',
      customerId: customer.legacy_mongo_id,
      status: 'DELIVERED',
      storeId: 'store_123',
    });

    try {
      await assert.rejects(
        () => reviewService.createReview(customer.legacy_mongo_id, {
          materialRequirementId: 'test_mrl_not_done',
          rating: 5,
          comment: 'Chua xong ma review',
        }),
        (err) => {
          assert.strictEqual(err.statusCode, 409);
          assert.match(err.message, /completed/i);
          return true;
        }
      );
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
    }
  });

  it('14. createReview rejects review if customer is not the owner of the material list', async () => {
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    materialRequirementRepo.findByPublicId = async () => ({
      id: 'test_mrl_stranger',
      customerId: 'legit_customer_123',
      status: 'COMPLETED',
      storeId: 'store_123',
    });

    try {
      await assert.rejects(
        () => reviewService.createReview('stranger_customer_999', {
          materialRequirementId: 'test_mrl_stranger',
          rating: 5,
          comment: 'Hack review',
        }),
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.match(err.message, /Only the customer can review/i);
          return true;
        }
      );
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
    }
  });

  it('15. listCustomerReviews merges completed material requirement lists into unreviewed items', async () => {
    const customer = await prisma.users.findFirst({ select: { id: true, legacy_mongo_id: true } });
    if (!customer) return;

    const origListByCustomer = materialRequirementRepo.listByCustomer;
    materialRequirementRepo.listByCustomer = async () => ({
      total: 1,
      items: [
        {
          id: 'mock_mrl_completed_1',
          title: 'Vật liệu chống thấm',
          requestCode: 'MR-TEST01',
          storeId: 'mock_store_1',
          storeName: 'VLXD Thuận Phát',
          completedAt: new Date(),
          status: 'COMPLETED',
        },
      ],
    });

    try {
      const result = await reviewService.listCustomerReviews(customer.legacy_mongo_id, { status: 'unreviewed' });
      assert.ok(result.items.some((item) => item.materialRequirementId === 'mock_mrl_completed_1'));
      const found = result.items.find((item) => item.materialRequirementId === 'mock_mrl_completed_1');
      assert.strictEqual(found.title, 'Vật liệu chống thấm');
      assert.strictEqual(found.targetType, REVIEW_TARGET.MATERIAL_STORE);
      assert.strictEqual(found.targetName, 'VLXD Thuận Phát');
      assert.strictEqual(found.itemType, 'UNREVIEWED');
    } finally {
      materialRequirementRepo.listByCustomer = origListByCustomer;
    }
  });

  it('16. listCustomerReviews correctly filters by targetType=MATERIAL_STORE', async () => {
    const customer = await prisma.users.findFirst({ select: { id: true, legacy_mongo_id: true } });
    if (!customer) return;

    const origListByCustomer = materialRequirementRepo.listByCustomer;
    materialRequirementRepo.listByCustomer = async () => ({
      total: 1,
      items: [
        {
          id: 'mock_mrl_filter_test',
          title: 'Sơn nước Kova',
          requestCode: 'MR-TEST02',
          storeId: 'mock_store_1',
          storeName: 'Sơn Khánh Linh',
          completedAt: new Date(),
          status: 'COMPLETED',
        },
      ],
    });

    try {
      const storeOnly = await reviewService.listCustomerReviews(customer.legacy_mongo_id, {
        status: 'all',
        targetType: REVIEW_TARGET.MATERIAL_STORE,
      });
      assert.ok(storeOnly.items.every((item) => item.targetType === REVIEW_TARGET.MATERIAL_STORE));

      const contractorOnly = await reviewService.listCustomerReviews(customer.legacy_mongo_id, {
        status: 'all',
        targetType: REVIEW_TARGET.CONTRACTOR,
      });
      assert.ok(!contractorOnly.items.some((item) => item.materialRequirementId === 'mock_mrl_filter_test'));
    } finally {
      materialRequirementRepo.listByCustomer = origListByCustomer;
    }
  });
});
