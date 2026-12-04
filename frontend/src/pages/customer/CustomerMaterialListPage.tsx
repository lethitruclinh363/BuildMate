import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Clock, Eye, MapPin, Package, Star, Store, XCircle } from 'lucide-react';
import { BackButton } from '@/components/navigation/BackButton';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageTransition } from '@/components/motion/PageTransition';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { getApiErrorMessage } from '@/lib/api';
import { queryCache } from '@/lib/cache';
import { vnd } from '@/lib/partner-api';
import {
  materialRequirementApi,
  quoteLineAmount,
  quoteTotalOf,
  type MaterialRequirementList,
} from '@/lib/material-requirement-api';
import {
  formatMrlSpec,
  formatQtyWithUnit,
  formatUnitPriceWithUnit,
  formatUnitSuffix,
} from '@/lib/mrl-display';
import { ConfirmAcceptMaterialQuoteModal } from '@/components/mrl/ConfirmAcceptMaterialQuoteModal';
import { ConfirmMaterialCompletionModal } from '@/components/mrl/ConfirmMaterialCompletionModal';
import { reviewApi } from '@/features/reviews/services/review.api';
import { useI18n } from '@/locales';
import { useSocket } from '@/providers/SocketProvider';
import { useToastStore } from '@/store/toast.store';

export function CustomerMaterialListPage() {
  const { t, te, locale } = useI18n();
  const { listId } = useParams();
  const navigate = useNavigate();
  const toast = useToastStore((s) => s.push);
  const { socket } = useSocket();
  const [list, setList] = useState<MaterialRequirementList | null>(null);
  const [title, setTitle] = useState('');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const applyList = (next: MaterialRequirementList) => {
    setList(next);
    setTitle(next.title || next.requestTitle || '');
    const nextQty: Record<string, number> = {};
    const nextNotes: Record<string, string> = {};
    for (const item of next.items || []) {
      nextQty[item.id] = item.quantity;
      nextNotes[item.id] = item.notes || '';
    }
    setQty(nextQty);
    setNotes(nextNotes);
  };

  const load = async (id: string) => {
    const res = await materialRequirementApi.get(id);
    const data = res.data?.data;
    if (data) {
      applyList(data);
      if (data.status === 'COMPLETED' && data.hasReviewed === undefined) {
        reviewApi
          .mine({ status: 'reviewed' })
          .then((rRes) => {
            const allMine = (rRes?.data?.data as any[]) || [];
            const matched = allMine.some(
              (r) =>
                r.targetType === 'MATERIAL_STORE' &&
                (String(r.materialRequirementId) === String(id) || String(r.orderId) === String(id))
            );
            if (matched) {
              setList((prev) => (prev ? { ...prev, hasReviewed: true } : prev));
            }
          })
          .catch(() => {});
      }
    }
  };

  useEffect(() => {
    if (!listId) return;
    let ignore = false;
    setLoading(true);
    load(listId)
      .then(() => {
        if (!ignore) setError('');
      })
      .catch((err: unknown) => {
        if (!ignore) setError(te(getApiErrorMessage(err)));
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [listId, te]);

  useEffect(() => {
    if (!socket || !listId) return;
    const onUpdate = (next: MaterialRequirementList) => {
      if (String(next?.id) === String(listId)) applyList(next);
    };
    socket.on('mrl:update', onUpdate);
    return () => {
      socket.off('mrl:update', onUpdate);
    };
  }, [socket, listId]);

  const quote = list?.quotes?.[0] || null;
  const isQuoteAccepted = quote?.status === 'ACCEPTED' || list?.status === 'CONFIRMED';
  const isQuoteRejected = quote?.status === 'REJECTED';
  const isStoreRejected = list?.rejectedBy === 'STORE' || (list?.status === 'REJECTED' && Boolean(list?.rejectReason));
  const isCustomerRejected = isQuoteRejected || list?.rejectedBy === 'CUSTOMER' || (list?.status === 'REJECTED' && !isStoreRejected);
  const isQuoted = list?.status === 'QUOTED' && quote?.status === 'SENT';
  const total = useMemo(() => (quote ? quoteTotalOf(quote) : 0), [quote]);
  const materialsTotal = useMemo(
    () => (quote?.items || []).reduce((sum, line) => sum + quoteLineAmount(line), 0),
    [quote]
  );
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [customerCompleteModalOpen, setCustomerCompleteModalOpen] = useState(false);

  const run = async (
    work: () => Promise<void>,
    successTitle: string,
    dedupeKey?: string,
    successBody?: string
  ) => {
    setBusy(true);
    try {
      await work();
      queryCache.invalidate('material-lists:customer');
      toast({
        id: dedupeKey,
        dedupeKey,
        kind: 'success',
        semanticType: 'SUCCESS',
        title: successTitle,
        body: successBody,
      });
      setError('');
    } catch (err: unknown) {
      const message = te(getApiErrorMessage(err));
      setError(message);
      toast({ kind: 'error', semanticType: 'ERROR', title: message });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <DashboardSkeleton />;
  if (error && !list) return <ErrorState body={error} onRetry={() => { if (listId) void load(listId); }} />;
  if (!list) return null;

  const draft = list.kind === 'SAVED' && list.status === 'DRAFT';

  return (
    <PageTransition>
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <BackButton fallback="/customer/material-lists" />

        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              tone={
                list.status === 'COMPLETED'
                  ? 'success'
                  : list.status === 'DELIVERED'
                    ? 'copper'
                    : isQuoteAccepted
                      ? 'success'
                      : isStoreRejected || isCustomerRejected
                        ? 'danger'
                        : draft
                          ? 'warn'
                          : 'copper'
              }
            >
              {list.status === 'COMPLETED'
                ? t('mrl.status.COMPLETED')
                : list.status === 'DELIVERED'
                  ? t('mrl.awaitingCustomerConfirmBadge')
                  : isQuoteAccepted
                    ? t('mrl.acceptedBadge')
                    : isStoreRejected
                      ? t('mrl.storeRejectedBadge')
                      : isCustomerRejected
                        ? t('mrl.customerRejectedBadge')
                        : t(`mrl.status.${list.status}`)}
            </Badge>
            {list.requestCode ? (
              <span className="font-mono text-xs font-semibold text-copper-600 bg-copper-50 border border-copper-200/60 px-2 py-0.5 rounded-md">
                {list.requestCode}
              </span>
            ) : null}
            {list.storeName ? (
              <span className="inline-flex items-center gap-1 text-xs text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-md font-medium">
                <Store className="h-3 w-3 text-slate-400" />
                {list.storeName}
              </span>
            ) : null}
          </div>

          <h1 className="text-2xl font-bold text-navy-800 sm:text-3xl">
            {list.title || list.requestTitle || t('mrl.customerTitle')}
          </h1>
          <p className="text-xs text-slate-500">
            {t('mrl.customerBody')}
          </p>
        </div>

        {error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
            {error}
          </div>
        ) : null}

        {isStoreRejected ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-5 shadow-xs space-y-2">
            <div className="flex items-center gap-2 text-rose-900 font-bold text-sm">
              <AlertCircle className="h-4 w-4 text-rose-600" />
              <span>{t('mrl.rejectNoticeStore')}</span>
            </div>
            <p className="text-xs text-rose-800 leading-relaxed">
              <span className="font-semibold">{t('mrl.storeFallback')}:</span> {list.storeName || t('mrl.storeFallback')}
            </p>
            <p className="text-xs text-rose-800 leading-relaxed">
              <span className="font-semibold">{t('mrl.rejectReasonLead')}</span> {list.rejectReason || t('mrl.noRejectReason')}
            </p>
            {list.rejectedAt ? (
              <p className="text-[11px] text-rose-600 pt-1 border-t border-rose-200">
                {t('mrl.timeLead')} {new Date(list.rejectedAt).toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN')}
              </p>
            ) : null}
          </div>
        ) : null}

        {draft ? (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-copper-600">
              {t('mrl.renameSection')}
            </h3>
            <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
              <div className="flex-1">
                <Input id="mrl-title" label={t('mrl.rename')} value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <Button
                variant="outline"
                className="border-slate-200"
                disabled={busy || !title.trim()}
                onClick={() => void run(async () => {
                  const res = await materialRequirementApi.updateSaved(list.id, { title: title.trim() });
                  applyList(res.data.data);
                }, t('mrl.renamedToast'))}
              >
                {t('mrl.rename')}
              </Button>
            </div>
          </div>
        ) : null}

        {/* UNIFIED CONTAINER: ORDER INFO + ITEMS DETAILS + QUOTATION */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-6">
          {/* PHẦN 1: THÔNG TIN ĐƠN HÀNG LIÊN QUAN */}
          {(list.siteAddress || list.orderId || list.orderCode || list.contractorName || list.requestTitle) ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-copper-600">
                    {t('mrl.relatedOrder')}
                  </p>
                  {list.orderCode ? (
                    <p className="text-xs text-slate-600">
                      <span className="font-semibold text-navy-800">{t('orders.orderCodeLabel')}</span>{' '}
                      <span className="font-mono font-semibold text-copper-600">{list.orderCode}</span>
                    </p>
                  ) : null}
                  {list.requestTitle ? (
                    <p className="text-xs text-slate-600">
                      <span className="font-semibold text-navy-800">{t('mrl.repairRequestLabel')}:</span> {list.requestTitle}
                    </p>
                  ) : null}
                  {list.contractorName ? (
                    <p className="text-xs text-slate-600">
                      <span className="font-semibold text-navy-800">{t('mrl.contractorLabel')}:</span> {list.contractorName}
                    </p>
                  ) : null}
                </div>
                {list.orderId ? (
                  <Link
                    to={`/customer/orders/${list.orderId}`}
                    className="text-xs font-semibold text-copper-600 hover:text-copper-700 hover:underline shrink-0"
                  >
                    {t('mrl.viewOrder')} →
                  </Link>
                ) : null}
              </div>

              {list.siteAddress ? (
                <div className="flex items-start gap-2.5 pt-3 border-t border-slate-100">
                  <MapPin className="h-4 w-4 text-copper-600 mt-0.5 shrink-0" />
                  <div className="text-xs">
                    <p className="font-semibold text-navy-800">{t('mrl.siteAddress')}</p>
                    <p className="mt-0.5 text-slate-600">{list.siteAddress}</p>
                    {list.storeName ? (
                      <p className="mt-1 text-slate-600">
                        {t('mrl.sentStore')}: <span className="font-semibold text-navy-800">{list.storeName}</span>
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {(list.siteAddress || list.orderId || list.orderCode || list.contractorName || list.requestTitle) ? (
            <div className="border-t border-slate-100" />
          ) : null}

          {/* PHẦN 2: CHI TIẾT VẬT TƯ YÊU CẦU */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-copper-600" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-navy-800">
                  {t('mrl.itemDetails')}
                </h3>
              </div>
              <span className="text-xs text-slate-500 font-medium">
                {t('mrl.itemsCount', { n: (list.items || []).length })}
              </span>
            </div>

            <div className="space-y-3">
              {(list.items || []).length === 0 ? (
                <p className="py-4 text-sm text-slate-400 text-center">{t('mrl.emptyItems')}</p>
              ) : (
                (list.items || []).map((row) => {
                  const spec = formatMrlSpec(row.specification);
                  const qtyUnit = formatQtyWithUnit(row.quantity, row.unit);
                  const qtySuffix = formatUnitSuffix(row.unit, 'qty', locale === 'en');
                  return (
                    <div key={row.id} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-3">
                      {/* Unified Cluster: Icon + Name + Spec + Requested Qty */}
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-200/70 bg-amber-50 text-amber-700">
                          <Package className="h-5 w-5 text-amber-600" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <h4 className="font-bold text-navy-800 text-sm sm:text-base leading-snug">{row.name}</h4>
                          <p className="text-xs text-slate-500">
                            <span className="font-medium text-slate-700">{t('mrl.spec')}:</span>{' '}
                            <span className="text-slate-600">{spec || t('mrl.specMissing')}</span>
                          </p>
                          <p className="text-xs text-slate-500">
                            <span className="font-medium text-slate-700">{t('mrl.requestedQuantity')}:</span>{' '}
                            <span className="font-bold text-navy-800">{qtyUnit || '—'}</span>
                          </p>
                        </div>
                      </div>

                      {draft ? (
                        <div className="pt-2 border-t border-slate-100 grid gap-3 sm:grid-cols-2">
                          <Input
                            id={`qty-${row.id}`}
                            label={t('mrl.qty')}
                            type="number"
                            min={0.001}
                            step="0.001"
                            suffix={qtySuffix}
                            value={qty[row.id] ?? row.quantity}
                            onChange={(e) => setQty((prev) => ({ ...prev, [row.id]: Number(e.target.value) }))}
                            onBlur={() => {
                              if (Number(qty[row.id]) === row.quantity) return;
                              void run(async () => {
                                const res = await materialRequirementApi.updateItem(list.id, row.id, {
                                  name: row.name,
                                  specification: row.specification,
                                  unit: row.unit,
                                  quantity: Number(qty[row.id]),
                                  notes: notes[row.id] || '',
                                });
                                applyList(res.data.data);
                              }, t('mrl.savedToast'));
                            }}
                          />
                          <Input
                            id={`note-${row.id}`}
                            label={t('mrl.notes')}
                            placeholder={t('mrl.lineNoteOptionalPh')}
                            value={notes[row.id] ?? ''}
                            onChange={(e) => setNotes((prev) => ({ ...prev, [row.id]: e.target.value }))}
                            onBlur={() => {
                              if ((notes[row.id] || '') === (row.notes || '')) return;
                              void run(async () => {
                                const res = await materialRequirementApi.updateItem(list.id, row.id, {
                                  name: row.name,
                                  specification: row.specification,
                                  unit: row.unit,
                                  quantity: Number(qty[row.id] || row.quantity),
                                  notes: notes[row.id] || '',
                                });
                                applyList(res.data.data);
                              }, t('mrl.savedToast'));
                            }}
                          />
                        </div>
                      ) : row.notes?.trim() ? (
                        <div className="pt-2 border-t border-slate-100 text-xs text-slate-500 italic">
                          <span className="font-medium text-slate-700 not-italic">{t('mrl.notes')}:</span> {row.notes.trim()}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* DIVIDER BETWEEN SECTION 2 AND SECTION 3 */}
          {(quote || list.status === 'SENT') ? (
            <div className="border-t border-slate-100" />
          ) : null}

          {/* PHẦN 3: BÁO GIÁ VẬT LIỆU */}
          {quote ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Store className="h-5 w-5 text-copper-600" />
                  <h2 className="text-base font-bold text-navy-800">{t('mrl.quoteTitle')}</h2>
                </div>
                {list.status === 'COMPLETED' ? (
                  <Badge tone="success">{t('mrl.status.COMPLETED')}</Badge>
                ) : list.status === 'DELIVERED' ? (
                  <Badge tone="copper">{t('mrl.awaitingCustomerConfirmBadge')}</Badge>
                ) : isQuoteAccepted ? (
                  <Badge tone="success">{t('mrl.acceptedBadge')}</Badge>
                ) : isQuoteRejected ? (
                  <Badge tone="danger">{t('mrl.customerRejectedBadge')}</Badge>
                ) : isQuoted ? (
                  <Badge tone="copper">{t('mrl.waitingConfirmBadge')}</Badge>
                ) : null}
              </div>

              <div className="divide-y divide-slate-100">
                {(quote.items || []).map((line) => (
                  <div key={line.id} className="flex justify-between items-baseline gap-3 text-xs sm:text-sm text-slate-700 py-2.5 first:pt-0 last:pb-0">
                    <div>
                      <p className="font-semibold text-navy-800">{line.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        <span className="font-medium text-slate-700">{t('mrl.qtyLead')}</span>{' '}
                        <span className="font-bold text-navy-800">{formatQtyWithUnit(line.availableQty || line.quantity, line.unit)}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-medium text-slate-700">{t('mrl.unitPrice')}:</span>{' '}
                        <span>{formatUnitPriceWithUnit(line.unitPrice, line.unit, locale === 'en')}</span>
                      </p>
                      {line.note ? (
                        <p className="text-xs text-slate-400 italic mt-0.5">
                          {t('mrl.lineNote')}: {line.note}
                        </p>
                      ) : null}
                    </div>
                    <span className="font-bold text-copper-600 shrink-0 text-sm sm:text-base">{vnd(quoteLineAmount(line))}</span>
                  </div>
                ))}
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-2 text-xs sm:text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>{t('mrl.materialsTotal')}</span>
                  <span className="font-medium text-navy-800">
                    {vnd((quote.items || []).reduce((sum, line) => sum + quoteLineAmount(line), 0))}
                  </span>
                </div>
                {quote.distanceKm != null ? (
                  <div className="flex justify-between text-slate-600">
                    <span>{t('mrl.distanceEstimated')}</span>
                    <span className="font-medium text-navy-800">{quote.distanceKm} km</span>
                  </div>
                ) : null}
                <div className="flex justify-between text-slate-600">
                  <span>{t('mrl.deliveryFee')}:</span>
                  <span className="font-medium text-navy-800">{vnd(quote.deliveryFee)}</span>
                </div>
                {quote.note ? <div className="text-xs text-slate-500 italic pt-1">{t('mrl.storeNoteLead')} {quote.note}</div> : null}
                <div className="border-t border-slate-100 pt-3 flex justify-between items-baseline font-bold text-base text-navy-800">
                  <span>{t('mrl.total')}:</span>
                  <span className="text-copper-600 text-xl font-bold">{vnd(total)}</span>
                </div>
              </div>

              <p className="text-xs text-slate-500 bg-slate-50/80 p-3 rounded-xl border border-slate-100">
                {t('mrl.advisoryQuoteHint')}
              </p>

              {isQuoted && (
                <div className="flex flex-wrap gap-3 pt-1">
                  <Button
                    variant="copper"
                    className="shadow-xs"
                    disabled={busy}
                    onClick={() => setConfirmModalOpen(true)}
                  >
                    <CheckCircle2 className="h-4 w-4 mr-1.5" />
                    {busy ? t('common.loading') : t('mrl.acceptQuoteCta')}
                  </Button>
                  <Button
                    variant="outline"
                    className="border-rose-200 text-rose-600 hover:bg-rose-50"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        const res = await materialRequirementApi.reject(list.id);
                        applyList(res.data.data);
                      }, t('mrl.customerRejectedBadge'))
                    }
                  >
                    <XCircle className="h-4 w-4 mr-1.5" />
                    {busy ? t('common.loading') : t('mrl.rejectQuoteCta')}
                  </Button>
                </div>
              )}

              {list.status === 'DELIVERED' ? (
                <div className="mt-4 rounded-2xl border border-amber-200/90 bg-amber-50/40 p-5 shadow-xs space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-100 text-amber-700">
                      <Package className="h-5 w-5 text-amber-600" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="font-bold text-navy-800 text-sm sm:text-base">
                        {t('mrl.confirmReceiptTitle')}
                      </h3>
                      <p className="text-xs text-ink-600 leading-relaxed">
                        {t('mrl.confirmReceiptDesc')}
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end pt-1">
                    <Button
                      variant="copper"
                      disabled={busy}
                      onClick={() => setCustomerCompleteModalOpen(true)}
                    >
                      <CheckCircle2 className="h-4 w-4 mr-1.5" />
                      {t('mrl.confirmReceiptCta')}
                    </Button>
                  </div>
                </div>
              ) : list.status === 'COMPLETED' ? (
                <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-xs space-y-3">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 text-emerald-900 font-bold text-sm sm:text-base">
                      <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                      <span>{t('mrl.completedNoticeTitle')}</span>
                    </div>
                    {list.hasReviewed && (
                      <span className="inline-flex items-center rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800 border border-emerald-200">
                        {t('mrl.statusReviewed')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-emerald-800 leading-relaxed">
                    {list.hasReviewed ? t('mrl.completedReviewedDesc') : t('mrl.completedNoticeDesc')}
                  </p>
                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    {list.hasReviewed ? (
                      <Link
                        to={`/customer/material-lists/${list.id}/review`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 px-3.5 py-2 rounded-xl transition shadow-xs"
                      >
                        <Eye className="h-4 w-4 text-slate-600" />
                        <span>{t('mrl.viewReviewBtn')}</span>
                      </Link>
                    ) : (
                      <Link
                        to={`/customer/material-lists/${list.id}/review`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-copper-600 hover:bg-copper-700 px-3.5 py-2 rounded-xl transition shadow-xs"
                      >
                        <Star className="h-4 w-4 text-white" />
                        <span>{t('mrl.reviewStoreCta')}</span>
                      </Link>
                    )}
                    <Link
                      to="/customer/reviews"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 px-3.5 py-2 rounded-xl transition shadow-xs"
                    >
                      {t('mrl.myReviewsBtn')}
                    </Link>
                  </div>
                </div>
              ) : isQuoteAccepted ? (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900 leading-relaxed flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>{t('mrl.acceptedNotice')}</span>
                </div>
              ) : null}

              {isQuoteRejected && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-900 flex items-center gap-2">
                  <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
                  <span>{t('mrl.rejectedNotice')}</span>
                </div>
              )}
            </div>
          ) : list.status === 'SENT' ? (
            <div className="text-center py-4 space-y-2">
              <Clock className="h-6 w-6 text-copper-600 mx-auto" />
              <p className="text-sm font-semibold text-navy-800">{t('mrl.waitingQuote')}</p>
              <p className="text-xs text-slate-400">{t('mrl.storePreparingQuote')}</p>
            </div>
          ) : null}
        </div>

        {list.kind === 'SOURCE' && list.status === 'DRAFT' ? (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-4">
            <p className="text-xs text-slate-500">{t('mrl.pickStoreCustomer')}</p>
            <div className="flex flex-wrap gap-2.5">
              <Button
                variant="copper"
                disabled={busy}
                onClick={() => void run(async () => {
                  const res = await materialRequirementApi.save(list.id);
                  navigate(`/customer/material-lists/${res.data.data.id}`);
                }, t('mrl.savedToast'))}
              >
                {t('mrl.saveList')}
              </Button>
              <Button asChild variant="outline" className="border-slate-200">
                <Link id="mrl-choose-store-map" to={`/customer/explore?mrl=${list.id}`}>{t('mrl.findNearby')}</Link>
              </Button>
            </div>
          </div>
        ) : null}

        {draft ? (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-navy-800">{t('mrl.sendTitle')}</h2>
            <p className="text-xs text-slate-500">{t('mrl.pickStoreCustomer')}</p>
            <div className="flex flex-wrap gap-2.5">
              <Button asChild variant="copper">
                <Link id="mrl-choose-store-map" to={`/customer/explore?mrl=${list.id}`}>{t('mrl.findNearby')}</Link>
              </Button>
              <Button
                variant="outline"
                className="border-rose-200 text-rose-600 hover:bg-rose-50"
                disabled={busy}
                onClick={() => void run(async () => {
                  await materialRequirementApi.cancel(list.id);
                  navigate('/customer/material-lists');
                }, t('mrl.cancel'))}
              >
                {t('mrl.cancel')}
              </Button>
            </div>
          </div>
        ) : null}

        <ConfirmAcceptMaterialQuoteModal
          open={confirmModalOpen}
          storeName={list.storeName}
          materialsTotal={materialsTotal}
          deliveryFee={quote?.deliveryFee || 0}
          grandTotal={total}
          busy={busy}
          onClose={() => setConfirmModalOpen(false)}
          onConfirm={() => {
            void run(async () => {
              const res = await materialRequirementApi.confirm(list.id);
              applyList(res.data.data);
              setConfirmModalOpen(false);
            }, t('mrl.acceptedBadge'));
          }}
        />

        <ConfirmMaterialCompletionModal
          open={customerCompleteModalOpen}
          role="CUSTOMER"
          requestCode={list.requestCode}
          partnerName={list.storeName}
          totalAmount={total}
          busy={busy}
          onClose={() => setCustomerCompleteModalOpen(false)}
          onConfirm={() => {
            const dedupeKey = `customer-complete-cust:${list.id}:MANUAL`;
            void run(
              async () => {
                const res = await materialRequirementApi.customerComplete(list.id);
                applyList(res.data.data);
                setCustomerCompleteModalOpen(false);
              },
              t('notify.titles.Material Order Completed') || 'Đơn vật liệu đã hoàn thành',
              dedupeKey,
              t('notify.messages.customerReceiptSuccess') || 'Bạn đã xác nhận nhận vật liệu thành công.'
            );
          }}
        />
      </div>
    </PageTransition>
  );
}
