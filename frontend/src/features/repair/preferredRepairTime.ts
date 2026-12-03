export const PREFERRED_TIME_HOUR_VALUES = [1, 2, 3, 4, 6, 8, 12, 18, 23] as const;
export const PREFERRED_TIME_DAY_VALUES = [1, 2, 3, 5, 7, 14, 30] as const;

export type PreferredTimeUnit = 'HOUR' | 'DAY';
export type PreferredTimeValue =
  | (typeof PREFERRED_TIME_HOUR_VALUES)[number]
  | (typeof PREFERRED_TIME_DAY_VALUES)[number];

export function preferredTimeValuesFor(unit: PreferredTimeUnit | '' | null | undefined) {
  if (unit === 'HOUR') return PREFERRED_TIME_HOUR_VALUES;
  if (unit === 'DAY') return PREFERRED_TIME_DAY_VALUES;
  return [] as readonly number[];
}

export function formatPreferredRepairTime(
  unit: PreferredTimeUnit | null | undefined,
  value: number | null | undefined,
  t: (path: string, vars?: Record<string, string | number>) => string
) {
  if (unit !== 'HOUR' && unit !== 'DAY') return t('request.preferredTimeUnset');
  if (!Number.isInteger(value) || value == null) return t('request.preferredTimeUnset');
  if (unit === 'HOUR') {
    return value === 1
      ? (t('request.preferredTimeWithin1Hour') || t('request.preferredTimeWithinHour', { n: 1 }))
      : t('request.preferredTimeWithinHour', { n: value });
  }
  return value === 1
    ? (t('request.preferredTimeWithin1Day') || t('request.preferredTimeWithinDay', { n: 1 }))
    : t('request.preferredTimeWithinDay', { n: value });
}

export function formatPreferredRepairTimePreview(
  unit: PreferredTimeUnit | '',
  value: number | '',
  t: (path: string, vars?: Record<string, string | number>) => string
) {
  if (unit !== 'HOUR' && unit !== 'DAY') return '';
  if (value === '' || !Number.isInteger(value)) return '';
  if (unit === 'HOUR') return t('request.preferredTimePreviewHour', { n: value });
  return t('request.preferredTimePreviewDay', { n: value });
}
