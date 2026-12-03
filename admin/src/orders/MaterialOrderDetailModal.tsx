import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X,
  Package,
  User,
  Store,
  MapPin,
  Calendar,
  Clock,
  Star,
  FileText,
} from 'lucide-react';
import { adminApi } from '@/services/admin.api';
import { Badge } from '@/components/Badge';
import { Button } from '@/components/Button';
import { Spinner } from '@/components/Spinner';
import { ErrorState } from '@/components/ErrorState';
import { formatDate, vnd, formatQtyWithUnit, mediaUrl } from '@/lib/utils';
import type { AdminMaterialOrderDetail } from '@/types/admin';

interface MaterialOrderDetailModalProps {
  id: string | null;
  open: boolean;
  onClose: () => void;
}

export function MaterialOrderDetailModal({ id, open, onClose }: MaterialOrderDetailModalProps) {
  const { t } = useTranslation();
  const [data, setData] = useState<AdminMaterialOrderDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !id) {
      setData(null);
      setError(null);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    adminApi
      .getMaterialOrder(id)
      .then((res) => {
        if (isMounted) setData(res);
      })
      .catch((err) => {
        if (isMounted) setError(err?.response?.data?.message || err?.message || 'Không thể tải chi tiết đơn hàng');
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [id, open]);

  if (!open) return null;

  const statusTone = (status: string) => {
    switch (status) {
      case 'COMPLETED':
        return 'success';
      case 'DELIVERED':
        return 'warn';
      case 'CANCELLED':
        return 'danger';
      case 'CONFIRMED':
        return 'info';
      default:
        return 'neutral';
    }
  };

  const statusLabel = (status: string) => {
    switch (status) {
      case 'CONFIRMED':
        return t('orderStatus.materialConfirmed', 'Đã chấp nhận báo giá');
      case 'DELIVERED':
        return t('orderStatus.materialDelivered', 'Chờ khách hàng xác nhận');
      case 'COMPLETED':
        return t('orderStatus.materialCompleted', 'Đã hoàn thành');
      case 'CANCELLED':
        return t('orderStatus.materialCancelled', 'Đã hủy');
      default:
        return status;
    }
  };

  const confirmMethodLabel = (method?: string | null) => {
    if (!method) return '—';
    if (method === 'SYSTEM_AUTO') return 'Hệ thống tự động xác nhận (SYSTEM_AUTO)';
    return 'Thủ công (MANUAL)';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-[#2B6280]/10 p-2.5 text-[#2B6280]">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display text-lg font-bold text-navy-800">
                  {data?.requestCode || t('pages.materialOrderDetails', 'Chi tiết đơn vật liệu')}
                </h3>
                {data?.status && (
                  <Badge tone={statusTone(data.status)}>{statusLabel(data.status)}</Badge>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {data?.title || t('pages.ordersDesc', 'Theo dõi và thống kê các giao dịch trên hệ thống.')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading ? (
            <div className="py-16">
              <Spinner />
            </div>
          ) : error ? (
            <ErrorState body={error} />
          ) : data ? (
            <>
              {/* SECTION A: General info */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <FileText className="h-4 w-4 text-[#2B6280]" />
                  <span>{t('pages.generalInfo', 'A. Thông tin chung')}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Customer box */}
                  <div className="rounded-xl border border-slate-200/90 bg-white p-4 space-y-2 shadow-xs">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      <User className="h-4 w-4 text-copper-600" />
                      <span>{t('pages.customer', 'Khách hàng')}</span>
                    </div>
                    <div className="pt-0.5">
                      <p className="font-bold text-navy-800 text-sm">{data.customer?.name || '—'}</p>
                      {data.customer?.phone ? (
                        <p className="text-xs text-slate-500 mt-1">SĐT: {data.customer.phone}</p>
                      ) : null}
                      {data.customer?.email ? (
                        <p className="text-xs text-slate-500 truncate">Email: {data.customer.email}</p>
                      ) : null}
                    </div>
                  </div>

                  {/* Store box */}
                  <div className="rounded-xl border border-slate-200/90 bg-white p-4 space-y-2 shadow-xs">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      <Store className="h-4 w-4 text-emerald-600" />
                      <span>{t('pages.store', 'Cửa hàng vật liệu')}</span>
                    </div>
                    <div className="pt-0.5">
                      <p className="font-bold text-navy-800 text-sm">{data.store?.name || '—'}</p>
                      {data.store?.phone ? (
                        <p className="text-xs text-slate-500 mt-1">SĐT: {data.store.phone}</p>
                      ) : null}
                      {data.store?.address ? (
                        <p className="text-xs text-slate-500 truncate">Địa chỉ: {data.store.address}</p>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* Delivery site and date info */}
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-slate-600">
                      <MapPin className="h-4 w-4 text-rose-500 shrink-0" />
                      <span>
                        <strong className="text-slate-700">Địa chỉ giao hàng:</strong>{' '}
                        {data.siteAddress || data.store?.address || '—'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-500 shrink-0">
                      <Calendar className="h-4 w-4 text-slate-400" />
                      <span>
                        <strong>Ngày tạo:</strong> {formatDate(data.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION B: Quotation details */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    <Package className="h-4 w-4 text-copper-600" />
                    <span>{t('pages.quotationDetails', 'B. Chi tiết báo giá vật liệu')}</span>
                  </div>
                  {data.quote?.acceptedAt && (
                    <span className="text-xs text-slate-500">
                      Đã chấp nhận: {formatDate(data.quote.acceptedAt)}
                    </span>
                  )}
                </div>

                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3">Vật liệu</th>
                        <th className="py-2.5 px-3">Quy cách</th>
                        <th className="py-2.5 px-3 text-center">Số lượng yêu cầu</th>
                        <th className="py-2.5 px-3 text-center">Số lượng bán</th>
                        <th className="py-2.5 px-3 text-right">Đơn giá</th>
                        <th className="py-2.5 px-3 text-right">Thành tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.quote?.items && data.quote.items.length > 0 ? (
                        data.quote.items.map((item) => (
                          <tr key={item.id} className="hover:bg-slate-50/50">
                            <td className="py-2.5 px-3 font-medium text-navy-800">{item.name}</td>
                            <td className="py-2.5 px-3 text-slate-500">{item.specification || '—'}</td>
                            <td className="py-2.5 px-3 text-center text-slate-700 font-medium">
                              {formatQtyWithUnit(item.quantity, item.unit)}
                            </td>
                            <td className="py-2.5 px-3 text-center text-slate-700 font-medium">
                              {formatQtyWithUnit(item.availableQty, item.unit)}
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-600">
                              {vnd(item.unitPrice)}{item.unit ? `/${item.unit}` : ''}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-[#2B6280]">
                              {vnd(item.lineTotal)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-400">
                            Không có dữ liệu mặt hàng báo giá
                          </td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot className="border-t border-slate-200 bg-slate-50/80 font-medium text-xs">
                      <tr>
                        <td colSpan={5} className="py-2 px-3 text-right text-slate-500">
                          Tiền vật liệu:
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-slate-700">
                          {vnd(data.quote?.materialAmount || 0)}
                        </td>
                      </tr>
                      <tr>
                        <td colSpan={5} className="py-2 px-3 text-right text-slate-500">
                          Phí giao hàng:
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-slate-700">
                          {vnd(data.quote?.deliveryFee || 0)}
                        </td>
                      </tr>
                      <tr className="border-t border-slate-200 text-sm font-bold bg-amber-50/40">
                        <td colSpan={5} className="py-3 px-3 text-right text-navy-800">
                          Tổng giá trị báo giá:
                        </td>
                        <td className="py-3 px-3 text-right text-copper-600 font-black">
                          {vnd(data.quote?.totalAmount || 0)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* SECTION C: Completion info */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <Clock className="h-4 w-4 text-emerald-600" />
                  <span>{t('pages.completionInfo', 'C. Thông tin hoàn thành đơn hàng')}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-slate-200/90 bg-white p-3.5 space-y-1">
                    <p className="font-semibold text-slate-500">Ngày chấp nhận báo giá</p>
                    <p className="font-bold text-navy-800">
                      {formatDate(data.completion?.confirmedAt)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200/90 bg-white p-3.5 space-y-1">
                    <p className="font-semibold text-slate-500">Cửa hàng xác nhận giao</p>
                    <p className="font-bold text-navy-800">
                      {formatDate(data.completion?.storeCompletedAt)}
                    </p>
                    {data.completion?.storeCompletedAt && (
                      <p className="text-[11px] text-slate-500">
                        {confirmMethodLabel(data.completion?.storeConfirmMethod)}
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200/90 bg-white p-3.5 space-y-1">
                    <p className="font-semibold text-slate-500">Khách hàng xác nhận nhận</p>
                    <p className="font-bold text-navy-800">
                      {formatDate(data.completion?.customerCompletedAt)}
                    </p>
                    {data.completion?.customerCompletedAt && (
                      <p className="text-[11px] text-slate-500">
                        {confirmMethodLabel(data.completion?.customerConfirmMethod)}
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200/90 bg-white p-3.5 space-y-1">
                    <p className="font-semibold text-slate-500">Ngày hoàn thành đơn hàng</p>
                    <p className="font-bold text-emerald-700">
                      {formatDate(data.completion?.completedAt)}
                    </p>
                  </div>
                </div>
              </div>

              {/* SECTION D: Associated review */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <Star className="h-4 w-4 text-amber-500" />
                  <span>{t('pages.reviewInfo', 'D. Đánh giá cửa hàng')}</span>
                </div>

                {data.review ? (
                  <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`h-4 w-4 ${
                                star <= (data.review?.rating || 0)
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-200 fill-slate-100'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="font-bold text-sm text-amber-800">
                          {data.review.rating}.0 / 5.0
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">
                        {formatDate(data.review.createdAt)}
                      </span>
                    </div>

                    <p className="text-xs text-slate-700 italic bg-white/70 p-3 rounded-lg border border-amber-100">
                      "{data.review.comment || 'Không có nhận xét văn bản.'}"
                    </p>

                    {data.review.images && data.review.images.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold text-slate-500 uppercase">Hình ảnh thực tế</p>
                        <div className="flex flex-wrap gap-2">
                          {data.review.images.map((img, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setPreviewImage(mediaUrl(img))}
                              className="h-16 w-16 overflow-hidden rounded-lg border border-slate-200 hover:opacity-90 transition-opacity"
                            >
                              <img
                                src={mediaUrl(img)}
                                alt={`Review photo ${idx + 1}`}
                                className="h-full w-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 text-center text-xs text-slate-500">
                    {data.status === 'COMPLETED'
                      ? 'Khách hàng chưa gửi đánh giá cho đơn hàng này.'
                      : 'Đơn hàng chưa hoàn thành, chưa thể gửi đánh giá.'}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-100 px-6 py-3.5 bg-slate-50/50 flex justify-end">
          <Button variant="outline" onClick={onClose}>
            {t('common.close', 'Đóng')}
          </Button>
        </div>
      </div>

      {/* Image preview lightbox */}
      {previewImage && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150"
          onClick={() => setPreviewImage(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img src={previewImage} alt="Preview" className="max-h-[85vh] max-w-full rounded-xl object-contain shadow-2xl" />
            <button
              type="button"
              onClick={() => setPreviewImage(null)}
              className="absolute -top-3 -right-3 rounded-full bg-white p-2 text-slate-700 shadow-lg hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
