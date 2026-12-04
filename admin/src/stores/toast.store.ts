import { create } from 'zustand';
import type { NotificationSemantic } from '@/features/notifications/notificationSemantic';

export type ToastKind =
  | 'success'
  | 'error'
  | 'info'
  | 'warning'
  | 'pending'
  | 'new_message'
  | 'new_review'
  | NotificationSemantic;

interface Toast {
  id: string;
  kind: ToastKind;
  semanticType?: NotificationSemantic;
  title: string;
}

interface ToastState {
  items: Toast[];
  push: (kind: ToastKind, title: string, semanticType?: NotificationSemantic) => void;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastState>((set) => ({
  items: [],
  push: (kind, title, semanticType) => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    set((state) => ({ items: [...state.items.slice(-4), { id, kind, title, semanticType }] }));
    window.setTimeout(() => {
      set((state) => ({ items: state.items.filter((item) => item.id !== id) }));
    }, 4200);
  },
  dismiss: (id) => set((state) => ({ items: state.items.filter((item) => item.id !== id) })),
}));
