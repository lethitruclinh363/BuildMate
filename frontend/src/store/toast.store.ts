import { create } from 'zustand';
import type { NotificationSemantic } from '@/features/notification/notificationSemantic';

export type ToastKind =
  | 'success'
  | 'error'
  | 'warning'
  | 'info'
  | 'pending'
  | 'new_message'
  | 'new_review'
  | NotificationSemantic;

export interface ToastItem {
  id: string;
  kind: ToastKind;
  semanticType?: NotificationSemantic;
  title: string;
  body?: string;
  link?: string;
  prominent?: boolean;
  dedupeKey?: string;
}

interface ToastState {
  items: ToastItem[];
  push: (toast: Omit<ToastItem, 'id'> & { id?: string; durationMs?: number }) => void;
  dismiss: (id: string) => void;
}

const recentDedupeKeys = new Map<string, number>();
const DEDUPE_WINDOW_MS = 8000;

function cleanupOldKeys(now: number) {
  for (const [key, timestamp] of recentDedupeKeys.entries()) {
    if (now - timestamp > DEDUPE_WINDOW_MS) {
      recentDedupeKeys.delete(key);
    }
  }
}

export const useToastStore = create<ToastState>((set) => ({
  items: [],
  push: (toast) => {
    const now = Date.now();
    cleanupOldKeys(now);

    const dedupeKey = toast.dedupeKey || toast.id;
    if (dedupeKey) {
      const lastSeen = recentDedupeKeys.get(dedupeKey);
      if (lastSeen && now - lastSeen < DEDUPE_WINDOW_MS) {
        // Suppress duplicate toast
        return;
      }
      recentDedupeKeys.set(dedupeKey, now);
    }

    const id = toast.id || `${now}-${Math.random().toString(36).slice(2, 8)}`;
    set((state) => {
      // Also prevent duplicate in currently active visible toasts
      if (dedupeKey && state.items.some((item) => (item.dedupeKey && item.dedupeKey === dedupeKey) || item.id === dedupeKey)) {
        return state;
      }
      return { items: [...state.items, { ...toast, id }].slice(-5) };
    });

    window.setTimeout(() => {
      set((state) => ({ items: state.items.filter((item) => item.id !== id) }));
    }, toast.durationMs ?? 4200);
  },
  dismiss: (id) => set((state) => ({ items: state.items.filter((item) => item.id !== id) })),
}));
