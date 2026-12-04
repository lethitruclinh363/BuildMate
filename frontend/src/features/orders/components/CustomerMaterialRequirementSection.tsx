import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bookmark, CheckCircle2, Clock, MapPin, MessageSquare, Package } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  materialRequirementApi,
  normalizeMaterialRequirementLists,
  type MaterialRequirementList,
} from '@/lib/material-requirement-api';
import { queryCache } from '@/lib/cache';
import { formatMrlQuantity, formatMrlSpec, mrlIndex } from '@/lib/mrl-display';
import { getApiErrorMessage } from '@/lib/api';
import { useI18n } from '@/locales';
import { useSocket } from '@/providers/SocketProvider';
import { useToastStore } from '@/store/toast.store';
import type { OrderDetail } from '@/features/orders/types/order.types';

interface CustomerMaterialRequirementSectionProps {
  order: OrderDetail;
  requestId?: string;
  contractorName?: string;
}

export function CustomerMaterialRequirementSection({
  order,
  requestId,
  contractorName,
}: CustomerMaterialRequirementSectionProps) {
  const { t, te } = useI18n();
  const navigate = useNavigate();
  const { socket } = useSocket();
  const pushToast = useToastStore((s) => s.push);
  const [list, setList] = useState<MaterialRequirementList | null>(null);
  const [savedList, setSavedList] = useState<MaterialRequirementList | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Verify 15% deposit payment is PAID based strictly on verified deposit payment transaction:
  const isDepositPaid =
    order.status !== 'CANCELLED' &&
    order.status !== 'QUOTATION_ACCEPTED' &&
    (order.payment?.status === 'PAID' || order.paymentStatus === 'PAID' || order.status === 'DEPOSIT_PAID');

  const reqId = requestId || order.requestId;

  const loadList = useCallback(() => {
    if (!reqId || !isDepositPaid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    materialRequirementApi
      .mine({ repairRequestId: reqId })
      .then((res) => {
        const rows = normalizeMaterialRequirementLists(res?.data?.data);
        const source =
          rows.find(
            (row) => row.kind === 'SOURCE' && row.status !== 'CANCELLED' && row.status !== 'DRAFT'
          ) || null;
        const saved = rows.find((row) => row.kind === 'SAVED' && row.status !== 'CANCELLED') || null;
        const fallbackActive =
          rows.find((row) => row.status !== 'CANCELLED' && row.status !== 'DRAFT') || null;
        setList(source || saved || fallbackActive);
        setSavedList(saved);
      })
      .catch((err) => {
        console.error('[BuildMate] Customer MRL fetch error:', err);
      })
      .finally(() => setLoading(false));
  }, [reqId, isDepositPaid]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (!socket || !reqId || !isDepositPaid) return;
    const onUpdate = (next: MaterialRequirementList) => {
      if (String(next?.requestId) === String(reqId)) {
        loadList();
      }
    };
    socket.on('mrl:update', onUpdate);
    return () => {
      socket.off('mrl:update', onUpdate);
    };
  }, [socket, reqId, isDepositPaid, loadList]);

  // Before deposit payment, hide completely
  if (!isDepositPaid) return null;

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-2">
        <div className="flex items-center gap-2">
          <Package className="h-4 w-4 animate-pulse text-copper-500" />
          <h3 className="text-sm font-bold text-navy-800">
            {t('mrl.title', { defaultValue: 'MATERIAL REQUIREMENT LIST' })}
          </h3>
        </div>
        <p className="text-xs text-slate-500">
          {t('common.loading', { defaultValue: 'Đang tải...' })}
        </p>
      </div>
    );
  }

  // Contractor has not sent list yet
  if (!list) {
    return (
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-2">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-amber-500" />
          <h3 className="text-sm font-bold text-navy-800">
            {t('mrl.title', { defaultValue: 'MATERIAL REQUIREMENT LIST' })}
          </h3>
        </div>
        <p className="text-xs text-slate-500">
          {t('mrl.contractorPreparing', {
            defaultValue:
              'Đội thợ đang chuẩn bị danh sách vật tư cần thiết cho công trình của bạn. Danh sách sẽ xuất hiện tại đây ngay khi đội thợ hoàn tất và gửi.',
          })}
        </p>
      </div>
    );
  }

  const items = list.items || [];
  const senderDisplay = contractorName || list.contractorName || t('orders.contractor');
  const sentDate = list.updatedAt || list.createdAt;

  const handleSaveList = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await materialRequirementApi.save(list.id);
      setSavedList(res.data.data);
      queryCache.invalidate('material-lists:customer*');
      pushToast({
        kind: 'success',
        title: t('mrl.savedToast', { defaultValue: 'Đã lưu danh sách vật liệu vào hồ sơ của bạn' }),
      });
    } catch (err) {
      pushToast({ kind: 'error', title: te(getApiErrorMessage(err)) });
    } finally {
      setSaving(false);
    }
  };

  const handleExploreNearby = async () => {
    const targetId = savedList?.id || list.id;
    navigate(`/customer/explore?mrl=${encodeURIComponent(targetId)}`);
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-copper-50 p-2 text-copper-600 shrink-0">
            <Package className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-navy-800">
                {t('mrl.title', { defaultValue: 'MATERIAL REQUIREMENT LIST' })}
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="h-3 w-3" />
                {t('mrl.sentByContractor', { defaultValue: 'Đã nhận từ đội thợ' })}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {t('mrl.senderLabel', { defaultValue: 'Đội thợ' })}: <span className="font-semibold text-navy-800">{senderDisplay}</span>
              {sentDate ? (
                <> · {t('mrl.sentTime', { defaultValue: 'Gửi lúc' })}: {new Date(sentDate).toLocaleString('vi-VN')}</>
              ) : null}
            </p>
          </div>
        </div>

        <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
          {t('mrl.itemsCount', { n: items.length })}
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-3.5 py-3 text-center w-12">STT</th>
              <th className="px-4 py-3">{t('mrl.name', { defaultValue: 'Tên vật liệu' })}</th>
              <th className="px-4 py-3">{t('mrl.spec', { defaultValue: 'Quy cách' })}</th>
              <th className="px-4 py-3 text-center">{t('mrl.qty', { defaultValue: 'Số lượng' })}</th>
              <th className="px-4 py-3">{t('mrl.unit', { defaultValue: 'Đơn vị tính' })}</th>
              <th className="px-4 py-3">{t('mrl.notes', { defaultValue: 'Ghi chú' })}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item, idx) => (
              <tr key={item.id || idx} className="hover:bg-slate-50/60 transition-colors">
                <td className="px-3.5 py-3 text-center text-xs font-medium text-slate-400">
                  {mrlIndex(idx)}
                </td>
                <td className="px-4 py-3 font-semibold text-navy-800">{item.name}</td>
                <td className="px-4 py-3 text-slate-600">{formatMrlSpec(item.specification) || '—'}</td>
                <td className="px-4 py-3 text-center font-bold text-copper-600">
                  {formatMrlQuantity(item.quantity)}
                </td>
                <td className="px-4 py-3 text-slate-600">{item.unit || '—'}</td>
                <td className="px-4 py-3 text-xs text-slate-500 max-w-xs">{item.notes || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap gap-2.5">
          <Button
            size="sm"
            variant={savedList ? 'outline' : 'copper'}
            loading={saving}
            disabled={saving || Boolean(savedList)}
            className={
              savedList
                ? 'inline-flex items-center gap-1.5 border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'inline-flex items-center gap-1.5 shadow-xs'
            }
            onClick={handleSaveList}
          >
            {savedList ? <CheckCircle2 className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
            <span>
              {savedList
                ? t('mrl.savedBadge', { defaultValue: 'Đã lưu' })
                : t('mrl.saveList', { defaultValue: 'Save Material List' })}
            </span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            className="border-slate-200 inline-flex items-center gap-1.5"
            onClick={handleExploreNearby}
          >
            <MapPin className="h-4 w-4 text-copper-600" />
            <span>{t('mrl.findNearby', { defaultValue: 'Search Nearby Material Stores' })}</span>
          </Button>

          <Button
            asChild
            size="sm"
            variant="outline"
            className="border-slate-200 inline-flex items-center gap-1.5"
          >
            <Link to={`/customer/explore?mrl=${encodeURIComponent(savedList?.id || list.id)}&direct=1`}>
              <MessageSquare className="h-4 w-4 text-copper-600" />
              <span>{t('mrl.sendToStoreViaChat', { defaultValue: 'Send Material List to Store via Chat' })}</span>
            </Link>
          </Button>
        </div>

        {savedList ? (
          <Button asChild size="sm" variant="ghost" className="text-copper-600">
            <Link to={`/customer/material-lists/${savedList.id}`}>
              {t('mrl.openSaved', { defaultValue: 'Xem danh sách đã lưu' })} →
            </Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

