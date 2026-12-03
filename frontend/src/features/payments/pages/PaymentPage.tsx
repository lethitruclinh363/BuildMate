import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ConfirmModal } from '@/components/feedback/ConfirmModal';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageTransition } from '@/components/motion/PageTransition';
import { BackButton } from '@/components/navigation/BackButton';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { getApiErrorMessage } from '@/lib/api';
import { useI18n } from '@/locales';
import { useToastStore } from '@/store/toast.store';
import { paymentApi } from '../services/payment.api';
import { canCheckout } from '../types/paymentStatus';
import type { OrderPaymentsPayload } from '../types/payment.types';
import { PaymentSummaryCard } from '../components/PaymentSummaryCard';

function publicId(value: { id?: unknown; _id?: unknown } | string | null | undefined) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  const raw = value.id ?? value._id;
  return raw == null ? '' : String(raw);
}

function VnPayLogo() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-navy-100 bg-white px-2.5 py-1.5 shadow-xs" aria-label="VNPay">
      <svg width="24" height="20" viewBox="0 0 28 24" fill="none" aria-hidden="true">
        <path d="M2 5.5L9.5 19.5L14 11.5L10.5 5.5H2Z" fill="#E51D27" />
        <path d="M13.5 4.5L9.5 11.8L13.8 19.5L26 4.5H13.5Z" fill="#005BAA" />
      </svg>
      <span className="font-display text-sm font-bold tracking-tight">
        <span className="text-[#E51D27]">VN</span>
        <span className="text-[#005BAA]">PAY</span>
      </span>
    </span>
  );
}

export function PaymentPage() {
  const { orderId } = useParams();
  const refId = orderId;
  const { t, te, locale } = useI18n();
  const push = useToastStore((s) => s.push);
  const [data, setData] = useState<OrderPaymentsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [termsOk, setTermsOk] = useState(false);
  const payingRef = useRef(false);

  const load = () => {
    if (!refId) return;
    setLoading(true);
    setError('');
    paymentApi
      .byQuotation(refId)
      .catch((err: { response?: { status?: number } }) => {
        if (err?.response?.status === 404) return paymentApi.byOrder(refId);
        throw err;
      })
      .then((res) => setData(res.data.data))
      .catch((err) => setError(te(getApiErrorMessage(err)) || t('pay.empty')))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [refId]);

  if (loading) return <DashboardSkeleton />;
  if (error || !data) {
    return <ErrorState body={error || t('pay.empty')} onRetry={load} />;
  }

  const payable = data.items.find((row) => canCheckout(row.status)) || data.items.find((row) => row.status === 'PENDING');
  const paid = data.summary.status === 'PAID';
  const failed = payable?.status === 'FAILED' || data.summary.status === 'FAILED';
  const quotationId = data.job?.quotationId || '';
  const linkedOrderId = publicId(data.job?.orderId);
  const dueAmount = Number(payable?.amount ?? data.summary.depositAmount ?? data.summary.due ?? 0);
  const isVnpayBelowMin = dueAmount > 0 && dueAmount < 5000;

  const pay = async () => {
    if (!payable || payingRef.current) return;
    payingRef.current = true;
    setBusy(true);
    try {
      const returnUrl = `${window.location.origin}/customer/payment/vnpay-return`;
      const res = await paymentApi.checkout(payable.id, 'VNPAY', {
        termsAccepted: true,
        termsVersion: 'CONTRACTOR_DEPOSIT_TERMS_V2_DRAFT',
        returnUrl,
      });
      const redirectUrl = res.data.data.checkout?.redirectUrl;
      if (redirectUrl) {
        window.location.href = redirectUrl;
        return;
      }
      push({ kind: 'error', title: t('pay.vnpayNoUrl') });
    } catch (err) {
      push({ kind: 'error', title: te(getApiErrorMessage(err)) });
      load();
    } finally {
      payingRef.current = false;
      setBusy(false);
      setOpen(false);
    }
  };

  return (
    <PageTransition>
      <BackButton fallback={linkedOrderId ? `/customer/orders/${linkedOrderId}` : quotationId ? `/customer/quotation/${quotationId}` : '/customer/orders'} />
      <PageHeader eyebrow={t('pay.eyebrow')} title={t('pay.title')} description={t('pay.desc')} />
      <div className="space-y-6">
        <PaymentSummaryCard
          summary={data.summary}
          orderCode={data.job?.referenceCode || quotationId || refId || ''}
          title={data.job?.title || t('pay.job')}
          contractor={data.job?.contractorName}
        />
        <Card hover={false}>
          {paid ? (
            <div className="space-y-4">
              <p className="text-sm text-ink-600">{t('pay.paidHint')}</p>
              {linkedOrderId ? (
                <Button asChild variant="copper">
                  <Link to={`/customer/orders/${linkedOrderId}`}>{t('pay.viewOrder')}</Link>
                </Button>
              ) : null}
            </div>
          ) : (
            <>
              {failed ? <p className="mb-4 text-sm text-red-700">{t('pay.retryHint')}</p> : null}
              {busy ? <p className="mb-4 text-sm text-ink-500">{t('pay.processing')}</p> : null}

              <div className="mb-6 space-y-3">
                <p className="text-sm font-semibold text-navy-800">{t('pay.selectMethod')}</p>
                <div className="flex w-full items-center justify-between gap-4 rounded-xl border border-copper-500 bg-copper-50/35 px-4 py-4 ring-1 ring-copper-500/40">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-navy-800 text-white" aria-hidden="true">
                      <ShieldCheck className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="font-semibold text-navy-800">{t('pay.vnpaySandbox')}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-ink-500">{t('pay.vnpayDesc')}</p>
                      <p className="mt-1 text-[11px] text-ink-400">{t('pay.vnpaySandboxNote')}</p>
                    </div>
                  </div>
                  <VnPayLogo />
                </div>
              </div>

              {isVnpayBelowMin ? (
                <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
                  <p className="font-semibold text-sm text-amber-800">{t('pay.vnpayMinErrorTitle')}</p>
                  <p className="mt-1">
                    {t('pay.vnpayMinErrorDesc', { amount: `${dueAmount.toLocaleString(locale === 'en' ? 'en-GB' : 'vi-VN')} VND` })}
                  </p>
                  <p className="mt-1">
                    {t('pay.vnpayMinErrorAction')}
                  </p>
                </div>
              ) : null}

              <label className="mb-4 flex items-start gap-3 text-sm text-ink-600">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={termsOk}
                  onChange={(event) => setTermsOk(event.target.checked)}
                  disabled={busy}
                />
                <span>{t('pay.termsBox')}</span>
              </label>

              <Button
                variant="copper"
                loading={busy}
                onClick={() => setOpen(true)}
                disabled={!payable || !termsOk || busy || isVnpayBelowMin}
              >
                {t('pay.vnpayCta')}
              </Button>
            </>
          )}
        </Card>
      </div>
      <ConfirmModal
        open={open}
        title={t('pay.vnpayConfirmTitle')}
        description={t('pay.vnpayConfirmBody')}
        busy={busy}
        onOpenChange={(v) => !v && !busy && setOpen(false)}
        onConfirm={() => void pay()}
        confirmLabel={t('pay.vnpayConfirmCta')}
      />
    </PageTransition>
  );
}
