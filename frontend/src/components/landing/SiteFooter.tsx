import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PolicyViewerModal, type PolicyKind } from '@/components/auth/PolicyViewerModal';
import { Logo } from '@/components/brand/Logo';
import { useI18n } from '@/locales';

export function SiteFooter() {
  const { t } = useI18n();
  const [openPolicy, setOpenPolicy] = useState<PolicyKind | null>(null);

  return (
    <footer className="border-t border-navy-800/10 bg-navy-900 text-white">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 py-16 sm:grid-cols-2 md:px-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <Logo inverted />
          <p className="mt-4 max-w-sm text-sm text-white/60">{t('landing.footerBlurb')}</p>
        </div>
        <div>
          <p className="text-sm font-semibold">{t('landing.footerPlatform')}</p>
          <ul className="mt-3 space-y-2 text-sm text-white/60">
            <li><Link to="/#why" className="transition-colors hover:text-white">{t('landing.whyEyebrow')}</Link></li>
            <li><Link to="/#services" className="transition-colors hover:text-white">{t('landing.servicesEyebrow')}</Link></li>
            <li><Link to="/login" className="transition-colors hover:text-white">{t('landing.becomePartner')}</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold">{t('landing.footerAccount')}</p>
          <ul className="mt-3 space-y-2 text-sm text-white/60">
            <li><Link to="/login" className="transition-colors hover:text-white">{t('common.login')}</Link></li>
            <li><Link to="/register?role=CUSTOMER" className="transition-colors hover:text-white">{t('landing.createAccount')}</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold">{t('landing.footerLegal')}</p>
          <ul className="mt-3 space-y-2 text-sm text-white/60">
            <li>
              <button
                type="button"
                className="text-left transition-colors hover:text-white"
                onClick={() => setOpenPolicy('TERMS_OF_SERVICE')}
              >
                {t('auth.termsLink')}
              </button>
            </li>
            <li>
              <button
                type="button"
                className="text-left transition-colors hover:text-white"
                onClick={() => setOpenPolicy('PRIVACY_POLICY')}
              >
                {t('auth.privacyLink')}
              </button>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-6 text-center text-xs text-white/40">
        {t('landing.copyright', { year: new Date().getFullYear() })}
      </div>

      <PolicyViewerModal open={openPolicy} onClose={() => setOpenPolicy(null)} />
    </footer>
  );
}
