const PREFERRED_TIME_UNITS = Object.freeze(['HOUR', 'DAY']);
const PREFERRED_TIME_HOUR_VALUES = Object.freeze([1, 2, 3, 4, 6, 8, 12, 18, 23]);
const PREFERRED_TIME_DAY_VALUES = Object.freeze([1, 2, 3, 5, 7, 14, 30]);

function preferredTimeValuesFor(unit) {
  if (unit === 'HOUR') return PREFERRED_TIME_HOUR_VALUES;
  if (unit === 'DAY') return PREFERRED_TIME_DAY_VALUES;
  return [];
}

function isAllowedPreferredTime(unit, value) {
  return preferredTimeValuesFor(unit).includes(value);
}

module.exports = {
  PREFERRED_TIME_UNITS,
  PREFERRED_TIME_HOUR_VALUES,
  PREFERRED_TIME_DAY_VALUES,
  preferredTimeValuesFor,
  isAllowedPreferredTime,
};
