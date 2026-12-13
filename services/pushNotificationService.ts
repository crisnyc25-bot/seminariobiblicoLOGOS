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

  let registration =
    (await navigator.serviceWorker.getRegistration('/')) ||
    (await navigator.serviceWorker.getRegistration());

  if (registration) {
    registration.update().catch(() => {});
  } else {
    registration = await navigator.serviceWorker.register('/sw-push.js', { scope: '/' });
  }

  const timeoutPromise = new Promise<ServiceWorkerRegistration>((resolve) => {
    setTimeout(() => resolve(registration as ServiceWorkerRegistration), 6000);
  });

  const readyReg = await Promise.race([navigator.serviceWorker.ready, timeoutPromise]).catch(
    () => registration as ServiceWorkerRegistration
  );

  const finalReg = readyReg || registration;
  if (!finalReg?.pushManager) {
    throw new Error(
      'Este navegador no expone PushManager. En iPhone o iPad instala primero el portal en tu pantalla de inicio.'
    );
  }
  return finalReg;
}

export const pushNotificationService = {
  async getCurrentBrowserSubscription(): Promise<PushSubscription | null> {
    if (!isPushSupported()) return null;
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration('/')) ||
        (await navigator.serviceWorker.getRegistration());
      if (!reg?.pushManager) return null;
      return await reg.pushManager.getSubscription();
    } catch {
      return null;
    }
  },

  async getPublicKey(): Promise<{
    publicKey: string;
    migrationPending: boolean;
    ephemeralKeys: boolean;
  }> {
    const res = await authFetch('/api/push/public-key', { cache: 'no-store' });
    const rawText = await res.text();

    let data: any = null;
    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }

    if (!res.ok) {
      if (data?.error) {
        throw new Error(String(data.error));
      }
      if (res.status === 401) {
        throw new Error('Tu sesión expiró (HTTP 401). Cierra sesión e inicia sesión nuevamente.');
      }
      throw new Error(
        `Error del servidor (HTTP ${res.status}) al consultar /api/push/public-key. Si estás en Vercel, verifica haber subido los últimos cambios a GitHub y hecho Redeploy.`
      );
    }

    if (rawText.trim().startsWith('<') || !data || typeof data !== 'object') {
      throw new Error(
        'El navegador recibió HTML en vez de JSON en /api/push/public-key (caché PWA antigua o despliegue pendiente). Recarga forzando limpieza de caché.'
      );
    }

    if (!data.publicKey) {
      throw new Error('El servidor respondió sin clave pública VAPID.');
    }

    return {
      publicKey: String(data.publicKey),
      migrationPending: Boolean(data.migrationPending),
      ephemeralKeys: Boolean(data.ephemeralKeys),
    };
  },

  async getMyDevices(): Promise<{ devices: PushDeviceSummary[]; migrationPending: boolean }> {
    const res = await authFetch('/api/push/subscriptions', { cache: 'no-store' });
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
  ): Promise<{ device: PushDeviceSummary; migrationPending: boolean; ephemeralKeys: boolean }> {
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

    const { publicKey, ephemeralKeys } = await this.getPublicKey();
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
      ephemeralKeys,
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
