import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useAuthStore } from '@/auth/auth.store';
import { socketOrigin } from '@/features/dashboard/services/dashboard.api';

let sharedSocket: Socket | null = null;
let activeToken: string | null = null;

export function useAdminSocket() {
  const token = useAuthStore((s) => s.token);
  const [connected, setConnected] = useState(() => sharedSocket?.connected ?? false);

  useEffect(() => {
    if (!token) {
      if (sharedSocket) {
        sharedSocket.disconnect();
        sharedSocket = null;
        activeToken = null;
      }
      setConnected(false);
      return;
    }

    if (!sharedSocket || activeToken !== token) {
      if (sharedSocket) {
        sharedSocket.disconnect();
      }
      activeToken = token;
      sharedSocket = io(socketOrigin(), {
        path: '/socket.io',
        auth: { token },
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 5,
        timeout: 5000,
      });
    }

    const instance = sharedSocket;
    const on = () => setConnected(true);
    const off = () => setConnected(false);

    if (instance.connected) setConnected(true);
    instance.on('connect', on);
    instance.on('disconnect', off);
    instance.on('connect_error', off);

    return () => {
      instance.off('connect', on);
      instance.off('disconnect', off);
      instance.off('connect_error', off);
    };
  }, [token]);

  return connected;
}
