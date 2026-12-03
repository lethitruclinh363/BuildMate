import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { BackButton } from '@/components/navigation/BackButton';
import { PageTransition } from '@/components/motion/PageTransition';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Button } from '@/components/ui/Button';
import { locationApi } from '@/features/map/services/location.api';
import { CACHE_TTL, queryCache } from '@/lib/cache';
import { explorePathFromLocation } from '@/lib/partner-paths';
import { useI18n } from '@/locales';
import type { CatalogService } from '@/types/partner';
import type { PublicContractorProfile, PublicHighlights } from '@/types/marketplace';
import { ContractorProfileShowcase } from './ContractorProfileShowcase';

export function ContractorPublicPage() {
  const { t } = useI18n();
  const { id } = useParams();
  const { pathname } = useLocation();
  const mapHome = explorePathFromLocation(pathname);
  const embedded = pathname.startsWith('/customer/');
  const cached = id ? queryCache.get<any>(`contractor:${id}`) : undefined;
  const [loading, setLoading] = useState(!cached);
  const [payload, setPayload] = useState<{
    publicProfile: PublicContractorProfile | null;
    highlights?: PublicHighlights;
    services: CatalogService[];
    visibility?: 'LIVE' | 'INACTIVE' | 'PAUSED';
  } | null>(cached || null);

  useEffect(() => {
    if (!id) return;
    if (!cached) setLoading(true);
    locationApi
      .contractor(id)
      .then((res) => {
        const data = res.data?.data;
        if (data) {
          queryCache.set(`contractor:${id}`, data, CACHE_TTL.PROFILE);
          if (data.contractor?.id) {
            queryCache.set(`contractor:${data.contractor.id}`, data, CACHE_TTL.PROFILE);
          }
          if (data.contractor?.userId) {
            queryCache.set(`contractor:${data.contractor.userId}`, data, CACHE_TTL.PROFILE);
          }
        }
        setPayload(data);
      })
      .catch(() => {
        if (!cached) setPayload(null);
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <DashboardSkeleton />;
  if (payload?.visibility && payload.visibility !== 'LIVE') {
    return (
      <PageTransition>
        <div className="mx-auto max-w-3xl px-4 py-10">
          <ErrorState
            title={t('errors.notFoundContractor')}
            body={payload.visibility === 'PAUSED' ? t('activation.pausedPublic') : t('activation.notPublic')}
          />
          <div className="mt-4 text-center">
            <Button asChild>
              <Link to={mapHome}>{t('common.backToMap')}</Link>
            </Button>
          </div>
        </div>
      </PageTransition>
    );
  }
  if (!payload?.publicProfile) {
    return (
      <PageTransition>
        <div className="mx-auto max-w-3xl px-4 py-10">
          <ErrorState title={t('errors.notFoundContractor')} body={t('errors.notFoundContractorBody')} />
          <div className="mt-4 text-center">
            <Button asChild>
              <Link to={mapHome}>{t('common.backToMap')}</Link>
            </Button>
          </div>
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition>
      <div className={embedded ? '' : 'px-4 py-6 md:px-8 md:py-10'}>
        <div className="mx-auto max-w-5xl">
          <BackButton fallback={mapHome} />
        </div>
        <ContractorProfileShowcase
          profile={payload.publicProfile}
          services={payload.services || []}
          highlights={payload.highlights}
        />
      </div>
    </PageTransition>
  );
}
