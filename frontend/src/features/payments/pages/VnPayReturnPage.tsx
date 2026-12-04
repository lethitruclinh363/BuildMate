import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { PageTransition } from '@/components/motion/PageTransition';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { vnd } from '@/lib/partner-api';
import { useI18n } from '@/locales';
import { paymentApi } from '../services/payment.api';
import type { VnPayReturnResult } from '../types/payment.types';

export function VnPayReturnPage() {
  const { t } = useI18n();
  const location = useLocation();
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<VnPayReturnResult | null>(null);
  const [pollCount, setPollCount] = useState(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const checkStatus = async () => {
    try {
      const res = await paymentApi.vnpayReturn(location.search);
      const data = res.data.data;
      setResult(data);

      // If success but IPN has not captured it as PAID yet, poll up to 5 times
      if (data?.success && !data?.isPaid && pollCount < 5) {
        timerRef.current = setTimeout(() => {
          setPollCount((prev) => prev + 1);
        }, 3000);
      }
    } catch (err: any) {
      setResult({
        success: false,
        message: err?.response?.data?.message || t('pay.vnpayNoUrl'),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkStatus();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [location.search, pollCount]);

  if (loading) {
    return <DashboardSkeleton />;
  }

  const isSuccessAndPaid = Boolean(result?.success && (result?.isPaid || result?.payment?.status === 'PAID'));
  const isPendingIpn = Boolean(result?.success && !isSuccessAndPaid);
  const responseCode = result?.responseCode || '';
  const localizedVnpayError = responseCode ? t(`pay.vnpayErrors.${responseCode}`) : '';
  const errorMessage =
    (localizedVnpayError && !localizedVnpayError.startsWith('pay.vnpayErrors') ? localizedVnpayError : '') ||
    result?.message ||
    t('pay.vnpayErrors.default');

  const backUrl = result?.quotationId
    ? `/customer/payment/${result.quotationId}`
    : result?.orderId
    ? `/customer/payment/${result.orderId}`
    : '/customer/orders';

  return (
    <PageTransition>
      <PageHeader
        eyebrow={t('pay.vnpayReturnEyebrow')}
        title={t('pay.vnpayReturnTitle')}
        description={t('pay.vnpayReturnDesc')}
      />

      <div className="mx-auto max-w-2xl space-y-6">
        {isSuccessAndPaid ? (
          <Card hover={false} className="border-emerald-200 bg-emerald-50/30">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>

              <h2 className="mt-4 font-display text-2xl text-navy-800">
                {t('pay.vnpaySuccessTitle')}
              </h2>
              <p className="mt-2 text-sm text-ink-600">
                {t('pay.vnpaySuccessDesc')}
              </p>

              <dl className="mt-6 w-full divide-y divide-emerald-100 rounded-xl bg-white p-4 text-left shadow-sm">
                <div className="flex justify-between py-2.5 text-sm">
                  <dt className="text-ink-500">{t('pay.vnpayTxnCode')}</dt>
                  <dd className="font-mono font-medium text-navy-800">
                    {result?.payment?.transactionCode || '—'}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5 text-sm">
                  <dt className="text-ink-500">{t('pay.vnpayAmount')}</dt>
                  <dd className="font-semibold text-copper-600">
                    {vnd(result?.payment?.amount || 0)}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5 text-sm">
                  <dt className="text-ink-500">{t('pay.vnpayMethod')}</dt>
                  <dd className="font-medium text-navy-800">{t('pay.vnpayGatewayLabel')}</dd>
                </div>
                <div className="flex justify-between py-2.5 text-sm">
                  <dt className="text-ink-500">{t('pay.vnpayDepositStatus')}</dt>
                  <dd className="font-medium text-emerald-600">{t('pay.vnpayDepositPaid')}</dd>
                </div>
              </dl>

              <div className="mt-6 flex flex-wrap justify-center gap-3">
                {result?.orderId ? (
                  <Button asChild variant="copper">
                    <Link to={`/customer/orders/${result.orderId}`}>
                      {t('pay.vnpayViewOrder')}
                    </Link>
                  </Button>
                ) : (
                  <Button asChild variant="copper">
                    <Link to="/customer/orders">{t('pay.vnpayOrderList')}</Link>
                  </Button>
                )}
              </div>
            </div>
          </Card>
        ) : isPendingIpn ? (
          <Card hover={false} className="border-amber-200 bg-amber-50/30">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                <svg className="h-8 w-8 animate-spin" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                </svg>
              </div>

              <h2 className="mt-4 font-display text-2xl text-navy-800">
                {t('pay.vnpayWaitingTitle')}
              </h2>
              <p className="mt-2 text-sm text-ink-600">
                {t('pay.vnpayWaitingDesc')}
              </p>

              <div className="mt-6 flex gap-3">
                <Button
                  variant="copper"
                  onClick={() => {
                    setLoading(true);
                    checkStatus();
                  }}
                >
                  {t('pay.vnpayRefresh')}
                </Button>
                <Button asChild variant="ghost">
                  <Link to={backUrl}>{t('pay.vnpayBack')}</Link>
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <Card hover={false} className="border-red-200 bg-red-50/30">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-100 text-red-600">
                <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </div>

              <h2 className="mt-4 font-display text-2xl text-navy-800">
                {t('pay.vnpayFailTitle')}
              </h2>
              <p className="mt-2 text-sm text-red-600">{errorMessage}</p>

              {responseCode ? (
                <p className="mt-1 text-xs text-ink-400">
                  {t('pay.vnpayResponseCode', { code: responseCode })}
                </p>
              ) : null}

              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Button asChild variant="copper">
                  <Link to={backUrl}>{t('pay.vnpayRetry')}</Link>
                </Button>
                <Button asChild variant="ghost">
                  <Link to="/customer/orders">{t('pay.vnpayBackToOrders')}</Link>
                </Button>
              </div>
            </div>
          </Card>
        )}
      </div>
    </PageTransition>
  );
}
