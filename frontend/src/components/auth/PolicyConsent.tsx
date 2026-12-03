import { useState } from 'react';
import { useI18n } from '@/locales';
import { PolicyViewerModal, type PolicyKind } from './PolicyViewerModal';

export function PolicyConsent({
  accepted,
  onAcceptedChange,
  error,
}: {
  accepted: boolean;
  onAcceptedChange: (value: boolean) => void;
  error?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState<PolicyKind | null>(null);

  return (
    <>
      <label className="flex items-start gap-3 text-sm text-navy-800">
        <input
          id="register-policy-consent"
          type="checkbox"
          className="mt-1 h-4 w-4 accent-navy-800"
          checked={accepted}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'register-policy-consent-error' : undefined}
          onChange={(event) => onAcceptedChange(event.target.checked)}
        />
        <span>
          {t('auth.agreeLead')}{' '}
          <button type="button" className="font-semibold text-copper-500 underline" onClick={() => setOpen('TERMS_OF_SERVICE')}>
            {t('auth.termsLink')}
          </button>{' '}
          {t('auth.agreeAnd')}{' '}
          <button type="button" className="font-semibold text-copper-500 underline" onClick={() => setOpen('PRIVACY_POLICY')}>
            {t('auth.privacyLink')}
          </button>
          {t('auth.agreeTail') ? ` ${t('auth.agreeTail')}` : null}
        </span>
      </label>
      {error ? (
        <p id="register-policy-consent-error" className="mt-1 pl-7 text-xs text-red-600">
          {error}
        </p>
      ) : null}

      <PolicyViewerModal open={open} onClose={() => setOpen(null)} />
    </>
  );
}
