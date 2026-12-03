import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Landmark } from 'lucide-react';
import { Button } from '@/components/Button';
import { vnd } from '@/lib/utils';

export interface EscrowReleaseTarget {
  orderId: string;
  orderCode?: string | null;
  contractorName?: string | null;
  quoteTotal: number;
  depositAmount?: number;
  holdAmount?: number;
}

interface EscrowReleaseModalProps {
  open: boolean;
  target: EscrowReleaseTarget | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (orderId: string) => Promise<void>;
}

export function EscrowReleaseModal({ open, target, busy, onClose, onConfirm }: EscrowReleaseModalProps) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, busy, onClose]);

  if (!open || !target) return null;

  const quoteTotal = Number(target.quoteTotal || 0);
  const depositAmount = target.depositAmount ?? Math.round(quoteTotal * 0.15);
  const platformFee = Math.round(quoteTotal * 0.10);
  const holdAmount = target.holdAmount ?? (quoteTotal > 0 ? (depositAmount - platformFee) : Math.round(depositAmount / 3));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    await onConfirm(target.orderId);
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
        aria-labelledby="release-modal-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#173B4F]/10 text-[#173B4F]">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <h3 id="release-modal-title" className="font-display text-lg font-bold text-[#173B4F]">
                {t('escrow.releaseModalTitle', 'Xác nhận giải ngân')}
              </h3>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
            aria-label={t('common.cancel', 'Hủy')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form / Body */}
        <form onSubmit={handleSubmit}>
          <div className="p-6 space-y-4">
            {/* Confirmation Question */}
            <p className="text-sm text-slate-700 leading-relaxed">
              {t(
                'escrow.releaseModalQuestion',
                'Bạn có chắc chắn muốn ghi nhận giải ngân 5% giá trị đơn hàng cho đội thợ của đơn hàng này không?'
              )}
            </p>

            {/* Information Summary Card */}
            <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 space-y-2.5 text-sm">
              <div className="flex justify-between items-center py-0.5">
                <span className="text-slate-500 font-medium">
                  {t('escrow.releaseOrderCode', 'Mã đơn hàng')}
                </span>
                <span className="font-semibold text-[#173B4F]">
                  {target.orderCode || target.orderId}
                </span>
              </div>

              <div className="flex justify-between items-center py-0.5 border-t border-slate-200/60 pt-2">
                <span className="text-slate-500 font-medium">
                  {t('escrow.releaseContractor', 'Tên đội thợ')}
                </span>
                <span className="font-semibold text-slate-900">
                  {target.contractorName || '—'}
                </span>
              </div>

              <div className="flex justify-between items-center py-0.5 border-t border-slate-200/60 pt-2">
                <span className="text-slate-500 font-medium">
                  {t('escrow.releaseQuoteTotal', 'Tổng giá trị đơn hàng')}
                </span>
                <span className="font-semibold text-slate-900">
                  {vnd(target.quoteTotal)}
                </span>
              </div>

              <div className="flex justify-between items-center py-0.5 border-t border-slate-200/60 pt-2">
                <span className="text-slate-500 font-medium">
                  {t('escrow.releaseDepositAmount', 'Tiền đặt cọc (15%)')}
                </span>
                <span className="font-semibold text-amber-800">
                  {vnd(depositAmount)}
                </span>
              </div>

              <div className="flex justify-between items-center py-0.5 border-t border-slate-200/60 pt-2">
                <span className="text-slate-500 font-medium">
                  {t('escrow.releaseHoldAmount', 'Giải ngân cho đội thợ (5% giá trị đơn hàng)')}
                </span>
                <span className="font-bold text-base text-[#173B4F]">
                  {vnd(holdAmount)}
                </span>
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 border-t border-slate-100 bg-slate-50/50 px-6 py-4">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
              className="px-4 py-2"
            >
              {t('common.cancel', 'Hủy')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={busy}
              disabled={busy}
              className="px-5 py-2"
            >
              {t('escrow.btnConfirmRelease', 'Xác nhận giải ngân')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
