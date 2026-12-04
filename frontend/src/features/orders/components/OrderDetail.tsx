import type { ReactNode } from 'react';
import { MapPin, ShieldCheck, Store, User } from 'lucide-react';
import { vnd } from '@/lib/partner-api';
import { useI18n } from '@/locales';
import type { Quotation, RepairRequest } from '@/types/sprint4';
import { SiteLocationCard } from '@/features/map/components/SiteLocationCard';
import { placeFromRecord } from '@/features/map/lib/location';
import { ProgressGallery } from '@/features/progress/components/ProgressGallery';
import type { OrderDetail, ProgressUpdate } from '../types/order.types';
import { OrderStatusBadge } from './OrderStatusBadge';
import { OrderTimeline } from './OrderTimeline';

interface OrderDetailViewProps {
  order: OrderDetail;
  progress: ProgressUpdate[];
  request?: RepairRequest | null;
  quotation?: Quotation | null;
  actions?: ReactNode;
  materialRequirementSection?: ReactNode;
  /** Customer view uses customer status labels. */
  customerView?: boolean;
}

export function OrderDetailView({
  order,
  progress,
  request,
  quotation,
  actions,
  materialRequirementSection,
  customerView,
}: OrderDetailViewProps) {
  const { t } = useI18n();
  const party = customerView
    ? request?.contractor?.name || request?.customer?.name
    : request?.customer?.name || request?.contractor?.name;
  const place = request?.address || request?.store?.address || t('orders.siteFallback');
  const site = placeFromRecord(request);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {order.orderCode ? (
              <span className="font-mono text-xs font-semibold text-copper-600 bg-copper-50 border border-copper-200/60 px-2.5 py-1 rounded-md">
                {order.orderCode}
              </span>
            ) : null}
            <span className="text-xs text-slate-400">
              {new Date(order.createdAt || Date.now()).toLocaleDateString(undefined, {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              })}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-navy-800 sm:text-3xl">{order.title}</h1>
        </div>
        <div className="shrink-0">
          <OrderStatusBadge status={order.status} customerView={customerView} />
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main Info Card */}
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-copper-600">
                {t('orders.detail.info')}
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-emerald-600 font-medium">
                <ShieldCheck className="h-3.5 w-3.5" />
                {t('orders.qualityGuarantee')}
              </span>
            </div>

            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50/80 p-3.5 border border-slate-100">
                <dt className="flex items-center gap-1.5 text-xs text-slate-500">
                  <User className="h-3.5 w-3.5 text-slate-400" />
                  {t('orders.detail.party')}
                </dt>
                <dd className="mt-1 font-semibold text-navy-800">{party || '—'}</dd>
              </div>

              <div className="rounded-xl bg-slate-50/80 p-3.5 border border-slate-100">
                <dt className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Store className="h-3.5 w-3.5 text-slate-400" />
                  {t('orders.detail.store')}
                </dt>
                <dd className="mt-1 font-semibold text-navy-800">{request?.store?.name || '—'}</dd>
              </div>

              <div className="sm:col-span-2 rounded-xl bg-slate-50/80 p-3.5 border border-slate-100">
                <dt className="flex items-center gap-1.5 text-xs text-slate-500">
                  <MapPin className="h-3.5 w-3.5 text-copper-500" />
                  {t('orders.detail.location')}
                </dt>
                <dd className="mt-1 text-sm font-medium text-navy-800">{place}</dd>
              </div>

              <div className="sm:col-span-2 rounded-xl border border-navy-800/10 bg-navy-800/5 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-navy-800/10 pb-3">
                  <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                    {t('orders.detail.amount')}
                  </dt>
                  <dd className="text-2xl font-bold text-navy-800">{vnd(order.amount ?? 0)}</dd>
                </div>

                {order.finance && typeof order.finance === 'object' ? (
                  <div className="mt-3 grid grid-cols-2 gap-3 pt-1 text-xs">
                    <div>
                      <span className="text-slate-500">{t('pay.depositLine')}:</span>
                      <p className="mt-0.5 text-sm font-semibold text-navy-800">
                        {vnd(Number((order.finance as { depositAmount?: number }).depositAmount || 0))}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">{t('pay.remainingLine')}:</span>
                      <p className="mt-0.5 text-sm font-semibold text-navy-800">
                        {vnd(Number((order.finance as { remainingAmount?: number }).remainingAmount || 0))}
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            </dl>

            {order.description ? (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('orders.requestNotes')}</h4>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 bg-slate-50/60 p-3.5 rounded-xl border border-slate-100">
                  {order.description}
                </p>
              </div>
            ) : null}

            {site ? (
              <div className="mt-5">
                <SiteLocationCard title={t('orders.detail.siteTitle')} place={site} />
              </div>
            ) : null}
          </div>

          {quotation ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
              <span className="text-xs font-bold uppercase tracking-wider text-copper-600">
                {t('orders.detail.quote')}
              </span>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <span className="text-xs text-slate-500">{t('quote.materials')}</span>
                  <p className="mt-1 text-sm font-semibold text-navy-800">{vnd(quotation.materialCost)}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <span className="text-xs text-slate-500">{t('quote.labor')}</span>
                  <p className="mt-1 text-sm font-semibold text-navy-800">{vnd(quotation.laborCost)}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <span className="text-xs text-slate-500">{t('quote.transport')}</span>
                  <p className="mt-1 text-sm font-semibold text-navy-800">{vnd(quotation.transportCost)}</p>
                </div>
              </div>
            </div>
          ) : null}

          {materialRequirementSection}

          {/* Progress Updates */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
            <span className="mb-4 block text-xs font-bold uppercase tracking-wider text-copper-600">
              {t('orders.progress.title')}
            </span>
            <ProgressGallery items={progress} />
          </div>
        </div>

        {/* Sidebar: Timeline & Actions */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
            <span className="mb-4 block text-xs font-bold uppercase tracking-wider text-copper-600">
              {t('orders.detail.timeline')}
            </span>
            <OrderTimeline status={order.status} />
          </div>

          {actions}
        </div>
      </div>
    </div>
  );
}
