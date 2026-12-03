import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Landmark } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAsync } from '@/hooks/useAsync';
import { adminApi } from '@/services/admin.api';
import { Badge } from '@/components/Badge';
import { Button } from '@/components/Button';
import { DataTable } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { PageHeader } from '@/components/PageHeader';
import { Spinner } from '@/components/Spinner';
import { StatCard } from '@/components/StatCard';
import { AdminPagination } from '@/components/AdminPagination';
import { complaintStatusLabel, formatDate, orderStatusLabel, vnd } from '@/lib/utils';
import { getApiErrorMessage } from '@/services/api';
import { useToastStore } from '@/stores/toast.store';
import { EscrowRefundModal, type EscrowRowData } from './EscrowRefundModal';
import { EscrowReleaseModal, type EscrowReleaseTarget } from './EscrowReleaseModal';

export function EscrowPage() {
  const { t } = useTranslation();
  const push = useToastStore((s) => s.push);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'CONNECTION_FEES' | 'COMPLETED' | 'CANCELLED' | 'REFUNDED' | 'HELD_FROZEN'>('ALL');
  const [feeStatus, setFeeStatus] = useState<'ALL' | 'RECORDED' | 'PENDING' | 'REVERSED'>('ALL');
  const [selectedRefundRow, setSelectedRefundRow] = useState<EscrowRowData | null>(null);
  const [selectedReleaseRow, setSelectedReleaseRow] = useState<EscrowReleaseTarget | null>(null);

  const { data, loading, error, reload } = useAsync(async () => {
    const [ledger, rows] = await Promise.all([
      adminApi.financeSummary(),
      adminApi.listEscrows({
        page,
        limit,
        status: filter !== 'ALL' ? filter : undefined,
        feeStatus: filter === 'CONNECTION_FEES' && feeStatus !== 'ALL' ? feeStatus : undefined,
      }),
    ]);
    return { ledger, rows };
  }, [page, limit, filter, feeStatus], `admin-escrow-${page}-${limit}-${filter}-${feeStatus}`);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorState body={error || undefined} onRetry={reload} />;

  const { ledger, rows } = data;
  const filteredRows = rows;

  const handleOpenReleaseModal = (row: typeof rows[0]) => {
    const deposit = row.depositAmount || Math.round(row.quoteTotal * 0.15);
    const platformFee = row.platformFee || Math.round(row.quoteTotal * 0.10);
    const hold = row.contractorHold || (deposit - platformFee);
    setSelectedReleaseRow({
      orderId: row.orderId,
      orderCode: row.orderCode || row.orderId,
      contractorName: row.contractorName || row.contractorId,
      quoteTotal: row.quoteTotal,
      depositAmount: deposit,
      holdAmount: hold,
    });
  };

  const handleConfirmRelease = async (orderId: string) => {
    setBusy(`payout-${orderId}`);
    try {
      await adminApi.settleEscrow(orderId);
      push('success', t('escrow.releaseSuccessToast', 'Đã ghi nhận giải ngân 5% giá trị đơn hàng cho đội thợ thành công.'));
      setSelectedReleaseRow(null);
      await reload();
    } catch (err) {
      push('error', getApiErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const handleOpenRefundModal = (row: typeof rows[0]) => {
    setSelectedRefundRow(row as unknown as EscrowRowData);
  };

  const handleConfirmRefund = async (orderId: string, finalReason: string) => {
    setBusy(`refund-${orderId}`);
    try {
      await adminApi.refundEscrow(orderId, finalReason);
      push('success', t('escrow.refundSuccessToast'));
      setSelectedRefundRow(null);
      await reload();
    } catch (err) {
      push('error', getApiErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <PageHeader eyebrow={t('pages.finance')} title={t('pages.escrowTitle')} description={t('pages.escrowDesc')} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t('escrow.capturedDepositStat')} value={vnd(ledger.capturedDeposit)} />
        <StatCard
          label={t('escrow.feeTotalStat')}
          value={<span className="text-emerald-700">{vnd(ledger.platformFeeTotal || ledger.platformFeePosted || 0)}</span>}
          hint={t('escrow.platformRevenueHint', {
            completed: vnd(ledger.platformFeeCompleted || 0),
            cancelled: vnd(ledger.platformFeeCancelled || 0),
          })}
        />
        <StatCard label={t('escrow.contractorHoldStat')} value={vnd(ledger.contractorHoldTotal || 0)} />
        <StatCard label={t('escrow.pendingConnectionFeesStat')} value={vnd(ledger.pendingConnectionFees || 0)} />
        <StatCard label={t('escrow.heldAmountStat')} value={vnd(ledger.heldAmount)} />
        <StatCard label={t('escrow.disputedAmountStat')} value={vnd(ledger.disputedAmount)} />
        <StatCard label={t('escrow.simulatedRefundStat')} value={vnd(ledger.simulatedRefundTotal || ledger.refundedAmount)} />
        <StatCard label={t('escrow.paidOutAmountStat')} value={vnd(ledger.paidOutAmount || 0)} />
      </div>

      <div className="mb-6 rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-xs text-sky-900 leading-relaxed shadow-sm">
        <p className="font-semibold text-sky-950">{t('escrow.bannerTitle')}</p>
        <div className="mt-1.5 grid gap-1 sm:grid-cols-3">
          <p>• <span className="font-medium">{t('escrow.bannerRule1Title')}</span> {t('escrow.bannerRule1Desc')}</p>
          <p>• <span className="font-medium">{t('escrow.bannerRule2Title')}</span> {t('escrow.bannerRule2Desc')}</p>
          <p>• <span className="font-medium">{t('escrow.bannerRule3Title')}</span> {t('escrow.bannerRule3Desc')}</p>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        <button
          type="button"
          className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${filter === 'ALL' ? 'bg-[#173B4F] text-white shadow-sm' : 'bg-white text-[#526477] border border-[#E1E7ED] hover:bg-slate-50'}`}
          onClick={() => { setFilter('ALL'); setPage(1); }}
        >
          {t('common.all')}
        </button>
        <button
          type="button"
          className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${filter === 'CONNECTION_FEES' ? 'bg-[#173B4F] text-white shadow-sm' : 'bg-white text-[#526477] border border-[#E1E7ED] hover:bg-slate-50'}`}
          onClick={() => { setFilter('CONNECTION_FEES'); setPage(1); }}
        >
          {t('escrow.tabConnectionFees')}
        </button>
        <button
          type="button"
          className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${filter === 'COMPLETED' ? 'bg-[#173B4F] text-white shadow-sm' : 'bg-white text-[#526477] border border-[#E1E7ED] hover:bg-slate-50'}`}
          onClick={() => { setFilter('COMPLETED'); setPage(1); }}
        >
          {t('escrow.tabCompleted')}
        </button>
        <button
          type="button"
          className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${filter === 'CANCELLED' ? 'bg-[#173B4F] text-white shadow-sm' : 'bg-white text-[#526477] border border-[#E1E7ED] hover:bg-slate-50'}`}
          onClick={() => { setFilter('CANCELLED'); setPage(1); }}
        >
          {t('escrow.tabCancelled')}
        </button>
        <button
          type="button"
          className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${filter === 'REFUNDED' ? 'bg-[#173B4F] text-white shadow-sm' : 'bg-white text-[#526477] border border-[#E1E7ED] hover:bg-slate-50'}`}
          onClick={() => { setFilter('REFUNDED'); setPage(1); }}
        >
          {t('escrow.tabRefunded')}
        </button>
        <button
          type="button"
          className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${filter === 'HELD_FROZEN' ? 'bg-[#173B4F] text-white shadow-sm' : 'bg-white text-[#526477] border border-[#E1E7ED] hover:bg-slate-50'}`}
          onClick={() => { setFilter('HELD_FROZEN'); setPage(1); }}
        >
          {t('escrow.tabHeldFrozen')}
        </button>
      </div>

      {filter === 'CONNECTION_FEES' ? (
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            className={`rounded-md px-2.5 py-1 font-medium transition-colors ${feeStatus === 'ALL' ? 'bg-[#2B6280] text-white' : 'bg-white text-[#526477] border border-[#E1E7ED] hover:bg-slate-50'}`}
            onClick={() => { setFeeStatus('ALL'); setPage(1); }}
          >
            {t('common.all')}
          </button>
          <button
            type="button"
            className={`rounded-md px-2.5 py-1 font-medium transition-colors ${feeStatus === 'RECORDED' ? 'bg-emerald-700 text-white' : 'bg-white text-[#526477] border border-[#E1E7ED] hover:bg-slate-50'}`}
            onClick={() => { setFeeStatus('RECORDED'); setPage(1); }}
          >
            {t('escrow.feeStatusRecorded')} ({ledger.connectionFeesRecordedCount || 0})
          </button>
          <button
            type="button"
            className={`rounded-md px-2.5 py-1 font-medium transition-colors ${feeStatus === 'PENDING' ? 'bg-amber-600 text-white' : 'bg-white text-[#526477] border border-[#E1E7ED] hover:bg-slate-50'}`}
            onClick={() => { setFeeStatus('PENDING'); setPage(1); }}
          >
            {t('escrow.feeStatusPending')} ({ledger.connectionFeesPendingCount || 0})
          </button>
          <button
            type="button"
            className={`rounded-md px-2.5 py-1 font-medium transition-colors ${feeStatus === 'REVERSED' ? 'bg-red-700 text-white' : 'bg-white text-[#526477] border border-[#E1E7ED] hover:bg-slate-50'}`}
            onClick={() => { setFeeStatus('REVERSED'); setPage(1); }}
          >
            {t('escrow.feeStatusReversed')} ({ledger.connectionFeesReversedCount || 0})
          </button>
        </div>
      ) : null}

      {filter === 'CONNECTION_FEES' ? (
        <DataTable
          columns={[
            t('escrow.colFeeOrderCode'),
            t('escrow.colFeeCustomer'),
            t('escrow.colFeeContractor'),
            t('escrow.colFeeOrderTotal'),
            t('escrow.colFeeDeposit15'),
            t('escrow.colFeeConnection10'),
            t('escrow.colFeePayout5'),
            t('escrow.colFeeStatus'),
            t('escrow.colFeeRecordedDate'),
            t('escrow.colFeeViewDetails'),
          ]}
          empty={<EmptyState icon={<Landmark className="h-5 w-5" />} title={t('escrow.emptyConnectionFees')} />}
          rows={filteredRows.map((row) => {
            const feeStatusValue = row.connectionFeeStatus || (row.commissionStatus === 'POSTED' ? 'RECORDED' : row.commissionStatus === 'REVERSED' ? 'REVERSED' : 'PENDING');
            const displayFeeAmount = feeStatusValue === 'RECORDED' ? (row.recordedPlatformFee ?? row.platformFee) : (row.connectionFeeAmount ?? row.platformFee);
            return [
              <Link key={`${row.orderId}-fcode`} to={`/orders/${row.orderId}`} className="font-semibold text-[#2B6280] hover:text-[#173B4F] hover:underline">
                {row.orderCode || row.orderId}
              </Link>,
              <span key={`${row.orderId}-fcust`} className="text-xs font-medium text-[#16283C]">
                {row.customerName || row.customerId.slice(-6)}
              </span>,
              <span key={`${row.orderId}-fcont`} className="text-xs text-[#526477]">
                {row.contractorName || row.contractorId.slice(-6)}
              </span>,
              <span key={`${row.orderId}-ftot`} className="text-xs font-semibold text-[#16283C]">{vnd(row.quoteTotal)}</span>,
              <span key={`${row.orderId}-fdep`} className="text-xs text-[#526477]">{vnd(row.depositAmount)}</span>,
              <span key={`${row.orderId}-ffee`} className={`text-xs font-semibold ${feeStatusValue === 'RECORDED' ? 'text-emerald-700' : feeStatusValue === 'REVERSED' ? 'text-red-600 line-through' : 'text-[#16283C]'}`}>
                {vnd(displayFeeAmount)}
              </span>,
              <span key={`${row.orderId}-fhold`} className="text-xs text-[#526477]">{vnd(row.contractorHold)}</span>,
              <Badge
                key={`${row.orderId}-fst`}
                tone={feeStatusValue === 'RECORDED' ? 'success' : feeStatusValue === 'REVERSED' ? 'danger' : 'warn'}
              >
                {feeStatusValue === 'RECORDED'
                  ? t('escrow.feeStatusRecorded')
                  : feeStatusValue === 'REVERSED'
                    ? t('escrow.feeStatusReversed')
                    : t('escrow.feeStatusPending')}
              </Badge>,
              <span key={`${row.orderId}-fdt`} className="text-xs text-[#526477]">
                {feeStatusValue === 'RECORDED' && (row.connectionFeeRecordedAt || row.settledAt)
                  ? formatDate(row.connectionFeeRecordedAt || row.settledAt || '')
                  : t('escrow.notRecordedYet')}
              </span>,
              <Link key={`${row.orderId}-fview`} to={`/orders/${row.orderId}`} className="text-xs font-semibold text-[#2B6280] hover:text-[#173B4F] hover:underline">
                {t('escrow.viewDetails')}
              </Link>,
            ];
          })}
        />
      ) : (
        <DataTable
          columns={[
            t('pages.code'),
            t('escrow.colCustomerContractor'),
            t('escrow.colQuoteDeposit'),
            t('escrow.colRevenueSettlement'),
            t('pages.escrowStatus'),
            t('escrow.colDisputeCancel'),
            t('pages.status'),
            t('escrow.colActionsRefundPayout'),
          ]}
          empty={<EmptyState icon={<Landmark className="h-5 w-5" />} title={t('pages.noEscrow')} />}
          rows={filteredRows.map((row) => [
            <div key={`${row.orderId}-code`} className="space-y-0.5">
              <Link to={`/orders/${row.orderId}`} className="font-semibold text-[#2B6280] hover:text-[#173B4F] hover:underline">
                {row.orderCode || row.orderId}
              </Link>
            </div>,
            <div key={`${row.orderId}-parties`} className="text-xs space-y-0.5">
              <p className="font-medium text-[#16283C]">
                <span className="text-[#526477]">{t('escrow.customerLead')}</span> {row.customerName || row.customerId.slice(-6)}
              </p>
              <p className="text-[#526477]">
                <span>{t('escrow.contractorLead')}</span> {row.contractorName || row.contractorId.slice(-6)}
              </p>
            </div>,
            <div key={`${row.orderId}-money`} className="text-xs space-y-0.5">
              <p className="font-semibold text-[#16283C]">{vnd(row.quoteTotal)}</p>
              <p className="text-amber-700 font-medium">{t('escrow.depositLead')} {vnd(row.depositAmount)}</p>
            </div>,
            <div key={`${row.orderId}-source`} className="space-y-1">
              <Badge tone={row.revenueSource === 'COMPLETED' ? 'success' : row.revenueSource === 'CANCELLED' ? 'warn' : 'navy'}>
                {row.revenueSource === 'COMPLETED'
                  ? t('escrow.revenueCompleted')
                  : row.revenueSource === 'CANCELLED'
                    ? t('escrow.revenueCancelled')
                    : t('escrow.revenueUnsettled')}
              </Badge>
              {row.commissionStatus === 'REVERSED' ? (
                <p className="text-[11px] text-red-600 font-medium">{t('escrow.commissionReversed')}</p>
              ) : row.commissionStatus === 'POSTED' ? (
                <p className="text-[11px] text-emerald-700 font-medium">{t('escrow.platformFeeLead')} {vnd(row.recordedPlatformFee ?? row.platformFee)}</p>
              ) : null}
            </div>,
            <div key={`${row.orderId}-escrow`} className="space-y-1">
              <Badge tone={row.escrowStatus === 'REFUNDED' ? 'navy' : row.escrowStatus === 'HELD' ? 'success' : row.escrowStatus === 'FROZEN' ? 'warn' : 'danger'}>
                {t(`escrowStatus.${row.escrowStatus}`, row.escrowStatus)}
              </Badge>
              {row.escrowStatus === 'REFUNDED' ? (
                <p className="text-[11px] text-emerald-700 font-medium">{t('escrow.refundedLead')} {vnd(row.refundedAmount || row.depositAmount)}</p>
              ) : null}
            </div>,
            <div key={`${row.orderId}-dispute`} className="text-xs max-w-xs space-y-0.5">
              {row.cancelReason ? (
                <p className="text-red-700 line-clamp-2">
                  <span className="font-semibold">{t('escrow.cancelLead')}</span> {row.cancelReason}
                </p>
              ) : null}
              {row.complaint ? (
                <p className="text-amber-800 line-clamp-2">
                  <span className="font-semibold">{t('escrow.complaintLead')}</span> {row.complaint.reason} ({complaintStatusLabel(row.complaint.status)})
                  {row.complaint.adminNote ? ` — ${row.complaint.adminNote}` : ''}
                </p>
              ) : null}
              {!row.cancelReason && !row.complaint ? <span className="text-[#94A3B8]">—</span> : null}
            </div>,
            <span key={`${row.orderId}-work`} className="text-xs text-[#526477]">{row.workStatus ? orderStatusLabel(row.workStatus) : '—'}</span>,
            <div key={`${row.orderId}-a`} className="flex flex-wrap gap-1.5 items-center">
              {row.actions.canPayout ? (
                <Button
                  variant="primary"
                  className="px-2.5 py-1 text-xs"
                  disabled={Boolean(busy)}
                  onClick={() => handleOpenReleaseModal(row)}
                >
                  {t('pages.payout10')}
                </Button>
              ) : null}
              {row.payoutStatus === 'PAID' || row.escrowStatus === 'RELEASED' ? (
                <Button
                  variant="outline"
                  className="px-2.5 py-1 text-xs bg-emerald-50 text-emerald-700 border-emerald-200 cursor-not-allowed opacity-90 shadow-none"
                  disabled
                >
                  {t('escrow.alreadyPaidOut', 'Đã giải ngân')}
                </Button>
              ) : null}
              {row.actions.canRefund && row.escrowStatus !== 'REFUNDED' && row.escrowStatus !== 'RELEASED' ? (
                <Button
                  variant="danger"
                  className="px-2.5 py-1 text-xs"
                  disabled={Boolean(busy)}
                  onClick={() => handleOpenRefundModal(row)}
                >
                  {t('escrow.btnConfirmRefund')}
                </Button>
              ) : null}
              {row.escrowStatus === 'REFUNDED' ? (
                <span className="text-xs font-medium text-emerald-700">{t('escrow.refundSimulatedSuccess')}</span>
              ) : null}
              {!row.actions.canRefund && row.openComplaint && row.escrowStatus !== 'REFUNDED' ? (
                <Link
                  to={`/complaints/${row.complaint?.id}`}
                  className="text-xs font-medium text-amber-700 underline hover:text-amber-900"
                >
                  {t('escrow.awaitingComplaintApproval')}
                </Link>
              ) : null}
            </div>,
          ])}
        />
      )}

      {(rows as any).pagination && ((rows as any).pagination.totalPages > 1 || ((rows as any).pagination.total || 0) > limit) ? (
        <AdminPagination
          page={page}
          totalPages={(rows as any).pagination.totalPages}
          total={(rows as any).pagination.total}
          limit={limit}
          onPageChange={setPage}
          onLimitChange={(newLimit) => {
            setLimit(newLimit);
            setPage(1);
          }}
        />
      ) : null}

      <EscrowRefundModal
        open={Boolean(selectedRefundRow)}
        row={selectedRefundRow}
        busy={Boolean(busy && busy.startsWith('refund-'))}
        onClose={() => setSelectedRefundRow(null)}
        onConfirm={handleConfirmRefund}
      />

      <EscrowReleaseModal
        open={Boolean(selectedReleaseRow)}
        target={selectedReleaseRow}
        busy={Boolean(busy && busy.startsWith('payout-'))}
        onClose={() => setSelectedReleaseRow(null)}
        onConfirm={handleConfirmRelease}
      />
    </div>
  );
}
