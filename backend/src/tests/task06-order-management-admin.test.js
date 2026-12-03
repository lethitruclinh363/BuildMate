const { describe, it } = require('node:test');
const assert = require('node:assert');
const adminService = require('../services/adminService');
const analyticsService = require('../services/analyticsService');
const adminController = require('../controllers/adminController');

describe('TASK 06 — Repair & Material Order Management, Filtering and Admin Statistics QA Suite', () => {
  it('1. adminService.listOrders returns repair orders with statistics meta', async () => {
    const res = await adminService.listOrders({ orderType: 'REPAIR', page: 1, limit: 10 });
    assert.ok(Array.isArray(res.items), 'items must be an array');
    assert.ok(res.pagination, 'pagination must be present');
    assert.strictEqual(res.pagination.page, 1);
    assert.strictEqual(res.pagination.limit, 10);
    assert.ok(res.statistics, 'statistics must be present');
    assert.strictEqual(typeof res.statistics.total, 'number');
    assert.strictEqual(typeof res.statistics.completed, 'number');
    assert.strictEqual(typeof res.statistics.cancelled, 'number');
    assert.ok(res.statistics.total >= 0);
  });

  it('2. adminService.listOrders returns material orders with quotation values and statistics meta', async () => {
    const res = await adminService.listOrders({ orderType: 'MATERIAL', page: 1, limit: 20 });
    assert.ok(Array.isArray(res.items), 'material items must be an array');
    assert.ok(res.pagination, 'pagination must be present');
    assert.ok(res.statistics, 'statistics must be present');
    assert.strictEqual(typeof res.statistics.total, 'number');
    assert.strictEqual(typeof res.statistics.completed, 'number');
    assert.strictEqual(typeof res.statistics.cancelled, 'number');

    // Material orders must have required fields
    if (res.items.length > 0) {
      const order = res.items[0];
      assert.ok(order.requestCode, 'requestCode (MR-XXXXXX) must be present');
      assert.match(order.requestCode, /^MR-[A-Z0-9]{6}$/);
      assert.ok(order.title !== undefined, 'title must be defined');
      assert.ok(order.customerName !== undefined, 'customerName must be defined');
      assert.ok(order.storeName !== undefined, 'storeName must be defined');
      assert.strictEqual(typeof order.amount, 'number');
      assert.ok(order.amount >= 0);
      assert.strictEqual(typeof order.totalAmount, 'number');
      assert.ok(['CONFIRMED', 'DELIVERED', 'COMPLETED', 'CANCELLED'].includes(order.status));
    }
  });

  it('3. adminService.listOrders excludes unquoted, draft, or pre-acceptance rejected lists', async () => {
    const res = await adminService.listOrders({ orderType: 'MATERIAL', page: 1, limit: 100 });
    const statuses = res.items.map((it) => it.status);
    assert.ok(!statuses.includes('DRAFT'), 'Must exclude DRAFT lists');
    assert.ok(!statuses.includes('SENT'), 'Must exclude pending quote SENT lists');
    assert.ok(!statuses.includes('QUOTED'), 'Must exclude unaccepted QUOTED lists');
    assert.ok(!statuses.includes('REJECTED'), 'Must exclude pre-acceptance REJECTED lists');
  });

  it('4. adminService.listOrders filters material orders by status', async () => {
    const confirmedRes = await adminService.listOrders({ orderType: 'MATERIAL', status: 'CONFIRMED' });
    assert.ok(Array.isArray(confirmedRes.items));
    for (const item of confirmedRes.items) {
      assert.strictEqual(item.status, 'CONFIRMED');
    }
  });

  it('5. adminService.listOrders filters material orders by search query', async () => {
    // Search by known mock code MR-20C05D
    const searchRes = await adminService.listOrders({ orderType: 'MATERIAL', search: 'MR-20C05D' });
    assert.ok(Array.isArray(searchRes.items));
    assert.ok(searchRes.items.length >= 1, 'Should find MR-20C05D');
    assert.strictEqual(searchRes.items[0].requestCode, 'MR-20C05D');
  });

  it('6. adminService.listOrders filters material orders by date range', async () => {
    const novRes = await adminService.listOrders({
      orderType: 'MATERIAL',
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
    });
    assert.ok(Array.isArray(novRes.items));
    for (const item of novRes.items) {
      const createdTime = new Date(item.createdAt).getTime();
      assert.ok(createdTime >= new Date('2026-11-01T00:00:00.000Z').getTime());
      assert.ok(createdTime <= new Date('2026-11-30T23:59:59.999Z').getTime());
    }
  });

  it('7. adminService.listOrders rejects invalid date range (fromDate > toDate)', async () => {
    await assert.rejects(
      async () => {
        await adminService.listOrders({
          orderType: 'MATERIAL',
          fromDate: '2026-12-01',
          toDate: '2026-11-01',
        });
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.match(err.message, /Từ ngày không được lớn hơn Đến ngày/);
        return true;
      }
    );
  });

  it('8. adminService.getMaterialOrderDetail returns complete sections A, B, C, D for MR-20C05D', async () => {
    const detail = await adminService.getMaterialOrderDetail('d0f92b769d101d1ef320c05d');
    assert.ok(detail, 'Detail must be returned');

    // Section A: General Info
    assert.strictEqual(detail.requestCode, 'MR-20C05D');
    assert.ok(detail.title);
    assert.ok(detail.customer);
    assert.ok(detail.customer.name);
    assert.ok(detail.store);
    assert.ok(detail.store.name);
    assert.ok(detail.status);
    assert.ok(detail.createdAt);

    // Section B: Quote details
    assert.ok(detail.quote, 'Quote details must be present');
    assert.strictEqual(detail.quote.status, 'ACCEPTED');
    assert.ok(Array.isArray(detail.quote.items));
    assert.strictEqual(detail.quote.items.length, 2);
    assert.strictEqual(detail.quote.materialAmount, 650000);
    assert.strictEqual(detail.quote.deliveryFee, 50000);
    assert.strictEqual(detail.quote.totalAmount, 700000);

    // Check item unit and quantity
    const item1 = detail.quote.items[0];
    assert.ok(item1.name);
    assert.ok(item1.unit);
    assert.ok(item1.quantity > 0);
    assert.ok(item1.unitPrice > 0);
    assert.strictEqual(item1.lineTotal, item1.unitPrice * item1.availableQty);

    // Section C: Completion Info
    assert.ok(detail.completion, 'Completion object must exist');
    assert.ok('confirmedAt' in detail.completion);
    assert.ok('storeCompletedAt' in detail.completion);
    assert.ok('storeConfirmMethod' in detail.completion);
    assert.ok('customerCompletedAt' in detail.completion);
    assert.ok('customerConfirmMethod' in detail.completion);
    assert.ok('completedAt' in detail.completion);

    // Section D: Review structure
    assert.ok('review' in detail);
  });

  it('9. adminService.getMaterialOrderDetail returns 404 for non-existent order', async () => {
    await assert.rejects(
      async () => {
        await adminService.getMaterialOrderDetail('non-existent-order-id-12345');
      },
      (err) => {
        assert.strictEqual(err.statusCode, 404);
        return true;
      }
    );
  });

  it('10. analyticsService separates repair and material orders in platform metrics', async () => {
    const analytics = await analyticsService.computeAnalytics();
    assert.ok(analytics.orders, 'analytics.orders must exist');
    assert.strictEqual(typeof analytics.orders.repairTotal, 'number');
    assert.strictEqual(typeof analytics.orders.repairCompleted, 'number');
    assert.strictEqual(typeof analytics.orders.repairCancelled, 'number');
    assert.strictEqual(typeof analytics.orders.materialTotal, 'number');
    assert.strictEqual(typeof analytics.orders.materialCompleted, 'number');
    assert.strictEqual(typeof analytics.orders.materialCancelled, 'number');

    // Material GMV is isolated and does not pollute platform repair commission revenue
    assert.strictEqual(analytics.finance.materialPlatformRevenue, 0);
  });

  it('11. adminController enforces READ-ONLY and provides no mutation endpoints for material orders', () => {
    assert.strictEqual(typeof adminController.listRepairOrders, 'function');
    assert.strictEqual(typeof adminController.getMaterialOrder, 'function');
    assert.strictEqual(adminController.createMaterialOrder, undefined, 'No create endpoint');
    assert.strictEqual(adminController.updateMaterialOrder, undefined, 'No update endpoint');
    assert.strictEqual(adminController.deleteMaterialOrder, undefined, 'No delete endpoint');
    assert.strictEqual(adminController.changeMaterialOrderStatus, undefined, 'No status mutation endpoint');
    assert.strictEqual(adminController.fakeMaterialReview, undefined, 'No fake review endpoint');
  });

  it('12. adminService.listRepairOrders supports search, date range, and sort', async () => {
    const sortedNewest = await adminService.listRepairOrders({ sort: 'newest', limit: 5 });
    const sortedOldest = await adminService.listRepairOrders({ sort: 'oldest', limit: 5 });
    assert.ok(sortedNewest.items.length > 0);
    assert.ok(sortedOldest.items.length > 0);
    if (sortedNewest.items.length > 1 && sortedOldest.items.length > 1) {
      const timeNewest = new Date(sortedNewest.items[0].createdAt).getTime();
      const timeOldest = new Date(sortedOldest.items[0].createdAt).getTime();
      assert.ok(timeNewest >= timeOldest, 'Newest sort should have later or equal timestamp than oldest sort');
    }
  });
});
