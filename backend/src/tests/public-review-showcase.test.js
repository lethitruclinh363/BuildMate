const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const reviewService = require('../services/reviewService');
const viMarketplace = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../../frontend/src/locales/vi/marketplace.json'), 'utf8')
);
const enMarketplace = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../../frontend/src/locales/en/marketplace.json'), 'utf8')
);

describe('Public Review Showcase Component (Mockup Compliance)', () => {
  it('1. Localization keys for filters and disclaimer exist in both VI and EN', () => {
    assert.equal(viMarketplace.public.reviewsTitle, 'Đánh giá từ khách hàng');
    assert.equal(enMarketplace.public.reviewsTitle, 'Customer reviews');

    assert.equal(viMarketplace.public.withImages, 'Có hình ảnh');
    assert.equal(enMarketplace.public.withImages, 'With photos');

    assert.equal(viMarketplace.public.withComments, 'Có nhận xét');
    assert.equal(enMarketplace.public.withComments, 'With comments');

    assert.ok(viMarketplace.public.demoDisclaimer.includes('Minh họa giao diện và bộ lọc'));
    assert.ok(enMarketplace.public.demoDisclaimer.includes('Interface and filter illustration'));
  });

  it('2. pageReviews filters correctly by rating, hasImages, and hasComments', () => {
    const mockRows = [
      {
        id: '1',
        rating: 5,
        comment: 'Giao vật liệu đúng số lượng, đóng gói cẩn thận.',
        images: ['/uploads/cement-a.jpg', '/uploads/cement-b.jpg'],
        createdAt: '2026-11-25T10:00:00Z',
      },
      {
        id: '2',
        rating: 4,
        comment: 'Tư vấn nhiệt tình, chất lượng vật liệu tốt.',
        images: [],
        createdAt: '2026-11-25T09:00:00Z',
      },
      {
        id: '3',
        rating: 5,
        comment: '',
        images: [],
        createdAt: '2026-11-24T08:00:00Z',
      },
    ];

    // All reviews
    const all = reviewService.pageReviews(mockRows, {});
    assert.equal(all.total, 3);
    assert.equal(all.items.length, 3);

    // Filter by star = 5
    const fiveStars = reviewService.pageReviews(mockRows, { rating: 5 });
    assert.equal(fiveStars.total, 2);

    // Filter by hasImages = true
    const withImages = reviewService.pageReviews(mockRows, { hasImages: true });
    assert.equal(withImages.total, 1);
    assert.equal(withImages.items[0].id, '1');

    // Filter by hasComments = true
    const withComments = reviewService.pageReviews(mockRows, { hasComments: true });
    assert.equal(withComments.total, 2);
  });

  it('3. PublicReviewList component source contains all UI mockup requirements', () => {
    const componentPath = path.join(
      __dirname,
      '../../../frontend/src/features/reviews/components/PublicReviewList.tsx'
    );
    const content = fs.readFileSync(componentPath, 'utf8');

    // Must have white container styling matching BuildMate design system
    assert.ok(
      content.includes('bg-white') &&
        content.includes('text-navy-800')
    );

    // Must have 8 filter pills
    assert.ok(content.includes("filter === 'all'"));
    assert.ok(content.includes("filter === 'has_images'"));
    assert.ok(content.includes("filter === 'has_comments'"));
    assert.ok(content.includes("[5, 4, 3, 2, 1]"));

    // Must support Lightbox / ImageViewer
    assert.ok(content.includes('ImageViewer'));
    assert.ok(content.includes('openLightbox'));

    // Must display customer name, stars, date, comment, and thumbnails
    assert.ok(content.includes('row.customerName'));
    assert.ok(content.includes('row.comment'));
    assert.ok(content.includes('row.images'));
    assert.ok(!content.includes('DEMO_DISTRIBUTION'));
  });
});
