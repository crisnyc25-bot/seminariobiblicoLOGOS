import { authFetch } from './authFetch';

export interface StaffEventEmailPayload {
  targetUserId: string;
  subject: string;
  message: string;
  eventType?: 'request_status' | 'grade_published' | 'announcement' | 'reminder';
}

export interface ClientEmailResult {
  sent: boolean;
  missingConfig?: boolean;
  errorMessage?: string;
}

export function isClientEmailConfigured(): boolean {
  const serviceId = (import.meta.env.VITE_EMAILJS_SERVICE_ID as string) || '';
  const templateId = (import.meta.env.VITE_EMAILJS_TEMPLATE_ID as string) || '';
  const publicKey = (import.meta.env.VITE_EMAILJS_PUBLIC_KEY as string) || '';
  return Boolean(serviceId && templateId && publicKey);
}

export async function sendClientEmailWithDetails(
  toName: string,
  toEmail: string,
  subject: string,
  message: string
): Promise<ClientEmailResult> {
  if (!toEmail) {
    return { sent: false, errorMessage: 'Correo de destino vacío.' };
  }
  const serviceId = (import.meta.env.VITE_EMAILJS_SERVICE_ID as string) || '';
  const templateId = (import.meta.env.VITE_EMAILJS_TEMPLATE_ID as string) || '';
  const publicKey = (import.meta.env.VITE_EMAILJS_PUBLIC_KEY as string) || '';

  if (!serviceId || !templateId || !publicKey) {
    return {
      sent: false,
      missingConfig: true,
      errorMessage: 'Configuración de EmailJS incompleta en variables de entorno.',
    };
  }

  try {
    const emailjs = (await import('@emailjs/browser')).default;
    await emailjs.send(
      serviceId,
      templateId,
      {
        to_name: toName || 'Estudiante',
        to_email: toEmail,
        subject,
        message,
        from_name: 'Seminario Bíblico Logos',
        reply_to: 'seminariobiblicop@gmail.com',
      },
      publicKey
    );
    return { sent: true };
  } catch (err: any) {
    console.warn('[EmailJS cliente] No se pudo enviar el correo:', err);
    return {
      sent: false,
      errorMessage: err?.text || err?.message || 'Error en el servicio de correo.',
    };
  }
}

export async function sendClientEmailViaEmailJS(
  toName: string,
  toEmail: string,
  subject: string,
  message: string
): Promise<boolean> {
  const result = await sendClientEmailWithDetails(toName, toEmail, subject, message);
  return result.sent;
}

/**
 * Envía una notificación por correo disparada exclusivamente por una acción real (sin cron).
 * Intenta envío en servidor y, si el servidor devuelve fallback de destinatario para personal autorizado,
 * completa el envío desde EmailJS del navegador.
 */
export async function dispatchStaffEventEmail(
  payload: StaffEventEmailPayload
): Promise<{ sent: boolean; skipped?: boolean; reason?: string }> {
  try {
    const res = await authFetch('/api/notifications/event-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok && data.sent) {
      return { sent: true };
    }

    if (data?.fallbackRecipient?.email) {
      const ok = await sendClientEmailViaEmailJS(
        data.fallbackRecipient.full_name || 'Estudiante',
        data.fallbackRecipient.email,
        payload.subject,
        payload.message
      );
      return { sent: ok, reason: ok ? undefined : data?.reason };
    }

    return {
      sent: false,
      skipped: Boolean(data?.skipped),
      reason: data?.reason || data?.error,
    };
  } catch {
    return { sent: false };
  }
}
