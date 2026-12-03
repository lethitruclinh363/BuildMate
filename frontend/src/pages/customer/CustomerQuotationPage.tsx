import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, FileText, MessageSquare, ShieldCheck } from 'lucide-react';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ConfirmModal } from '@/components/feedback/ConfirmModal';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageTransition } from '@/components/motion/PageTransition';
import { BackButton } from '@/components/navigation/BackButton';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { quotationApi } from '@/features/chat/services/sprint4.api';
import { QuotationCard } from '@/features/quotation/components/QuotationCard';
import { getApiErrorMessage } from '@/lib/api';
import { contractorQuoteSplit } from '@/lib/contractor-finance';
import { vnd } from '@/lib/partner-api';
import { labeled, useI18n } from '@/locales';
import { useSocket } from '@/providers/SocketProvider';
import { useToastStore } from '@/store/toast.store';
import type { Quotation } from '@/types/sprint4';

function publicId(value: { id?: unknown; _id?: unknown } | string | null | undefined) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  const raw = value.id ?? value._id;
  return raw == null ? '' : String(raw);
}

export function CustomerQuotationPage() {
  const { t, te } = useI18n();
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToastStore((s) => s.push);
  const { socket } = useSocket();
  const [quote, setQuote] = useState<Quotation | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'accept' | 'reject' | null>(null);
  const [termsOk, setTermsOk] = useState(false);

  const load = () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    quotationApi
      .get(id)
      .then((res) => {
        const next = res?.data?.data;
        if (!next) {
          setError(t('feedback.errorBody'));
          return;
        }
        setQuote(next);
      })
      .catch((err) => {
        console.error('[BuildMate] quotation page load error:', err);
        setError(te(getApiErrorMessage(err)));
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [id]);

  useEffect(() => {
    if (!socket || !id) return;
    const onQuote = (next: Quotation) => {
      if (String(next?.id) === String(id)) setQuote(next);
    };
    socket.on('quotation:new', onQuote);
    return () => {
      socket.off('quotation:new', onQuote);
    };
  }, [socket, id]);

  if (loading) return <DashboardSkeleton />;
  if (error || !quote) return <ErrorState body={error || undefined} onRetry={load} />;

  const awaiting = quote.status === 'SENT';
  const split = contractorQuoteSplit(quote.totalCost);
  const isDepositPaid = Boolean(
    quote.depositPaid ||
    quote.order?.paymentStatus === 'PAID' ||
    quote.depositPayment?.status === 'PAID'
  );
  const linkedOrderId = publicId(quote.orderId || quote.order);

  const act = async (fn: () => Promise<unknown>, successTitle: string) => {
    setBusy(true);
    try {
      await fn();
      toast({ kind: 'success', title: successTitle });
      load();
    } catch (err) {
      toast({ kind: 'error', title: te(getApiErrorMessage(err)) });
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const goToDeposit = async () => {
    if (quote.status !== 'SENT' && quote.status !== 'ACCEPTED') {
      toast({ kind: 'error', title: t('quote.statusLine', { status: labeled(t, 'status', quote.status) }) });
      return;
    }
    if (isDepositPaid && linkedOrderId) {
      navigate(`/customer/orders/${linkedOrderId}`, { replace: true });
      return;
    }
    if (quote.status === 'SENT' && !termsOk) return;
    setBusy(true);
    try {
      const res = await quotationApi.accept(quote.id);
      const bundle = res.data.data;
      const orderId = publicId(bundle.order) || bundle.orderId;
      toast({ kind: 'success', title: t('feedback.quoteAccepted') });
      if ((bundle.depositPaid || bundle.payment?.status === 'PAID') && orderId) {
        navigate(`/customer/orders/${orderId}`, { replace: true });
      } else {
        navigate(`/customer/payment/${quote.id}`, { replace: true });
      }
    } catch (err) {
      toast({ kind: 'error', title: te(getApiErrorMessage(err)) });
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  return (
    <PageTransition>
      <div className="mx-auto w-full max-w-6xl space-y-6">
        <div className="flex items-center justify-between">
          <BackButton fallback="/customer/request/history" />
          {quote.roomId ? (
            <Button asChild variant="outline" size="sm" className="border-slate-200">
              <Link to={`/customer/chat/${quote.roomId}?repairRequestId=${quote.requestId}`} className="inline-flex items-center gap-1.5">
                <MessageSquare className="h-4 w-4 text-copper-600" />
                <span>{t('quote.backChat')}</span>
              </Link>
            </Button>
          ) : null}
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-copper-600">
            {t('quote.title')}
          </span>
          <h1 className="mt-1 text-2xl font-bold text-navy-800 sm:text-3xl">
            {t('quote.detailTitle')}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {t('quote.pageDesc')}
          </p>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(20rem,0.85fr)]">
          <main className="min-w-0 space-y-6">
            <QuotationCard quote={quote} />
          </main>

          <aside className="min-w-0 space-y-6">
            {awaiting ? (
              <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />
                  <div>
                    <h2 className="text-base font-bold text-navy-800">{t('quote.summary')}</h2>
                    <span className="text-xs text-emerald-600 font-medium">{t('quote.escrowGuarantee')}</span>
                  </div>
                </div>

                <dl className="divide-y divide-slate-100 text-sm">
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-slate-600 font-medium">{t('quote.deposit')}</dt>
                    <dd className="shrink-0 font-bold text-copper-600 text-base">{vnd(split.depositAmount)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-slate-600">{t('quote.remainingDirect')}</dt>
                    <dd className="shrink-0 font-semibold text-navy-800">{vnd(split.remainingAmount)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-slate-500 text-xs">{t('quote.platformFee')}</dt>
                    <dd className="shrink-0 font-medium text-slate-700 text-xs">{vnd(split.platformFee)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-slate-500 text-xs">{t('quote.contractorHold')}</dt>
                    <dd className="shrink-0 font-medium text-slate-700 text-xs">{vnd(split.contractorHold)}</dd>
                  </div>
                </dl>

                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs leading-relaxed text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                  <span>{t('quote.cancelDepositWarning')}</span>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs leading-5 text-slate-700">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-copper-600 focus:ring-copper-500"
                    checked={termsOk}
                    onChange={(e) => setTermsOk(e.target.checked)}
                  />
                  <span className="font-medium select-none">{t('quote.terms')}</span>
                </label>

                <div className="space-y-2 pt-2">
                  <Button
                    className="w-full justify-center shadow-xs text-sm font-semibold"
                    variant="copper"
                    disabled={busy || !termsOk}
                    onClick={() => setConfirm('accept')}
                  >
                    <CheckCircle2 className="h-4 w-4 mr-1.5" />
                    {t('quote.accept')}
                  </Button>
                  <Button
                    className="w-full justify-center border-slate-200 text-slate-600 hover:bg-slate-50 text-sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setConfirm('reject')}
                  >
                    {t('quote.reject')}
                  </Button>
                </div>

                <div className="border-t border-slate-100 pt-4">
                  <label htmlFor="modify" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('quote.modifyLabel')}
                  </label>
                  <Input
                    id="modify"
                    placeholder={t('quote.modifyPh')}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <Button
                    className="mt-2.5 w-full border-slate-200 text-xs"
                    variant="outline"
                    disabled={busy || note.trim().length < 4}
                    onClick={() => void act(() => quotationApi.requestModify(quote.id, note), t('quote.sendModify'))}
                  >
                    {t('quote.sendModify')}
                  </Button>
                </div>
              </section>
            ) : null}

            {quote.modificationNote ? (
              <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs text-xs leading-relaxed text-slate-600">
                <span className="font-semibold text-slate-800 block mb-1">{t('quote.revisionNotes')}</span>
                {t('quote.lastNote', { note: quote.modificationNote })}
              </div>
            ) : null}

            {quote.status === 'ACCEPTED' ? (
              isDepositPaid ? (
                <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 shadow-xs space-y-4">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                    <h3 className="font-bold text-emerald-950 text-base">{t('quote.depositPaidTitle')}</h3>
                  </div>
                  <p className="text-xs text-emerald-900 leading-relaxed">
                    {t('quote.depositPaidDesc')}
                  </p>

                  <div className="border-t border-emerald-200/80 pt-3 space-y-2">
                    <div className="flex items-center justify-between text-xs sm:text-sm">
                      <span className="text-slate-600">{t('quote.orderTotalValue')}</span>
                      <span className="font-bold text-navy-900">{vnd(quote.totalCost)}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs sm:text-sm">
                      <span className="text-slate-600">{t('quote.depositPaidAmount')}</span>
                      <span className="font-bold text-emerald-600">{vnd(split.depositAmount)}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs sm:text-sm">
                      <span className="text-slate-600">{t('quote.remainingAmount')}</span>
                      <span className="font-bold text-navy-900">{vnd(split.remainingAmount)}</span>
                    </div>
                  </div>

                  <Button
                    asChild
                    className="w-full shadow-xs justify-center font-medium"
                    variant="copper"
                  >
                    <Link
                      to={linkedOrderId ? `/customer/orders/${linkedOrderId}` : '/customer/orders'}
                      className="inline-flex items-center justify-center gap-1.5"
                    >
                      <FileText className="h-4 w-4" />
                      <span>{t('quote.viewOrderDetails')}</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </Button>
                </section>
              ) : (
                <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 shadow-xs space-y-4">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    <h3 className="font-bold text-emerald-950">{t('feedback.quoteAccepted')}</h3>
                  </div>
                  <p className="text-xs text-emerald-900 leading-relaxed">{t('quote.acceptedHint')}</p>

                  {quote.depositPayment?.status === 'PENDING' ? (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3 text-xs text-blue-900 leading-relaxed">
                      {t('quote.depositPaymentPending')}
                    </div>
                  ) : quote.depositPayment?.status === 'FAILED' ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 leading-relaxed">
                      {t('quote.depositPaymentFailed')}
                    </div>
                  ) : null}

                  <Button
                    className="w-full shadow-xs"
                    variant="copper"
                    loading={busy}
                    disabled={busy}
                    onClick={() => void goToDeposit()}
                  >
                    {t('quote.continueDeposit')}
                  </Button>
                </section>
              )
            ) : !awaiting ? (
              <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs text-xs text-slate-500">
                {t('quote.statusLine', { status: labeled(t, 'status', quote.status) })}
              </div>
            ) : null}
          </aside>
        </div>
      </div>

      <ConfirmModal
        open={confirm === 'accept'}
        title={t('quote.accept')}
        description={t('quote.acceptBody')}
        busy={busy}
        onOpenChange={(open) => !open && setConfirm(null)}
        onConfirm={() => void goToDeposit()}
      />
      <ConfirmModal
        open={confirm === 'reject'}
        title={t('quote.reject')}
        tone="danger"
        busy={busy}
        onOpenChange={(open) => !open && setConfirm(null)}
        onConfirm={() => void act(() => quotationApi.reject(quote.id), t('feedback.quoteRejected'))}
      />
    </PageTransition>
  );
}
