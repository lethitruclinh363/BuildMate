import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Edit3, MessageSquare, Package, Plus, Send, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import {
  materialRequirementApi,
  normalizeMaterialRequirementLists,
  type MaterialRequirementList,
} from '@/lib/material-requirement-api';
import { formatMrlQuantity, formatMrlSpec, mrlIndex, unitLooksLikeQuantity } from '@/lib/mrl-display';
import { getApiErrorMessage } from '@/lib/api';
import { useI18n } from '@/locales';
import { useSocket } from '@/providers/SocketProvider';
import { useToastStore } from '@/store/toast.store';
import type { OrderDetail } from '@/features/orders/types/order.types';

interface ContractorMaterialRequirementSectionProps {
  order: OrderDetail;
  requestId?: string;
}

type DraftItem = {
  name: string;
  specification: string;
  unit: string;
  quantity: string;
  notes: string;
};

const emptyItem = (): DraftItem => ({
  name: '',
  specification: '',
  unit: '',
  quantity: '',
  notes: '',
});

export function ContractorMaterialRequirementSection({
  order,
  requestId,
}: ContractorMaterialRequirementSectionProps) {
  const { t, te } = useI18n();
  const { socket } = useSocket();
  const pushToast = useToastStore((s) => s.push);
  const [list, setList] = useState<MaterialRequirementList | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState<DraftItem>(emptyItem());
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [error, setError] = useState('');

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
        const active = rows.find((row) => row.status !== 'CANCELLED') || null;
        setList(active);
        if (active && (active.items || []).length > 0) {
          setCreating(true);
        }
      })
      .catch((err) => {
        console.error('[BuildMate] Error fetching material requirement list:', err);
      })
      .finally(() => setLoading(false));
  }, [reqId, isDepositPaid]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (!socket || !reqId || !isDepositPaid) return;
    const onUpdate = (next: MaterialRequirementList) => {
      if (String(next?.requestId) === String(reqId) && next.kind !== 'SAVED') {
        setList(next);
      }
    };
    socket.on('mrl:update', onUpdate);
    return () => {
      socket.off('mrl:update', onUpdate);
    };
  }, [socket, reqId, isDepositPaid]);

  if (!isDepositPaid) {
    return (
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <Package className="h-5 w-5 text-slate-400" />
          <h3 className="text-base font-bold text-navy-800">
            {t('mrl.title', { defaultValue: 'DANH SÁCH VẬT TƯ THI CÔNG' })}
          </h3>
        </div>
        <p className="text-sm text-slate-500">
          {t('mrl.waitDepositNotice', {
            defaultValue:
              'Chức năng lập và gửi danh sách vật tư sẽ được mở khóa sau khi khách hàng thanh toán thành công 15% tiền đặt cọc.',
          })}
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <Package className="h-5 w-5 animate-pulse text-copper-500" />
          <h3 className="text-base font-bold text-navy-800">
            {t('mrl.title', { defaultValue: 'DANH SÁCH VẬT TƯ THI CÔNG' })}
          </h3>
        </div>
        <p className="text-sm text-slate-500">
          {t('common.loading', { defaultValue: 'Đang tải...' })}
        </p>
      </div>
    );
  }

  const items = list?.items || [];
  const isSent = Boolean(list && list.status !== 'DRAFT' && list.status !== 'CANCELLED');

  const handleAddItem = async () => {
    setError('');
    const name = draft.name.trim();
    const unit = draft.unit.trim();
    const qty = Number(draft.quantity);
    if (!name || name.length < 2) {
      setError(t('mrl.nameInvalid', { defaultValue: 'Tên vật tư phải từ 2 ký tự trở lên' }));
      return;
    }
    if (!unit) {
      setError(t('mrl.unitRequired', { defaultValue: 'Vui lòng nhập đơn vị tính' }));
      return;
    }
    if (unitLooksLikeQuantity(unit)) {
      setError(t('mrl.unitLooksLikeQty', { defaultValue: 'Đơn vị tính không được chứa số lượng' }));
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setError(t('mrl.qtyMustBePositive', { defaultValue: 'Số lượng phải lớn hơn 0' }));
      return;
    }

    const isEditing = editingIndex !== null && Boolean(items[editingIndex]);
    setSaving(true);
    try {
      if (!list) {
        // Create list first with this item
        const res = await materialRequirementApi.create({
          requestId: reqId!,
          items: [
            {
              name,
              specification: draft.specification.trim(),
              unit,
              quantity: qty,
              notes: draft.notes.trim(),
            },
          ],
        });
        setList(res.data.data);
      } else if (isEditing && editingIndex !== null && items[editingIndex]) {
        // Update existing item
        const targetItem = items[editingIndex];
        const res = await materialRequirementApi.updateItem(list.id, targetItem.id, {
          name,
          specification: draft.specification.trim(),
          unit,
          quantity: qty,
          notes: draft.notes.trim(),
        });
        setList(res.data.data);
        setEditingIndex(null);
      } else {
        // Add item to existing list
        const res = await materialRequirementApi.addItem(list.id, {
          name,
          specification: draft.specification.trim(),
          unit,
          quantity: qty,
          notes: draft.notes.trim(),
        });
        setList(res.data.data);
      }
      setDraft(emptyItem());
      pushToast({
        kind: 'success',
        title: isEditing ? t('mrl.itemUpdatedToast') : t('mrl.itemAddedToast'),
      });
    } catch (err) {
      setError(te(getApiErrorMessage(err)));
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    if (!list) return;
    setSaving(true);
    try {
      const res = await materialRequirementApi.removeItem(list.id, itemId);
      setList(res.data.data);
      pushToast({ kind: 'success', title: t('mrl.itemRemovedToast') });
    } catch (err) {
      pushToast({ kind: 'error', title: te(getApiErrorMessage(err)) });
    } finally {
      setSaving(false);
    }
  };

  const handleSendToCustomer = async () => {
    if (!list || sending) return;
    if (items.length === 0) {
      setError(t('mrl.addOneBeforeSend'));
      return;
    }
    setSending(true);
    try {
      const res = await materialRequirementApi.sendToCustomer(list.id);
      setList(res.data.data);
      pushToast({
        kind: 'success',
        title: t('mrl.sentToCustomerSuccess', {
          defaultValue: 'Đã gửi danh sách vật tư vào đơn hàng và cuộc trò chuyện.',
        }),
      });
    } catch (err) {
      pushToast({ kind: 'error', title: te(getApiErrorMessage(err)) });
    } finally {
      setSending(false);
    }
  };

  const targetRoomId = list?.roomId || order.roomId || '';
  const chatQuery = new URLSearchParams();
  if (order.id) chatQuery.set('repairOrderId', order.id);
  if (reqId) chatQuery.set('repairRequestId', reqId);
  const chatHref = targetRoomId
    ? `/contractor/chat/${targetRoomId}?${chatQuery.toString()}`
    : `/contractor/chat?${chatQuery.toString()}`;

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="rounded-xl bg-copper-50 p-2 text-copper-600">
            <Package className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-navy-800">
              {t('mrl.title', { defaultValue: 'MATERIAL REQUIREMENT LIST' })}
            </h3>
            <p className="text-xs text-slate-500">
              {isSent
                ? t('mrl.sentStatusText', { defaultValue: 'Đã gửi danh sách cho khách hàng' })
                : t('mrl.draftStatusText', { defaultValue: 'Lập danh sách vật tư cần thiết cho công trình' })}
            </p>
          </div>
        </div>
        {isSent ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {t('mrl.statusSent', { defaultValue: 'Đã gửi khách hàng' })}
          </span>
        ) : list ? (
          <span className="inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700 border border-amber-200">
            {t('mrl.statusDraft', { defaultValue: 'Bản nháp' })}
          </span>
        ) : null}
      </div>

      {!list && !creating ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-8 text-center space-y-3">
          <Package className="mx-auto h-8 w-8 text-slate-400" />
          <div>
            <p className="text-sm font-semibold text-navy-800">
              {t('mrl.notCreatedYet', { defaultValue: 'Chưa lập danh sách vật liệu.' })}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {t('mrl.createNotice', { defaultValue: 'Khách hàng đã thanh toán 15% đặt cọc. Bạn có thể bắt đầu lập danh sách vật tư.' })}
            </p>
          </div>
          <Button
            variant="copper"
            size="sm"
            className="inline-flex items-center gap-1.5"
            onClick={() => setCreating(true)}
          >
            <Plus className="h-4 w-4" />
            <span>{t('mrl.createListBtn', { defaultValue: 'Create Material Requirement List' })}</span>
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {items.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-3.5 py-3 text-center w-12">{t('mrl.stt')}</th>
                    <th className="px-4 py-3">{t('mrl.name')}</th>
                    <th className="px-4 py-3">{t('mrl.spec')}</th>
                    <th className="px-4 py-3 text-center">{t('mrl.qty')}</th>
                    <th className="px-4 py-3">{t('mrl.unit')}</th>
                    <th className="px-4 py-3">{t('mrl.notes')}</th>
                    {!isSent ? <th className="px-3.5 py-3 text-right">{t('mrl.actionsCol')}</th> : null}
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
                      <td className="px-4 py-3 text-xs text-slate-500 max-w-xs truncate">{item.notes || '—'}</td>
                      {!isSent ? (
                        <td className="px-3.5 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              className="rounded p-1 text-slate-400 hover:text-navy-800 hover:bg-slate-100 transition-colors"
                              title={t('mrl.editTooltip')}
                              onClick={() => {
                                setEditingIndex(idx);
                                setDraft({
                                  name: item.name,
                                  specification: item.specification || '',
                                  unit: item.unit || '',
                                  quantity: String(item.quantity || ''),
                                  notes: item.notes || '',
                                });
                              }}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              className="rounded p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                              title={t('mrl.deleteTooltip')}
                              disabled={saving}
                              onClick={() => handleRemoveItem(item.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-400 italic">
              {t('mrl.emptyHint', { defaultValue: 'Chưa có vật tư nào trong danh sách. Thêm vật tư bên dưới.' })}
            </p>
          )}

          {!isSent ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                {editingIndex !== null ? t('mrl.editFormTitle') : t('mrl.addFormTitle')}
              </h4>
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                <Input
                  label={`${t('mrl.name')} *`}
                  placeholder={t('mrl.namePlaceholderInput')}
                  value={draft.name}
                  onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                />
                <Input
                  label={t('mrl.spec')}
                  placeholder={t('mrl.specPlaceholderInput')}
                  value={draft.specification}
                  onChange={(e) => setDraft((prev) => ({ ...prev, specification: e.target.value }))}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    label={`${t('mrl.qty')} *`}
                    type="number"
                    step="any"
                    min="0"
                    placeholder={t('mrl.qtyPlaceholderInput')}
                    value={draft.quantity}
                    onChange={(e) => setDraft((prev) => ({ ...prev, quantity: e.target.value }))}
                  />
                  <Input
                    label={`${t('mrl.unit')} *`}
                    placeholder={t('mrl.unitPlaceholderInput')}
                    value={draft.unit}
                    onChange={(e) => setDraft((prev) => ({ ...prev, unit: e.target.value }))}
                  />
                </div>
              </div>
              <Input
                label={t('mrl.notesOptionalInput')}
                placeholder={t('mrl.notesPlaceholderInput')}
                value={draft.notes}
                onChange={(e) => setDraft((prev) => ({ ...prev, notes: e.target.value }))}
              />

              {error ? (
                <div className="flex items-center gap-1.5 text-xs text-red-600">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              <div className="flex items-center gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  loading={saving}
                  disabled={saving || !draft.name.trim() || !draft.quantity || !draft.unit.trim()}
                  onClick={handleAddItem}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  <span>{editingIndex !== null ? t('mrl.saveEditBtn') : t('mrl.addToListBtn')}</span>
                </Button>
                {editingIndex !== null ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingIndex(null);
                      setDraft(emptyItem());
                    }}
                  >
                    {t('common.cancel')}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {!isSent && items.length > 0 ? (
            <div className="flex flex-col items-end gap-2 pt-2 border-t border-slate-100">
              <p className="text-xs text-slate-500 text-right">
                {t('mrl.sendShareHint')}
              </p>
              <Button
                variant="copper"
                loading={sending}
                disabled={sending || items.length === 0}
                className="inline-flex items-center gap-2 shadow-xs"
                onClick={handleSendToCustomer}
              >
                <Send className="h-4 w-4" />
                <span>{t('mrl.sendToCustomer')}</span>
              </Button>
            </div>
          ) : null}

          {isSent ? (
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              {list?.chatSynced === false ? (
                <Button
                  size="sm"
                  variant="copper"
                  loading={sending}
                  disabled={sending}
                  className="inline-flex items-center gap-1.5"
                  onClick={handleSendToCustomer}
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{t('mrl.syncToChatBtn')}</span>
                </Button>
              ) : null}
              <Button
                asChild
                size="sm"
                variant="outline"
                className="border-slate-200 inline-flex items-center gap-1.5"
              >
                <Link to={chatHref}>
                  <MessageSquare className="h-4 w-4 text-copper-600" />
                  <span>{t('mrl.viewConversation')}</span>
                </Link>
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

