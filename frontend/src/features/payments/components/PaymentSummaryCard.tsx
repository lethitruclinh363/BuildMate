import { Card } from '@/components/ui/Card';
import { vnd } from '@/lib/partner-api';
import { labeled, useI18n } from '@/locales';
import { PaymentStatusBadge } from './PaymentStatusBadge';
import type { OrderPaymentsPayload } from '../types/payment.types';

export function PaymentSummaryCard({
  summary,
  orderCode,
  title,
  contractor,
}: {
  summary: OrderPaymentsPayload['summary'];
  orderCode: string;
  title: string;
  contractor?: string;
}) {
  const { t } = useI18n();
  const escrowCode = summary.escrowStatus || 'NOT_FUNDED';
  return (
    <Card hover={false}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-ink-400">{t('pay.order')}</p>
          <p className="font-mono text-xs text-copper-600">{orderCode}</p>
          <p className="mt-3 text-xs text-ink-400">{t('pay.job')}</p>
          <h2 className="mt-1 font-display text-2xl text-navy-800">{title}</h2>
          {contractor ? <p className="mt-1 text-sm text-ink-500">{t('pay.contractor')}: {contractor}</p> : null}
        </div>
        <PaymentStatusBadge status={summary.status} />
      </div>
      <dl className="mt-6 grid gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-xs text-ink-400">{t('pay.total')}</dt>
          <dd className="font-display text-2xl text-navy-800">{vnd(summary.amount)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-400">{t('pay.depositLine')}</dt>
          <dd className="font-display text-2xl text-navy-800">{vnd(summary.depositAmount ?? summary.paidAmount)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-400">{t('pay.remainingLine')}</dt>
          <dd className="font-display text-2xl text-copper-600">{vnd(summary.remainingAmount)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-400">{t('pay.feeLine')}</dt>
          <dd className="font-semibold text-navy-800">{vnd(summary.platformFee || 0)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-400">{t('pay.holdLine')}</dt>
          <dd className="font-semibold text-navy-800">{vnd(summary.contractorHold || 0)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-400">{t('pay.escrowStatusLabel')}</dt>
          <dd className="font-semibold text-navy-800">{labeled(t, 'escrowStatus', escrowCode)}</dd>
        </div>
        <div className="rounded-2xl bg-copper-50 px-4 py-3 sm:col-span-3">
          <dt className="text-xs text-ink-500">{t('pay.dueNow')}</dt>
          <dd className="font-display text-2xl text-navy-800">
            {vnd(summary.status === 'PAID' || summary.status === 'REFUNDED' ? 0 : Number(summary.depositAmount ?? summary.due ?? 0))}
          </dd>
        </div>
      </dl>
      <p className="mt-4 text-xs text-ink-400">{t('pay.escrowNote')}</p>
    </Card>
  );
}
