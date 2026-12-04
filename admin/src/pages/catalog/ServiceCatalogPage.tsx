import { useEffect, useState } from 'react';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/Button';
import { GlassCard } from '@/components/GlassCard';
import { PageHeader } from '@/components/PageHeader';
import { getApiErrorMessage } from '@/services/api';
import { adminApi, type AdminCatalogPayload, type AdminCatalogService } from '@/services/admin.api';
import { MaterialCatalogPanel } from '@/pages/catalog/MaterialCatalogPanel';
import { ServiceSuggestionsPanel } from '@/pages/catalog/ServiceSuggestionsPanel';
import { useToastStore } from '@/stores/toast.store';

const GROUPS = ['Electrical', 'Plumbing', 'Painting', 'Tiling', 'Interior', 'Repair', 'Construction'] as const;

const emptyForm = { name: '', category: 'Electrical', description: '', status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE' };

export function ServiceCatalogPage() {
  const { t } = useTranslation();
  const push = useToastStore((s) => s.push);
  const [data, setData] = useState<AdminCatalogPayload | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AdminCatalogService | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [similar, setSimilar] = useState<string[]>([]);
  const [acknowledgeSimilar, setAcknowledgeSimilar] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'services' | 'materials' | 'suggestions'>('services');

  const load = async (next?: { q?: string; category?: string; status?: string }) => {
    const payload = await adminApi.listCatalog({
      q: next?.q ?? query,
      category: next?.category ?? category,
      status: next?.status ?? status,
    });
    setData(payload);
  };

  useEffect(() => {
    void load().catch((err) => push('error', getApiErrorMessage(err)));
    // The first load uses the initial empty filters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setSimilar([]);
    setAcknowledgeSimilar(false);
    setOpen(true);
  }

  function openEdit(item: AdminCatalogService) {
    setEditing(item);
    setForm({
      name: item.name,
      category: item.category,
      description: item.description || '',
      status: item.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    });
    setSimilar([]);
    setAcknowledgeSimilar(false);
    setOpen(true);
  }

  async function save() {
    setBusy(true);
    try {
      const body = { ...form, acknowledgeSimilar };
      if (editing) await adminApi.updateCatalog(editing.id, body);
      else await adminApi.createCatalog(body);
      setOpen(false);
      push('success', t('catalog.saved'));
      await load();
    } catch (err) {
      const details = (err as AxiosError<{ details?: { code?: string; similar?: { name: string }[] } }>).response?.data?.details;
      if (details?.code === 'SIMILAR_SERVICE') {
        setSimilar((details.similar || []).map((item) => item.name));
        return;
      }
      push('error', getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(item: AdminCatalogService) {
    setBusy(true);
    try {
      await adminApi.setCatalogStatus(item.id, item.status === 'INACTIVE' ? 'ACTIVE' : 'INACTIVE');
      push('success', t('catalog.statusSaved'));
      await load();
    } catch (err) {
      push('error', getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function review(id: string, decision: 'approve' | 'reject') {
    setBusy(true);
    try {
      await adminApi.reviewCatalogService(id, decision);
      push('success', decision === 'approve' ? t('catalog.approved') : t('catalog.rejected'));
      await load();
    } catch (err) {
      push('error', getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const stats = data?.stats;

  return (
    <div>
      <PageHeader
        eyebrow={t('nav.system')}
        title={t('catalog.title')}
        description={tab === 'materials' ? t('catalog.materials.description') : t('catalog.description')}
      />
      <div className="mb-5 flex flex-wrap gap-2">
        <FilterChip active={tab === 'services'} onClick={() => setTab('services')}>
          {t('catalog.materials.tabServices')}
        </FilterChip>
        <FilterChip active={tab === 'materials'} onClick={() => setTab('materials')}>
          {t('catalog.materials.tabMaterials')}
        </FilterChip>
        <FilterChip active={tab === 'suggestions'} onClick={() => setTab('suggestions')}>
          {t('catalog.suggestions.tab')}
        </FilterChip>
      </div>
      {tab === 'suggestions' ? <ServiceSuggestionsPanel /> : null}
      {tab === 'materials' ? <MaterialCatalogPanel /> : null}
      {tab === 'services' ? (
      <>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          [stats?.total ?? 0, t('catalog.total')],
          [stats?.active ?? 0, t('catalog.active')],
          [stats?.inactive ?? 0, t('catalog.inactive')],
          [stats?.proposals ?? 0, t('catalog.proposals')],
        ].map(([value, label]) => (
          <GlassCard key={String(label)}>
            <p className="font-display text-3xl text-[#16283C]">{value}</p>
            <p className="mt-1 text-sm text-[#526477]">{label}</p>
          </GlassCard>
        ))}
      </div>

      {data?.proposals?.length ? (
        <GlassCard className="mb-5">
          <h2 className="font-display text-lg font-bold text-[#16283C]">{t('catalog.proposalTitle')}</h2>
          <ul className="mt-3 space-y-3">
            {data.proposals.map((item) => (
              <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#E1E7ED] bg-white px-4 py-3 shadow-sm">
                <div>
                  <p className="font-semibold text-[#16283C]">{item.name}</p>
                  <p className="text-xs text-[#526477]">
                    {t(`category.${item.category}`)}
                    {item.proposerName ? ` · ${item.proposerName}` : ''}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-[#2B6280]">{t('catalog.pending')}</p>
                </div>
                <div className="flex gap-2">
                  <Button disabled={busy} onClick={() => void review(item.id, 'approve')}>
                    {t('catalog.approve')}
                  </Button>
                  <Button variant="danger" disabled={busy} onClick={() => void review(item.id, 'reject')}>
                    {t('catalog.reject')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </GlassCard>
      ) : null}

      <GlassCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            value={query}
            placeholder={t('catalog.search')}
            onChange={(event) => {
              const q = event.target.value;
              setQuery(q);
              void load({ q }).catch((err) => push('error', getApiErrorMessage(err)));
            }}
            className="w-full max-w-sm rounded-xl border border-[#E1E7ED] bg-white px-3.5 py-2.5 text-sm text-[#16283C] placeholder:text-[#94A3B8] outline-none focus:border-[#2B6280]"
          />
          <Button onClick={openCreate}>{t('catalog.add')}</Button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <FilterChip active={category === ''} onClick={() => { setCategory(''); void load({ category: '' }); }}>
            {t('catalog.all')}
          </FilterChip>
          {GROUPS.map((item) => (
            <FilterChip
              key={item}
              active={category === item}
              onClick={() => {
                setCategory(item);
                void load({ category: item });
              }}
            >
              {t(`category.${item}`)}
            </FilterChip>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          {['', 'ACTIVE', 'INACTIVE'].map((item) => (
            <FilterChip
              key={item || 'all-status'}
              active={status === item}
              onClick={() => {
                setStatus(item);
                void load({ status: item });
              }}
            >
              {item === 'ACTIVE' ? t('catalog.activeOption') : item === 'INACTIVE' ? t('catalog.inactiveOption') : t('catalog.all')}
            </FilterChip>
          ))}
        </div>
        <div className="mt-4 overflow-x-auto rounded-xl border border-[#E1E7ED] bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-[#E1E7ED] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#526477]">
              <tr>
                <th className="px-4 py-3.5 whitespace-nowrap">{t('catalog.name')}</th>
                <th className="px-4 py-3.5 whitespace-nowrap">{t('catalog.group')}</th>
                <th className="px-4 py-3.5 whitespace-nowrap">{t('catalog.status')}</th>
                <th className="px-4 py-3.5 whitespace-nowrap">{t('catalog.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1E7ED]">
              {(data?.items || []).map((item) => (
                <tr key={item.id} className="text-[#16283C] transition-colors hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3.5 pr-3">
                    <p className="font-semibold text-[#16283C]">{item.name}</p>
                    {item.description ? <p className="mt-0.5 text-xs text-[#526477]">{item.description}</p> : null}
                  </td>
                  <td className="px-4 py-3.5 text-[#526477]">{t(`category.${item.category}`)}</td>
                  <td className="px-4 py-3.5">
                    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                      item.status === 'INACTIVE' ? 'bg-[#F1F5F9] text-[#64748B]' : 'bg-[#DCFCE7] text-[#166534]'
                    }`}>
                      {item.status === 'INACTIVE' ? t('catalog.inactiveOption') : t('catalog.activeOption')}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" disabled={busy} onClick={() => openEdit(item)}>
                        {t('catalog.edit')}
                      </Button>
                      <Button variant="ghost" disabled={busy} onClick={() => void toggle(item)}>
                        {item.status === 'INACTIVE' ? t('catalog.activate') : t('catalog.deactivate')}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data?.items?.length ? <p className="py-8 text-center text-sm text-[#526477]">{t('catalog.empty')}</p> : null}
        </div>
      </GlassCard>

      {open ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#E1E7ED] bg-white p-6 shadow-xl">
            <h2 className="font-display text-xl font-bold text-[#16283C]">{editing ? t('catalog.edit') : t('catalog.add')}</h2>
            <label className="mt-4 block text-sm font-medium text-[#16283C]">
              {t('catalog.name')}
              <input
                value={form.name}
                onChange={(event) => {
                  setForm((cur) => ({ ...cur, name: event.target.value }));
                  setSimilar([]);
                  setAcknowledgeSimilar(false);
                }}
                className="mt-1.5 w-full rounded-xl border border-[#E1E7ED] bg-white px-3.5 py-2.5 text-sm text-[#16283C] outline-none focus:border-[#2B6280]"
              />
            </label>
            <label className="mt-3 block text-sm font-medium text-[#16283C]">
              {t('catalog.group')}
              <select
                value={form.category}
                onChange={(event) => setForm((cur) => ({ ...cur, category: event.target.value }))}
                className="mt-1.5 w-full rounded-xl border border-[#E1E7ED] bg-white px-3.5 py-2.5 text-sm text-[#16283C] outline-none focus:border-[#2B6280]"
              >
                {GROUPS.map((item) => (
                  <option key={item} value={item}>
                    {t(`category.${item}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-3 block text-sm font-medium text-[#16283C]">
              {t('catalog.descriptionField')}
              <textarea
                value={form.description}
                rows={3}
                onChange={(event) => setForm((cur) => ({ ...cur, description: event.target.value }))}
                className="mt-1.5 w-full rounded-xl border border-[#E1E7ED] bg-white px-3.5 py-2.5 text-sm text-[#16283C] outline-none focus:border-[#2B6280]"
              />
            </label>
            <label className="mt-3 block text-sm font-medium text-[#16283C]">
              {t('catalog.status')}
              <select
                value={form.status}
                onChange={(event) => setForm((cur) => ({ ...cur, status: event.target.value as 'ACTIVE' | 'INACTIVE' }))}
                className="mt-1.5 w-full rounded-xl border border-[#E1E7ED] bg-white px-3.5 py-2.5 text-sm text-[#16283C] outline-none focus:border-[#2B6280]"
              >
                <option value="ACTIVE">{t('catalog.activeOption')}</option>
                <option value="INACTIVE">{t('catalog.inactiveOption')}</option>
              </select>
            </label>
            {similar.length ? (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
                <p>{t('catalog.similar')}</p>
                <p className="mt-1 font-semibold">{similar.join(', ')}</p>
                <label className="mt-2 flex items-center gap-2">
                  <input type="checkbox" checked={acknowledgeSimilar} onChange={(event) => setAcknowledgeSimilar(event.target.checked)} />
                  {t('catalog.confirmSimilar')}
                </label>
              </div>
            ) : null}
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setOpen(false)}>
                {t('catalog.cancel')}
              </Button>
              <Button disabled={busy || !form.name.trim() || (similar.length > 0 && !acknowledgeSimilar)} onClick={() => void save()}>
                {t('catalog.save')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      </>
      ) : null}
    </div>
  );
}

function FilterChip({ active, children, onClick }: { active: boolean; children: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
        active
          ? 'border-[#2B6280] bg-[#2B6280] text-white shadow-sm'
          : 'border-[#E1E7ED] bg-white text-[#526477] hover:bg-[#F8FAFC] hover:text-[#16283C]'
      }`}
    >
      {children}
    </button>
  );
}
