import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { TextArea } from '@/components/ui/TextArea';
import { labeled, useI18n } from '@/locales';

const REASONS = ['QUALITY', 'DELAY', 'CONDUCT', 'PAYMENT', 'SAFETY', 'OTHER'] as const;

export function ComplaintForm({
  onSubmit,
  busy,
}: {
  onSubmit: (payload: { reason: string; description: string }) => void;
  busy?: boolean;
}) {
  const { t } = useI18n();
  const [reason, setReason] = useState<(typeof REASONS)[number]>('QUALITY');
  const [description, setDescription] = useState('');

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        onSubmit({ reason, description });
      }}
    >
      <div className="space-y-1.5">
        <label htmlFor="complaint-reason" className="block text-xs font-semibold text-slate-700">
          {t('complaint.reason')} *
        </label>
        <select
          id="complaint-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value as (typeof REASONS)[number])}
          className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none focus:border-navy-800 focus:ring-2 focus:ring-navy-800/10"
        >
          {REASONS.map((code) => (
            <option key={code} value={code}>
              {labeled(t, 'complaintReason', code)}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <TextArea
          label={`${t('complaint.description')} *`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          minLength={10}
          placeholder={t('complaint.formDescriptionPlaceholder')}
          rows={5}
          required
        />
      </div>

      <div className="pt-2">
        <Button
          type="submit"
          variant="copper"
          loading={busy}
          disabled={busy || description.trim().length < 10}
          className="w-full justify-center shadow-xs text-sm font-semibold sm:h-11"
        >
          {t('complaint.submit')}
        </Button>
      </div>
    </form>
  );
}
