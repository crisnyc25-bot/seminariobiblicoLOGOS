import React, { useState, useEffect, useCallback } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  AlertCircle,
  Send,
  Smartphone,
  Trash2,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  DEFAULT_PUSH_PREFERENCES,
  getNotificationPermission,
  isEmbeddedIframe,
  isPushSupported,
  pushNotificationService,
} from '../services/pushNotificationService';
import { PushDeviceSummary, PushPreferences } from '../types';

interface PushNotificationSettingsProps {
  compact?: boolean;
}

const PREF_LABELS: Array<{ key: keyof PushPreferences; label: string; desc: string }> = [
  { key: 'calendar', label: 'Calendario y Evaluaciones', desc: 'Fechas de pruebas, clases y entregas' },
  { key: 'announcements', label: 'Anuncios y Recordatorios', desc: 'Comunicados oficiales de dirección y tesorería' },
  { key: 'academic', label: 'Notas y Solicitudes', desc: 'Calificaciones publicadas y respuestas de secretaría' },
  { key: 'chat', label: 'Mensajes del Chat', desc: 'Mensajes nuevos, menciones y respuestas en tus salas' },
];

export const PushNotificationSettings: React.FC<PushNotificationSettingsProps> = ({ compact = false }) => {
  const [supported] = useState(() => isPushSupported());
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [isSubscribedLocally, setIsSubscribedLocally] = useState(false);
  const [devices, setDevices] = useState<PushDeviceSummary[]>([]);
  const [preferences, setPreferences] = useState<PushPreferences>(DEFAULT_PUSH_PREFERENCES);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const inIframe = isEmbeddedIframe();

  const refreshState = useCallback(async () => {
    setIsLoading(true);
    setPermission(getNotificationPermission());
    try {
      const [browserSub, devicesRes] = await Promise.all([
        pushNotificationService.getCurrentBrowserSubscription(),
        pushNotificationService.getMyDevices().catch(() => ({ devices: [], migrationPending: false })),
      ]);
      setIsSubscribedLocally(Boolean(browserSub));
      setDevices(devicesRes.devices || []);
      if (devicesRes.devices && devicesRes.devices.length > 0) {
        setPreferences(devicesRes.devices[0].preferences || DEFAULT_PUSH_PREFERENCES);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshState();
  }, [refreshState]);

  const handleEnablePush = async () => {
    setIsBusy(true);
    setFeedback(null);
    try {
      const res = await pushNotificationService.subscribeCurrentDevice(preferences);
      setIsSubscribedLocally(true);
      setPermission(getNotificationPermission());
      await refreshState();
      setFeedback({
        type: res.migrationPending || res.ephemeralKeys ? 'warning' : 'success',
        text: res.ephemeralKeys
          ? 'Notificaciones activadas, pero falta configurar SUPABASE_SERVICE_ROLE_KEY (o VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY) en el servidor para persistir las llaves.'
          : res.migrationPending
            ? 'Notificaciones activadas temporalmente. Ejecuta el SQL de Push en Admin → Salud SQL.'
            : 'Notificaciones Push activadas en este dispositivo.',
      });
    } catch (err: any) {
      setPermission(getNotificationPermission());
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudieron activar las notificaciones en este navegador.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setIsBusy(true);
    setFeedback(null);
    try {
      await pushNotificationService.unsubscribeCurrentDevice();
      setIsSubscribedLocally(false);
      await refreshState();
      setFeedback({ type: 'success', text: 'Notificaciones Push desactivadas en este dispositivo.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo desactivar.' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleTogglePref = async (key: keyof PushPreferences) => {
    const nextPrefs = { ...preferences, [key]: !preferences[key] };
    setPreferences(nextPrefs);
    if (devices.length === 0 && !isSubscribedLocally) return;
    try {
      await pushNotificationService.updatePreferences(nextPrefs);
      setFeedback({ type: 'success', text: 'Preferencias guardadas.' });
    } catch (err: any) {
      setPreferences(preferences);
      setFeedback({ type: 'error', text: err?.message || 'Error al guardar preferencia.' });
    }
  };

  const handleSendTest = async () => {
    setIsTesting(true);
    setFeedback(null);
    try {
      await pushNotificationService.sendTestNotification();
      setFeedback({ type: 'success', text: 'Notificación de prueba enviada. Revisa tus alertas.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo enviar la prueba.' });
    } finally {
      setIsTesting(false);
    }
  };

  const handleRemoveDevice = async (id: string) => {
    try {
      await pushNotificationService.removeDeviceById(id);
      await refreshState();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo eliminar ese dispositivo.' });
    }
  };

  const currentHref = typeof window !== 'undefined' ? window.location.href : '/';

  if (compact) {
    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Notificaciones Push (PWA)
          </p>
          <span
            className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
              isSubscribedLocally
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-500/12 text-slate-600 dark:text-slate-400'
            }`}
          >
            {isSubscribedLocally ? 'Activas' : 'Inactivas'}
          </span>
        </div>

        {!supported ? (
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
            En iPhone/iPad instala primero el portal en tu pantalla de inicio (Compartir → Agregar a inicio) para recibir alertas Push.
          </p>
        ) : (
          <div className="space-y-2">
            {inIframe && permission !== 'granted' && (
              <a
                href={currentHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full p-2 rounded-xl bg-sky-500/10 border border-sky-500/25 text-[11px] font-bold text-sky-800 dark:text-cyan-200 flex items-center justify-between gap-2 hover:bg-sky-500/15 transition-colors"
              >
                <span>Abrir en pestaña propia para autorizar Push</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isBusy || isLoading}
                onClick={isSubscribedLocally ? handleDisablePush : handleEnablePush}
                className={`flex-1 py-2 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 ${
                  isSubscribedLocally
                    ? 'sbl-card-inner text-rose-700 dark:text-rose-300 hover:border-rose-400/50'
                    : 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-xs hover:opacity-95'
                }`}
              >
                {isBusy ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : isSubscribedLocally ? (
                  <BellOff className="w-3.5 h-3.5" />
                ) : (
                  <BellRing className="w-3.5 h-3.5" />
                )}
                <span>{isSubscribedLocally ? 'Pausar en este equipo' : 'Activar alertas Push'}</span>
              </button>

              {isSubscribedLocally && (
                <button
                  type="button"
                  disabled={isTesting}
                  onClick={handleSendTest}
                  title="Enviar notificación de prueba"
                  className="py-2 px-3 rounded-xl sbl-card-inner text-xs font-extrabold text-sky-700 dark:text-cyan-300 hover:border-cyan-400/50 cursor-pointer disabled:opacity-50"
                >
                  {isTesting ? '...' : 'Probar'}
                </button>
              )}
            </div>

            {isSubscribedLocally && (
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {PREF_LABELS.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg sbl-card-inner text-[10px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={preferences[item.key]}
                      onChange={() => handleTogglePref(item.key)}
                      className="accent-[#0a3352] dark:accent-[#fad02c] rounded cursor-pointer"
                    />
                    <span className="truncate">{item.label.split(' ')[0]}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

        {feedback && (
          <p
            className={`text-[11px] font-bold leading-snug ${
              feedback.type === 'error'
                ? 'text-rose-600 dark:text-rose-300'
                : feedback.type === 'warning'
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="sbl-panel rounded-3xl p-5 sm:p-7 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/70 dark:border-white/10 pb-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shadow-sm shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
              Notificaciones Push (PWA)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
              Recibe alertas en tiempo real aunque no tengas el portal abierto.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {supported && (
            <button
              type="button"
              disabled={isBusy || isLoading}
              onClick={isSubscribedLocally ? handleDisablePush : handleEnablePush}
              className={`px-4 py-2.5 rounded-xl font-black text-xs flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50 sbl-focus-ring ${
                isSubscribedLocally
                  ? 'sbl-card-inner text-rose-700 dark:text-rose-300 hover:border-rose-400/50'
                  : 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-md hover:opacity-95'
              }`}
            >
              {isBusy ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : isSubscribedLocally ? (
                <BellOff className="w-4 h-4" />
              ) : (
                <BellRing className="w-4 h-4" />
              )}
              <span>{isSubscribedLocally ? 'Desactivar en este equipo' : 'Activar en este dispositivo'}</span>
            </button>
          )}

          {isSubscribedLocally && (
            <button
              type="button"
              disabled={isTesting}
              onClick={handleSendTest}
              className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-extrabold text-sky-700 dark:text-cyan-300 hover:border-cyan-500/45 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 sbl-focus-ring"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isTesting ? 'Enviando...' : 'Probar alerta'}</span>
            </button>
          )}
        </div>
      </div>

      {!supported && (
        <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-500/30 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Tu navegador actual no expone Web Push. Si estás en iPhone o iPad, instala primero el portal en tu pantalla de inicio (<strong>Compartir → Agregar a inicio</strong>) y ábrelo desde el ícono instalado.
          </span>
        </div>
      )}

      {supported && permission === 'denied' && (
        <div className="p-4 rounded-2xl bg-rose-500/12 border border-rose-500/30 flex items-start gap-3 text-xs text-rose-800 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Las notificaciones están bloqueadas para este sitio en tu navegador. Haz clic en el ícono de configuración/candado en la barra de direcciones y cambia <strong>Notificaciones</strong> a <strong>Permitir</strong>.
          </span>
        </div>
      )}

      {supported && inIframe && permission !== 'granted' && (
        <div className="p-3.5 rounded-2xl bg-sky-500/12 border border-sky-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-800 dark:text-cyan-100">
          <span>
            Si el navegador bloquea la solicitud dentro de la vista embebida, abre el portal en su propia pestaña para activar las notificaciones:
          </span>
          <a
            href={currentHref}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs inline-flex items-center gap-1.5 shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir en pestaña propia</span>
          </a>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-2xl border flex items-center gap-2.5 text-xs font-bold ${
            feedback.type === 'error'
              ? 'bg-rose-500/12 border-rose-500/30 text-rose-700 dark:text-rose-300'
              : feedback.type === 'warning'
                ? 'bg-amber-500/12 border-amber-500/30 text-amber-800 dark:text-amber-300'
                : 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {PREF_LABELS.map((item) => (
          <label
            key={item.key}
            className="p-3.5 rounded-2xl sbl-card-inner flex items-start gap-3 cursor-pointer hover:border-cyan-500/40 transition-colors"
          >
            <input
              type="checkbox"
              checked={preferences[item.key]}
              onChange={() => handleTogglePref(item.key)}
              className="mt-1 w-4 h-4 accent-[#0a3352] dark:accent-[#fad02c] rounded cursor-pointer"
            />
            <div>
              <p className="text-xs font-black text-slate-900 dark:text-white">{item.label}</p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">{item.desc}</p>
            </div>
          </label>
        ))}
      </div>

      {devices.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-white/10">
          <p className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Dispositivos vinculados ({devices.length})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {devices.map((d) => (
              <div
                key={d.id}
                className="px-3.5 py-2.5 rounded-xl sbl-card-inner flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Smartphone className="w-4 h-4 text-sky-700 dark:text-cyan-300 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{d.device_label}</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate sbl-tabular">
                      {d.endpoint_preview}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveDevice(d.id)}
                  title="Desvincular dispositivo"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const StaffPushBroadcastCard: React.FC = () => {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState<'all' | 'students' | 'staff' | 'year'>('all');
  const [targetYearLevel, setTargetYearLevel] = useState<number>(1);
  const [tab, setTab] = useState<'announcements' | 'calendar' | 'community' | 'recorded_classes'>('announcements');
  const [isSending, setIsSending] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) return;
    setIsSending(true);
    setStatus(null);
    try {
      const res = await pushNotificationService.sendStaffBroadcast({
        title: title.trim(),
        message: message.trim(),
        audience,
        targetYearLevel: audience === 'year' ? targetYearLevel : null,
        tab,
        category: tab === 'calendar' ? 'calendar' : 'announcements',
      });
      setStatus({
        type: 'success',
        text:
          res.sent > 0
            ? `Notificación enviada a ${res.sent} dispositivo(s) activo(s).`
            : 'Emitida. Ningún destinatario de ese grupo tiene el Push activado aún.',
      });
      setTitle('');
      setMessage('');
    } catch (err: any) {
      setStatus({ type: 'error', text: err?.message || 'No se pudo enviar la alerta Push.' });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="sbl-panel rounded-3xl p-5 sm:p-7 space-y-5">
      <div className="flex items-center gap-3.5 border-b border-slate-200/70 dark:border-white/10 pb-4">
        <div className="w-11 h-11 rounded-2xl bg-sky-600 dark:bg-cyan-400 text-white dark:text-[#041423] flex items-center justify-center shadow-sm shrink-0">
          <BellRing className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
            Difusión Push Instantánea (PWA)
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
            Envía avisos directos a los celulares y computadores con notificaciones activadas.
          </p>
        </div>
      </div>

      {status && (
        <div
          role="status"
          className={`p-3.5 rounded-2xl border flex items-center gap-2.5 text-xs font-bold ${
            status.type === 'error'
              ? 'bg-rose-500/12 border-rose-500/30 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {status.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{status.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Destinatarios
          </label>
          <select
            value={audience}
            onChange={(e) => setAudience(e.target.value as any)}
            className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl font-bold text-xs outline-none sbl-focus-ring"
          >
            <option value="all">Toda la comunidad</option>
            <option value="students">Solo Alumnos</option>
            <option value="year">Un Nivel específico</option>
            <option value="staff">Solo Docentes y Admin</option>
          </select>
        </div>

        {audience === 'year' && (
          <div className="space-y-1">
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Nivel Académico
            </label>
            <select
              value={targetYearLevel}
              onChange={(e) => setTargetYearLevel(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl font-bold text-xs outline-none sbl-focus-ring"
            >
              {[1, 2, 3, 4, 5, 6].map((y) => (
                <option key={y} value={y}>
                  {y}° Año
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-1">
          <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Abrir sección al tocar
          </label>
          <select
            value={tab}
            onChange={(e) => setTab(e.target.value as any)}
            className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl font-bold text-xs outline-none sbl-focus-ring"
          >
            <option value="announcements">Tablón de Anuncios</option>
            <option value="calendar">Calendario Académico</option>
            <option value="recorded_classes">Clases Grabadas</option>
            <option value="community">Chat del Seminario</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Título breve
          </label>
          <input
            type="text"
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej: Nueva clase liberada / Cambio de horario"
            className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl font-bold text-xs outline-none sbl-focus-ring"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Mensaje de la notificación
          </label>
          <input
            type="text"
            required
            maxLength={240}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Ej: Ya está disponible la grabación de Hermenéutica."
            className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl font-medium text-xs outline-none sbl-focus-ring"
          />
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isSending || !title.trim() || !message.trim()}
          className="px-5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs uppercase tracking-wider shadow-md hover:opacity-95 transition-all disabled:opacity-50 flex items-center gap-2 cursor-pointer sbl-focus-ring"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{isSending ? 'Enviando Push...' : 'Enviar Alerta Push'}</span>
        </button>
      </div>
    </form>
  );
};
