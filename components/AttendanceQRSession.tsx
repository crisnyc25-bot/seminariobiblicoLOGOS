import React, { useState, useEffect } from 'react';
import { supabase } from '../supabase';
import { MODULES_BY_YEAR } from '../constants';
import { QRCodeSVG } from 'qrcode.react';
import { QrCode, Copy, CheckCircle2, Clock, XCircle, RefreshCw, AlertTriangle } from 'lucide-react';

interface SessionInfo {
  id: string;
  token: string;
  module: string;
  year_level: number;
  class_date: string;
  opens_at: string;
  expires_at: string;
  closed_at: string | null;
  academic_year?: number;
}

const getChileLocalDateString = (): string => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const AttendanceQRSession: React.FC = () => {
  const [level, setLevel] = useState('1');
  const [module, setModule] = useState('');
  const [classDate, setClassDate] = useState(() => getChileLocalDateString());
  const [isCreating, setIsCreating] = useState(false);
  const [isClosing, setIsClosing] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<SessionInfo | null>(null);
  const [recentSessions, setRecentSessions] = useState<SessionInfo[]>([]);
  const [copied, setCopied] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState<string>('');
  const [dbError, setDbError] = useState<string | null>(null);
  const [pendingCloseSessionId, setPendingCloseSessionId] = useState<string | null>(null);
  const [manualCopyUrl, setManualCopyUrl] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!pendingCloseSessionId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isClosing) {
        setPendingCloseSessionId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingCloseSessionId, isClosing]);

  const fetchRecentSessions = async () => {
    setDbError(null);
    try {
      const { data, error } = await supabase
        .from('attendance_sessions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(10);
      
      if (error) {
        console.error("Error cargando sesiones de asistencia:", error);
        setDbError(`Configuración de sesiones pendiente en base de datos (${error.message || 'error RLS / consulta'})`);
        return;
      }

      if (data) {
        setRecentSessions(data);
        const now = new Date();
        const active = data.find(s => !s.closed_at && new Date(s.expires_at) > now);
        if (active) {
          setActiveSession(active);
        } else if (data.length > 0) {
          // If no strictly active session, show the latest session as selected reference
          setActiveSession(data[0]);
        }
      }
    } catch (err: any) {
      console.error("Excepción al cargar sesiones:", err);
      setDbError(`Error al consultar sesiones de asistencia: ${err?.message || 'Error de conexión'}`);
    }
  };

  useEffect(() => {
    fetchRecentSessions();
  }, []);

  useEffect(() => {
    if (!activeSession) return;
    
    const updateCountdown = () => {
      const now = new Date().getTime();
      const end = new Date(activeSession.expires_at).getTime();
      const distance = end - now;

      if (activeSession.closed_at) {
        setTimeRemaining('Cerrada');
        return;
      }

      if (distance <= 0) {
        setTimeRemaining('Expirada');
        return;
      }

      const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((distance % (1000 * 60)) / 1000);
      setTimeRemaining(`${minutes}m ${seconds}s`);
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [activeSession]);

  const handleCreateSession = async () => {
    if (!module || btrim(module) === '') return;
    setIsCreating(true);
    setDbError(null);
    try {
      // Calls create_attendance_session with 3 parameters: level, module, class_date
      const { data, error } = await supabase.rpc('create_attendance_session', {
        p_year_level: parseInt(level, 10),
        p_module: module.trim(),
        p_class_date: classDate
      });

      if (error) throw error;
      
      const res = data as { status: string; message?: string; data?: SessionInfo };

      if (res?.status === 'success' && res?.data) {
        setActiveSession(res.data);
        await fetchRecentSessions();
      } else {
        throw new Error(res?.message || 'No se pudo crear la sesión');
      }
    } catch (err: any) {
      console.error("Error creating session:", err);
      setDbError(`Error al crear la sesión: ${err.message || 'Error de conexión'}`);
    } finally {
      setIsCreating(false);
    }
  };

  const handleCloseSession = (id: string) => {
    setPendingCloseSessionId(id);
  };

  const confirmCloseSession = async () => {
    if (!pendingCloseSessionId) return;
    const id = pendingCloseSessionId;
    setIsClosing(id);
    setActionNotice(null);
    try {
      const { data, error } = await supabase.rpc('close_attendance_session', {
        p_session_id: id
      });
      if (error) throw error;

      const res = data as { status: string; message?: string };
      if (res && res.status !== 'success') {
        throw new Error(res.message || 'No se pudo cerrar la sesión');
      }

      const nowIso = new Date().toISOString();
      if (activeSession?.id === id) {
        setActiveSession(prev => prev ? { ...prev, closed_at: nowIso } : null);
      }
      setPendingCloseSessionId(null);
      setActionNotice({ type: 'success', text: 'Sesión de asistencia cerrada correctamente.' });
      await fetchRecentSessions();
    } catch (err: any) {
      console.error("Error closing session:", err);
      setPendingCloseSessionId(null);
      setActionNotice({ type: 'error', text: `Error al cerrar sesión: ${err.message || 'Error de permisos'}` });
    } finally {
      setIsClosing(null);
    }
  };

  const currentModules = MODULES_BY_YEAR[`${level}° Año`] || [];
  
  useEffect(() => {
    if (currentModules.length > 0 && !currentModules.includes(module)) {
      setModule(currentModules[0]);
    }
  }, [level, currentModules]);

  const getAttendanceUrl = (token: string) => {
    const baseUrl = window.location.origin + window.location.pathname;
    return `${baseUrl}?attendance=${token}`;
  };

  const handleCopyLink = async (token: string) => {
    const url = getAttendanceUrl(token);
    setManualCopyUrl(null);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } else {
        throw new Error("Clipboard API no disponible");
      }
    } catch (err) {
      console.warn("Fallo al copiar enlace automáticamente:", err);
      setManualCopyUrl(url);
    }
  };

  const btrim = (str: string) => str.replace(/^\s+|\s+$/g, '');

  const isSessionClosed = (s: SessionInfo) => Boolean(s.closed_at);
  const isSessionExpired = (s: SessionInfo) => !s.closed_at && new Date(s.expires_at) <= new Date();
  const isSessionActive = (s: SessionInfo) => !s.closed_at && new Date(s.expires_at) > new Date();

  return (
    <div className="sbl-panel rounded-3xl p-6 sm:p-8 mb-8">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-5 border-b border-slate-200/70 dark:border-white/10 mb-6">
        <div className="space-y-1">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
            Sesión Presencial y Virtual
          </p>
          <h3 className="text-xl sm:text-2xl font-black sbl-section-heading flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-cyan-500/12 dark:bg-cyan-400/15 text-sky-700 dark:text-cyan-300 border border-cyan-500/20 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </span>
            Sesión de Asistencia QR
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-300 font-medium">
            Genera un enlace y código QR válido por 1 hora para registro inmediato en clase.
          </p>
        </div>
      </div>

      {actionNotice && (
        <div
          role="alert"
          className={`rounded-2xl p-4 mb-6 flex items-center justify-between gap-3 border text-xs font-bold ${
            actionNotice.type === 'success'
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-500/12 border-rose-500/30 text-rose-800 dark:text-rose-300'
          }`}
        >
          <span>{actionNotice.text}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-xs underline cursor-pointer shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {dbError && (
        <div className="bg-amber-500/12 border border-amber-500/30 text-amber-900 dark:text-amber-300 rounded-2xl p-4 mb-6 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs font-bold space-y-1">
            <p className="font-black text-sm">Configuración de Sesiones Pendiente</p>
            <p>{dbError}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Formulario de Creación de Sesión */}
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider">Nivel</label>
              <select 
                value={level} 
                onChange={e => setLevel(e.target.value)}
                className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-sm font-bold outline-none sbl-focus-ring cursor-pointer"
              >
                {[1,2,3,4,5,6].map(n => <option key={n} value={n}>{n}° Año</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider">Fecha Clase</label>
              <input 
                type="date" 
                value={classDate}
                onChange={e => setClassDate(e.target.value)}
                className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-sm font-bold outline-none sbl-focus-ring sbl-tabular"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider">Cátedra / Módulo</label>
            <select 
              value={module} 
              onChange={e => setModule(e.target.value)}
              className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-sm font-bold outline-none sbl-focus-ring cursor-pointer"
            >
              {currentModules.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          
          <button 
            type="button"
            onClick={handleCreateSession}
            disabled={isCreating || !module || btrim(module) === ''}
            className="w-full py-3 bg-[#0a3352] dark:bg-[#fad02c] hover:bg-[#0d4168] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] rounded-xl font-black text-sm transition-all disabled:opacity-50 flex justify-center items-center gap-2 shadow-md cursor-pointer sbl-focus-ring"
            aria-label="Crear Sesión de Asistencia por QR"
          >
            {isCreating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <QrCode className="w-4 h-4" />}
            Crear Sesión de 1 Hora
          </button>

          {/* Historial de Sesiones */}
          <div className="mt-6">
            <h4 className="text-xs font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-3">Historial Reciente de Sesiones</h4>
            {recentSessions.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-400 italic">No hay sesiones creadas aún.</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {recentSessions.map(s => {
                  const closed = isSessionClosed(s);
                  const expired = isSessionExpired(s);
                  const active = isSessionActive(s);
                  
                  const opensFormatted = s.opens_at ? new Date(s.opens_at).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) : '';
                  const expiresFormatted = s.expires_at ? new Date(s.expires_at).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) : '';

                  return (
                    <div 
                      key={s.id} 
                      className={`p-3 rounded-xl border flex items-center justify-between transition-colors ${
                        active 
                          ? 'sbl-card-inner border-cyan-500/40 dark:border-[#fad02c]/35' 
                          : 'sbl-glass-subtle opacity-85 hover:opacity-100'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <p className="font-bold text-sm text-slate-900 dark:text-slate-100">{s.module}</p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 sbl-tabular">
                          {new Date(s.class_date + 'T12:00:00').toLocaleDateString('es-CL')} · {s.year_level}° Año
                        </p>
                        <p className="text-[10px] text-slate-600 dark:text-slate-400 font-mono sbl-tabular">
                          Apertura: {opensFormatted} | Vence: {expiresFormatted}
                        </p>
                      </div>
                      
                      <div className="flex items-center gap-2 shrink-0">
                        <button 
                          type="button"
                          onClick={() => setActiveSession(s)} 
                          className="text-xs font-bold text-sky-700 dark:text-[#fad02c] hover:underline cursor-pointer"
                        >
                          Ver
                        </button>
                        
                        {active && (
                          <button 
                            type="button"
                            onClick={() => handleCloseSession(s.id)}
                            disabled={isClosing === s.id}
                            className="text-rose-600 dark:text-rose-400 p-1 hover:bg-rose-500/10 rounded cursor-pointer"
                            title="Cerrar sesión ahora"
                            aria-label="Cerrar sesión"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}
                        
                        {closed && (
                          <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 sbl-glass-subtle px-2.5 py-0.5 rounded-lg">
                            Cerrada
                          </span>
                        )}

                        {expired && (
                          <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 rounded-lg">
                            Expirada
                          </span>
                        )}

                        {active && (
                          <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 rounded-lg">
                            Activa
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Visor de Sesión Seleccionada / Activa */}
        <div className="flex flex-col items-center justify-center sbl-glass-subtle rounded-2xl p-6 min-h-[400px]">
          {activeSession ? (
            <div className="text-center space-y-4 w-full">
              {/* Insignia de Estado */}
              <div className="flex flex-wrap items-center justify-center gap-2">
                {isSessionActive(activeSession) && (
                  <div className="inline-flex items-center justify-center gap-2 bg-[#fad02c] text-[#041423] px-4 py-1.5 rounded-xl font-black text-sm shadow-sm sbl-tabular">
                    <Clock className="w-4 h-4" />
                    Tiempo restante: {timeRemaining}
                  </div>
                )}

                {isSessionExpired(activeSession) && (
                  <div className="inline-flex items-center justify-center gap-2 bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 px-4 py-1.5 rounded-xl font-black text-sm">
                    <Clock className="w-4 h-4" />
                    Sesión Expirada
                  </div>
                )}

                {isSessionClosed(activeSession) && (
                  <div className="inline-flex items-center justify-center gap-2 sbl-card-inner text-slate-700 dark:text-slate-200 px-4 py-1.5 rounded-xl font-black text-sm">
                    <XCircle className="w-4 h-4" />
                    Sesión Cerrada Manualmente
                  </div>
                )}
              </div>
              
              {/* QR display ONLY when session is active — base blanca constante para escáneres ópticos */}
              {isSessionActive(activeSession) ? (
                <>
                  <div className="bg-white p-4 rounded-2xl shadow-md inline-block mx-auto">
                    <QRCodeSVG value={getAttendanceUrl(activeSession.token)} size={200} />
                  </div>
                  
                  <div>
                    <p className="font-black text-lg text-slate-900 dark:text-white">{activeSession.module}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                      Proyecta este QR en la sala o comparte el enlace en el chat.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 sbl-card-inner rounded-xl p-2 w-full max-w-sm mx-auto">
                    <div className="flex-1 overflow-hidden">
                      <p className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate px-2 select-all">
                        {getAttendanceUrl(activeSession.token)}
                      </p>
                    </div>
                    <button 
                      type="button"
                      onClick={() => handleCopyLink(activeSession.token)}
                      className="shrink-0 bg-[#0a3352] dark:bg-[#fad02c] hover:bg-[#0d4168] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] px-3 py-2 rounded-lg transition-colors flex items-center gap-1.5 text-xs font-black cursor-pointer sbl-focus-ring"
                      aria-label="Copiar enlace de asistencia"
                    >
                      {copied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      <span>{copied ? '¡Copiado!' : 'Copiar'}</span>
                    </button>
                  </div>

                  {manualCopyUrl && (
                    <div className="sbl-card-inner rounded-xl p-3 max-w-sm mx-auto text-left space-y-1.5 border border-cyan-500/30">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-sky-700 dark:text-cyan-300">
                          Selecciona y copia este enlace:
                        </span>
                        <button
                          type="button"
                          onClick={() => setManualCopyUrl(null)}
                          className="text-[10px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                        >
                          Cerrar
                        </button>
                      </div>
                      <input
                        type="text"
                        readOnly
                        value={manualCopyUrl}
                        onFocus={(e) => e.currentTarget.select()}
                        onClick={(e) => e.currentTarget.select()}
                        className="w-full px-2.5 py-1.5 sbl-input-glass rounded-lg text-[11px] font-mono text-slate-900 dark:text-white select-all"
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="sbl-card-inner rounded-2xl p-6 max-w-sm mx-auto space-y-3">
                  <Clock className="w-12 h-12 text-slate-500 dark:text-slate-400 mx-auto" />
                  <p className="font-black text-sm text-slate-900 dark:text-white sbl-tabular">
                    {activeSession.module} — {activeSession.year_level}° Año
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Esta sesión está {isSessionClosed(activeSession) ? 'cerrada' : 'expirada'} y ya no acepta nuevos registros por QR o enlace.
                  </p>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono space-y-0.5 pt-2 border-t border-slate-200/70 dark:border-white/10 sbl-tabular">
                    <p>Apertura: {activeSession.opens_at ? new Date(activeSession.opens_at).toLocaleString('es-CL') : 'N/A'}</p>
                    <p>Expiración: {activeSession.expires_at ? new Date(activeSession.expires_at).toLocaleString('es-CL') : 'N/A'}</p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center space-y-3">
              <QrCode className="w-16 h-16 mx-auto text-slate-400 dark:text-slate-500" />
              <p className="font-bold text-slate-700 dark:text-slate-300 text-sm">No hay ninguna sesión seleccionada</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">Selecciona una sesión reciente o crea una nueva.</p>
            </div>
          )}
        </div>
      </div>

      {pendingCloseSessionId && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 dark:bg-[#020813]/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          onClick={() => !isClosing && setPendingCloseSessionId(null)}
        >
          <div
            className="sbl-glass-strong rounded-3xl w-full max-w-sm p-6 sm:p-8 shadow-2xl space-y-5 text-center animate-scale-up border border-rose-500/30"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-14 h-14 bg-rose-500/15 text-rose-600 dark:text-rose-400 rounded-2xl flex items-center justify-center mx-auto border border-rose-500/25">
              <XCircle className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h4 className="text-lg font-black text-slate-900 dark:text-white">¿Cerrar sesión de asistencia?</h4>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Si la cierras anticipadamente, el código QR y su enlace dejarán de aceptar nuevos registros de alumnos.
              </p>
            </div>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                disabled={Boolean(isClosing)}
                onClick={() => setPendingCloseSessionId(null)}
                className="flex-1 py-3 rounded-xl font-bold text-xs uppercase tracking-wider sbl-card-inner text-slate-700 dark:text-slate-200 hover:opacity-90 transition-colors cursor-pointer sbl-focus-ring"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={Boolean(isClosing)}
                onClick={confirmCloseSession}
                className="flex-1 py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-black text-xs uppercase tracking-wider transition-colors shadow-md disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring"
              >
                {isClosing ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Cerrar Sesión'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AttendanceQRSession;
