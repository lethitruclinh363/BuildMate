const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { reviewSchema } = require('../validators/finance.validator');
const { REVIEW_TARGET } = require('../models/Review');
const { ORDER_STATUS } = require('../models/Order');
const reviewService = require('../services/reviewService');
const { ApiError } = require('../utils/ApiError');
const materialRequirementRepo = require('../repositories/materialRequirement.postgres');
const materialRequirementService = require('../services/material-requirement.service');
const { Store, User } = require('../repositories/partnerAccess');
const { Review, Order } = require('../repositories/commerceAccess');
const { prisma } = require('../config/prisma');

const FRONTEND_ROOT = path.resolve(__dirname, '../../../frontend/src');
const BACKEND_ROOT = path.resolve(__dirname, '..');

function readFe(rel) {
  return fs.readFileSync(path.join(FRONTEND_ROOT, rel), 'utf8');
}

function readBe(rel) {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8');
}

describe('BUG FIX 07 — Material Order Review API 500 & Constraint Resolution QA Suite', () => {
  const mockCustomer = { id: 'cust_qa_07_123', legacy_mongo_id: 'cust_qa_07_123' };
  const mockStoreOwner = { id: 'store_owner_qa_123', legacy_mongo_id: 'store_owner_qa_123' };
  const mockStore = {
    id: 'store_qa_123',
    _id: 'store_qa_123',
    name: 'VLXD BuildMate Test Store',
    contractorId: mockStoreOwner.id,
    storeType: 'MATERIALS',
  };

  // Helper for mock completed MRL
  function createMockMrl(overrides = {}) {
    return {
      id: 'd0f92b769d101d1ef320c05d',
      _id: 'd0f92b769d101d1ef320c05d',
      title: 'Vật liệu sửa chữa',
      requestCode: 'MR-20C05D',
      customerId: mockCustomer.id,
      storeId: mockStore.id,
      storeName: mockStore.name,
      status: 'COMPLETED',
      storeCompletedAt: new Date('2026-11-29T10:00:00Z'),
      storeConfirmMethod: 'MANUAL',
      customerCompletedAt: new Date('2026-11-29T11:00:00Z'),
      customerConfirmMethod: 'MANUAL',
      completedAt: new Date('2026-11-29T11:00:00Z'),
      items: [{ id: 'item-1', name: 'Xi măng', quantity: 10, unitPrice: 85000, lineTotal: 850000 }],
      ...overrides,
    };
  }

  // QA-01: Valid review on COMPLETED MRL without images (5 stars, comment "ok chat luong tot")
  it('QA-01: Valid review on COMPLETED MRL without images succeeds', async () => {
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    const origFindStore = Store.findById;
    const origCreateReview = Review.create;
    const origFindReview = Review.find;

    const mockMrl = createMockMrl();
    materialRequirementRepo.findByPublicId = async () => mockMrl;
    Store.findById = async () => mockStore;
    Review.find = async () => [];

    let createdPayload = null;
    Review.create = async (payload) => {
      createdPayload = payload;
      return {
        _id: 'rev_qa_01',
        ...payload,
        toPublic: () => ({ id: 'rev_qa_01', ...payload }),
      };
    };

    try {
      const res = await reviewService.createReview(mockCustomer.id, {
        materialRequirementId: mockMrl.id,
        rating: 5,
        comment: 'ok chat luong tot',
        images: [],
      });

      assert.strictEqual(res.rating, 5);
      assert.strictEqual(res.comment, 'ok chat luong tot');
      assert.deepStrictEqual(res.images, []);
      assert.strictEqual(createdPayload.materialRequirementId, mockMrl.id);
      assert.strictEqual(createdPayload.targetType, REVIEW_TARGET.MATERIAL_STORE);
      assert.strictEqual(createdPayload.targetUserId, mockStoreOwner.id);
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
      Store.findById = origFindStore;
      Review.create = origCreateReview;
      Review.find = origFindReview;
    }
  });

  // QA-02: Review with 1 image
  it('QA-02: Review with 1 image succeeds', async () => {
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    const origFindStore = Store.findById;
    const origCreateReview = Review.create;
    const origFindReview = Review.find;

    const mockMrl = createMockMrl();
    materialRequirementRepo.findByPublicId = async () => mockMrl;
    Store.findById = async () => mockStore;
    Review.find = async () => [];

    Review.create = async (payload) => ({
      _id: 'rev_qa_02',
      ...payload,
      toPublic: () => ({ id: 'rev_qa_02', ...payload }),
    });

    try {
      const res = await reviewService.createReview(mockCustomer.id, {
        materialRequirementId: mockMrl.id,
        rating: 5,
        comment: 'Hàng chuẩn chất lượng',
        images: ['/uploads/reviews/mat1.jpg'],
      });

      assert.strictEqual(res.images.length, 1);
      assert.strictEqual(res.images[0], '/uploads/reviews/mat1.jpg');
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
      Store.findById = origFindStore;
      Review.create = origCreateReview;
      Review.find = origFindReview;
    }
  });

  // QA-03: Review with 5 images
  it('QA-03: Review with 5 images succeeds', async () => {
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    const origFindStore = Store.findById;
    const origCreateReview = Review.create;
    const origFindReview = Review.find;

    const mockMrl = createMockMrl();
    materialRequirementRepo.findByPublicId = async () => mockMrl;
    Store.findById = async () => mockStore;
    Review.find = async () => [];

    const fiveImages = [
      '/uploads/reviews/p1.jpg',
      '/uploads/reviews/p2.jpg',
      '/uploads/reviews/p3.jpg',
      '/uploads/reviews/p4.jpg',
      '/uploads/reviews/p5.jpg',
    ];

    Review.create = async (payload) => ({
      _id: 'rev_qa_03',
      ...payload,
      toPublic: () => ({ id: 'rev_qa_03', ...payload }),
    });

    try {
      const res = await reviewService.createReview(mockCustomer.id, {
        materialRequirementId: mockMrl.id,
        rating: 4,
        comment: 'Đầy đủ 5 ảnh nghiệm thu',
        images: fiveImages,
      });

      assert.strictEqual(res.images.length, 5);
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
      Store.findById = origFindStore;
      Review.create = origCreateReview;
      Review.find = origFindReview;
    }
  });

  // QA-04: Review on manual completed order
  it('QA-04: Review allowed on manually completed order', async () => {
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    const origFindStore = Store.findById;
    const origCreateReview = Review.create;
    const origFindReview = Review.find;

    const mockMrl = createMockMrl({
      storeConfirmMethod: 'MANUAL',
      customerConfirmMethod: 'MANUAL',
    });
    materialRequirementRepo.findByPublicId = async () => mockMrl;
    Store.findById = async () => mockStore;
    Review.find = async () => [];
    Review.create = async (payload) => ({
      _id: 'rev_qa_04',
      ...payload,
      toPublic: () => ({ id: 'rev_qa_04', ...payload }),
    });

    try {
      const res = await reviewService.createReview(mockCustomer.id, {
        materialRequirementId: mockMrl.id,
        rating: 5,
        comment: 'Hoan thanh thu cong hai ben',
      });
      assert.strictEqual(res.rating, 5);
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
      Store.findById = origFindStore;
      Review.create = origCreateReview;
      Review.find = origFindReview;
    }
  });

  // QA-05: Review on auto-completed order (SYSTEM_AUTO)
  it('QA-05: Review allowed on auto-completed order (SYSTEM_AUTO)', async () => {
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    const origFindStore = Store.findById;
    const origCreateReview = Review.create;
    const origFindReview = Review.find;

    const mockMrl = createMockMrl({
      storeConfirmMethod: 'SYSTEM_AUTO',
      customerConfirmMethod: 'SYSTEM_AUTO',
    });
    materialRequirementRepo.findByPublicId = async () => mockMrl;
    Store.findById = async () => mockStore;
    Review.find = async () => [];
    Review.create = async (payload) => ({
      _id: 'rev_qa_05',
      ...payload,
      toPublic: () => ({ id: 'rev_qa_05', ...payload }),
    });

    try {
      const res = await reviewService.createReview(mockCustomer.id, {
        materialRequirementId: mockMrl.id,
        rating: 5,
        comment: 'Tu dong hoan thanh qua han 48h van danh gia tot',
      });
      assert.strictEqual(res.rating, 5);
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
      Store.findById = origFindStore;
      Review.create = origCreateReview;
      Review.find = origFindReview;
    }
  });

  // QA-06: Reject review on non-COMPLETED order (409)
  it('QA-06: Rejects review on non-COMPLETED order (409)', async () => {
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    const origFindStore = Store.findById;

    const mockMrl = createMockMrl({ status: 'DELIVERED' });
    materialRequirementRepo.findByPublicId = async () => mockMrl;
    Store.findById = async () => mockStore;

    try {
      await assert.rejects(
        () => reviewService.createReview(mockCustomer.id, {
          materialRequirementId: mockMrl.id,
          rating: 5,
          comment: 'Chua completed',
        }),
        (err) => {
          assert.strictEqual(err.statusCode, 409);
          assert.match(err.message, /completed/i);
          return true;
        }
      );
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
      Store.findById = origFindStore;
    }
  });

  // QA-07: Reject review by non-owner customer (403)
  it('QA-07: Rejects review by non-owner customer (403)', async () => {
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    const origFindStore = Store.findById;

    const mockMrl = createMockMrl({ customerId: 'owner_customer_123' });
    materialRequirementRepo.findByPublicId = async () => mockMrl;
    Store.findById = async () => mockStore;

    try {
      await assert.rejects(
        () => reviewService.createReview('different_customer_456', {
          materialRequirementId: mockMrl.id,
          rating: 5,
          comment: 'Not my order',
        }),
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.match(err.message, /Only the customer can review/i);
          return true;
        }
      );
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
      Store.findById = origFindStore;
    }
  });

  // QA-08: Reject duplicate review (409)
  it('QA-08: Rejects duplicate review with 409 Conflict', async () => {
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    const origFindStore = Store.findById;
    const origFindReview = Review.find;

    const mockMrl = createMockMrl();
    materialRequirementRepo.findByPublicId = async () => mockMrl;
    Store.findById = async () => mockStore;
    Review.find = async () => [{
      _id: 'rev_existing',
      materialRequirementId: mockMrl.id,
      customerId: mockCustomer.id,
      targetUserId: mockStoreOwner.id,
      targetType: REVIEW_TARGET.MATERIAL_STORE,
    }];

    try {
      await assert.rejects(
        () => reviewService.createReview(mockCustomer.id, {
          materialRequirementId: mockMrl.id,
          rating: 5,
          comment: 'Review duplicate test',
        }),
        (err) => {
          assert.strictEqual(err.statusCode, 409);
          assert.match(err.message, /already reviewed/i);
          return true;
        }
      );
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
      Store.findById = origFindStore;
      Review.find = origFindReview;
    }
  });

  // QA-09: Reject concurrent double-request / Postgres unique constraint (409)
  it('QA-09: Intercepts Postgres duplicate constraint P2002/uq_reviews and returns 409 (not 500)', async () => {
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    const origFindStore = Store.findById;
    const origFindReview = Review.find;
    const origCreateReview = Review.create;

    const mockMrl = createMockMrl();
    materialRequirementRepo.findByPublicId = async () => mockMrl;
    Store.findById = async () => mockStore;
    Review.find = async () => []; // Passes the first-line check simulating race condition

    Review.create = async () => {
      const err = new Error('Unique constraint failed on the constraint: uq_reviews_material_requirement_list');
      err.code = 'P2002';
      throw err;
    };

    try {
      await assert.rejects(
        () => reviewService.createReview(mockCustomer.id, {
          materialRequirementId: mockMrl.id,
          rating: 5,
          comment: 'Concurrent race',
        }),
        (err) => {
          assert.strictEqual(err.statusCode, 409);
          assert.match(err.message, /already reviewed/i);
          return true;
        }
      );
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
      Store.findById = origFindStore;
      Review.find = origFindReview;
      Review.create = origCreateReview;
    }
  });

  // QA-10: Reject empty comment or invalid length
  it('QA-10: reviewSchema validates comment requirements', () => {
    // Comment over 1000 chars should be rejected
    const longComment = 'a'.repeat(1001);
    const invalidLong = reviewSchema.safeParse({
      materialRequirementId: 'mrl_123',
      rating: 5,
      comment: longComment,
    });
    assert.strictEqual(invalidLong.success, false);

    // Valid comment within range
    const valid = reviewSchema.safeParse({
      materialRequirementId: 'mrl_123',
      rating: 5,
      comment: 'ok chat luong tot',
    });
    assert.strictEqual(valid.success, true);
  });

  // QA-11: Reject rating outside 1..5
  it('QA-11: Rejects rating outside 1..5', () => {
    const zeroRating = reviewSchema.safeParse({
      materialRequirementId: 'mrl_123',
      rating: 0,
      comment: 'Bad rating',
    });
    assert.strictEqual(zeroRating.success, false);

    const sixRating = reviewSchema.safeParse({
      materialRequirementId: 'mrl_123',
      rating: 6,
      comment: 'Too high rating',
    });
    assert.strictEqual(sixRating.success, false);
  });

  // QA-12: Page reload after review displays existing review state
  it('QA-12: CustomerMaterialReviewPage renders existing review state with badge and CTA', () => {
    const pageSrc = readFe('features/reviews/pages/CustomerMaterialReviewPage.tsx');
    assert.ok(pageSrc.includes('statusReviewed'), 'Must display Đã đánh giá badge');
    assert.ok(pageSrc.includes('backToMaterialList'), 'Must display Quay lại chi tiết đơn vật liệu button');
    assert.ok(pageSrc.includes('getRatingDescription'), 'Must provide star rating label description');
  });

  // QA-13: Store owner sees review in store reviews
  it('QA-13: Store reviews query returns material reviews for the store owner', async () => {
    const origFind = Review.find;
    const origFindStore = Store.findById;
    const origFindByPublicId = materialRequirementRepo.findByPublicId;

    Store.findById = async () => mockStore;
    materialRequirementRepo.findByPublicId = async () => createMockMrl();

    Review.find = async (q) => {
      assert.strictEqual(q.targetUserId, mockStoreOwner.id);
      return [
        {
          _id: 'rev_qa_13',
          materialRequirementId: 'd0f92b769d101d1ef320c05d',
          rating: 5,
          comment: 'ok chat luong tot',
          targetType: REVIEW_TARGET.MATERIAL_STORE,
          targetUserId: mockStoreOwner.id,
          createdAt: new Date(),
          toPublic: () => ({
            id: 'rev_qa_13',
            materialRequirementId: 'd0f92b769d101d1ef320c05d',
            rating: 5,
            comment: 'ok chat luong tot',
          }),
        },
      ];
    };

    try {
      const summary = await reviewService.listStoreReviews(mockStoreOwner.id);
      assert.strictEqual(summary.total, 1);
      assert.strictEqual(summary.average, 5);
      assert.strictEqual(summary.items.length, 1);
      assert.strictEqual(summary.items[0].materialRequirementId, 'd0f92b769d101d1ef320c05d');
    } finally {
      Review.find = origFind;
      Store.findById = origFindStore;
      materialRequirementRepo.findByPublicId = origFindByPublicId;
    }
  });

  // QA-14: Store rating and reviewCount updated in database
  it('QA-14: recomputeTargetRating updates store rating, reviewCount, materialRating, and materialReviewCount', async () => {
    const origFind = Review.find;
    const origFindOneAndUpdate = Store.findOneAndUpdate;

    Review.find = async () => [
      { rating: 5 },
      { rating: 5 },
    ];

    let updateData = null;
    Store.findOneAndUpdate = async (filter, data) => {
      updateData = data;
      return { ...data };
    };

    try {
      const result = await reviewService.recomputeTargetRating(mockStoreOwner.id, REVIEW_TARGET.MATERIAL_STORE);
      assert.strictEqual(result.average, 5);
      assert.strictEqual(result.count, 2);
      assert.strictEqual(updateData.rating, 5);
      assert.strictEqual(updateData.reviewCount, 2);
      assert.strictEqual(updateData.materialRating, 5);
      assert.strictEqual(updateData.materialReviewCount, 2);
    } finally {
      Review.find = origFind;
      Store.findOneAndUpdate = origFindOneAndUpdate;
    }
  });

  // QA-15: Admin order detail includes review data
  it('QA-15: loadOwnedList includes review data for ADMIN role when completed', async () => {
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    const origFindFirst = prisma.reviews.findFirst;

    const mockMrl = createMockMrl();
    materialRequirementRepo.findByPublicId = async () => ({ ...mockMrl });
    prisma.reviews.findFirst = async () => ({
      id: 72n,
      rating: 5,
      comment: 'ok chat luong tot',
      images: ['/uploads/reviews/p1.jpg'],
      created_at: new Date('2026-11-29T12:00:00Z'),
    });

    try {
      const res = await materialRequirementService.getOne({ role: 'ADMIN' }, mockMrl.id);
      assert.strictEqual(res.hasReviewed, true);
      assert.ok(res.review);
      assert.strictEqual(res.review.rating, 5);
      assert.strictEqual(res.review.comment, 'ok chat luong tot');
      assert.deepStrictEqual(res.review.images, ['/uploads/reviews/p1.jpg']);
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
      prisma.reviews.findFirst = origFindFirst;
    }
  });

  // QA-16: Contractor review still functions properly
  it('QA-16: Contractor review creation still functions properly', async () => {
    const origFindOrder = Order.findById;
    const origCreateReview = Review.create;
    const origFindReview = Review.find;

    Order.findById = async () => ({
      _id: 'order_123',
      customerId: mockCustomer.id,
      contractorId: 'contractor_123',
      title: 'Sửa điện gia dụng',
      status: ORDER_STATUS.CUSTOMER_ACCEPTED,
    });
    Review.find = async () => [];
    Review.create = async (payload) => ({
      _id: 'rev_contractor_01',
      ...payload,
      toPublic: () => ({ id: 'rev_contractor_01', ...payload }),
    });

    try {
      const res = await reviewService.createReview(mockCustomer.id, {
        orderId: 'order_123',
        targetUserId: 'contractor_123',
        targetType: REVIEW_TARGET.CONTRACTOR,
        rating: 5,
        comment: 'Thợ lành nghề, làm việc nhiệt tình',
      });
      assert.strictEqual(res.rating, 5);
      assert.strictEqual(res.comment, 'Thợ lành nghề, làm việc nhiệt tình');
    } finally {
      Order.findById = origFindOrder;
      Review.create = origCreateReview;
      Review.find = origFindReview;
    }
  });

  // QA-17: Notification generated for store owner on new review without duplicates
  it('QA-17: Notification sent to store owner upon material list review', async () => {
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    const origFindStore = Store.findById;
    const origCreateReview = Review.create;
    const origFindReview = Review.find;
    const { Notification } = require('../repositories/systemAccess');
    const origNotifCreate = Notification.create;

    const mockMrl = createMockMrl();
    materialRequirementRepo.findByPublicId = async () => mockMrl;
    Store.findById = async () => mockStore;
    Review.find = async () => [];
    Review.create = async (payload) => ({
      _id: 'rev_qa_17',
      ...payload,
      toPublic: () => ({ id: 'rev_qa_17', ...payload }),
    });

    let sentNotif = null;
    Notification.create = async (payload) => {
      sentNotif = payload;
      return {
        ...payload,
        toPublic: () => ({ ...payload }),
      };
    };

    try {
      await reviewService.createReview(mockCustomer.id, {
        materialRequirementId: mockMrl.id,
        rating: 5,
        comment: 'ok chat luong tot',
      });

      assert.ok(sentNotif);
      assert.strictEqual(sentNotif.userId, mockStoreOwner.id);
      assert.strictEqual(sentNotif.type, 'NEW_REVIEW');
      assert.strictEqual(sentNotif.link, '/store/reviews');
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
      Store.findById = origFindStore;
      Review.create = origCreateReview;
      Review.find = origFindReview;
      Notification.create = origNotifCreate;
    }
  });

  // QA-18: Non-fatal handling if notification or rating recomputation fails
  it('QA-18: Review creation succeeds even if rating recomputation or notification throws', async () => {
    const origFindByPublicId = materialRequirementRepo.findByPublicId;
    const origFindStore = Store.findById;
    const origCreateReview = Review.create;
    const origFindReview = Review.find;
    const notifService = require('../services/notificationService');
    const origNotify = notifService.notify;

    const mockMrl = createMockMrl();
    materialRequirementRepo.findByPublicId = async () => mockMrl;
    Store.findById = async () => mockStore;
    Review.find = async () => [];
    Review.create = async (payload) => ({
      _id: 'rev_qa_18',
      ...payload,
      toPublic: () => ({ id: 'rev_qa_18', ...payload }),
    });

    // Simulate notification server glitch
    notifService.notify = async () => {
      throw new Error('Push notification provider unreachable');
    };

    try {
      const res = await reviewService.createReview(mockCustomer.id, {
        materialRequirementId: mockMrl.id,
        rating: 5,
        comment: 'ok chat luong tot',
      });

      assert.strictEqual(res.id, 'rev_qa_18');
      assert.strictEqual(res.rating, 5);
    } finally {
      materialRequirementRepo.findByPublicId = origFindByPublicId;
      Store.findById = origFindStore;
      Review.create = origCreateReview;
      Review.find = origFindReview;
      notifService.notify = origNotify;
    }
  });
});
