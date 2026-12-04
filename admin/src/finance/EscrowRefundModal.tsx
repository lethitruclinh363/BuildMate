import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, AlertTriangle, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/Button';
import { TextArea } from '@/components/Input';
import { Badge } from '@/components/Badge';
import { vnd } from '@/lib/utils';

export interface EscrowRowData {
  orderId: string;
  orderCode?: string | null;
  customerId: string;
  customerName?: string | null;
  contractorId: string;
  contractorName?: string | null;
  quoteTotal: number;
  depositAmount: number;
  paymentId?: string;
  paymentStatus: string;
  escrowStatus: string;
  cancelReason?: string | null;
  complaint?: {
    id: string;
    reason: string;
    status: string;
    adminNote?: string | null;
    decision?: string | null;
    isApproved?: boolean;
  } | null;
  actions: {
    canPayout: boolean;
    canRefund: boolean;
    hasApprovedComplaint?: boolean;
  };
}

interface EscrowRefundModalProps {
  open: boolean;
  row: EscrowRowData | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (orderId: string, reason: string) => Promise<void>;
}

export function EscrowRefundModal({ open, row, busy, onClose, onConfirm }: EscrowRefundModalProps) {
  const { t } = useTranslation();
  const [adminNote, setAdminNote] = useState('');

  useEffect(() => {
    if (open && row) {
      const defaultReason = row.complaint
        ? `${t('adminComplaints.btnApproveCancellation')}: ${row.complaint.reason}`
        : row.cancelReason
          ? `${t('escrow.cancelLead')} ${row.cancelReason}`
          : t('escrow.mockRefundDefaultReason');
      setAdminNote(defaultReason);
    }
  }, [open, row, t]);

  if (!open || !row) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    await onConfirm(row.orderId, adminNote.trim() || t('escrow.mockRefundDefaultReason'));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-200/80 animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-headline"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h3 id="modal-headline" className="font-display text-lg font-bold text-[#173B4F]">
              {t('escrow.refundModalTitle')}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('escrow.refundModalSubtitle')}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Transaction Summary Card */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
              <span className="font-medium text-slate-500">{t('escrow.fieldOrderCode')}</span>
              <span className="font-mono font-bold text-[#173B4F]">{row.orderCode || row.orderId}</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <span className="text-slate-500">{t('escrow.fieldCustomer')}</span>
                <p className="font-semibold text-slate-800 truncate">{row.customerName || row.customerId.slice(-6)}</p>
              </div>
              <div>
                <span className="text-slate-500">{t('escrow.fieldContractor')}</span>
                <p className="font-semibold text-slate-800 truncate">{row.contractorName || row.contractorId.slice(-6)}</p>
              </div>
              <div>
                <span className="text-slate-500">{t('escrow.fieldContractTotal')}</span>
                <p className="font-semibold text-slate-800">{vnd(row.quoteTotal)}</p>
              </div>
              <div>
                <span className="text-slate-500">{t('escrow.fieldDepositAmount')}</span>
                <p className="font-semibold text-amber-700">{vnd(row.depositAmount)}</p>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between">
              <span className="font-medium text-slate-700">{t('escrow.fieldRefundAmount')}</span>
              <span className="font-display text-base font-bold text-emerald-700">
                {vnd(row.depositAmount)} <span className="text-[11px] font-normal text-emerald-600">{t('escrow.fullRefund100')}</span>
              </span>
            </div>

            {/* Approval Decision Badge */}
            <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between">
              <span className="text-slate-500">{t('escrow.fieldApprovalDecision')}</span>
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <Badge tone="success">{t('escrow.decisionApprovedBadge')}</Badge>
              </div>
            </div>

            {(row.complaint?.reason || row.cancelReason) ? (
              <div className="pt-1.5 text-slate-600">
                <span className="font-medium text-slate-700">{t('escrow.fieldComplaintReason')} </span>
                <span>{row.complaint?.reason || row.cancelReason}</span>
              </div>
            ) : null}
          </div>

          {/* Warning notice */}
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 leading-relaxed">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <span>
              <strong>{t('escrow.simulationNoticeTitle')}</strong> {t('escrow.simulationNoticeDesc')}
            </span>
          </div>

          {/* Admin Note Input */}
          <div className="space-y-1">
            <TextArea
              label={t('escrow.noteLabel')}
              value={adminNote}
              onChange={setAdminNote}
              rows={2}
              placeholder={t('escrow.notePlaceholder')}
            />
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
              className="border-slate-300 text-slate-700 hover:bg-slate-50"
            >
              {t('usersPage.btnCancel')}
            </Button>
            <Button
              type="submit"
              loading={busy}
              disabled={busy}
              className="bg-[#C8622A] hover:bg-[#B85D19] text-white font-medium px-5"
            >
              {t('escrow.btnConfirmRefund')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
