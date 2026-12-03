import { Check, X } from 'lucide-react';
import { useI18n } from '@/locales';
import type { ComplaintStatus } from '../types/complaint.types';
import { getComplaintStepper } from '../utils/complaintHelpers';

interface ComplaintTimelineProps {
  status: ComplaintStatus;
  compact?: boolean;
}

export function ComplaintTimeline({ status, compact = false }: ComplaintTimelineProps) {
  const { t } = useI18n();
  const steps = getComplaintStepper(status, t);

  return (
    <div className="w-full">
      <div className="relative flex items-center justify-between">
        {/* Step 1 to Step 2 connecting line */}
        <div
          className={`absolute top-1/2 left-[15%] right-[50%] -translate-y-1/2 h-0.5 transition-colors ${
            steps[1].state === 'completed' || steps[1].state === 'current'
              ? 'bg-navy-800'
              : 'bg-slate-200'
          }`}
        />

        {/* Step 2 to Step 3 connecting line */}
        <div
          className={`absolute top-1/2 left-[50%] right-[15%] -translate-y-1/2 h-0.5 transition-colors ${
            steps[2].state === 'success'
              ? 'bg-emerald-600'
              : steps[2].state === 'rejected'
              ? 'bg-rose-500'
              : steps[2].state === 'completed'
              ? 'bg-navy-800'
              : 'bg-slate-200'
          }`}
        />

        {/* 3 Step Nodes */}
        {steps.map((step, idx) => {
          let nodeBg = 'bg-slate-200 text-slate-400 border-2 border-slate-300';
          let textColor = 'text-slate-400';

          if (step.state === 'completed') {
            nodeBg = 'bg-navy-800 text-white border-2 border-navy-800';
            textColor = 'text-navy-900 font-semibold';
          } else if (step.state === 'current') {
            nodeBg = 'bg-white text-navy-800 border-2 border-navy-800 shadow-sm';
            textColor = 'text-navy-800 font-bold';
          } else if (step.state === 'success') {
            nodeBg = 'bg-emerald-600 text-white border-2 border-emerald-600';
            textColor = 'text-emerald-700 font-semibold';
          } else if (step.state === 'rejected') {
            nodeBg = 'bg-rose-600 text-white border-2 border-rose-600';
            textColor = 'text-rose-700 font-semibold';
          }

          return (
            <div key={idx} className="relative z-10 flex flex-col items-center">
              <div
                className={`flex h-6 w-6 items-center justify-center rounded-full transition-transform ${nodeBg} ${
                  step.state === 'current' ? 'ring-4 ring-navy-800/10 scale-110' : ''
                }`}
              >
                {step.state === 'completed' && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                {step.state === 'success' && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                {step.state === 'rejected' && <X className="h-3.5 w-3.5 stroke-[2.5]" />}
                {step.state === 'current' && <span className="h-2 w-2 rounded-full bg-navy-800 animate-pulse" />}
                {step.state === 'pending' && <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />}
              </div>
              <span
                className={`mt-1.5 text-center text-xs tracking-tight ${textColor} ${
                  compact ? 'text-[11px]' : ''
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
