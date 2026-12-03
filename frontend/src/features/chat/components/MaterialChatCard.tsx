import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Bookmark, CheckCircle2, Package, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConfirmAcceptMaterialQuoteModal } from '@/components/mrl/ConfirmAcceptMaterialQuoteModal';
import { vnd } from '@/lib/partner-api';
import type { MrlChatPayload } from '@/lib/mrl-chat';
import { materialRequirementApi, type MaterialRequirementList } from '@/lib/material-requirement-api';
import { getApiErrorMessage } from '@/lib/api';
import { queryCache } from '@/lib/cache';
import {
  formatMrlQuantity,
  formatMrlSpec,
  formatQtyWithUnit,
  formatUnitPriceWithUnit,
  mrlIndex,
} from '@/lib/mrl-display';
import { useToastStore } from '@/store/toast.store';
import { useI18n } from '@/locales';

export function MaterialChatCard({
  payload,
  role,
  listStatus,
  liveList,
  savedList,
  busy,
  onSendRequest,
  onSaved,
}: {
  payload: MrlChatPayload;
  role?: string;
  listStatus?: string;
  liveList?: MaterialRequirementList | null;
  savedList?: MaterialRequirementList | null;
  busy?: boolean;
  onSendRequest?: () => void;
  onSaved?: (saved: MaterialRequirementList) => void;
}) {
  const { t, locale } = useI18n();
  const isEnglish = locale === 'en';
  const toast = useToastStore((s) => s.push);
  const [actionBusy, setActionBusy] = useState(false);
  const [localStatus, setLocalStatus] = useState<string | null>(null);
  const [localSaved, setLocalSaved] = useState<MaterialRequirementList | null>(null);
  const [savingList, setSavingList] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [fetchedDetail, setFetchedDetail] = useState<MaterialRequirementList | null>(null);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const confirmingRef = useRef(false);

  useEffect(() => {
    if (!detailOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    if (payload.kind !== 'MRL_SHARED' || !payload.listId) {
      return () => window.removeEventListener('keydown', onKeyDown);
    }
    let ignore = false;
    materialRequirementApi
      .get(payload.listId)
      .then((res) => {
        if (!ignore && res.data?.data) setFetchedDetail(res.data.data);
      })
      .catch(() => null);
    return () => {
      ignore = true;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [detailOpen, payload.kind, payload.listId]);

  const customer = role === 'CUSTOMER';
  const store = role === 'MATERIAL_STORE_OWNER';
  const effectiveSaved = savedList || localSaved;

  if (payload.kind === 'MRL_SHARED') {
    const sourceDetail = fetchedDetail || liveList;
    const fullItems = sourceDetail?.items?.length ? sourceDetail.items : (payload.items || []);
    const previewItems = fullItems.slice(0, 3);
    const totalCount = Math.max(Number(payload.itemCount || 0), fullItems.length);
    const remainingCount = Math.max(0, totalCount - previewItems.length);
    const effectiveOrderId = sourceDetail?.orderId || payload.orderId || '';
    const effectiveOrderCode = sourceDetail?.orderCode || payload.orderCode || '';
    const orderHref = effectiveOrderId
      ? (customer ? `/customer/orders/${effectiveOrderId}` : `/contractor/orders/${effectiveOrderId}`)
      : (customer ? '/customer/orders' : '/contractor/orders');

    const handleSaveShared = async () => {
      if (savingList || effectiveSaved || !payload.listId) return;
      setSavingList(true);
      try {
        const res = await materialRequirementApi.save(payload.listId);
        const saved = res.data.data;
        setLocalSaved(saved);
        onSaved?.(saved);
        queryCache.invalidate('material-lists:customer*');
        toast({ kind: 'success', title: t('mrl.savedToast') });
      } catch (err) {
        toast({ kind: 'error', title: getApiErrorMessage(err) });
      } finally {
        setSavingList(false);
      }
    };

    return (
      <>
        <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-navy-800/12 bg-white shadow-lift">
          <div className="flex items-center gap-2.5 bg-navy-800 px-4 py-3 text-white">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10">
              <Package className="h-4 w-4 text-white" />
            </span>
            <p className="font-display text-base leading-snug">{t('mrl.chatSharedTitle')}</p>
          </div>

          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2 border-b border-navy-800/8 pb-2.5">
              <div className="min-w-0">
                <p className="text-xs text-ink-500">{t('mrl.relatedConstructionOrder')}</p>
                {effectiveOrderCode ? (
                  <p className="font-mono text-xs font-semibold text-navy-800 truncate">{effectiveOrderCode}</p>
                ) : null}
              </div>
              <span className="inline-flex shrink-0 items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                {t('mrl.sharedStatusSent')}
              </span>
            </div>

            {previewItems.length > 0 ? (
              <ul className="divide-y divide-navy-800/8 text-sm">
                {previewItems.map((item, idx) => {
                  const spec = formatMrlSpec(item.specification);
                  return (
                    <li key={`${item.name}-${idx}`} className="py-2 first:pt-0 last:pb-0">
                      <p className="font-medium text-navy-800 leading-snug">{item.name}</p>
                      <p className="mt-0.5 text-xs text-ink-500">
                        {spec ? <span>{spec} <span className="text-ink-300">·</span> </span> : null}
                        <span className="font-semibold text-navy-800">{formatQtyWithUnit(item.quantity, item.unit)}</span>
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {remainingCount > 0 ? (
              <p className="text-xs font-medium text-copper-600">
                {t('mrl.previewMoreItems', { n: remainingCount })}
              </p>
            ) : null}

            <p className="border-t border-navy-800/8 pt-2.5 text-xs text-ink-500">
              {t('mrl.totalKindsCount', { n: totalCount })}
            </p>

            <div className="space-y-2 pt-0.5">
              <Button
                type="button"
                className="w-full"
                onClick={() => setDetailOpen(true)}
              >
                {t('mrl.viewMaterialList')}
              </Button>

              {customer ? (
                effectiveSaved ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled
                    className="w-full border-emerald-200 bg-emerald-50 text-emerald-700 opacity-100"
                  >
                    <CheckCircle2 className="mr-1.5 h-4 w-4" />
                    <span>{t('mrl.savedBadge')}</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    loading={savingList}
                    disabled={busy || savingList}
                    className="w-full border-copper-400 text-copper-700 hover:bg-copper-50/70"
                    onClick={() => void handleSaveShared()}
                  >
                    <Bookmark className="mr-1.5 h-4 w-4" />
                    <span>{t('mrl.saveMaterialListShort')}</span>
                  </Button>
                )
              ) : null}

              <div className="pt-0.5 text-center">
                <Link
                  to={orderHref}
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-500 hover:text-navy-800 hover:underline"
                >
                  <span>{t('mrl.viewOrderDetailsLink')}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>

        {detailOpen ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('mrl.chatSharedTitle')}
            className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[2px]"
            onClick={() => setDetailOpen(false)}
          >
            <div
              className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-navy-800 px-5 py-4 text-white">
                <div className="flex items-center gap-2.5">
                  <Package className="h-5 w-5" />
                  <div>
                    <h3 className="font-display text-lg leading-tight">{t('mrl.chatSharedTitle')}</h3>
                    {effectiveOrderCode ? (
                      <p className="font-mono text-xs text-white/80">{effectiveOrderCode}</p>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailOpen(false)}
                  className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
                  aria-label={t('mrl.closeModal')}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-500">
                  <span>{t('mrl.totalKindsCount', { n: fullItems.length })}</span>
                  <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                    {t('mrl.sharedStatusSent')}
                  </span>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5 text-center w-12">{t('mrl.stt')}</th>
                        <th className="px-3.5 py-2.5">{t('mrl.name')}</th>
                        <th className="px-3.5 py-2.5">{t('mrl.spec')}</th>
                        <th className="px-3.5 py-2.5 text-center">{t('mrl.qtyShort')}</th>
                        <th className="px-3.5 py-2.5">{t('mrl.unit')}</th>
                        <th className="px-3.5 py-2.5">{t('mrl.notes')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {fullItems.map((item, idx) => (
                        <tr key={`${item.name}-${idx}`}>
                          <td className="px-3 py-2.5 text-center text-xs text-slate-400">{mrlIndex(idx)}</td>
                          <td className="px-3.5 py-2.5 font-semibold text-navy-800">{item.name}</td>
                          <td className="px-3.5 py-2.5 text-slate-600">{formatMrlSpec(item.specification) || '—'}</td>
                          <td className="px-3.5 py-2.5 text-center font-bold text-copper-600">
                            {formatMrlQuantity(item.quantity)}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-600">{item.unit || '—'}</td>
                          <td className="px-3.5 py-2.5 text-xs text-slate-500">{item.notes || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  {customer ? (
                    effectiveSaved ? (
                      <Button asChild size="sm" variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
                        <Link to={`/customer/material-lists/${effectiveSaved.id}`}>{t('mrl.openSaved')}</Link>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="copper"
                        loading={savingList}
                        disabled={savingList}
                        onClick={() => void handleSaveShared()}
                      >
                        <Bookmark className="mr-1.5 h-3.5 w-3.5" />
                        <span>{t('mrl.saveMaterialListShort')}</span>
                      </Button>
                    )
                  ) : null}
                  <Button asChild size="sm" variant="outline">
                    <Link to={orderHref}>{t('mrl.viewOrderDetailsLink')}</Link>
                  </Button>
                </div>
                <Button type="button" size="sm" variant="ghost" onClick={() => setDetailOpen(false)}>
                  {t('mrl.closeModal')}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </>
    );
  }
  const status =
    localStatus ||
    (payload.kind === 'MRL_REJECTED'
      ? 'REJECTED'
      : payload.kind === 'MRL_CONFIRMED'
        ? 'CONFIRMED'
        : payload.kind === 'MRL_STORE_COMPLETED'
          ? 'DELIVERED'
          : payload.kind === 'MRL_COMPLETED'
            ? 'COMPLETED'
            : payload.status || listStatus || '');
  const detailHref = customer
    ? `/customer/material-lists/${payload.listId}`
    : `/store/material-requests/${payload.listId}`;

  const title =
    payload.kind === 'MRL_QUOTE'
      ? t('mrl.quoteTitle')
      : payload.kind === 'MRL_CONFIRMED'
        ? t('mrl.confirm')
        : payload.kind === 'MRL_STORE_COMPLETED'
          ? t('mrl.awaitingCustomerConfirmationTitle')
          : payload.kind === 'MRL_COMPLETED'
            ? t('mrl.completedNoticeTitle')
            : payload.kind === 'MRL_REJECTED'
              ? t('mrl.rejectedTitle')
              : payload.kind === 'MRL_PROGRESS'
                ? t('mrl.orderTitle')
                : t('mrl.chatRequestTitle');

  const calcMaterialTotal = (payload.items || []).reduce(
    (sum, item) => sum + (item.quantity || 0) * (item.unitPrice || 0),
    0
  );
  const materialTotal = payload.materialTotal != null ? payload.materialTotal : calcMaterialTotal;
  const deliveryFee = Number(payload.deliveryFee || 0);
  const grandTotal = payload.total != null ? payload.total : materialTotal + deliveryFee;

  const handleConfirm = async () => {
    if (confirmingRef.current || actionBusy || !payload.listId) return;
    confirmingRef.current = true;
    setActionBusy(true);
    try {
      await materialRequirementApi.confirm(payload.listId);
      setLocalStatus('CONFIRMED');
      setConfirmModalOpen(false);
      queryCache.invalidate('material-lists:customer*');
      toast({ kind: 'success', title: t('mrl.acceptedBadge') });
    } catch (err) {
      toast({ kind: 'error', title: getApiErrorMessage(err) });
    } finally {
      confirmingRef.current = false;
      setActionBusy(false);
    }
  };

  const handleReject = async () => {
    if (actionBusy || !payload.listId) return;
    setActionBusy(true);
    try {
      await materialRequirementApi.reject(payload.listId);
      setLocalStatus('REJECTED');
      toast({ kind: 'success', title: t('mrl.rejectedTitle') });
    } catch (err) {
      toast({ kind: 'error', title: getApiErrorMessage(err) });
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="w-full max-w-sm rounded-[22px] border border-copper-300/70 bg-white p-4 shadow-lift">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper-600">{title}</p>
      <p className="mt-1 text-xs text-ink-400">{payload.requestCode || `${t('mrl.listLabel')} ${payload.listId.slice(-6)}`}</p>
      {payload.title ? <p className="mt-1 font-display text-lg text-navy-800">{payload.title}</p> : null}
      {payload.customerName ? <p className="text-sm text-ink-500">{payload.customerName}</p> : null}
      {payload.address ? <p className="mt-1 text-sm text-ink-500">{payload.address}</p> : null}
      {payload.storeName ? <p className="text-sm text-ink-500">{payload.storeName}</p> : null}

      {(payload.items || []).length ? (
        <div className="mt-3 rounded-xl border border-navy-800/10 px-3 py-2 divide-y divide-navy-800/8 text-sm">
          {(payload.items || []).map((item, idx) => {
            const lineTotal = (item.quantity || 0) * (item.unitPrice || 0);
            return (
              <div key={`${item.name}-${idx}`} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                <div>
                  <p className="font-semibold text-navy-800 leading-snug">{item.name}</p>
                  <p className="mt-0.5 text-xs text-ink-500">
                    <span className="font-medium text-ink-700">{t('mrl.spec')}:</span>{' '}
                    <span className="text-ink-600">{formatMrlSpec(item.specification) || t('mrl.specMissing')}</span>
                    <span className="mx-1.5 text-ink-300">·</span>
                    <span className="font-medium text-ink-700">{t('mrl.requestedQuantityShort')}:</span>{' '}
                    <span className="font-bold text-navy-800">{formatQtyWithUnit(item.quantity, item.unit)}</span>
                  </p>
                </div>
                {payload.kind === 'MRL_QUOTE' && item.unitPrice != null ? (
                  <div className="flex items-baseline justify-between text-xs pt-1 border-t border-navy-800/6">
                    <span className="text-ink-500">
                      <span className="font-medium text-ink-700">{t('mrl.unitPrice')}:</span>{' '}
                      <span>{formatUnitPriceWithUnit(item.unitPrice, item.unit, isEnglish)}</span>
                    </span>
                    <span className="font-bold text-copper-600">{vnd(lineTotal)}</span>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {payload.kind === 'MRL_QUOTE' ? (
        <div className="mt-3 rounded-xl bg-mist-50/70 p-3 space-y-1.5 text-xs text-ink-600 border border-mist-200">
          <p className="flex justify-between">
            <span>{t('mrl.materialsTotal')}</span>
            <span className="font-semibold text-navy-800">{vnd(materialTotal)}</span>
          </p>
          {payload.distanceKm != null ? (
            <p className="flex justify-between">
              <span>{t('mrl.deliveryDistanceEstimated')}</span>
              <span className="font-medium text-navy-800">{payload.distanceKm} km</span>
            </p>
          ) : null}
          <p className="flex justify-between">
            <span>{t('mrl.deliveryFeeLead')}</span>
            <span className="font-semibold text-navy-800">{vnd(deliveryFee)}</span>
          </p>
          {payload.note ? (
            <p className="text-ink-500 italic pt-1 border-t border-mist-200">{t('mrl.notes')}: {payload.note}</p>
          ) : null}
          <div className="pt-2 border-t border-mist-200 flex justify-between text-sm font-semibold text-navy-800">
            <span>{t('mrl.grandTotal')}</span>
            <span className="text-copper-700">{vnd(grandTotal)}</span>
          </div>
        </div>
      ) : null}

      {status ? (
        <p
          className={`mt-3 text-xs font-semibold uppercase tracking-wide ${
            status === 'COMPLETED' || status === 'CONFIRMED'
              ? 'text-emerald-600'
              : status === 'DELIVERED'
                ? 'text-amber-600'
                : status === 'REJECTED'
                  ? 'text-red-600'
                  : 'text-copper-600'
          }`}
        >
          {store
            ? status === 'QUOTED'
              ? t('mrl.waitingCustomerConfirm')
              : status === 'CONFIRMED'
                ? t('mrl.acceptedBadge')
                : status === 'DELIVERED'
                  ? t('mrl.status.DELIVERED')
                  : status === 'COMPLETED'
                    ? t('mrl.status.COMPLETED')
                    : status === 'REJECTED'
                      ? payload.rejectedBy === 'STORE'
                        ? t('mrl.storeRejectedBadge')
                        : t('mrl.customerRejectedBadge')
                      : t(`mrl.status.${status}`)
            : customer
              ? status === 'CONFIRMED'
                ? t('mrl.acceptedBadge')
                : status === 'DELIVERED'
                  ? t('mrl.awaitingCustomerConfirmBadge')
                  : status === 'COMPLETED'
                    ? t('mrl.status.COMPLETED')
                    : status === 'REJECTED'
                      ? payload.rejectedBy === 'STORE'
                        ? t('mrl.storeRejectedBadge')
                        : t('mrl.customerRejectedBadge')
                      : t(`mrl.status.${status}`)
              : t(`mrl.status.${status}`)}
        </p>
      ) : null}

      {status === 'REJECTED' && (payload.rejectReason || (payload as any).reason) ? (
        <div className="mt-2 rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
          <span className="font-semibold">{t('mrl.rejectReasonLead')} </span>
          {payload.rejectReason || (payload as any).reason}
        </div>
      ) : null}

      {payload.kind === 'MRL_QUOTE' ? (
        <p className="mt-2 text-xs text-ink-500">{t('mrl.advisoryQuoteHint')}</p>
      ) : null}

      {/* Customer action buttons in chat */}
      {payload.kind === 'MRL_QUOTE' && customer && status === 'QUOTED' ? (
        <div className="mt-3 flex gap-2">
          <Button
            className="flex-1"
            variant="copper"
            disabled={busy || actionBusy}
            onClick={() => setConfirmModalOpen(true)}
          >
            {actionBusy ? t('common.loading') : t('mrl.acceptQuoteCta')}
          </Button>
          <Button
            className="flex-1"
            variant="outline"
            disabled={busy || actionBusy}
            onClick={handleReject}
          >
            {actionBusy ? t('common.loading') : t('mrl.rejectQuoteCta')}
          </Button>
        </div>
      ) : null}

      {payload.kind === 'MRL_REQUEST' && onSendRequest ? (
        <Button className="mt-4 w-full" disabled={busy} onClick={onSendRequest}>
          {t('mrl.send')}
        </Button>
      ) : null}

      {payload.kind === 'MRL_REQUEST' && store && status === 'SENT' ? (
        <Button asChild className="mt-4 w-full" variant="copper">
          <Link to={`/store/material-requests/${payload.listId}`}>{t('mrl.createQuote')}</Link>
        </Button>
      ) : null}

      <Button asChild className="mt-3 w-full" variant="outline">
        <Link to={detailHref}>{t('mrl.viewRequest')}</Link>
      </Button>

      {/* Confirmation Modal for Material Quote Acceptance */}
      <ConfirmAcceptMaterialQuoteModal
        open={confirmModalOpen}
        storeName={payload.storeName}
        materialsTotal={materialTotal}
        deliveryFee={deliveryFee}
        grandTotal={grandTotal}
        busy={actionBusy}
        onClose={() => setConfirmModalOpen(false)}
        onConfirm={() => void handleConfirm()}
      />
    </div>
  );
}
