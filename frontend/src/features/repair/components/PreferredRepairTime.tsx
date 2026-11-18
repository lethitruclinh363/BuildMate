import { Calendar, Clock } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useI18n } from '@/locales';
import type { RepairRequest } from '@/types/sprint4';
import { formatPreferredRepairTime } from '@/features/repair/preferredRepairTime';

type PreferredTimeSource = Pick<RepairRequest, 'preferredTimeUnit' | 'preferredTimeValue'>;

export function PreferredRepairTimeBadge({
  item,
  className,
}: {
  item: PreferredTimeSource;
  className?: string;
}) {
  const { t } = useI18n();
  const set = item.preferredTimeUnit === 'HOUR' || item.preferredTimeUnit === 'DAY';
  const Icon = item.preferredTimeUnit === 'DAY' ? Calendar : Clock;
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
        set ? 'bg-copper-50 text-copper-700' : 'bg-navy-800/5 text-ink-500',
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="truncate">{formatPreferredRepairTime(item.preferredTimeUnit, item.preferredTimeValue, t)}</span>
    </span>
  );
}

export function PreferredRepairTimeSection({ item }: { item: PreferredTimeSource }) {
  const { t } = useI18n();
  const set = item.preferredTimeUnit === 'HOUR' || item.preferredTimeUnit === 'DAY';
  const Icon = item.preferredTimeUnit === 'DAY' ? Calendar : Clock;
  return (
    <div className="rounded-2xl border border-navy-800/8 bg-navy-800/[0.03] p-3">
      <p className="text-xs uppercase tracking-[0.14em] text-ink-400">{t('request.preferredTimeTitle')}</p>
      <p className="mt-1.5 flex items-start gap-2 text-sm font-medium text-navy-800">
        <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', set ? 'text-copper-600' : 'text-ink-400')} aria-hidden />
        <span>{formatPreferredRepairTime(item.preferredTimeUnit, item.preferredTimeValue, t)}</span>
      </p>
    </div>
  );
}
