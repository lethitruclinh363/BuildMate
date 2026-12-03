import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prefPkg from '../utils/preferredRepairTime.js';
const {
  PREFERRED_TIME_DAY_VALUES,
  PREFERRED_TIME_HOUR_VALUES,
  preferredTimeValuesFor,
  isAllowedPreferredTime,
} = prefPkg;
import sprint4Pkg from '../validators/sprint4.validator.js';
const { createRepairSchema } = sprint4Pkg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../..');

describe('BUG FIX 06 — Preferred Repair Time Standardization', () => {
  const viMarketplacePath = path.join(rootDir, 'frontend/src/locales/vi/marketplace.json');
  const enMarketplacePath = path.join(rootDir, 'frontend/src/locales/en/marketplace.json');
  const createPagePath = path.join(rootDir, 'frontend/src/pages/customer/CreateRepairRequestPage.tsx');
  const helperPath = path.join(rootDir, 'frontend/src/features/repair/preferredRepairTime.ts');
  const badgePath = path.join(rootDir, 'frontend/src/features/repair/components/PreferredRepairTime.tsx');

  const viMarketplace = JSON.parse(fs.readFileSync(viMarketplacePath, 'utf8'));
  const enMarketplace = JSON.parse(fs.readFileSync(enMarketplacePath, 'utf8'));
  const createPageContent = fs.readFileSync(createPagePath, 'utf8');
  const helperContent = fs.readFileSync(helperPath, 'utf8');
  const badgeContent = fs.readFileSync(badgePath, 'utf8');

  // Translation helpers mimicking useI18n
  const tVi = (key, vars = {}) => {
    const parts = key.split('.');
    let val = viMarketplace;
    for (const p of parts) val = val?.[p];
    if (typeof val !== 'string') return key;
    return val.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
  };

  const tEn = (key, vars = {}) => {
    const parts = key.split('.');
    let val = enMarketplace;
    for (const p of parts) val = val?.[p];
    if (typeof val !== 'string') return key;
    return val.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
  };

  it('1. VI locale defines standardized titles, subtitles, and button labels', () => {
    assert.equal(viMarketplace.request.preferredTimeTitle, 'Thời gian sửa chữa mong muốn');
    assert.equal(viMarketplace.request.preferredTimeSub, 'Khung thời gian mong muốn đội thợ có mặt (không bắt buộc)');
    assert.equal(viMarketplace.request.preferredTimeNone, 'Không yêu cầu');
    assert.equal(viMarketplace.request.preferredTimeSet, 'Chọn thời gian');
    assert.equal(viMarketplace.request.preferredTimeUnset, 'Chưa thiết lập');
    assert.equal(viMarketplace.request.timeNotSet, 'Chưa thiết lập');
    assert.equal(viMarketplace.request.preferredTimeWithin1Day, 'Trong vòng 1 ngày');
    assert.equal(viMarketplace.request.preferredTimeWithinDay, 'Trong vòng {n} ngày');
  });

  it('2. EN locale defines standardized titles, subtitles, and button labels', () => {
    assert.equal(enMarketplace.request.preferredTimeTitle, 'Preferred Repair Time');
    assert.equal(enMarketplace.request.preferredTimeSub, 'Preferred time frame for the contractor to arrive (optional)');
    assert.equal(enMarketplace.request.preferredTimeNone, 'No Preference');
    assert.equal(enMarketplace.request.preferredTimeSet, 'Set Preferred Time');
    assert.equal(enMarketplace.request.preferredTimeUnset, 'Not Specified');
    assert.equal(enMarketplace.request.timeNotSet, 'Not Specified');
    assert.equal(enMarketplace.request.preferredTimeWithin1Day, 'Within 1 day');
    assert.equal(enMarketplace.request.preferredTimeWithinDay, 'Within {n} days');
  });

  it('3. PREFERRED_TIME_DAY_VALUES contains exactly the 7 allowed day intervals', () => {
    assert.deepEqual([...PREFERRED_TIME_DAY_VALUES], [1, 2, 3, 5, 7, 14, 30]);
    assert.equal(PREFERRED_TIME_DAY_VALUES.length, 7);
  });

  it('4. Formatter outputs "Chưa thiết lập" (VI) and "Not Specified" (EN) when unset', () => {
    // VI unset tests
    assert.equal(tVi('request.preferredTimeUnset'), 'Chưa thiết lập');
    assert.equal(tVi('request.timeNotSet'), 'Chưa thiết lập');

    // EN unset tests
    assert.equal(tEn('request.preferredTimeUnset'), 'Not Specified');
    assert.equal(tEn('request.timeNotSet'), 'Not Specified');
  });

  it('5. Formatter outputs correct Day durations in Vietnamese and English', () => {
    assert.equal(tVi('request.preferredTimeWithin1Day'), 'Trong vòng 1 ngày');
    assert.equal(tVi('request.preferredTimeWithinDay', { n: 3 }), 'Trong vòng 3 ngày');
    assert.equal(tVi('request.preferredTimeWithinDay', { n: 7 }), 'Trong vòng 7 ngày');

    assert.equal(tEn('request.preferredTimeWithin1Day'), 'Within 1 day');
    assert.equal(tEn('request.preferredTimeWithinDay', { n: 3 }), 'Within 3 days');
    assert.equal(tEn('request.preferredTimeWithinDay', { n: 7 }), 'Within 7 days');
  });

  it('6. Historical Hour requests maintain backward compatibility formatting', () => {
    assert.equal(tVi('request.preferredTimeWithin1Hour'), 'Trong vòng 1 giờ');
    assert.equal(tVi('request.preferredTimeWithinHour', { n: 4 }), 'Trong vòng 4 giờ');

    assert.equal(tEn('request.preferredTimeWithin1Hour'), 'Within 1 hour');
    assert.equal(tEn('request.preferredTimeWithinHour', { n: 4 }), 'Within 4 hours');
  });

  it('7. CreateRepairRequestPage renders exactly 2 pill buttons with CalendarOff and CalendarDays', () => {
    assert.ok(createPageContent.includes('CalendarOff'), 'Must import and use CalendarOff icon');
    assert.ok(createPageContent.includes('CalendarDays'), 'Must import and use CalendarDays icon');
    assert.ok(createPageContent.includes("t('request.preferredTimeNone')"), 'Must render Không yêu cầu button');
    assert.ok(createPageContent.includes("t('request.preferredTimeSet')"), 'Must render Chọn thời gian button');
  });

  it('8. CreateRepairRequestPage defaults to "Không yêu cầu" with navy active styling', () => {
    assert.ok(
      createPageContent.includes('const [hasPreferredTime, setHasPreferredTime] = useState(false)'),
      'Must default hasPreferredTime to false'
    );
    assert.ok(
      createPageContent.includes('border-navy-900 bg-navy-900 text-white shadow-xs'),
      'Active button must use navy-900 tokens'
    );
  });

  it('9. CreateRepairRequestPage removes "Trong vòng 1 giờ" and single hour options from creation form', () => {
    // Radio buttons with HOUR must not exist in CreateRepairRequestPage
    assert.ok(
      !createPageContent.includes('value="HOUR"'),
      'HOUR radio button must be completely removed from create page'
    );
    assert.ok(
      !createPageContent.includes("setPreferredTimeUnit('HOUR')"),
      'Must not allow switching to HOUR unit in create page'
    );
  });

  it('10. CreateRepairRequestPage renders single clean dropdown with 7 options only when active', () => {
    assert.ok(
      createPageContent.includes('hasPreferredTime && ('),
      'Dropdown must be conditionally rendered only when hasPreferredTime is true'
    );
    assert.ok(
      createPageContent.includes('PREFERRED_TIME_DAY_VALUES.map'),
      'Dropdown must map over PREFERRED_TIME_DAY_VALUES'
    );
    assert.ok(
      createPageContent.includes("formatPreferredRepairTime('DAY', days, t)"),
      'Dropdown options must format with formatPreferredRepairTime'
    );
  });

  it('11. CreateRepairRequestPage handles switching between No Preference and Set Preferred Time', () => {
    // Reset to false clears selection
    assert.ok(
      createPageContent.includes('setHasPreferredTime(false)'),
      'Clicking Không yêu cầu resets hasPreferredTime to false'
    );
    // Setting to true defaults to 1 day
    assert.ok(
      createPageContent.includes('setHasPreferredTime(true)'),
      'Clicking Chọn thời gian sets hasPreferredTime to true'
    );
    assert.ok(
      createPageContent.includes('setPreferredTimeValue(1)'),
      'Clicking Chọn thời gian defaults to 1 day'
    );
  });

  it('12. CreateRepairRequestPage does not require duration when No Preference is chosen', () => {
    assert.ok(
      createPageContent.includes('hasPreferredTime && !PREFERRED_TIME_DAY_VALUES.includes'),
      'Validation only triggers if hasPreferredTime is true'
    );
    assert.ok(
      createPageContent.includes("form.append('preferredTimeUnit', 'DAY')"),
      'Appends DAY unit only when hasPreferredTime is true'
    );
  });

  const baseValid = {
    contractorId: 'contractor_12345',
    category: 'Sửa điện nước',
    catalogServiceId: 'electric_repair_1',
    serviceName: 'Sửa đường ống',
    title: 'Sửa chữa điện nước',
    description: 'Đường ống nước bị rò rỉ tại khu vực nhà bếp',
    address: '123 Đường 30 Tháng 4, Cần Thơ',
    lat: 10.033,
    lng: 105.787,
    locationConfirmed: true,
  };

  it('13. Backend createRepairSchema accepts omitted or null preferred time', () => {
    const parsed = createRepairSchema.parse(baseValid);
    assert.equal(parsed.preferredTimeUnit, null);
    assert.equal(parsed.preferredTimeValue, null);
  });

  it('14. Backend createRepairSchema accepts valid DAY preferred time payloads (1, 2, 3, 5, 7, 14, 30)', () => {
    for (const days of [1, 2, 3, 5, 7, 14, 30]) {
      const parsed = createRepairSchema.parse({
        ...baseValid,
        preferredTimeUnit: 'DAY',
        preferredTimeValue: days,
      });
      assert.equal(parsed.preferredTimeUnit, 'DAY');
      assert.equal(parsed.preferredTimeValue, days);
    }
  });

  it('15. Backend createRepairSchema rejects invalid DAY preferred time values', () => {
    for (const invalidDays of [0, 4, 6, 8, 10, 45, -1]) {
      assert.throws(
        () => createRepairSchema.parse({
          ...baseValid,
          preferredTimeUnit: 'DAY',
          preferredTimeValue: invalidDays,
        }),
        /Preferred time value is not allowed for the selected unit/
      );
    }
  });

  it('16. Backend createRepairSchema maintains backward-compatible HOUR acceptance', () => {
    for (const hours of [1, 2, 3, 4, 6, 8, 12, 18, 23]) {
      const parsed = createRepairSchema.parse({
        ...baseValid,
        preferredTimeUnit: 'HOUR',
        preferredTimeValue: hours,
      });
      assert.equal(parsed.preferredTimeUnit, 'HOUR');
      assert.equal(parsed.preferredTimeValue, hours);
    }

    // Invalid hour
    assert.throws(
      () => createRepairSchema.parse({
        ...baseValid,
        preferredTimeUnit: 'HOUR',
        preferredTimeValue: 5,
      }),
      /Preferred time value is not allowed for the selected unit/
    );
  });

  it('17. Backend rejects mismatched unit and value (unit without value or value without unit)', () => {
    assert.throws(
      () => createRepairSchema.parse({ ...baseValid, preferredTimeUnit: 'DAY' }),
      /Preferred time unit and value must be provided together/
    );

    assert.throws(
      () => createRepairSchema.parse({ ...baseValid, preferredTimeValue: 3 }),
      /Preferred time unit and value must be provided together/
    );
  });

  it('18. BUG FIX 05 regression check: ServiceLoadState, skeleton, retry remain intact', () => {
    assert.ok(createPageContent.includes("type ServiceLoadState = 'loading' | 'success' | 'empty' | 'error'"));
    assert.ok(createPageContent.includes("serviceStatus === 'loading'"));
    assert.ok(createPageContent.includes("serviceStatus === 'empty'"));
    assert.ok(createPageContent.includes("serviceStatus === 'error'"));
    assert.ok(createPageContent.includes('RotateCcw'));
  });
});
