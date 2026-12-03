import * as Dialog from '@radix-ui/react-dialog';
import { ClipboardCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { vnd } from '@/lib/partner-api';
import { useI18n } from '@/locales';

export interface ConfirmAcceptMaterialQuoteModalProps {
  open: boolean;
  storeName?: string;
  materialsTotal: number;
  deliveryFee?: number;
  grandTotal: number;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmAcceptMaterialQuoteModal({
  open,
  storeName,
  materialsTotal,
  deliveryFee = 0,
  grandTotal,
  busy,
  onConfirm,
  onClose,
}: ConfirmAcceptMaterialQuoteModalProps) {
  const { t } = useI18n();

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!busy && !nextOpen) {
          onClose();
        }
      }}
    >
      <Dialog.Portal>
        {/* Fullscreen Backdrop: covers Header, Navbar & entire viewport */}
        <Dialog.Overlay className="fixed inset-0 z-50 bg-navy-950/40 backdrop-blur-[3px] transition-opacity duration-200" />

        {/* Centered Modal Container */}
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto pointer-events-none">
          <Dialog.Content
            className="pointer-events-auto relative w-full max-w-[480px] rounded-[24px] bg-white p-6 shadow-lift sm:p-7 space-y-5 animate-in fade-in-0 zoom-in-95 duration-200 outline-none"
            aria-describedby="confirm-accept-quote-desc"
          >
            {/* Top Row: Amber Icon + Close Button */}
            <div className="flex items-start justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-200/80 bg-amber-50 text-amber-700">
                <ClipboardCheck className="h-6 w-6 text-amber-600" />
              </div>

              <Dialog.Close asChild>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-copper-400"
                  aria-label={t('common.close')}
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            {/* Title & Prompt */}
            <div>
              <Dialog.Title className="font-display text-xl font-bold text-navy-800">
                {t('mrl.confirmAcceptModalTitle')}
              </Dialog.Title>
              <Dialog.Description id="confirm-accept-quote-desc" className="mt-1.5 text-sm text-ink-600">
                {storeName
                  ? t('mrl.confirmAcceptModalDescWithStore', { store: storeName })
                  : t('mrl.confirmAcceptModalDesc')}
              </Dialog.Description>
            </div>

            {/* Cost Summary Box */}
            <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between text-slate-600">
                <span>{t('mrl.materialsTotal')}</span>
                <span className="font-bold text-navy-800">{vnd(materialsTotal)}</span>
              </div>

              <div className="flex items-center justify-between text-slate-600">
                <span>{t('mrl.deliveryFee')}</span>
                <span className="font-bold text-navy-800">{vnd(deliveryFee || 0)}</span>
              </div>

              <div className="border-t border-slate-200/80 my-2" />

              <div className="flex items-center justify-between">
                <span className="font-bold text-navy-800 text-base">{t('mrl.totalQuote')}</span>
                <span className="font-bold text-copper-600 text-lg sm:text-xl">{vnd(grandTotal)}</span>
              </div>
            </div>

            {/* External Payment & Delivery Notice */}
            <p className="text-xs text-ink-500 leading-relaxed">
              {t('mrl.confirmAcceptDisclaimer')}
            </p>

            {/* Action Buttons: Unified with primary copper button */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={onClose}
              >
                {t('common.back')}
              </Button>
              <Button
                type="button"
                variant="copper"
                disabled={busy}
                loading={busy}
                onClick={onConfirm}
                className="shadow-xs"
              >
                {t('mrl.confirmAcceptCta')}
              </Button>
            </div>
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
