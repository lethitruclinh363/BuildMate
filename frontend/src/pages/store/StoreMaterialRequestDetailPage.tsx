import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Package, AlertCircle, CheckCircle2 } from 'lucide-react';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { BackButton } from '@/components/navigation/BackButton';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageTransition } from '@/components/motion/PageTransition';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ConfirmMaterialCompletionModal } from '@/components/mrl/ConfirmMaterialCompletionModal';
import { getApiErrorMessage } from '@/lib/api';
import {
  formatMrlSpec,
  formatQtyWithUnit,
  formatUnitPriceWithUnit,
  formatUnitSuffix,
} from '@/lib/mrl-display';
import { materialStoreApi, vnd } from '@/lib/partner-api';
import type { CatalogMaterial } from '@/types/partner';
import {
  materialRequirementApi,
  quoteLineAmount,
  quoteTotalOf,
  type MaterialRequirementList,
} from '@/lib/material-requirement-api';
import { useI18n } from '@/locales';
import { useSocket } from '@/providers/SocketProvider';
import { useToastStore } from '@/store/toast.store';

function formatStoreDeliveryNote(rawNote: string | undefined, t: (k: string) => string): string {
  if (!rawNote) return '';
  const trimmed = rawNote.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('tùy theo các mặt hàng') ||
    lower.includes('tuy theo cac mat hang') ||
    lower.includes('vui lòng liên hệ cửa hàng') ||
    lower.includes('vui long lien he cua hang') ||
    lower.includes('rates may vary depending on item types')
  ) {
    return t('mrl.defaultStoreDeliveryNote');
  }
  return trimmed;
}

function statusTone(status: string): 'mist' | 'copper' | 'success' | 'warn' | 'danger' {
  if (status === 'DELIVERED' || status === 'CONFIRMED') return 'success';
  if (status === 'DRAFT' || status === 'SENT') return 'warn';
  if (status === 'CANCELLED') return 'danger';
  return 'copper';
}

export function StoreMaterialRequestDetailPage() {
  const { t, te, locale } = useI18n();
  const { id } = useParams();
  const toast = useToastStore((s) => s.push);
  const { socket } = useSocket();
  const [list, setList] = useState<MaterialRequirementList | null>(null);
  const [catalog, setCatalog] = useState<CatalogMaterial[]>([]);
  const [prices, setPrices] = useState<Record<string, { unitPrice: number | ''; availableQty: number | ''; note: string }>>({});
  const [note, setNote] = useState('');
  const [deliveryFee, setDeliveryFee] = useState<number>(0);
  const [distanceKm, setDistanceKm] = useState<number | ''>('');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submittingRef = useRef(false);

  const load = useCallback((targetId: string) => {
    setLoading(true);
    materialRequirementApi
      .get(targetId)
      .then((res) => {
        setList(res.data.data);
        const next: Record<string, { unitPrice: number | ''; availableQty: number | ''; note: string }> = {};
        for (const item of res.data.data.items || []) {
          next[item.id] = { unitPrice: '', availableQty: item.quantity, note: '' };
        }
        setPrices(next);
        setError('');
      })
      .catch((err: unknown) => setError(te(getApiErrorMessage(err))))
      .finally(() => setLoading(false));
  }, [te]);

  useEffect(() => {
    if (id) void load(id);
  }, [id, load]);

  useEffect(() => {
    materialStoreApi.listMaterials().then((res) => setCatalog(res.data.data || [])).catch(() => setCatalog([]));
  }, []);

  useEffect(() => {
    if (!socket || !id) return;
    const onUpdate = (next: MaterialRequirementList) => {
      if (String(next?.id) === String(id)) setList(next);
    };
    socket.on('mrl:update', onUpdate);
    return () => {
      socket.off('mrl:update', onUpdate);
    };
  }, [socket, id]);

  const itemValidations = useMemo(() => {
    const result: Record<string, { priceError?: string; qtyError?: string; isValid: boolean; lineTotal: number }> = {};
    if (!list?.items) return result;

    for (const item of list.items) {
      const row = prices[item.id];
      const rawPrice = row?.unitPrice;
      const isPriceEmpty = rawPrice === '' || rawPrice === undefined || rawPrice === null;
      const numPrice = Number(rawPrice);
      const isPricePositive = !isPriceEmpty && Number.isFinite(numPrice) && numPrice > 0;
      const isPriceWithinLimit = isPricePositive && numPrice <= 1000000000;

      let priceError: string | undefined;
      if (isPriceEmpty || !isPricePositive) {
        priceError = t('mrl.unitPricePositive');
      } else if (!isPriceWithinLimit) {
        priceError = t('validation.invalid');
      }

      const rawQty = row?.availableQty;
      const isQtyEmpty = rawQty === '' || rawQty === undefined || rawQty === null;
      const numQty = Number(rawQty);
      const isQtyPositive = !isQtyEmpty && Number.isFinite(numQty) && numQty > 0;
      const isQtyValidDecimal = isQtyPositive && Math.abs(numQty * 1000 - Math.round(numQty * 1000)) < 1e-8;
      const isQtyWithinLimit = isQtyPositive && numQty <= 1000000;

      let qtyError: string | undefined;
      if (isQtyEmpty || !isQtyPositive || !isQtyValidDecimal || !isQtyWithinLimit) {
        qtyError = t('mrl.quantityPositive');
      }

      const isValid = !priceError && !qtyError;
      const lineTotal = isValid ? numPrice * numQty : 0;

      result[item.id] = { priceError, qtyError, isValid, lineTotal };
    }
    return result;
  }, [list?.items, prices, t]);

  const draftTotal = useMemo(() => {
    if (!list?.items) return 0;
    return list.items.reduce((sum, item) => {
      return sum + (itemValidations[item.id]?.lineTotal || 0);
    }, 0);
  }, [list?.items, itemValidations]);

  const grandDraftTotal = draftTotal + Number(deliveryFee || 0);

  const feeNum = Number(deliveryFee || 0);
  const isDeliveryFeeValid = Number.isFinite(feeNum) && feeNum >= 0 && feeNum <= 100000000;
  const isDistanceValid = distanceKm === '' || (Number.isFinite(Number(distanceKm)) && Number(distanceKm) >= 0 && Number(distanceKm) <= 500);

  const isFormValid = useMemo(() => {
    if (!list?.items || list.items.length === 0) return false;
    const allItemsValid = list.items.every((item) => itemValidations[item.id]?.isValid);
    return allItemsValid && isDeliveryFeeValid && isDistanceValid && draftTotal > 0 && grandDraftTotal > 0;
  }, [list?.items, itemValidations, isDeliveryFeeValid, isDistanceValid, draftTotal, grandDraftTotal]);

  const quote = list?.quotes?.[0] || null;
  const isQuoteAccepted = quote?.status === 'ACCEPTED' || list?.status === 'CONFIRMED';
  const isQuoteRejected = quote?.status === 'REJECTED';
  const isStoreRejected = list?.rejectedBy === 'STORE' || (list?.status === 'REJECTED' && Boolean(list?.rejectReason));
  const isCustomerRejected = isQuoteRejected || list?.rejectedBy === 'CUSTOMER' || (list?.status === 'REJECTED' && !isStoreRejected);
  const confirmedTotal = quote ? quoteTotalOf(quote) : 0;

  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectBusy, setRejectBusy] = useState(false);
  const [completeModalOpen, setCompleteModalOpen] = useState(false);

  const onConfirmStoreComplete = async () => {
    if (!id || busy) return;
    setBusy(true);
    try {
      const res = await materialRequirementApi.storeComplete(id);
      setList(res.data.data);
      setCompleteModalOpen(false);
      const dedupeKey = `store-complete:${id}:MANUAL`;
      toast({
        id: dedupeKey,
        dedupeKey,
        kind: 'success',
        semanticType: 'SUCCESS',
        title: t('mrl.storeCompleteSuccessToast'),
      });
    } catch (err: unknown) {
      const msg = te(getApiErrorMessage(err));
      toast({ kind: 'error', title: msg });
    } finally {
      setBusy(false);
    }
  };

  const onRejectRequest = async () => {
    if (!list || rejectBusy) return;
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      toast({ kind: 'error', title: t('mrl.rejectReasonRequired') });
      return;
    }
    if (trimmed.length > 500) {
      toast({ kind: 'error', title: t('mrl.rejectReasonTooLong') });
      return;
    }
    setRejectBusy(true);
    try {
      const res = await materialRequirementApi.reject(list.id, { reason: trimmed });
      setList(res.data.data);
      setRejectModalOpen(false);
      setRejectReason('');
      toast({ kind: 'success', title: t('mrl.rejectSuccess') });
    } catch (err) {
      toast({ kind: 'error', title: getApiErrorMessage(err) });
    } finally {
      setRejectBusy(false);
    }
  };

  const onQuote = (event: FormEvent) => {
    event.preventDefault();
    if (!list || busy || submittingRef.current || !isFormValid) {
      if (!isFormValid) {
        setError(t('mrl.requiredFieldsPrompt'));
      }
      return;
    }
    const quoted = (list.items || []).map((item) => ({
      itemId: item.id,
      unitPrice: Number(prices[item.id]?.unitPrice),
      availableQty: Number(prices[item.id]?.availableQty),
      note: prices[item.id]?.note || '',
    }));
    if (quoted.some((row) => !Number.isFinite(row.unitPrice) || row.unitPrice <= 0 || !Number.isFinite(row.availableQty) || row.availableQty <= 0)) {
      setError(t('mrl.requiredFieldsPrompt'));
      return;
    }
    const fee = Number(deliveryFee || 0);
    if (!Number.isFinite(fee) || fee < 0) {
      setError(t('mrl.deliveryFeeNonNegative'));
      return;
    }
    if (distanceKm !== '' && (!Number.isFinite(Number(distanceKm)) || Number(distanceKm) < 0)) {
      setError(t('mrl.distanceNonNegative'));
      return;
    }
    submittingRef.current = true;
    setBusy(true);
    const combinedNote = [note.trim(), deliveryNote.trim() ? `Giao hàng: ${deliveryNote.trim()}` : ''].filter(Boolean).join(' | ');
    materialRequirementApi
      .quote(list.id, {
        deliveryFee: fee, // deliveryFee: 0 fallback
        distanceKm: distanceKm !== '' ? Number(distanceKm) : undefined,
        note: combinedNote,
        items: quoted,
      })
      .then((res) => {
        setList(res.data.data);
        setError('');
        toast({ kind: 'success', title: t('mrl.quoteSentToast') });
      })
      .catch((err: unknown) => setError(te(getApiErrorMessage(err))))
      .finally(() => {
        submittingRef.current = false;
        setBusy(false);
      });
  };

  if (loading) return <DashboardSkeleton />;
  if (error && !list) return <ErrorState body={error} onRetry={() => { if (id) void load(id); }} />;
  if (!list) return null;

  const statusLabel = t(`mrl.status.${list.status}`);

  return (
    <PageTransition>
      <BackButton fallback="/store/material-requests" />
      <PageHeader
        eyebrow={t('mrl.storeEyebrow')}
        title={t('mrl.storeDetailTitle')}
        description={t('mrl.storeDetailBody')}
      />
      {error ? <p className="mb-4 text-sm text-red-600">{error}</p> : null}
      <div className="mb-4 flex flex-wrap gap-2">
        <Badge
          tone={
            list.status === 'COMPLETED'
              ? 'success'
              : list.status === 'DELIVERED'
                ? 'warn'
                : isQuoteAccepted
                  ? 'success'
                  : isStoreRejected || isCustomerRejected
                    ? 'danger'
                    : statusTone(list.status)
          }
        >
          {list.status === 'COMPLETED'
            ? t('mrl.status.COMPLETED')
            : list.status === 'DELIVERED'
              ? t('mrl.status.DELIVERED')
              : isQuoteAccepted
                ? t('mrl.acceptedBadge')
                : isStoreRejected
                  ? t('mrl.storeRejectedBadge')
                  : isCustomerRejected
                    ? t('mrl.customerRejectedBadge')
                    : statusLabel}
        </Badge>
        {list.requestCode ? <Badge tone="mist">{list.requestCode}</Badge> : null}
      </div>

      {isStoreRejected ? (
        <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4">
          <h3 className="font-semibold text-red-800">{t('mrl.rejectNoticeStore')}</h3>
          <p className="mt-1 text-sm text-red-700">
            <span className="font-medium">{t('mrl.rejectReasonLead')}</span> {list.rejectReason || '—'}
          </p>
          {list.rejectedAt ? (
            <p className="mt-1 text-xs text-red-500">
              {t('mrl.timeLead')} {new Date(list.rejectedAt).toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN')}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mb-4 rounded-2xl border border-navy-800/10 bg-white p-4 text-sm">
        <p><span className="font-semibold text-navy-800">{t('mrl.customerName')}:</span> {list.customerName || '—'}</p>
        <p className="mt-1"><span className="font-semibold text-navy-800">{t('mrl.siteAddressLead')}:</span> {list.siteAddress || '—'}</p>
        {list.requestTitle ? <p className="mt-1 text-ink-500">{list.requestTitle}</p> : null}
      </div>

      {list.note && list.note.trim() ? (
        <div className="mb-4 rounded-2xl border border-navy-800/10 bg-white p-4 text-sm">
          <span className="font-semibold text-navy-800 block mb-1">{t('mrl.notes')}:</span>
          <p className="text-ink-600 whitespace-pre-wrap">{list.note.trim()}</p>
        </div>
      ) : null}

      {list.status === 'SENT' && !quote && !isStoreRejected ? (
        <form onSubmit={onQuote} className="mt-4 space-y-4">
          {(list.items || []).map((item) => {
            const spec = formatMrlSpec(item.specification);
            const validation = itemValidations[item.id] || { isValid: false, lineTotal: 0 };
            const lineTotal = validation.lineTotal;
            const priceSuffix = formatUnitSuffix(item.unit, 'price', locale === 'en');
            const qtySuffix = formatUnitSuffix(item.unit, 'qty', locale === 'en');

            return (
              <div key={item.id} className="rounded-2xl border border-navy-800/10 bg-white p-5 shadow-xs space-y-4">
                {/* Cluster: Icon + Name + Spec + Requested Qty */}
                <div className="flex items-start gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-200/70 bg-amber-50 text-amber-700">
                    <Package className="h-5 w-5 text-amber-600" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <h4 className="font-bold text-navy-800 text-base leading-snug">{item.name}</h4>
                    <p className="text-xs text-ink-500">
                      <span className="font-medium text-ink-700">{t('mrl.spec')}:</span>{' '}
                      <span className="text-ink-600">{spec || t('mrl.specMissing')}</span>
                    </p>
                    <p className="text-xs text-ink-500">
                      <span className="font-medium text-ink-700">{t('mrl.requestedQuantity')}:</span>{' '}
                      <span className="font-bold text-navy-800">{formatQtyWithUnit(item.quantity, item.unit)}</span>
                    </p>
                  </div>
                </div>

                {/* Match catalog dropdown */}
                {catalog.length ? (
                  <label className="block text-sm">
                    <span className="mb-1.5 block font-medium text-ink-800">{t('mrl.matchCatalogOptional')}</span>
                    <select
                      className="h-10 w-full rounded-lg border border-navy-800/10 bg-white px-3 text-sm text-ink-800 outline-none transition focus:border-navy-500 focus:ring-2 focus:ring-navy-500/10"
                      defaultValue=""
                      onChange={(e) => {
                        const product = catalog.find((row) => String(row.id) === e.target.value);
                        if (!product) return;
                        setPrices((prev) => ({
                          ...prev,
                          [item.id]: {
                            unitPrice: Number(product.price || 0),
                            availableQty: prev[item.id]?.availableQty !== '' && prev[item.id]?.availableQty !== undefined ? prev[item.id].availableQty : item.quantity,
                            note: `${t('mrl.matchedProduct')}: ${product.name}`,
                          },
                        }));
                      }}
                    >
                      <option value="">{t('mrl.pickProduct')}</option>
                      {catalog.filter((row) => row.isActive !== false).map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.name} · {row.unit}{Number(row.stock) > 0 ? ` · ${t('mrl.stock')} ${row.stock}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p className="text-xs text-ink-400">{t('mrl.noCatalogMatch')}</p>
                )}

                {/* Unit price and Available quantity inputs (responsive 2-col) */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    id={`price-${item.id}`}
                    label={t('mrl.unitPriceRequired')}
                    type="number"
                    min={0}
                    step="1"
                    placeholder={t('mrl.enterUnitPricePh')}
                    value={prices[item.id]?.unitPrice ?? ''}
                    error={validation.priceError}
                    suffix={priceSuffix}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPrices((prev) => ({
                        ...prev,
                        [item.id]: { ...prev[item.id], unitPrice: val === '' ? '' : Number(val) },
                      }));
                    }}
                  />
                  <Input
                    id={`qty-${item.id}`}
                    label={t('mrl.availableRequired')}
                    type="number"
                    min={0}
                    step="0.001"
                    value={prices[item.id]?.availableQty ?? ''}
                    error={validation.qtyError}
                    suffix={qtySuffix}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPrices((prev) => ({
                        ...prev,
                        [item.id]: { ...prev[item.id], availableQty: val === '' ? '' : Number(val) },
                      }));
                    }}
                  />
                </div>

                {/* Line Note */}
                <Input
                  id={`note-${item.id}`}
                  label={t('mrl.lineNoteOptional')}
                  placeholder={t('mrl.lineNoteOptionalPh')}
                  value={prices[item.id]?.note ?? ''}
                  onChange={(e) =>
                    setPrices((prev) => ({
                      ...prev,
                      [item.id]: { ...prev[item.id], note: e.target.value },
                    }))
                  }
                />

                {/* Clear line total row */}
                <div className="pt-3 border-t border-navy-800/8 flex items-center justify-between text-sm">
                  <span className="font-medium text-ink-600">{t('mrl.lineTotal')}</span>
                  <span className="font-bold text-copper-600 text-base">{vnd(lineTotal)}</span>
                </div>
              </div>
            );
          })}
          {/* Thông tin giao hàng */}
          <div className="rounded-2xl border border-navy-800/10 bg-white p-4 space-y-4">
            <div>
              <h3 className="font-display text-base text-navy-800">{t('mrl.deliveryInfo')}</h3>
              <p className="mt-1 text-sm text-ink-600">
                <span className="font-semibold text-navy-800">{t('mrl.siteAddressLead')}</span> {list.siteAddress || t('mrl.noAddressProvided')}
              </p>
            </div>

            {/* Bảng giá tham khảo từ Hồ sơ công khai */}
            <div className="rounded-xl bg-mist-50 p-3 text-xs text-ink-600 space-y-1 border border-mist-200">
              <p className="font-semibold text-navy-800">{t('mrl.storePublicRateHint')}</p>
              {list.storeDeliveryEnabled || list.storeBaseDeliveryFee ? (
                <p>
                  • {t('mrl.storeRateEstimated', { radius: list.storeServiceRadiusKm ?? 5, base: vnd(list.storeBaseDeliveryFee ?? 0), perKm: vnd(list.storeDeliveryFeePerKm ?? 0) })}
                </p>
              ) : (
                <p>• {t('mrl.storeRateNotSet')}</p>
              )}
              {list.storeDeliveryNote && list.storeDeliveryNote.trim() ? (
                <p className="italic">* {formatStoreDeliveryNote(list.storeDeliveryNote, t)}</p>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                id="delivery-distance"
                label={t('mrl.deliveryDistanceKm')}
                type="number"
                min={0}
                step="0.1"
                placeholder={t('mrl.deliveryDistancePh')}
                value={distanceKm}
                error={!isDistanceValid ? t('mrl.distanceNonNegative') : undefined}
                onChange={(e) => setDistanceKm(e.target.value === '' ? '' : Math.max(0, Number(e.target.value)))}
              />
              <Input
                id="delivery-fee"
                label={t('mrl.deliveryFeeVnd')}
                type="number"
                min={0}
                step="1000"
                placeholder={t('mrl.deliveryFeePh')}
                value={deliveryFee}
                error={!isDeliveryFeeValid ? t('mrl.deliveryFeeNonNegative') : undefined}
                onChange={(e) => setDeliveryFee(e.target.value === '' ? 0 : Number(e.target.value))}
              />
            </div>
            <Input
              id="delivery-note"
              label={t('mrl.deliveryNoteOptional')}
              placeholder={t('mrl.deliveryNotePh')}
              value={deliveryNote}
              onChange={(e) => setDeliveryNote(e.target.value)}
            />
          </div>

          <Input id="mrl-note" label={t('mrl.notes')} placeholder={t('mrl.notesPh')} value={note} onChange={(e) => setNote(e.target.value)} />

          {/* Chi phí báo giá */}
          <div className="rounded-2xl border border-copper-300/60 bg-copper-50/30 p-4 space-y-1.5 text-sm">
            <h3 className="font-display text-base text-navy-800 mb-2">{t('mrl.quoteCostBreakdown')}</h3>
            <p className="flex justify-between text-ink-600">
              <span>{t('mrl.materialsTotal')}</span>
              <span className="font-medium text-navy-800">{vnd(draftTotal)}</span>
            </p>
            <p className="flex justify-between text-ink-600">
              <span>{t('mrl.distanceEstimated')}</span>
              <span className="font-medium text-navy-800">{distanceKm !== '' ? `${distanceKm} km` : '—'}</span>
            </p>
            <p className="flex justify-between text-ink-600">
              <span>{t('mrl.deliveryFeeLead')}</span>
              <span className="font-medium text-navy-800">{vnd(deliveryFee || 0)}</span>
            </p>
            <div className="border-t border-copper-200 pt-2 mt-2 flex justify-between font-semibold text-base text-navy-800">
              <span>{t('mrl.quoteGrandTotal')}</span>
              <span className="text-copper-700">{vnd(grandDraftTotal)}</span>
            </div>
          </div>

          {!isFormValid ? (
            <div className="flex items-center gap-2 text-sm text-red-600 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
              <span>{t('mrl.requiredFieldsPrompt')}</span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={!isFormValid || busy || rejectBusy}>
              {busy ? t('common.loading') : t('mrl.sendQuote')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || rejectBusy}
              onClick={() => setRejectModalOpen(true)}
              className="border-red-200 text-red-600 hover:bg-red-50 hover:border-red-300"
            >
              {t('mrl.rejectRequestCta')}
            </Button>
          </div>
        </form>
      ) : null}

      {quote ? (
        <div className="mb-6 rounded-2xl border border-navy-800/10 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg text-navy-800">{t('mrl.quoteTitle')}</h2>
            {isQuoteAccepted ? (
              <Badge tone="success">{t('mrl.acceptedBadge')}</Badge>
            ) : isQuoteRejected ? (
              <Badge tone="danger">{t('mrl.quoteRejectedBadge')}</Badge>
            ) : list.status === 'QUOTED' ? (
              <Badge tone="copper">{t('mrl.waitingCustomerConfirm')}</Badge>
            ) : null}
          </div>
          <div className="divide-y divide-navy-800/8">
            {(quote.items || []).map((line) => (
              <div key={line.id} className="py-2.5 first:pt-0 last:pb-0 flex items-baseline justify-between gap-3 text-sm">
                <div>
                  <p className="font-semibold text-navy-800">{line.name}</p>
                  <p className="mt-0.5 text-xs text-ink-500">
                    <span className="font-medium text-ink-700">{t('mrl.qtyLead')}</span>{' '}
                    <span className="font-bold text-navy-800">{formatQtyWithUnit(line.availableQty || line.quantity, line.unit)}</span>
                    <span className="mx-1.5 text-ink-300">·</span>
                    <span className="font-medium text-ink-700">{t('mrl.unitPrice')}:</span>{' '}
                    <span>{formatUnitPriceWithUnit(line.unitPrice, line.unit, locale === 'en')}</span>
                  </p>
                  {line.note ? <p className="mt-0.5 text-xs text-ink-400 italic">{t('mrl.lineNote')}: {line.note}</p> : null}
                </div>
                <span className="font-bold text-copper-600 shrink-0 text-sm sm:text-base">{vnd(quoteLineAmount(line))}</span>
              </div>
            ))}
          </div>
          <div className="border-t border-navy-800/10 mt-3 pt-3 space-y-1 text-sm">
            <p className="flex justify-between text-ink-600">
              <span>{t('mrl.materialsTotal')}</span>
              <span className="font-medium text-navy-800">
                {vnd((quote.items || []).reduce((sum, line) => sum + quoteLineAmount(line), 0))}
              </span>
            </p>
            {quote.distanceKm != null ? (
              <p className="flex justify-between text-ink-600">
                <span>{t('mrl.distanceEstimated')}</span>
                <span className="font-medium text-navy-800">{quote.distanceKm} km</span>
              </p>
            ) : null}
            {Number(quote.deliveryFee) > 0 ? (
              <p className="flex justify-between text-ink-600">
                <span>{t('mrl.deliveryFee')}:</span>
                <span className="font-medium text-navy-800">{vnd(quote.deliveryFee)}</span>
              </p>
            ) : null}
            {quote.note && quote.note.trim() ? (
              <p className="text-sm text-ink-500 italic mt-1">
                <span className="font-medium text-navy-800 not-italic">{t('mrl.notes')}: </span>
                {quote.note.trim()}
              </p>
            ) : null}
            <div className="border-t border-navy-800/10 pt-2 flex justify-between font-semibold text-navy-800">
              <span>{t('mrl.total')}:</span>
              <span className="text-copper-700">{vnd(confirmedTotal)}</span>
            </div>
          </div>

          {list.status === 'CONFIRMED' ? (
            <div className="mt-5 rounded-2xl border border-navy-800/10 bg-slate-50/70 p-4 sm:p-5 space-y-3">
              <div>
                <h4 className="font-display text-base font-bold text-navy-800">
                  {t('mrl.storeCompleteSectionTitle')}
                </h4>
                <p className="mt-1 text-xs sm:text-sm text-ink-600 leading-relaxed">
                  {t('mrl.storeCompleteSectionDesc')}
                </p>
              </div>
              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  variant="copper"
                  disabled={busy}
                  onClick={() => setCompleteModalOpen(true)}
                >
                  <CheckCircle2 className="h-4 w-4 mr-1.5" />
                  {t('mrl.confirmOrderCompletionBtn')}
                </Button>
              </div>
            </div>
          ) : list.status === 'DELIVERED' ? (
            <div className="mt-5 rounded-2xl bg-amber-50/80 border border-amber-200 p-4 text-sm text-amber-900 space-y-1">
              <div className="flex items-center gap-2 font-bold text-navy-800">
                <CheckCircle2 className="h-4 w-4 text-amber-600 shrink-0" />
                <span>{t('mrl.awaitingCustomerConfirmationTitle')}</span>
              </div>
              <p className="text-xs text-ink-600 leading-relaxed">
                {t('mrl.awaitingCustomerConfirmationDesc')}
              </p>
            </div>
          ) : list.status === 'COMPLETED' ? (
            <div className="mt-5 rounded-2xl bg-emerald-50/80 border border-emerald-200 p-4 text-sm text-emerald-900 space-y-1">
              <div className="flex items-center gap-2 font-bold text-navy-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>{t('mrl.completedNoticeTitle')}</span>
              </div>
              <p className="text-xs text-ink-600 leading-relaxed">
                {t('mrl.completedNoticeDesc')}
              </p>
            </div>
          ) : isQuoteAccepted ? (
            <div className="mt-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800">
              ✓ {t('mrl.customerAcceptedNotice')}
            </div>
          ) : isQuoteRejected ? (
            <div className="mt-4 rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-800">
              ✕ {t('mrl.customerRejectedNotice')}
            </div>
          ) : (
            <p className="mt-3 text-sm text-ink-500">{t('mrl.advisoryQuoteHint')}</p>
          )}
        </div>
      ) : null}

      {rejectModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="font-display text-lg font-semibold text-navy-800">
              {t('mrl.rejectModalTitle')}
            </h3>
            <p className="mt-2 text-sm text-ink-600">
              {t('mrl.rejectModalDesc')}
            </p>
            <div className="mt-4">
              <label className="block text-xs font-medium text-ink-700 mb-1">
                {t('mrl.rejectReasonLabel')} <span className="text-red-500">*</span>
              </label>
              <textarea
                className="w-full rounded-xl border border-navy-800/15 p-3 text-sm focus:border-red-500 focus:outline-hidden"
                rows={4}
                maxLength={500}
                placeholder={t('mrl.rejectReasonPh')}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
              <p className="mt-1 text-right text-xs text-ink-400">
                {t('mrl.charCount', { count: rejectReason.trim().length, max: 500 })}
              </p>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={rejectBusy}
                onClick={() => {
                  setRejectModalOpen(false);
                  setRejectReason('');
                }}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                variant="copper"
                disabled={rejectBusy || !rejectReason.trim()}
                onClick={onRejectRequest}
                className="bg-red-600 hover:bg-red-700 text-white border-transparent"
              >
                {rejectBusy ? t('common.loading') : t('mrl.confirmReject')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmMaterialCompletionModal
        open={completeModalOpen}
        role="STORE"
        requestCode={list.requestCode}
        partnerName={list.customerName}
        totalAmount={confirmedTotal}
        busy={busy}
        onClose={() => setCompleteModalOpen(false)}
        onConfirm={() => void onConfirmStoreComplete()}
      />

    </PageTransition>
  );
}
