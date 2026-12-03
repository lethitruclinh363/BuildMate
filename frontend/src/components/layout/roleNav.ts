import {
  Bell,
  ClipboardCheck,
  ClipboardList,
  Inbox,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  Package,
  Scale,
  Star,
  Store,
  UserRound,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import type { DashboardNavItem } from './DashboardShell';

type Translate = (path: string) => string;

export function customerNav(t: Translate): DashboardNavItem[] {
  return [
    { to: '/customer/dashboard', label: t('nav.customer.home'), icon: LayoutDashboard, end: true },
    { to: '/customer/explore', label: t('nav.customer.search'), icon: MapPin },
    { to: '/customer/request/history', label: t('nav.customer.requests'), icon: Wrench },
    { to: '/customer/chat', label: t('nav.customer.messages'), icon: MessageSquare },
    { to: '/customer/orders', label: t('nav.customer.orders'), icon: ClipboardList },
    { to: '/customer/material-lists', label: t('nav.customer.materialLists'), icon: Package },
    { to: '/customer/reviews', label: t('nav.customer.reviews'), icon: Star },
    { to: '/customer/complaints', label: t('nav.customer.complaints'), icon: Scale },
    { to: '/customer/notifications', label: t('nav.customer.alerts'), icon: Bell },
    { to: '/customer/profile', label: t('nav.customer.profile'), icon: UserRound },
  ];
}

export function contractorNav(t: Translate): DashboardNavItem[] {
  const profileGroup = t('nav.contractor.profileGroup');
  const workGroup = t('nav.contractor.workGroup');
  const customersGroup = t('nav.contractor.customersGroup');
  const financeGroup = t('nav.contractor.financeGroup');
  const accountGroup = t('nav.contractor.accountGroup');

  return [
    { to: '/contractor/dashboard', label: t('nav.contractor.overview'), icon: LayoutDashboard, end: true },
    { to: '/contractor/profile/edit', label: t('nav.contractor.publicProfile'), icon: Store, section: profileGroup },
    { to: '/contractor/verification', label: t('nav.contractor.profile'), icon: ClipboardCheck, section: profileGroup },
    { to: '/contractor/services', label: t('nav.contractor.services'), icon: Wrench, section: workGroup },
    { to: '/contractor/requests', label: t('nav.contractor.requests'), icon: Inbox, section: workGroup },
    { to: '/contractor/orders', label: t('nav.contractor.orders'), icon: ClipboardList, section: workGroup },
    { to: '/contractor/customers', label: t('nav.contractor.customers'), icon: Users, section: customersGroup },
    { to: '/contractor/chat', label: t('nav.contractor.messages'), icon: MessageSquare, section: customersGroup },
    { to: '/contractor/reviews', label: t('nav.contractor.reviews'), icon: Star, section: customersGroup },
    { to: '/contractor/earnings', label: t('nav.contractor.revenue'), icon: Wallet, section: financeGroup },
    { to: '/contractor/notifications', label: t('nav.contractor.alerts'), icon: Bell, section: accountGroup },
    { to: '/contractor/account', label: t('nav.contractor.account'), icon: UserRound, section: accountGroup },
  ];
}
