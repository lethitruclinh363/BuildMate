import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { BackButton } from '@/components/navigation/BackButton';
import { PageTransition } from '@/components/motion/PageTransition';
import { Button } from '@/components/ui/Button';
import { Bookmark, CalendarDays, CalendarOff, Check, ImagePlus, RotateCcw, Send, Upload, Wrench, X } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { LocationPicker } from '@/features/map/components/LocationPicker';
import type { MapOrigin } from '@/features/map/hooks/useCurrentLocation';
import {
  loadSavedPlace,
  persistedLocationSource,
  placeFromRecord,
  saveSavedPlace,
} from '@/features/map/lib/location';
import { locationApi } from '@/features/map/services/location.api';
import { CACHE_TTL, queryCache } from '@/lib/cache';
import { AxiosError } from 'axios';
import { repairApi } from '@/features/chat/services/sprint4.api';
import { catalogCategoryLabel, catalogServiceLabel } from '@/data/contractor-services';
import { cn } from '@/lib/cn';
import { useI18n } from '@/locales';
import { CAN_THO } from '@/types/marketplace';
import {
  PREFERRED_TIME_DAY_VALUES,
  formatPreferredRepairTime,
} from '@/features/repair/preferredRepairTime';

type CatalogChoice = {
  name: string;
  category: string;
  catalogKey?: string;
  serviceId?: string;
};

export type ServiceLoadState = 'loading' | 'success' | 'empty' | 'error';

function extractContractorServices(payload: any): CatalogChoice[] {
  return (payload?.services || [])
    .filter(
      (item: any) =>
        item.isActive === true &&
        item.completionStatus !== 'INCOMPLETE'
    )
    .map((item: any) => ({
      name: item.name,
      category: item.category,
      catalogKey: item.catalogKey || item.id,
      serviceId: item.id,
    }));
}

type FormValues = {
  catalogServiceId: string;
  title: string;
  description: string;
};

function fileKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function isSiteImage(file: File) {
  const name = file.name.toLowerCase();
  if (!/\.(jpe?g|png|webp|gif)$/.test(name)) return false;
  if (file.type && !file.type.startsWith('image/')) return false;
  return true;
}

function isSiteVideo(file: File) {
  const name = file.name.toLowerCase();
  if (!/\.(mp4|mov)$/.test(name)) return false;
  if (file.type && !file.type.startsWith('video/')) return false;
  return true;
}

export function CreateRepairRequestPage() {
  const { t, te } = useI18n();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const state = (location.state as { contractorId?: string; storeId?: string } | null) || null;
  const contractorId = (params.get('contractorId') || state?.contractorId || '').trim();
  const storeId = (params.get('storeId') || state?.storeId || '').trim();

  const cachedPayload = useMemo(
    () => (contractorId ? queryCache.get<any>(`contractor:${contractorId}`) : undefined),
    [contractorId]
  );

  const initialRows = useMemo(
    () => (cachedPayload ? extractContractorServices(cachedPayload) : []),
    [cachedPayload]
  );

  const [serviceStatus, setServiceStatus] = useState<ServiceLoadState>(() => {
    if (!contractorId) return 'loading';
    if (cachedPayload) {
      return initialRows.length > 0 ? 'success' : 'empty';
    }
    return 'loading';
  });

  const [retryCount, setRetryCount] = useState(0);

  const [crewName, setCrewName] = useState(() => {
    if (cachedPayload) {
      return (
        cachedPayload.publicProfile?.displayName ||
        cachedPayload.contractor?.businessName ||
        cachedPayload.contractor?.name ||
        t('chat.crewFallback')
      );
    }
    return t('chat.crewFallback');
  });

  const [images, setImages] = useState<File[]>([]);
  const [videos, setVideos] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [mediaError, setMediaError] = useState('');
  const [videoError, setVideoError] = useState('');
  const [isDraggingImages, setIsDraggingImages] = useState(false);
  const [serverError, setServerError] = useState('');
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [catalog, setCatalog] = useState<CatalogChoice[]>(initialRows);
  const [group, setGroup] = useState<string>(() => initialRows[0]?.category || '');

  const saved = useMemo(() => loadSavedPlace(), []);
  const [origin, setOrigin] = useState<MapOrigin>(CAN_THO);
  const [chosen, setChosen] = useState(false);

  // Preferred repair time is optional (BUG FIX 06).
  // Defaults to "Không yêu cầu" (no preference). When "Chọn thời gian" is clicked, defaults to 1 day.
  const [hasPreferredTime, setHasPreferredTime] = useState(false);
  const [preferredTimeValue, setPreferredTimeValue] = useState<number | ''>('');

  const schema = useMemo(
    () =>
      z.object({
        catalogServiceId: z.string().trim().min(2, t('request.pickService')).max(80),
        title: z.string().trim().min(4, t('request.titleMin')).max(140, t('request.titleMax')),
        description: z.string().trim().min(8, t('request.descMin')).max(2000, t('request.descMax')),
      }),
    [t]
  );

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      catalogServiceId: '',
      title: '',
      description: '',
    },
  });

  const catalogServiceId = watch('catalogServiceId');
  const titleValue = watch('title');
  const descriptionValue = watch('description');



  const groups = useMemo(
    () => [...new Set(catalog.map((item) => item.category).filter(Boolean))],
    [catalog]
  );

  const choices = catalog.filter((item) => item.category === group);

  const selectedChoice = catalog.find(
    (item) => (item.catalogKey || item.serviceId) === catalogServiceId
  );

  const site = placeFromRecord(origin);

  const locationReady = Boolean(
    chosen && site && site.address.length >= 4 && origin.locationConfirmed === true
  );

  useEffect(() => {
    if (!contractorId) {
      navigate('/customer/explore', { replace: true });
      return;
    }

    let isMounted = true;
    const cacheKey = `contractor:${contractorId}`;
    const cached = queryCache.get<any>(cacheKey);

    if (cached) {
      const rows = extractContractorServices(cached);
      setCrewName(
        cached.publicProfile?.displayName ||
          cached.contractor?.businessName ||
          cached.contractor?.name ||
          ''
      );
      setCatalog(rows);
      setServiceStatus(rows.length > 0 ? 'success' : 'empty');
      setGroup((current) => {
        const nextGroups = [...new Set(rows.map((item) => item.category).filter(Boolean))];
        if (current && nextGroups.includes(current)) return current;
        return nextGroups[0] || '';
      });
    } else {
      setServiceStatus('loading');
      setCatalog([]);
      setGroup('');
    }

    locationApi
      .contractor(contractorId)
      .then((res) => {
        if (!isMounted) return;
        const payload = res.data?.data;
        if (!payload || (!payload.contractor && !payload.publicProfile)) {
          navigate('/customer/explore', { replace: true });
          return;
        }

        queryCache.set(cacheKey, payload, CACHE_TTL.PROFILE);
        if (payload.contractor?.id) {
          queryCache.set(`contractor:${payload.contractor.id}`, payload, CACHE_TTL.PROFILE);
        }
        if (payload.contractor?.userId) {
          queryCache.set(`contractor:${payload.contractor.userId}`, payload, CACHE_TTL.PROFILE);
        }

        setCrewName(
          payload.publicProfile?.displayName ||
            payload.contractor?.businessName ||
            payload.contractor?.name ||
            ''
        );

        const rows = extractContractorServices(payload);
        setCatalog(rows);

        if (rows.length === 0) {
          setServiceStatus('empty');
          setGroup('');
        } else {
          setServiceStatus('success');
          setGroup((current) => {
            const nextGroups = [
              ...new Set(rows.map((item) => item.category).filter(Boolean)),
            ];

            if (current && nextGroups.includes(current)) return current;

            return nextGroups[0] || '';
          });
        }
      })
      .catch(() => {
        if (!isMounted) return;
        if (cached && extractContractorServices(cached).length > 0) {
          return;
        }
        setServiceStatus('error');
        setCatalog([]);
        setGroup('');
      });

    return () => {
      isMounted = false;
    };
  }, [contractorId, navigate, retryCount]);

  useEffect(() => {
    const urls = images.map((file) => URL.createObjectURL(file));

    setPreviews(urls);

    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [images]);

  function pickSite(next: MapOrigin) {
    setOrigin(next);
    setChosen(true);
  }

  function addImages(list: FileList | null) {
    const files = Array.from(list || []);
    const incoming = files.filter(isSiteImage);

    const seen = new Set(images.map(fileKey));

    const extra = incoming.filter((file) => {
      const key = fileKey(file);

      if (seen.has(key)) return false;

      seen.add(key);
      return true;
    });

    const remaining = Math.max(0, 8 - images.length);

    setImages((prev) => [...prev, ...extra.slice(0, remaining)]);

    if (files.length > incoming.length) {
      setMediaError(t('request.mediaType'));
    } else if (extra.length > remaining) {
      setMediaError(t('request.mediaLimit'));
    } else if (extra.length) {
      setMediaError('');
    }
  }

  function addVideos(list: FileList | null) {
    const files = Array.from(list || []);
    const incoming = files.filter(isSiteVideo);

    const seen = new Set(videos.map(fileKey));

    const extra = incoming.filter((file) => {
      const key = fileKey(file);

      if (seen.has(key)) return false;

      seen.add(key);
      return true;
    });

    const remaining = Math.max(0, 2 - videos.length);

    setVideos((prev) => [...prev, ...extra.slice(0, remaining)]);

    if (files.length > incoming.length) {
      setVideoError(t('request.videoType'));
    } else if (extra.length > remaining) {
      setVideoError(t('request.videoLimit'));
    } else if (extra.length) {
      setVideoError('');
    }
  }

  function removeImage(index: number) {
    setImages((prev) => prev.filter((_, i) => i !== index));
    setMediaError('');
  }

  function removeVideo(index: number) {
    setVideos((prev) => prev.filter((_, i) => i !== index));
    setVideoError('');
  }

  function useSaved() {
    if (!saved) return;

    setOrigin({
      lat: saved.lat,
      lng: saved.lng,
      label: saved.label || saved.address,
      address: saved.address,
      locationConfirmed: true,
      source: 'MANUAL_PIN',
    });

    setChosen(true);
  }

  const onSubmit = async (values: FormValues) => {
    if (!contractorId) {
      setServerError(t('request.pickContractor'));
      return;
    }

    setSubmitAttempted(true);

    if (!locationReady || !site) return;

    if (images.length === 0) return;

    if (!catalog.length) {
      setServerError(t('request.noContractorServices'));
      return;
    }

    if (
      !catalog.some(
        (item) =>
          (item.catalogKey || item.serviceId) === values.catalogServiceId
      )
    ) {
      setServerError(t('request.pickService'));
      return;
    }

    setServerError('');

    // Validate the optional preferred repair time (BUG FIX 06).
    if (hasPreferredTime && !PREFERRED_TIME_DAY_VALUES.includes(preferredTimeValue as any)) {
      setServerError(t('request.preferredTimeDurationRequired'));
      return;
    }

    const form = new FormData();

    form.append('contractorId', contractorId);

    if (storeId) {
      form.append('storeId', storeId);
    }

    const picked = catalog.find(
      (item) =>
        (item.catalogKey || item.serviceId) === values.catalogServiceId
    );

    form.append('category', picked?.category || 'Repair');
    form.append('catalogServiceId', values.catalogServiceId);
    form.append('serviceName', picked?.name || '');
    form.append('title', values.title);
    form.append('description', values.description);

    // Send preferred repair time only when the customer has selected it (BUG FIX 06).
    if (hasPreferredTime && preferredTimeValue) {
      form.append('preferredTimeUnit', 'DAY');
      form.append('preferredTimeValue', String(preferredTimeValue));
    }

    form.append('address', site.address);
    form.append('lat', String(site.lat));
    form.append('lng', String(site.lng));
    form.append('locationConfirmed', 'true');
    form.append('locationSource', persistedLocationSource(origin.source));

    if (origin.refId) {
      form.append('providerRefId', origin.refId);
    }

    saveSavedPlace(site);

    images.forEach((file) => form.append('images', file));
    videos.forEach((file) => form.append('videos', file));

    try {
      const { data } = await repairApi.create(form);

      navigate(`/customer/chat/${data.data.roomId}`);
    } catch (err) {
      const ax = err as AxiosError<{ message?: string }>;

      setServerError(
        te(ax.response?.data?.message) || t('request.submitFail')
      );
    }
  };

  if (!contractorId) {
    return <Navigate to="/customer/explore" replace />;
  }

  return (
    <PageTransition>
      <div className="mx-auto max-w-4xl space-y-6">
        <BackButton fallback="/customer/request/history" />

        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-copper-600">
            {t('request.eyebrow')}
          </span>
          <h1 className="mt-1 text-2xl font-bold text-navy-800 sm:text-3xl">
            {t('request.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {t('request.sendTo', { name: crewName })}
          </p>
        </div>

        <form
          onSubmit={handleSubmit(onSubmit, () => setSubmitAttempted(true))}
          className="space-y-6"
        >
          <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-4 text-xs text-blue-900 leading-relaxed">
            {t('request.requiredNote')}
          </div>

          {/* SECTION 1: SERVICE SELECTION */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-navy-800 text-xs font-bold text-white">
                1
              </span>
              <div>
                <h2 className="text-base font-bold text-navy-800">
                  {t('request.sectionService')}
                </h2>
                <p className="text-xs text-slate-500">{t('request.sectionServiceSub')}</p>
              </div>
            </div>

            {serviceStatus === 'loading' ? (
              <div className="space-y-4 animate-pulse" data-testid="services-loading-state">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xs font-semibold text-slate-700">
                      {t('request.loadingServices')}
                    </span>
                  </div>
                  {/* Category Pills Skeleton */}
                  <div className="flex flex-wrap gap-2">
                    <div className="h-7 w-24 rounded-full bg-slate-200/80" />
                    <div className="h-7 w-32 rounded-full bg-slate-200/80" />
                    <div className="h-7 w-28 rounded-full bg-slate-200/80" />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-2">
                    {t('request.contractorServices')} *
                  </label>
                  {/* Service Items Skeleton */}
                  <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <div className="h-12 w-full bg-slate-100/70" />
                    <div className="h-12 w-full bg-slate-50/70" />
                    <div className="h-12 w-full bg-slate-100/70" />
                  </div>
                </div>
              </div>
            ) : serviceStatus === 'error' ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 space-y-3" data-testid="services-error-state">
                <p className="text-sm text-rose-900 font-medium">
                  {t('request.loadServicesError')}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-rose-300 bg-white hover:bg-rose-100 text-rose-900"
                  onClick={() => setRetryCount((c) => c + 1)}
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                  {t('request.retry')}
                </Button>
              </div>
            ) : serviceStatus === 'empty' ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3" data-testid="services-empty-state">
                <p className="text-sm text-amber-900 font-medium">
                  {t('request.noContractorServices')}
                </p>
                <Button asChild variant="outline" size="sm" className="border-amber-300 bg-white hover:bg-amber-100 text-amber-900">
                  <Link to="/customer/explore">
                    {t('request.findAnother')}
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="space-y-4" data-testid="services-success-state">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-2">
                    {t('request.pickGroup')} *
                  </label>

                  <div className="flex flex-wrap gap-2">
                    {groups.map((item) => {
                      const selected = item === group;

                      return (
                        <button
                          key={item}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            setGroup(item);
                            setValue('catalogServiceId', '');
                          }}
                          className={cn(
                            'rounded-full px-4 py-1.5 text-xs font-semibold transition-all duration-150',
                            selected
                              ? 'bg-navy-800 text-white shadow-xs'
                              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-navy-800'
                          )}
                        >
                          {catalogCategoryLabel(item, t)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-2">
                    {t('request.contractorServices')} *
                  </label>

                  {!choices.length ? (
                    <p className="text-sm text-slate-400">
                      {t('request.noGroupServices')}
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
                      {choices.map((item) => {
                        const key = item.catalogKey || item.serviceId || item.name;
                        const selected = catalogServiceId === key;

                        return (
                          <li key={key}>
                            <button
                              type="button"
                              aria-pressed={selected}
                              onClick={() =>
                                setValue('catalogServiceId', selected ? '' : key, { shouldValidate: true })
                              }
                              className={cn(
                                'flex w-full items-center gap-3 px-4 py-3 text-left text-sm transition-colors duration-150',
                                selected
                                  ? 'bg-navy-800/5 font-semibold text-navy-900'
                                  : 'bg-white hover:bg-slate-50/80 text-slate-700'
                              )}
                            >
                              <Wrench className={cn('h-4 w-4 shrink-0', selected ? 'text-copper-600' : 'text-slate-400')} />
                              <span className="flex-1 text-xs sm:text-sm">
                                {catalogServiceLabel(item.name, t)}
                              </span>
                              {selected ? (
                                <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                              ) : null}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {errors.catalogServiceId ? (
                    <p className="mt-1.5 text-xs text-rose-600">
                      {errors.catalogServiceId.message}
                    </p>
                  ) : null}

                  <p className="mt-2 text-xs text-emerald-700 font-medium">
                    ✓ {t('request.onlyContractorServices')}
                  </p>

                  {selectedChoice ? (
                    <div className="mt-2 rounded-lg bg-navy-800/5 p-2.5 text-xs text-navy-800 font-medium">
                      {t('request.serviceContext', {
                        category: catalogCategoryLabel(selectedChoice.category, t),
                        service: catalogServiceLabel(selectedChoice.name, t),
                      })}
                    </div>
                  ) : null}
                </div>
              </div>
            )}
          </section>

          {/* SECTION 2: REPAIR DETAILS */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-navy-800 text-xs font-bold text-white">
                2
              </span>
              <div>
                <h2 className="text-base font-bold text-navy-800">
                  {t('request.sectionDetails')}
                </h2>
                <p className="text-xs text-slate-500">{t('request.sectionDetailsSub')}</p>
              </div>
            </div>

            <div className="space-y-4">
              <Input
                id="title"
                label={`${t('request.fieldTitle')} *`}
                placeholder={t('request.titlePh')}
                hint={t('request.titleCount', { count: titleValue.length })}
                maxLength={140}
                error={errors.title?.message}
                {...register('title')}
              />

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-700">
                  <label htmlFor="description">{t('request.fieldDesc')} *</label>
                  <span className="font-normal text-slate-400">
                    {t('request.descriptionCount', { count: descriptionValue.length })}
                  </span>
                </div>

                <textarea
                  id="description"
                  rows={5}
                  maxLength={2000}
                  className="w-full rounded-xl border border-slate-200 p-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-navy-800 focus:outline-hidden focus:ring-2 focus:ring-navy-800/10"
                  placeholder={t('request.descPh')}
                  {...register('description')}
                />

                {errors.description ? (
                  <p className="text-xs text-rose-600">
                    {errors.description.message}
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          {/* SECTION 3: PREFERRED REPAIR TIME (BUG FIX 06) */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-navy-800 text-xs font-bold text-white">
                3
              </span>
              <div>
                <h2 className="text-base font-bold text-navy-800">
                  {t('request.preferredTimeTitle')}
                </h2>
                <p className="text-xs text-slate-500">{t('request.preferredTimeSub')}</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setHasPreferredTime(false);
                    setPreferredTimeValue('');
                    setServerError('');
                  }}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium transition-all sm:text-sm',
                    !hasPreferredTime
                      ? 'border border-navy-900 bg-navy-900 text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-navy-900 hover:bg-slate-50'
                  )}
                >
                  <CalendarOff className="h-4 w-4 shrink-0" />
                  <span>{t('request.preferredTimeNone')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setHasPreferredTime(true);
                    setPreferredTimeValue(1);
                    setServerError('');
                  }}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium transition-all sm:text-sm',
                    hasPreferredTime
                      ? 'border border-navy-900 bg-navy-900 text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-navy-900 hover:bg-slate-50'
                  )}
                >
                  <CalendarDays className="h-4 w-4 shrink-0" />
                  <span>{t('request.preferredTimeSet')}</span>
                </button>
              </div>

              {hasPreferredTime && (
                <div className="max-w-xs space-y-1.5 pt-1">
                  <select
                    aria-label={t('request.preferredTimeTitle')}
                    value={preferredTimeValue || 1}
                    onChange={(event) => {
                      const nextValue = event.target.value === '' ? '' : Number(event.target.value);
                      setPreferredTimeValue(nextValue);
                      setServerError('');
                    }}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-navy-800 outline-none focus:border-navy-900 focus:ring-2 focus:ring-navy-900/10"
                  >
                    {PREFERRED_TIME_DAY_VALUES.map((days) => (
                      <option key={days} value={days}>
                        {formatPreferredRepairTime('DAY', days, t)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </section>

          {/* SECTION 4: LOCATION */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-navy-800 text-xs font-bold text-white">
                  4
                </span>
                <div>
                  <h2 className="text-base font-bold text-navy-800">
                    {t('request.sectionLocation')}
                  </h2>
                  <p className="text-xs text-slate-500">{t('request.sectionLocationSub')}</p>
                </div>
              </div>

              {saved ? (
                <Button type="button" variant="outline" size="sm" onClick={useSaved} className="border-slate-200 text-xs">
                  <Bookmark className="h-3.5 w-3.5 mr-1" />
                  {t('map.useSaved')}
                </Button>
              ) : null}
            </div>

            <div className="space-y-3">
              <LocationPicker
                variant="panel"
                origin={origin}
                onPick={pickSite}
                note={t('map.repairHint')}
              />

              {submitAttempted && !locationReady ? (
                <p className="text-xs text-rose-600" role="alert">
                  {t('map.confirmRequired')}
                </p>
              ) : null}
            </div>
          </section>

          {/* SECTION 5: MEDIA */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-navy-800 text-xs font-bold text-white">
                5
              </span>
              <div>
                <h2 className="text-base font-bold text-navy-800">
                  {t('request.sectionMedia')}
                </h2>
                <p className="text-xs text-slate-500">{t('request.mediaHint')}</p>
              </div>
            </div>

            <div className="space-y-4">
              <label
                htmlFor="repair-images"
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDraggingImages(true);
                }}
                onDragLeave={() => setIsDraggingImages(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setIsDraggingImages(false);
                  addImages(event.dataTransfer.files);
                }}
                className={cn(
                  'flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-5 py-8 text-center transition-colors',
                  isDraggingImages
                    ? 'border-navy-700 bg-navy-800/5'
                    : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
                )}
              >
                <input
                  id="repair-images"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  className="sr-only"
                  onChange={(event) => {
                    addImages(event.target.files);
                    event.target.value = '';
                  }}
                />

                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-navy-800 shadow-xs border border-slate-200">
                  <ImagePlus className="h-6 w-6 text-copper-600" aria-hidden />
                </span>

                <div>
                  <span className="block text-sm font-semibold text-navy-800">
                    {t('request.imageDropTitle')}
                  </span>
                  <span className="mt-1 block text-xs text-slate-400">
                    {t('request.imageDropHint')}
                  </span>
                </div>

                <span className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-navy-800 shadow-2xs">
                  <Upload className="h-3.5 w-3.5" aria-hidden />
                  {t('request.imageChoose')}
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">
                  {t('request.imageCount', { count: images.length })} {t('request.maxImages', { n: 8 })}
                </span>

                {mediaError ? (
                  <p className="text-xs text-rose-600" role="alert">
                    {mediaError}
                  </p>
                ) : null}

                {submitAttempted && images.length === 0 ? (
                  <p className="w-full text-xs text-rose-600" role="alert">
                    {t('request.mediaRequired')}
                  </p>
                ) : null}
              </div>

              {images.length > 0 ? (
                <div className="flex flex-wrap gap-3">
                  {images.map((file, index) => (
                    <div key={fileKey(file)} className="group relative w-24">
                      <img
                        src={previews[index]}
                        alt={file.name}
                        className="h-20 w-24 rounded-xl border border-slate-200 object-cover shadow-2xs"
                      />
                      <button
                        type="button"
                        aria-label={`${t('request.removeImage')}: ${file.name}`}
                        title={t('request.removeImage')}
                        className="absolute -right-1.5 -top-1.5 rounded-full bg-white p-1 text-rose-600 shadow-xs border border-slate-200 hover:bg-rose-50"
                        onClick={() => removeImage(index)}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden />
                      </button>
                      <p className="mt-1 truncate text-[11px] text-slate-500" title={file.name}>
                        {file.name}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    {t('request.mediaVideoOptional')} {t('request.maxVideos', { n: 2 })}
                  </span>

                  <label
                    htmlFor="repair-videos"
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-navy-800 hover:bg-slate-50"
                  >
                    <input
                      id="repair-videos"
                      type="file"
                      accept="video/mp4,video/quicktime"
                      multiple
                      className="sr-only"
                      onChange={(event) => {
                        addVideos(event.target.files);
                        event.target.value = '';
                      }}
                    />
                    <Upload className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                    {t('request.videoChoose')}
                  </label>
                </div>

                {videoError ? (
                  <p className="mt-1.5 text-xs text-rose-600" role="alert">
                    {videoError}
                  </p>
                ) : null}

                {videos.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {videos.map((file, index) => (
                      <div
                        key={fileKey(file)}
                        className="inline-flex max-w-full items-center gap-2 rounded-xl bg-slate-100 px-3 py-1.5 text-xs text-slate-700 border border-slate-200"
                      >
                        <span className="max-w-[200px] truncate">{file.name}</span>
                        <button
                          type="button"
                          aria-label={`${t('request.removeVideo')}: ${file.name}`}
                          onClick={() => removeVideo(index)}
                          className="shrink-0 text-slate-400 hover:text-rose-600"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          {serverError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700" role="alert">
              {serverError}
            </div>
          ) : null}

          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-3">
            <p className="text-xs text-slate-500">
              {t('request.submitRequirements')}
            </p>

            <Button
              type="submit"
              variant="copper"
              loading={isSubmitting}
              disabled={isSubmitting || serviceStatus !== 'success'}
              className="w-full sm:h-12 text-base font-semibold shadow-xs justify-center gap-2"
            >
              <Send className="h-4 w-4" />
              <span>
                {isSubmitting ? t('request.submitting') : t('request.submitChat')}
              </span>
            </Button>
          </div>
        </form>
      </div>
    </PageTransition>
  );
}