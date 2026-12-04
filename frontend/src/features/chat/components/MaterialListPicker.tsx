import { useEffect, useMemo, useState } from 'react';
import type { AxiosError } from 'axios';
import { ClipboardList, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { MaterialItemLines } from '@/components/mrl/MaterialItemLines';
import {
  materialRequirementApi,
  normalizeMaterialRequirementLists,
  type MaterialRequirementList,
} from '@/lib/material-requirement-api';
import { useI18n } from '@/locales';

export function MaterialListPicker({
  open,
  busy,
  onClose,
  onSend,
}: {
  open: boolean;
  busy?: boolean;
  onClose: () => void;
  onSend: (list: MaterialRequirementList) => void;
}) {
  const { t } = useI18n();
  const [rows, setRows] = useState<MaterialRequirementList[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const getErrorMessage = (err: unknown): string => {
    const ax = err as AxiosError<{ message?: string }>;
    if (ax?.response?.status === 401) {
      return t('mrl.sessionExpired');
    }
    if (ax?.code === 'ECONNABORTED' || ax?.code === 'ERR_NETWORK' || !ax?.response) {
      return t('mrl.networkError');
    }
    return t('mrl.serverError');
  };

  const loadLists = () => {
    setLoading(true);
    setError('');
    materialRequirementApi
      .mine({ status: 'DRAFT' })
      .then((res) => {
        const raw = res.data?.data;
        const normalized = normalizeMaterialRequirementLists(raw);
        const lists = normalized.filter((row) => {
          const isSaved = row.kind === 'SAVED' && row.status === 'DRAFT';
          const hasItems = Array.isArray(row.items) && row.items.length > 0;
          return isSaved && hasItems;
        });
        setRows(lists);
        setSelectedId(lists[0]?.id || '');
        setError('');
      })
      .catch((err: unknown) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!open) return;
    loadLists();
  }, [open]);

  const selected = useMemo(() => rows.find((row) => row.id === selectedId) || null, [rows, selectedId]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-navy-900/40 p-4 sm:place-items-center">
      <div className="w-full max-w-lg rounded-[22px] bg-white p-5 shadow-lift">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper-600">{t('mrl.pickerTitle')}</p>
        <h2 className="mt-1 font-display text-xl text-navy-800">{t('mrl.savedLists')}</h2>
        {loading ? (
          <div className="mt-4 flex items-center gap-2 text-sm text-ink-500">
            <Loader2 className="h-4 w-4 animate-spin text-copper-600" />
            <span>{t('mrl.loadingLists')}</span>
          </div>
        ) : null}
        {error ? (
          <div className="mt-4 flex items-center justify-between rounded-xl bg-red-50 p-3 text-sm text-red-600">
            <span>{error}</span>
            <button
              type="button"
              onClick={loadLists}
              className="ml-3 shrink-0 font-semibold underline hover:text-red-700"
            >
              {t('common.retry') || 'Thử lại'}
            </button>
          </div>
        ) : null}
        {!loading && !rows.length && !error ? (
          <p className="mt-4 text-sm text-ink-500">{t('mrl.pickerEmpty')}</p>
        ) : null}
        <div className="mt-4 max-h-56 space-y-2 overflow-y-auto">
          {rows.map((row) => (
            <button
              key={row.id}
              type="button"
              onClick={() => setSelectedId(row.id)}
              className={`w-full rounded-2xl border px-4 py-3 text-left transition-colors ${
                selectedId === row.id ? 'border-copper-400 bg-paper-100' : 'border-navy-800/10 bg-white hover:bg-paper-50'
              }`}
            >
              <p className="font-medium text-navy-800">
                {row.title || row.requestTitle || row.requestCode || t('mrl.savedLists')}
              </p>
              <p className="text-xs text-ink-400">
                {row.requestCode ? `${row.requestCode} · ` : ''}
                {(row.items || []).length} {t('mrl.itemCount')}
              </p>
            </button>
          ))}
        </div>
        {selected ? (
          <div className="mt-4 rounded-2xl border border-navy-800/10 bg-paper-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-copper-600">{t('mrl.preview')}</p>
            <div className="mt-2 max-h-40 overflow-y-auto">
              <MaterialItemLines items={selected.items || []} compact />
            </div>
            {selected.siteAddress ? <p className="mt-2 text-xs text-ink-400">{selected.siteAddress}</p> : null}
          </div>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button disabled={!selected || busy} onClick={() => selected && onSend(selected)}>
            <ClipboardList className="h-4 w-4" />
            {t('mrl.confirmSend')}
          </Button>
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </div>
      </div>
    </div>
  );
}
