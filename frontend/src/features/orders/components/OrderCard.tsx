import { Link } from 'react-router-dom';
import { ArrowUpRight, Calendar, User } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ListRow } from '@/components/ui/surfaces';
import { vnd } from '@/lib/partner-api';
import { useI18n } from '@/locales';
import type { Order } from '../types/order.types';
import { OrderStatusBadge } from './OrderStatusBadge';

interface OrderCardProps {
  order: Order;
  to: string;
  state?: unknown;
  partyLabel?: string;
  partyHint?: string;
  customerView?: boolean;
}

export function OrderCard({ order, to, state, partyLabel, partyHint, customerView }: OrderCardProps) {
  const { t } = useI18n();
  const date = new Date(order.createdAt || Date.now()).toLocaleDateString(undefined, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  return (
    <ListRow className="group transition-colors duration-150 hover:bg-slate-50/80 px-4 sm:px-6 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {order.orderCode ? (
              <span className="font-mono text-xs font-semibold text-copper-600 bg-copper-50/90 border border-copper-200/60 px-2 py-0.5 rounded-md">
                {order.orderCode}
              </span>
            ) : null}
            <OrderStatusBadge status={order.status} customerView={customerView} />
            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
              <Calendar className="h-3 w-3" />
              {date}
            </span>
          </div>

          <Link to={to} state={state} className="block group/link">
            <h3 className="text-base font-semibold text-navy-800 group-hover/link:text-copper-600 transition-colors line-clamp-1">
              {order.title}
            </h3>
          </Link>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            {partyLabel ? (
              <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                <User className="h-3.5 w-3.5 text-slate-400" />
                {partyLabel}
              </span>
            ) : null}
            {partyHint ? <span className="text-slate-400">{partyHint}</span> : null}
          </div>
        </div>

        <div className="flex items-center justify-between sm:flex-col sm:items-end gap-2 shrink-0 pt-2 sm:pt-0 border-t border-slate-100 sm:border-0">
          <div className="text-right">
            <span className="text-xs text-slate-400 block sm:hidden">{t('orders.detail.amount')}</span>
            <span className="text-base font-bold text-navy-800">{vnd(order.amount ?? 0)}</span>
          </div>

          <Button asChild size="sm" variant="outline" className="shrink-0 group/btn border-slate-200 hover:border-navy-800/20 hover:bg-navy-800 hover:text-white transition-all">
            <Link to={to} state={state} className="inline-flex items-center gap-1">
              {t('common.viewDetail')}
              <ArrowUpRight className="h-3.5 w-3.5 opacity-60 group-hover/btn:opacity-100 transition-opacity" />
            </Link>
          </Button>
        </div>
      </div>
    </ListRow>
  );
}
