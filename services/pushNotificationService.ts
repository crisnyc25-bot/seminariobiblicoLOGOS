import { authFetch } from './authFetch';
import { PushDeviceSummary, PushPreferences } from '../types';

export const DEFAULT_PUSH_PREFERENCES: PushPreferences = {
  calendar: true,
  announcements: true,
  academic: true,
  chat: true,
};

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    window.isSecureContext
  );
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isPushSupported()) return 'unsupported';
  return Notification.permission;
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

async function ensurePushServiceWorker(): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Este navegador no soporta Service Workers.');
  }

  let registration = await navigator.serviceWorker.getRegistration();
  if (!registration) {
    registration = await navigator.serviceWorker.register('/sw-push.js', { scope: '/' });
  }

  const readyReg = await navigator.serviceWorker.ready;
  return readyReg || registration;
}

export const pushNotificationService = {
  async getCurrentBrowserSubscription(): Promise<PushSubscription | null> {
    if (!isPushSupported()) return null;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return null;
      return await reg.pushManager.getSubscription();
    } catch {
      return null;
    }
  },

  async getPublicKey(): Promise<{ publicKey: string; migrationPending: boolean }> {
    const res = await authFetch('/api/push/public-key');
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.publicKey) {
      throw new Error(data?.error || 'No se pudo obtener la configuración de notificaciones.');
    }
    return {
      publicKey: String(data.publicKey),
      migrationPending: Boolean(data?.migrationPending),
    };
  },

  async getMyDevices(): Promise<{ devices: PushDeviceSummary[]; migrationPending: boolean }> {
    const res = await authFetch('/api/push/subscriptions');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'No se pudieron consultar los dispositivos activos.');
    }
    return {
      devices: Array.isArray(data?.devices) ? data.devices : [],
      migrationPending: Boolean(data?.migrationPending),
    };
  },

  async subscribeCurrentDevice(
    preferences: PushPreferences = DEFAULT_PUSH_PREFERENCES
  ): Promise<{ device: PushDeviceSummary; migrationPending: boolean }> {
    if (!isPushSupported()) {
      throw new Error('Tu navegador o dispositivo no es compatible con notificaciones Push web.');
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      if (permission === 'denied') {
        throw new Error(
          'El permiso fue bloqueado en este navegador. Habilítalo desde el ícono de candado junto a la dirección web.'
        );
      }
      throw new Error('No se otorgó permiso para mostrar notificaciones.');
    }

    const { publicKey } = await this.getPublicKey();
    const reg = await ensurePushServiceWorker();
    let sub = await reg.pushManager.getSubscription();

    if (!sub) {
      const appServerKey = urlBase64ToUint8Array(publicKey);
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });
    }

    const serialized = sub.toJSON();
    const res = await authFetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: serialized,
        preferences,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'No se pudo guardar la suscripción Push.');
    }

    return {
      device: data.device,
      migrationPending: Boolean(data?.migrationPending),
    };
  },

  async unsubscribeCurrentDevice(): Promise<void> {
    const sub = await this.getCurrentBrowserSubscription();
    const endpoint = sub?.endpoint || '';
    if (sub) {
      try {
        await sub.unsubscribe();
      } catch {
        // continuar limpieza en servidor aunque falle local
      }
    }

    await authFetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    });
  },

  async removeDeviceById(subscriptionId: string): Promise<void> {
    const res = await authFetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscriptionId }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data?.error || 'No se pudo desvincular ese dispositivo.');
    }
  },

  async updatePreferences(preferences: PushPreferences): Promise<PushPreferences> {
    const res = await authFetch('/api/push/preferences', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferences }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'No se pudieron actualizar las preferencias.');
    }
    return data.preferences || preferences;
  },

  async sendTestNotification(): Promise<{ sent: number }> {
    const res = await authFetch('/api/push/test', {
      method: 'POST',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'No se pudo enviar la notificación de prueba.');
    }
    return data.result || { sent: 1 };
  },

  async sendStaffBroadcast(payload: {
    title: string;
    message: string;
    audience: 'all' | 'students' | 'staff' | 'year';
    targetYearLevel?: number | null;
    tab?: string;
    category?: 'announcements' | 'calendar' | 'academic';
  }): Promise<{ sent: number; failed: number; deactivated: number }> {
    const res = await authFetch('/api/staff/push-broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'No se pudo enviar la notificación push.');
    }
    return {
      sent: Number(data?.sent || 0),
      failed: Number(data?.failed || 0),
      deactivated: Number(data?.deactivated || 0),
    };
  },
};
