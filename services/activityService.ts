
import { supabase } from '../supabase';
import { hasAnalyticsConsent } from './cookieConsentService';

export type ActivityType =
  | 'login'
  | 'tab_change'
  | 'download'
  | 'open_pdf'
  | 'payment_update'
  | 'grade_update'
  | 'announcement_create'
  | 'attendance_register'
  | 'attendance_delete'
  | 'report'
  | 'upload';

export interface UserActivity {
  id?: string;
  user_id: string;
  user_name: string;
  activity_type: ActivityType;
  details: string;
  created_at?: string;
}

// Registro de deduplicación en memoria para evitar tormentas de peticiones simultáneas
const recentLogs = new Map<string, number>();

/**
 * Registra una actividad del usuario en la base de datos de manera resiliente y no bloqueante.
 * Incluye deduplicación de eventos repetidos en corto tiempo y reintento único ante fallas de red transitorias.
 */
export const logUserActivity = async (
  userId: string,
  userName: string,
  type: ActivityType,
  details: string
): Promise<void> => {
  if (!userId) return;
  if (!hasAnalyticsConsent()) return;

  const dedupKey = `${userId}:${type}:${details}`;
  const now = Date.now();
  const lastLogged = recentLogs.get(dedupKey);

  // Evitar duplicados idénticos en menos de 1 segundo
  if (lastLogged && now - lastLogged < 1000) {
    return;
  }
  recentLogs.set(dedupKey, now);

  // Limpiar llaves antiguas periódicamente
  if (recentLogs.size > 200) {
    const expiredCutoff = now - 5000;
    for (const [key, timestamp] of recentLogs.entries()) {
      if (timestamp < expiredCutoff) {
        recentLogs.delete(key);
      }
    }
  }

  const payload = {
    user_id: userId,
    user_name: userName || 'Usuario',
    activity_type: type,
    details: details,
    created_at: new Date().toISOString(),
  };

  const attemptInsert = async (): Promise<{ success: boolean; shouldRetry: boolean; error?: any }> => {
    try {
      const { error } = await supabase.from('user_activity').insert([payload]);
      if (error) {
        // Error reportado por Supabase (ej: tabla no existe o RLS)
        return { success: false, shouldRetry: false, error };
      }
      return { success: true, shouldRetry: false };
    } catch (err: any) {
      const isNetworkErr =
        err?.name === 'TypeError' ||
        err?.message?.includes('fetch') ||
        err?.message?.includes('network') ||
        err?.message?.includes('Failed to fetch');
      return { success: false, shouldRetry: isNetworkErr, error: err };
    }
  };

  try {
    const firstAttempt = await attemptInsert();
    if (firstAttempt.success) return;

    if (firstAttempt.shouldRetry) {
      // Breve espera antes del único reintento
      await new Promise((resolve) => setTimeout(resolve, 300));
      const secondAttempt = await attemptInsert();
      if (secondAttempt.success) {
        console.warn('[ActivityLog] Actividad registrada tras reintento de conexión.');
        return;
      }
      console.error('[ActivityLog] Error de red al registrar actividad tras reintento:', secondAttempt.error);
    } else if (firstAttempt.error) {
      console.warn('[ActivityLog] Registro omitido o tabla no disponible:', firstAttempt.error.message || firstAttempt.error);
    }
  } catch (criticalErr) {
    console.error('[ActivityLog] Error inesperado:', criticalErr);
  }
};

/**
 * Obtiene las estadísticas de uso para los profesores.
 */
export const fetchUsageStats = async (): Promise<UserActivity[]> => {
  try {
    const { data, error } = await supabase
      .from('user_activity')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      console.warn('[ActivityLog] No se pudieron cargar estadísticas de uso:', error.message);
      return [];
    }
    return (data as UserActivity[]) || [];
  } catch (e: any) {
    console.error('[ActivityLog] Error al obtener estadísticas:', e?.message || e);
    return [];
  }
};

