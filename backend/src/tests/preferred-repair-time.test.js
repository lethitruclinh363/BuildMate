const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createRepairSchema } = require('../validators/sprint4.validator');
const {
  PREFERRED_TIME_HOUR_VALUES,
  PREFERRED_TIME_DAY_VALUES,
} = require('../utils/preferredRepairTime');

const FRONTEND_ROOT = path.resolve(__dirname, '../../../frontend/src');
const BACKEND_ROOT = path.resolve(__dirname, '..');
const ROOT = path.resolve(__dirname, '../../..');

function readFe(rel) {
  return fs.readFileSync(path.join(FRONTEND_ROOT, rel), 'utf8');
}

function readBe(rel) {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8');
}

const base = {
  contractorId: '507f1f77bcf86cd799439011',
  category: 'PLUMBING',
  catalogServiceId: 'PLUMBING::PipeRepair',
  title: 'Leaking pipe',
  description: 'Water under the sink overnight',
  address: 'Nguyen Van Cu, Ninh Kieu',
  lat: '10.045',
  lng: '105.746',
  locationConfirmed: 'true',
};

describe('preferred repair time validation', () => {
  it('accepts 6 hours, 2 days, and an omitted optional pair as null', () => {
    const hours = createRepairSchema.parse({ ...base, preferredTimeUnit: 'HOUR', preferredTimeValue: 6 });
    assert.equal(hours.preferredTimeUnit, 'HOUR');
    assert.equal(hours.preferredTimeValue, 6);

    const days = createRepairSchema.parse({ ...base, preferredTimeUnit: 'DAY', preferredTimeValue: '2' });
    assert.equal(days.preferredTimeUnit, 'DAY');
    assert.equal(days.preferredTimeValue, 2);

    const omitted = createRepairSchema.parse(base);
    assert.equal(omitted.preferredTimeUnit, null);
    assert.equal(omitted.preferredTimeValue, null);

    const blank = createRepairSchema.parse({ ...base, preferredTimeUnit: '', preferredTimeValue: '' });
    assert.equal(blank.preferredTimeUnit, null);
    assert.equal(blank.preferredTimeValue, null);
  });

  it('rejects unpaired, negative, decimal, and values outside the allowlists', () => {
    assert.throws(
      () => createRepairSchema.parse({ ...base, preferredTimeUnit: 'HOUR' }),
      /together/
    );
    assert.throws(
      () => createRepairSchema.parse({ ...base, preferredTimeValue: 6 }),
      /together/
    );
    assert.throws(() => createRepairSchema.parse({ ...base, preferredTimeUnit: 'HOUR', preferredTimeValue: 5 }));
    assert.throws(() => createRepairSchema.parse({ ...base, preferredTimeUnit: 'DAY', preferredTimeValue: 4 }));
    assert.throws(() => createRepairSchema.parse({ ...base, preferredTimeUnit: 'HOUR', preferredTimeValue: -1 }));
    assert.throws(() => createRepairSchema.parse({ ...base, preferredTimeUnit: 'HOUR', preferredTimeValue: 1.5 }));
    assert.throws(() => createRepairSchema.parse({ ...base, preferredTimeUnit: 'WEEK', preferredTimeValue: 1 }));
    assert.throws(() => createRepairSchema.parse({ ...base, preferredTimeUnit: 'HOUR', preferredTimeValue: '6.5' }));
    PREFERRED_TIME_HOUR_VALUES.forEach((value) => {
      assert.equal(
        createRepairSchema.parse({ ...base, preferredTimeUnit: 'HOUR', preferredTimeValue: value }).preferredTimeValue,
        value
      );
    });
    PREFERRED_TIME_DAY_VALUES.forEach((value) => {
      assert.equal(
        createRepairSchema.parse({ ...base, preferredTimeUnit: 'DAY', preferredTimeValue: value }).preferredTimeValue,
        value
      );
    });
  });
});

describe('preferred repair time wiring', () => {
  it('persists nullable enum + integer on repair_requests and exposes them publicly', () => {
    const schema = fs.readFileSync(path.join(ROOT, 'backend/prisma/schema.prisma'), 'utf8');
    const migration = fs.readFileSync(
      path.join(ROOT, 'backend/prisma/migrations/20261109_add_preferred_repair_time/migration.sql'),
      'utf8'
    );
    const postgres = readBe('repositories/conversation.postgres.js');
    const service = readBe('services/repairService.js');
    const validator = readBe('validators/sprint4.validator.js');
    assert.match(schema, /enum PreferredTimeUnit/);
    assert.match(schema, /preferred_time_unit\s+PreferredTimeUnit\?/);
    assert.match(schema, /preferred_time_value\s+Int\?/);
    assert.match(migration, /ALTER TABLE repair_requests/);
    assert.match(migration, /preferred_time_unit/);
    assert.match(migration, /preferred_time_value/);
    assert.doesNotMatch(migration, /DROP TABLE/i);
    assert.match(validator, /preferredTimeUnit/);
    assert.match(validator, /preferredTimeValue/);
    assert.match(service, /preferredTimeUnit: payload\.preferredTimeUnit/);
    assert.match(service, /preferredTimeValue: payload\.preferredTimeValue/);
    assert.match(postgres, /preferredTimeUnit:/);
    assert.match(postgres, /preferred_time_unit:/);
    assert.match(postgres, /preferred_time_value:/);
  });

  it('lets the customer set the duration in create form and shows it to both roles', () => {
    const create = readFe('pages/customer/CreateRepairRequestPage.tsx');
    const brief = readFe('features/repair/components/RepairRequestBrief.tsx');
    const received = readFe('pages/contractor/ContractorRequestsPage.tsx');
    const history = readFe('pages/customer/RequestHistoryPage.tsx');
    const types = readFe('types/sprint4.ts');
    const helper = readFe('features/repair/preferredRepairTime.ts');
    assert.match(create, /request\.preferredTimeTitle/);
    assert.match(create, /form\.append\('preferredTimeUnit'/);
    assert.match(create, /form\.append\('preferredTimeValue'/);
    assert.match(create, /setPreferredTimeValue\(''\)/);
    assert.match(helper, /1, 2, 3, 4, 6, 8, 12, 18, 23/);
    assert.match(helper, /1, 2, 3, 5, 7, 14, 30/);
    assert.match(types, /preferredTimeUnit/);
    assert.match(types, /preferredTimeValue/);
    assert.match(brief, /PreferredRepairTime/);
    assert.match(received, /PreferredRepairTime/);
    assert.match(history, /PreferredRepairTime/);
    const dashboard = readFe('pages/ContractorDashboardPage.tsx');
    assert.match(dashboard, /PreferredRepairTime/);
    assert.doesNotMatch(create, /estimatedDays/);
  });
});
