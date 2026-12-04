import { formatMrlSpec, formatQtyWithUnit, mrlIndex, type MrlLineView } from '@/lib/mrl-display';
import { useI18n } from '@/locales';

export function MaterialItemLines({
  items,
  numbered = true,
  compact = false,
}: {
  items: MrlLineView[];
  numbered?: boolean;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const rows = items || [];
  if (!rows.length) {
    return <p className="text-sm text-ink-400">{t('mrl.emptyItems')}</p>;
  }
  return (
    <ol className={compact ? 'space-y-2' : 'divide-y divide-navy-800/8'}>
      {rows.map((row, index) => {
        const spec = formatMrlSpec(row.specification);
        const notes = String(row.notes || '').trim();
        return (
          <li key={row.id || `${row.name}-${index}`} className={compact ? '' : 'py-3 first:pt-0 last:pb-0'}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-navy-800 text-sm">
                  {numbered ? <span className="mr-1.5 font-medium text-ink-400">{mrlIndex(index)}.</span> : null}
                  {row.name}
                </p>
                <p className="mt-0.5 text-xs text-ink-500">
                  <span className="font-medium text-ink-700">{t('mrl.spec')}:</span>{' '}
                  <span className="text-ink-600">{spec || t('mrl.specMissing')}</span>
                  <span className="mx-1.5 text-ink-300">·</span>
                  <span className="font-medium text-ink-700">{t('mrl.requestedQuantityShort')}:</span>{' '}
                  <span className="font-bold text-navy-800">{formatQtyWithUnit(row.quantity, row.unit)}</span>
                </p>
                {notes ? <p className="mt-0.5 text-xs text-ink-400 italic">{notes}</p> : null}
              </div>
              {row.amountLabel ? (
                <p className="shrink-0 text-xs font-bold text-copper-600">{row.amountLabel}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
