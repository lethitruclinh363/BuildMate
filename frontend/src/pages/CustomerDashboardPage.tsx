import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ClipboardList,
  Compass,
  MessageSquare,
  Package,
  Layers,
  Wrench,
} from 'lucide-react';
import { PageTransition } from '@/components/motion/PageTransition';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { chatApi, repairApi } from '@/features/chat/services/sprint4.api';
import { locationApi } from '@/features/map/services/location.api';
import { readExplore } from '@/features/map/lib/explore-memory';
import { orderApi } from '@/features/orders/services/order.api';
import { useOrderLiveStore } from '@/features/orders/store/order-live.store';
import { orderStatusTone } from '@/features/orders/types/orderStatus';
import { materialRequirementApi } from '@/lib/material-requirement-api';
import { useReturnState } from '@/lib/navigation';
import { vnd } from '@/lib/partner-api';
import { labeled, useI18n } from '@/locales';
import { useAuthStore } from '@/store/auth.store';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { CACHE_TTL } from '@/lib/cache';
import { CAN_THO } from '@/types/marketplace';

function isOpenRepairStatus(status: string) {
  return status !== 'CANCELLED' && status !== 'CUSTOMER_ACCEPTED';
}

function requestStatusTone(status: string): 'warn' | 'success' | 'danger' | 'mist' {
  switch (status) {
    case 'PENDING':
      return 'warn';
    case 'ACCEPTED':
      return 'success';
    case 'REJECTED':
    case 'CANCELLED':
      return 'danger';
    default:
      return 'mist';
  }
}

export function CustomerDashboardPage() {
  const user = useAuthStore((s) => s.user);
  const { t, locale } = useI18n();
  const back = useReturnState();
  const liveVersion = useOrderLiveStore((s) => s.version);
  const [activeTab, setActiveTab] = useState<'orders' | 'requests' | 'materials'>('orders');

  const fetchDashboardData = async () => {
    const origin = readExplore()?.origin;
    const lat = Number(origin?.lat);
    const lng = Number(origin?.lng);

    const [reqs, orders, mats, rooms, nearby] = await Promise.all([
      repairApi.mine().catch(() => ({ data: { data: [] } })),
      orderApi.customer().catch(() => ({ data: { data: [] } })),
      materialRequirementApi.mine().catch(() => ({ data: { data: [] } })),
      chatApi.rooms().catch(() => ({ data: { data: [] } })),
      locationApi
        .nearbyContractors(
          Number.isFinite(lat) ? lat : CAN_THO.lat,
          Number.isFinite(lng) ? lng : CAN_THO.lng,
          5
        )
        .catch(() => ({ data: { data: [] } })),
    ]);

    const rawOrders = (Array.isArray(orders.data?.data) ? orders.data.data : (orders.data?.data as any)?.items || []) as Array<any>;
    const rawReqs = (Array.isArray(reqs.data?.data) ? reqs.data.data : (reqs.data?.data as any)?.items || []) as Array<any>;
    const rawMats = (Array.isArray(mats.data?.data) ? mats.data.data : (mats.data?.data as any)?.items || []) as Array<any>;
    const rawRooms = (Array.isArray(rooms.data?.data) ? rooms.data.data : (rooms.data?.data as any)?.items || []) as Array<any>;

    return {
      requestCount: rawReqs.length,
      orderCount: rawOrders.filter((row) => isOpenRepairStatus(row.status)).length,
      totalOrdersCount: rawOrders.length,
      materialCount: rawMats.length,
      messageCount: rawRooms.length,
      nearbyCount: (nearby.data?.data || []).length,
      recentOrders: rawOrders.slice(0, 5).map((row) => ({
        id: row.id,
        orderCode: row.orderCode || `BM-${String(row.id).slice(-6).toUpperCase()}`,
        title: row.title || t('orders.colOrder'),
        status: row.status,
        amount: Number(row.amount || 0),
        contractorName: row.contractorName || row.contractor?.name || null,
        createdAt: row.createdAt,
      })),
      recentRequests: rawReqs.slice(0, 5).map((row) => ({
        id: row.id,
        title: row.title || t('request.historyEyebrow'),
        status: row.status,
        category: row.category || 'OTHER',
        contractorName: row.contractor?.name || null,
        createdAt: row.createdAt,
        roomId: row.roomId || null,
      })),
      recentMaterials: rawMats.slice(0, 5).map((row) => ({
        id: row.id,
        title: row.title || row.requestTitle || row.requestCode || row.items?.[0]?.name || t('customerHome.materialTicket', { id: row.id.slice(-6) }),
        status: row.status,
        itemsCount: (row.items || []).length,
        storeName: row.storeName || null,
        createdAt: row.createdAt,
      })),
    };
  };

  const { data, refetch } = useCachedQuery(
    `customer-dashboard:${user?.id || 'guest'}`,
    fetchDashboardData,
    { staleTime: CACHE_TTL.DASHBOARD }
  );

  useEffect(() => {
    if (liveVersion > 0) {
      void refetch();
    }
  }, [liveVersion, refetch]);

  const requestCount = data?.requestCount ?? 0;
  const orderCount = data?.orderCount ?? 0;
  const materialCount = data?.materialCount ?? 0;
  const messageCount = data?.messageCount ?? 0;
  const recentOrders = useMemo(() => data?.recentOrders ?? [], [data?.recentOrders]);
  const recentRequests = useMemo(() => data?.recentRequests ?? [], [data?.recentRequests]);
  const recentMaterials = useMemo(() => data?.recentMaterials ?? [], [data?.recentMaterials]);

  const stats = [
    {
      label: t('customerHome.statOrdersTitle'),
      sub: t('customerHome.statOrdersSub', { n: orderCount }),
      value: orderCount,
      icon: Package,
      to: '/customer/orders',
      tone: 'border-l-copper-500',
    },
    {
      label: t('customerHome.statRequestsTitle'),
      sub: t('customerHome.statRequestsSub', { n: requestCount }),
      value: requestCount,
      icon: Wrench,
      to: '/customer/request/history',
      tone: 'border-l-navy-800',
    },
    {
      label: t('customerHome.statMaterialsTitle'),
      sub: t('customerHome.statMaterialsSub', { n: materialCount }),
      value: materialCount,
      icon: Layers,
      to: '/customer/material-lists',
      tone: 'border-l-amber-500',
    },
    {
      label: t('customerHome.statMessagesTitle'),
      sub: t('customerHome.statMessagesSub', { n: messageCount }),
      value: messageCount,
      icon: MessageSquare,
      to: '/customer/chat',
      tone: 'border-l-sky-600',
    },
  ];

  const dateTag = locale === 'en' ? 'en-US' : 'vi-VN';

  return (
    <PageTransition>
      {/* 1. Header & Welcome Area */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-copper-600">
            {t('customerHome.greeting')}
          </span>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-navy-800 sm:text-3xl">
            {t('customerHome.hello', { name: user?.name?.split(' ')[0] || user?.name || '' })}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {t('customerHome.overviewSubtitle')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild variant="outline" size="sm" className="rounded-xl border-slate-200 shadow-xs">
            <Link to="/customer/request/history">
              <ClipboardList className="mr-1.5 h-4 w-4 text-slate-600" />
              {t('customerHome.btnMyRequests')}
            </Link>
          </Button>
          <Button asChild variant="copper" size="sm" className="rounded-xl shadow-xs">
            <Link to="/customer/explore">
              <Compass className="mr-1.5 h-4 w-4" />
              {t('customerHome.btnExploreMap')}
            </Link>
          </Button>
        </div>
      </div>

      {/* 2. Key Metrics Bar */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {stats.map((item) => (
          <Link
            key={item.label}
            to={item.to}
            state={back}
            className={`group rounded-xl border border-slate-200/90 border-l-4 ${item.tone} bg-white p-4 shadow-xs transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 group-hover:text-navy-800">
                {item.label}
              </span>
              <div className="rounded-lg bg-slate-50 p-1.5 text-slate-600 group-hover:bg-slate-100 group-hover:text-copper-600">
                <item.icon className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold text-navy-800">
                {String(item.value)}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400 truncate">{item.sub}</p>
          </Link>
        ))}
      </div>

      {/* 3. High-Value Action Shortcuts */}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="flex flex-col justify-between rounded-xl border border-navy-800/10 bg-gradient-to-br from-navy-800 to-[#122b3b] p-5 text-white shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-copper-300 uppercase">
                {t('customerHome.banner1Badge')}
              </span>
            </div>
            <h3 className="mt-2 text-base font-semibold text-white">
              {t('customerHome.banner1Title')}
            </h3>
            <p className="mt-1 text-xs text-slate-300 leading-relaxed">
              {t('customerHome.banner1Desc')}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between">
            <Link
              to="/customer/explore"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-copper-400 hover:text-copper-300 transition-colors"
            >
              <span>{t('customerHome.banner1Cta')}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-copper-50 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-copper-700 uppercase">
                {t('customerHome.banner2Badge')}
              </span>
            </div>
            <h3 className="mt-2 text-base font-semibold text-navy-800">
              {t('customerHome.banner2Title')}
            </h3>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              {t('customerHome.banner2Desc')}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
            <Link
              to="/customer/material-lists"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-800 hover:text-copper-600 transition-colors"
            >
              <span>{t('customerHome.banner2Cta')}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* 4. Recent Activity Center */}
      <section className="mt-8 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-navy-800">
              {t('customerHome.recentActivityTitle')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('customerHome.recentActivityDesc')}
            </p>
          </div>

          {/* Activity Filter Tabs */}
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                activeTab === 'orders'
                  ? 'bg-white text-navy-800 shadow-xs'
                  : 'text-slate-600 hover:text-navy-800'
              }`}
            >
              {t('customerHome.tabOrdersCount', { n: recentOrders.length })}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                activeTab === 'requests'
                  ? 'bg-white text-navy-800 shadow-xs'
                  : 'text-slate-600 hover:text-navy-800'
              }`}
            >
              {t('customerHome.tabRequestsCount', { n: recentRequests.length })}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('materials')}
              className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                activeTab === 'materials'
                  ? 'bg-white text-navy-800 shadow-xs'
                  : 'text-slate-600 hover:text-navy-800'
              }`}
            >
              {t('customerHome.tabMaterialsCount', { n: recentMaterials.length })}
            </button>
          </div>
        </div>

        {/* Tab 1: Orders */}
        {activeTab === 'orders' && (
          <div className="mt-4">
            {recentOrders.length === 0 ? (
              <div className="py-12 text-center">
                <Package className="mx-auto h-9 w-9 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-700">{t('customerHome.noOrders')}</p>
                <p className="mt-1 text-xs text-slate-400">
                  {t('orders.emptyListDesc')}
                </p>
                <div className="mt-4">
                  <Button asChild size="sm" variant="copper">
                    <Link to="/customer/explore">{t('request.findContractorCta')}</Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentOrders.map((order) => (
                  <div
                    key={order.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between transition-colors hover:bg-slate-50/60 rounded-lg px-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-copper-600">
                          {order.orderCode}
                        </span>
                        <span className="text-xs text-slate-400">·</span>
                        <span className="text-xs text-slate-500">
                          {order.createdAt ? new Date(order.createdAt).toLocaleDateString(dateTag) : '—'}
                        </span>
                      </div>
                      <h4 className="mt-0.5 text-sm font-semibold text-navy-800 truncate">
                        {order.title}
                      </h4>
                      {order.contractorName ? (
                        <p className="text-xs text-slate-500 mt-0.5">
                          {t('customerHome.contractorInCharge', { name: order.contractorName })}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="text-right">
                        <Badge tone={orderStatusTone(order.status)} className="text-xs">
                          {t(`orders.customerStatus.${order.status}`)}
                        </Badge>
                        <p className="mt-1 text-sm font-bold text-navy-800">
                          {vnd(order.amount)}
                        </p>
                      </div>
                      <Button asChild size="sm" variant="outline" className="rounded-xl border-slate-200 text-xs">
                        <Link to={`/customer/orders/${order.id}`} state={back}>
                          {t('request.btnDetail')}
                        </Link>
                      </Button>
                    </div>
                  </div>
                ))}
                <div className="pt-3 text-right">
                  <Link
                    to="/customer/orders"
                    className="text-xs font-semibold text-copper-600 hover:text-copper-700 hover:underline inline-flex items-center gap-1"
                  >
                    {t('customerHome.viewAllOrders', { n: data?.totalOrdersCount ?? recentOrders.length })}
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Requests */}
        {activeTab === 'requests' && (
          <div className="mt-4">
            {recentRequests.length === 0 ? (
              <div className="py-12 text-center">
                <Wrench className="mx-auto h-9 w-9 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-700">{t('customerHome.noRequests')}</p>
                <p className="mt-1 text-xs text-slate-400">
                  {t('request.emptyBody')}
                </p>
                <div className="mt-4">
                  <Button asChild size="sm" variant="copper">
                    <Link to="/customer/explore">{t('request.btnNew')}</Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between transition-colors hover:bg-slate-50/60 rounded-lg px-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                          {labeled(t, 'category', req.category)}
                        </span>
                        <span className="text-xs text-slate-400">·</span>
                        <span className="text-xs text-slate-500">
                          {req.createdAt ? new Date(req.createdAt).toLocaleDateString(dateTag) : '—'}
                        </span>
                      </div>
                      <h4 className="mt-0.5 text-sm font-semibold text-navy-800 truncate">
                        {req.title}
                      </h4>
                      {req.contractorName ? (
                        <p className="text-xs text-slate-500 mt-0.5">
                          {t('customerHome.sentToContractor', { name: req.contractorName })}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <Badge tone={requestStatusTone(req.status)} className="text-xs">
                        {labeled(t, 'status', req.status)}
                      </Badge>
                      <div className="flex items-center gap-2">
                        {req.roomId ? (
                          <Button asChild size="sm" variant="outline" className="rounded-xl border-slate-200 text-xs">
                            <Link to={`/customer/chat/${req.roomId}?repairRequestId=${req.id}`} state={back}>
                              {t('common.chat') || 'Chat'}
                            </Link>
                          </Button>
                        ) : null}
                        <Button asChild size="sm" variant="outline" className="rounded-xl border-slate-200 text-xs">
                          <Link to="/customer/request/history" state={back}>
                            {t('request.btnDetail')}
                          </Link>
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
                <div className="pt-3 text-right">
                  <Link
                    to="/customer/request/history"
                    className="text-xs font-semibold text-copper-600 hover:text-copper-700 hover:underline inline-flex items-center gap-1"
                  >
                    {t('customerHome.viewAllRequests', { n: requestCount })}
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Materials */}
        {activeTab === 'materials' && (
          <div className="mt-4">
            {recentMaterials.length === 0 ? (
              <div className="py-12 text-center">
                <Layers className="mx-auto h-9 w-9 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-700">{t('customerHome.noMaterials')}</p>
                <p className="mt-1 text-xs text-slate-400">
                  {t('materialRequest.emptyDesc')}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentMaterials.map((mat) => (
                  <div
                    key={mat.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between transition-colors hover:bg-slate-50/60 rounded-lg px-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-600">
                          MR-{mat.id.slice(-6).toUpperCase()}
                        </span>
                        <span className="text-xs text-slate-400">·</span>
                        <span className="text-xs text-slate-500">
                          {mat.createdAt ? new Date(mat.createdAt).toLocaleDateString(dateTag) : '—'}
                        </span>
                      </div>
                      <h4 className="mt-0.5 text-sm font-semibold text-navy-800 truncate">
                        {mat.title}
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {mat.itemsCount} {t('materialRequest.unitItems')} {mat.storeName ? `· ${t('customerHome.storeInCharge', { name: mat.storeName })}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <Badge tone="mist" className="text-xs">
                        {t(`mrl.status.${mat.status}`)}
                      </Badge>
                      <Button asChild size="sm" variant="outline" className="rounded-xl border-slate-200 text-xs">
                        <Link to={`/customer/material-lists/${mat.id}`} state={back}>
                          {t('customerHome.viewTicket')}
                        </Link>
                      </Button>
                    </div>
                  </div>
                ))}
                <div className="pt-3 text-right">
                  <Link
                    to="/customer/material-lists"
                    className="text-xs font-semibold text-copper-600 hover:text-copper-700 hover:underline inline-flex items-center gap-1"
                  >
                    {t('customerHome.viewAllMaterials', { n: materialCount })}
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </PageTransition>
  );
}
