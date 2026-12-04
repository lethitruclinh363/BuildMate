const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { applySearchFilterSortPaginate } = require('../services/partnerCustomer.service');

const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

function sampleRecords() {
  return [
    {
      id: 'c1',
      fullName: 'Nguyễn Văn An',
      avatar: '',
      email: 'an.nguyen@example.com',
      phoneNumber: '0901112221',
      repairRequestsCount: 3,
      ongoingOrdersCount: 1,
      completedOrdersCount: 1,
      firstInteractionAt: new Date(NOW - 5 * DAY),
      lastInteractionAt: new Date(NOW - 1 * DAY),
      hasOngoing: true,
      hasCompleted: true,
      hasPendingRequest: false,
      totalRequestsForSort: 3,
    },
    {
      id: 'c2',
      fullName: 'Trần Thị Bình',
      avatar: '',
      email: 'binh.tran@example.com',
      phoneNumber: '0903334442',
      repairRequestsCount: 5,
      ongoingOrdersCount: 0,
      completedOrdersCount: 2,
      firstInteractionAt: new Date(NOW - 60 * DAY),
      lastInteractionAt: new Date(NOW - 10 * DAY),
      hasOngoing: false,
      hasCompleted: true,
      hasPendingRequest: false,
      totalRequestsForSort: 5,
    },
    {
      id: 'c3',
      fullName: 'Lê Minh Cường',
      avatar: '',
      email: 'cuong.le@example.com',
      phoneNumber: '0905556663',
      repairRequestsCount: 1,
      ongoingOrdersCount: 0,
      completedOrdersCount: 0,
      firstInteractionAt: new Date(NOW - 2 * DAY),
      lastInteractionAt: new Date(NOW - 2 * DAY),
      hasOngoing: false,
      hasCompleted: false,
      hasPendingRequest: true,
      totalRequestsForSort: 1,
    },
  ];
}

test('computes unique customer stats accurately with overlapping groups', () => {
  const res = applySearchFilterSortPaginate(sampleRecords(), {});
  assert.deepEqual(res.stats, {
    totalCustomers: 3,
    newCustomers: 2,
    ongoingCustomers: 1,
    completedCustomers: 2,
  });
  assert.equal(res.items.length, 3);
  assert.equal(res.items[0].id, 'c1');
  assert.equal('hasOngoing' in res.items[0], false);
  assert.equal('totalRequestsForSort' in res.items[0], false);
});

test('supports search by name, email, and phone', () => {
  const byName = applySearchFilterSortPaginate(sampleRecords(), { search: 'Bình' });
  assert.deepEqual(byName.items.map((x) => x.id), ['c2']);

  const byEmail = applySearchFilterSortPaginate(sampleRecords(), { search: 'cuong.le' });
  assert.deepEqual(byEmail.items.map((x) => x.id), ['c3']);

  const byPhone = applySearchFilterSortPaginate(sampleRecords(), { search: '0901112221' });
  assert.deepEqual(byPhone.items.map((x) => x.id), ['c1']);
  // Stats always reflect full partner customer scope
  assert.equal(byPhone.stats.totalCustomers, 3);
});

test('supports filter presets and sorting', () => {
  const newOnly = applySearchFilterSortPaginate(sampleRecords(), { filter: 'new' });
  assert.deepEqual(newOnly.items.map((x) => x.id), ['c1', 'c3']);

  const ongoingOnly = applySearchFilterSortPaginate(sampleRecords(), { filter: 'ongoing' });
  assert.deepEqual(ongoingOnly.items.map((x) => x.id), ['c1']);

  const completedOnly = applySearchFilterSortPaginate(sampleRecords(), { filter: 'completed' });
  assert.deepEqual(completedOnly.items.map((x) => x.id), ['c1', 'c2']);

  const pendingOnly = applySearchFilterSortPaginate(sampleRecords(), { filter: 'pending_request' });
  assert.deepEqual(pendingOnly.items.map((x) => x.id), ['c3']);

  const oldest = applySearchFilterSortPaginate(sampleRecords(), { sort: 'oldest' });
  assert.deepEqual(oldest.items.map((x) => x.id), ['c2', 'c3', 'c1']);

  const byRequests = applySearchFilterSortPaginate(sampleRecords(), { sort: 'requests_desc' });
  assert.deepEqual(byRequests.items.map((x) => x.id), ['c2', 'c1', 'c3']);
});

test('supports pagination clamping', () => {
  const page2 = applySearchFilterSortPaginate(sampleRecords(), { page: 2, limit: 2 });
  assert.equal(page2.items.length, 1);
  assert.equal(page2.pagination.page, 2);
  assert.equal(page2.pagination.total, 3);
  assert.equal(page2.pagination.totalPages, 2);
});

test('regression: partnerCustomer.service uses valid Prisma stores.owner_user_id and locations.formatted_address fields', () => {
  const serviceSrc = fs.readFileSync(
    path.join(__dirname, '../services/partnerCustomer.service.js'),
    'utf8'
  );
  const schemaSrc = fs.readFileSync(
    path.join(__dirname, '../../prisma/schema.prisma'),
    'utf8'
  );

  // stores model must have owner_user_id (never contractor_user_id)
  assert.match(schemaSrc, /model stores \{[\s\S]*?\bowner_user_id\b/);
  assert.equal(serviceSrc.includes('contractor_user_id: ownerPk'), false);
  assert.equal(serviceSrc.includes('owner_user_id: ownerPk'), true);

  // locations model must use formatted_address (never address/ward/district/city)
  assert.match(schemaSrc, /model locations \{[\s\S]*?\bformatted_address\b/);
  assert.equal(/locations:\s*\{\s*select:\s*\{[^}]*\baddress\b/.test(serviceSrc), false);
  assert.equal(/locations:\s*\{\s*select:\s*\{\s*formatted_address:\s*true\s*\}/.test(serviceSrc), true);
});
