import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../supabase';
import { authFetch } from '../services/authFetch';
import { logUserActivity } from '../services/activityService';
import { MODULES_BY_YEAR } from '../constants';
import { TabType } from '../types';
import { useInstitutionalSettings, useSiteCmsConfig } from '../services/settingsService';
import { 
  Calendar as CalendarIcon, 
  ClipboardCheck, 
  AlertCircle, 
  AlertTriangle,
  Check, 
  ChevronLeft, 
  ChevronRight, 
  BookOpen, 
  GraduationCap, 
  Send, 
  Trash2, 
  X, 
  Loader2,
  CalendarCheck,
  CheckCircle2,
  CloudCheck,
  FileCheck2
} from 'lucide-react';

interface AttendanceSectionProps {
  attendanceToken?: string | null;
  onClearToken?: () => void;
  onJustifyAbsence?: (date?: string, moduleName?: string) => void;
  user: { 
    id?: string; 
    full_name?: string;
    year_level?: string | number;
    role?: string;
    authorized_years?: (string | number)[];
  } | null;
}

const MONTHS_SPANISH = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const getLocalDateString = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const normalizeYearString = (yearVal: string | number | undefined | null): string => {
  if (!yearVal) return '';
  const str = String(yearVal).trim();
  if (str.includes('°')) return str;
  const num = parseInt(str, 10);
  if (!isNaN(num) && num >= 1 && num <= 7) {
    return `${num}° Año`;
  }
  return str;
};

interface RpcSessionData {
  id: string;
  token: string;
  module: string;
  year_level: number;
  class_date: string;
  opens_at: string;
  expires_at: string;
  closed_at: string | null;
  academic_year: number;
}

interface RpcResponse {
  status: 'valid' | 'invalid' | 'closed' | 'expired' | 'success' | 'already_registered' | 'wrong_level' | 'unauthorized';
  message?: string;
  data?: RpcSessionData | any;
}

const AttendanceSection: React.FC<AttendanceSectionProps> = ({ user, attendanceToken, onClearToken, onJustifyAbsence }) => {
  const instSettings = useInstitutionalSettings();
  const cms = useSiteCmsConfig();
  const sectionHdr = cms.portal.sectionHeaders?.[TabType.ATTENDANCE];
  const userId = user?.id;
  const isStaffUser = user?.role === 'teacher' || user?.role === 'admin';
  const [academicLevel, setAcademicLevel] = useState<string>('');
  const [allowedLevels, setAllowedLevels] = useState<string[]>([]);
  const [loadingProfile, setLoadingProfile] = useState<boolean>(true);
  const [hasValidYear, setHasValidYear] = useState<boolean>(true);

  const [module, setModule] = useState('');
  const [classDate, setClassDate] = useState(() => getLocalDateString());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Estados para las asistencias marcadas y calendario
  const [markedDates, setMarkedDates] = useState<{ id: string; class_date: string; module: string; year: string }[]>([]);
  const [loadingDates, setLoadingDates] = useState(false);
  
  // Estados para sesión QR/Token
  const [sessionInfo, setSessionInfo] = useState<RpcSessionData | null>(null);
  const [isProcessingToken, setIsProcessingToken] = useState(false);
  const [tokenStatus, setTokenStatus] = useState<'idle' | 'validating' | 'valid' | 'success' | 'already_registered' | 'error'>('idle');
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [tokenMessage, setTokenMessage] = useState<string | null>(null);

  const [currentCalendarDate, setCurrentCalendarDate] = useState(new Date());
  const [selectedDayDetails, setSelectedDayDetails] = useState<{ date: string; items: typeof markedDates } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    const fetchSession = async () => {
      if (!attendanceToken || !user?.id) return;
      
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!uuidRegex.test(attendanceToken)) {
        setTokenError('El código de asistencia en el enlace es inválido.');
        setTokenStatus('error');
        return;
      }
      
      setIsProcessingToken(true);
      setTokenError(null);
      setTokenMessage(null);
      setTokenStatus('validating');
      
      try {
        const { data, error } = await supabase.rpc('get_attendance_session_info', {
          p_token: attendanceToken
        });
        
        if (error) {
          throw new Error(error.message);
        }

        const rpcRes = data as RpcResponse;

        if (!rpcRes) {
          throw new Error('No se recibió respuesta del servidor.');
        }
        
        if (rpcRes.status === 'valid' && rpcRes.data) {
          setSessionInfo(rpcRes.data);
          setTokenStatus('valid');
        } else if (rpcRes.status === 'closed') {
          setSessionInfo(rpcRes.data || null);
          setTokenError(rpcRes.message || 'La sesión fue cerrada por el profesor.');
          setTokenStatus('error');
        } else if (rpcRes.status === 'expired') {
          setSessionInfo(rpcRes.data || null);
          setTokenError(rpcRes.message || 'La sesión de asistencia ha expirado.');
          setTokenStatus('error');
        } else {
          setSessionInfo(null);
          setTokenError(rpcRes.message || 'Sesión no encontrada o token inválido.');
          setTokenStatus('error');
        }
      } catch (err: any) {
        console.error("Error al obtener info de sesión:", err);
        setSessionInfo(null);
        setTokenError(err.message || 'Error al validar el enlace de asistencia.');
        setTokenStatus('error');
      } finally {
        setIsProcessingToken(false);
      }
    };
    
    fetchSession();
  }, [attendanceToken, user?.id]);

  const handleRegisterFromToken = async () => {
    if (!attendanceToken || !user?.id) return;
    setIsProcessingToken(true);
    setTokenError(null);
    setTokenMessage(null);

    try {
      const { data, error } = await supabase.rpc('register_attendance_from_session', {
        p_token: attendanceToken
      });
      
      if (error) {
        throw new Error(error.message);
      }
      
      const rpcRes = data as RpcResponse;

      if (!rpcRes) {
        throw new Error('Sin respuesta del servidor.');
      }

      if (rpcRes.status === 'success') {
        setTokenStatus('success');
        setTokenMessage(rpcRes.message || 'Asistencia registrada correctamente.');
        if (user?.id && user?.full_name) {
          logUserActivity(user.id, user.full_name, 'attendance_register', `Registro por QR/Enlace en ${sessionInfo?.module || 'clase'}`);
        }
        fetchMarkedDates();
        if (onClearToken) onClearToken();
      } else if (rpcRes.status === 'already_registered') {
        setTokenStatus('already_registered');
        setTokenMessage(rpcRes.message || 'Ya has registrado tu asistencia para esta clase.');
        if (onClearToken) onClearToken();
      } else {
        setTokenStatus('error');
        setTokenError(rpcRes.message || 'Error al registrar la asistencia.');
      }
    } catch (err: any) {
      console.error("Error registrando asistencia desde token:", err);
      setTokenStatus('error');
      setTokenError(err.message || 'Error al registrar la asistencia.');
    } finally {
      setIsProcessingToken(false);
    }
  };

  const handleDismissBanner = () => {
    setTokenStatus('idle');
    setTokenError(null);
    setTokenMessage(null);
    setSessionInfo(null);
    if (onClearToken) onClearToken();
  };


  // Ciclo calendario actual para el registro en base de datos
  const currentCycle = String(instSettings.academic_year || 2026);

  // Cargar perfil del alumno desde la base de datos para obtener su año académico oficial
  useEffect(() => {
    let isMounted = true;
    let retryTimeout: NodeJS.Timeout | null = null;

    const loadUserProfileAndYear = async (isRetry = false) => {
      if (!userId) {
        if (isMounted) setLoadingProfile(false);
        return;
      }

      if (!isRetry && isMounted) setLoadingProfile(true);

      try {
        const { data: profile, error: pError } = await supabase
          .from('profiles')
          .select('year_level, role')
          .eq('id', userId)
          .single();

        if (pError) throw pError;

        if (isMounted && profile) {
          const isTeacher = profile.role === 'teacher' || profile.role === 'admin' || isStaffUser;
          
          if (isTeacher) {
            const allAvailable = Object.keys(MODULES_BY_YEAR);
            setAllowedLevels(allAvailable);
            setAcademicLevel(allAvailable[0] || '1° Año');
            setHasValidYear(true);
          } else {
            const normalized = normalizeYearString(profile.year_level || user?.year_level);
            
            // Verificar si tiene años autorizados múltiples desde props si aplica
            let allowed: string[] = [];
            if (Array.isArray(user?.authorized_years) && user.authorized_years.length > 0) {
              allowed = user.authorized_years.map(normalizeYearString).filter(Boolean);
            }
            if (normalized && !allowed.includes(normalized)) {
              allowed.unshift(normalized);
            }

            if (allowed.length > 0) {
              setAllowedLevels(allowed);
              setAcademicLevel(allowed[0]);
              setHasValidYear(true);
            } else if (normalized && MODULES_BY_YEAR[normalized]) {
              setAllowedLevels([normalized]);
              setAcademicLevel(normalized);
              setHasValidYear(true);
            } else {
              setAllowedLevels([]);
              setAcademicLevel('');
              setHasValidYear(false);
            }
          }
        }
      } catch (err: any) {
        const isNetworkErr =
          err?.name === 'TypeError' ||
          err?.message?.includes('fetch') ||
          err?.message?.includes('network') ||
          err?.message?.includes('Failed to fetch');

        if (isNetworkErr && !isRetry && isMounted) {
          retryTimeout = setTimeout(() => {
            if (isMounted) {
              loadUserProfileAndYear(true);
            }
          }, 300);
          return;
        }

        if (isRetry) {
          console.warn('[Attendance] Error de conexión al cargar perfil tras reintento, usando respaldo local.');
        } else {
          console.error('[Attendance] Error al cargar perfil para asistencia:', err?.message || err);
        }

        // Fallback a props si hay error de conexión o RLS
        if (isMounted) {
          const fallbackNorm = normalizeYearString(user?.year_level);
          if (fallbackNorm && MODULES_BY_YEAR[fallbackNorm]) {
            setAllowedLevels([fallbackNorm]);
            setAcademicLevel(fallbackNorm);
            setHasValidYear(true);
          } else if (isStaffUser) {
            const allAvailable = Object.keys(MODULES_BY_YEAR);
            setAllowedLevels(allAvailable);
            setAcademicLevel(allAvailable[0] || '1° Año');
            setHasValidYear(true);
          } else {
            setAllowedLevels([]);
            setAcademicLevel('');
            setHasValidYear(false);
          }
        }
      } finally {
        if (isMounted && (!retryTimeout || isRetry)) {
          setLoadingProfile(false);
        }
      }
    };

    loadUserProfileAndYear();

    return () => {
      isMounted = false;
      if (retryTimeout) clearTimeout(retryTimeout);
    };
  }, [userId, user?.year_level, user?.role]);

  const visibleModules = academicLevel && MODULES_BY_YEAR[academicLevel] ? MODULES_BY_YEAR[academicLevel] : [];

  // Cargar las asistencias guardadas del alumno con reintento resiliente
  const fetchMarkedDates = async (isRetry = false) => {
    if (!userId) return;
    setLoadingDates(true);
    try {
      const { data, error: dbError } = await supabase
        .from('attendance')
        .select('*')
        .eq('user_id', userId)
        .order('class_date', { ascending: false });
      
      if (dbError) throw dbError;
      if (data) {
        // Asegurar que class_date tenga siempre exactamente formato 'YYYY-MM-DD'
        const cleanedData = data.map((item: any) => ({
          ...item,
          class_date: item.class_date ? item.class_date.substring(0, 10) : ''
        }));
        setMarkedDates(cleanedData);
      }
    } catch (err: any) {
      const isNetworkErr =
        err?.name === 'TypeError' ||
        err?.message?.includes('fetch') ||
        err?.message?.includes('network') ||
        err?.message?.includes('Failed to fetch');

      if (isNetworkErr && !isRetry) {
        setTimeout(() => {
          fetchMarkedDates(true);
        }, 300);
        return;
      }
      if (isRetry) {
        console.warn('[Attendance] Reintento de consulta de asistencias finalizado.');
      } else {
        console.error('[Attendance] Error al cargar fechas de asistencia:', err?.message || err);
      }
    } finally {
      setLoadingDates(false);
    }
  };

  useEffect(() => {
    let isMounted = true;
    if (userId && isMounted) {
      fetchMarkedDates();
    }
    return () => {
      isMounted = false;
    };
  }, [userId]);

  // Mapa de asistencias por fecha 'YYYY-MM-DD'
  const attendanceMap = useMemo(() => {
    const map: Record<string, typeof markedDates> = {};
    markedDates.forEach(item => {
      if (item.class_date) {
        const datePart = item.class_date.split('T')[0];
        if (!map[datePart]) {
          map[datePart] = [];
        }
        map[datePart].push(item);
      }
    });
    return map;
  }, [markedDates]);

  const handlePrevMonth = () => {
    setCurrentCalendarDate(prev => {
      const newD = new Date(prev);
      newD.setMonth(newD.getMonth() - 1);
      return newD;
    });
    setSelectedDayDetails(null);
  };

  const handleNextMonth = () => {
    setCurrentCalendarDate(prev => {
      const newD = new Date(prev);
      newD.setMonth(newD.getMonth() + 1);
      return newD;
    });
    setSelectedDayDetails(null);
  };

  // Valores para construir la cuadrícula del calendario
  const calendarYear = currentCalendarDate.getFullYear();
  const calendarMonth = currentCalendarDate.getMonth();

  const totalDays = new Date(calendarYear, calendarMonth + 1, 0).getDate();
  const startDay = new Date(calendarYear, calendarMonth, 1).getDay();
  // Ajustar para que Lunes sea 0 y Domingo sea 6
  const adjustedStartDay = startDay === 0 ? 6 : startDay - 1;

  const calendarDays = useMemo(() => {
    const days: { dayNum: number | null; dateString: string | null }[] = [];
    
    // Relleno al principio
    for (let i = 0; i < adjustedStartDay; i++) {
      days.push({ dayNum: null, dateString: null });
    }

    // Días del mes
    for (let d = 1; d <= totalDays; d++) {
      const formattedDate = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      days.push({ dayNum: d, dateString: formattedDate });
    }
    
    return days;
  }, [calendarYear, calendarMonth, totalDays, adjustedStartDay]);

  const formatFriendlyDate = (dateStr: string) => {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
  };

  const handleMarkAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!module || !userId) return;

    setIsSubmitting(true);
    setError(null);
    
    try {
      if (!isStaffUser) {
        setError('Solo docentes o administradores pueden registrar asistencias manualmente. Para alumnos, utiliza el código QR o enlace de la clase.');
        setIsSubmitting(false);
        return;
      }

      const attRes = await authFetch('/api/staff/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          year: String(currentCycle),
          module,
          class_date: classDate,
          source: 'Manual',
        }),
      });
      const attJson = await attRes.json().catch(() => ({}));
      if (!attRes.ok || !attJson.success) {
        if (attRes.status === 409) {
          setError(attJson.error || `Ya registraste tu asistencia para "${module}" el día ${classDate}.`);
          setIsSubmitting(false);
          return;
        }
        throw new Error(attJson.error || 'No se pudo registrar la asistencia.');
      }
      
      if (user?.id && user?.full_name) {
        logUserActivity(user.id, user.full_name, 'attendance_register', `Registró asistencia en: ${module} (${academicLevel})`);
      }
      
      // Actualizar automáticamente el calendario de asistencias en pantalla
      await fetchMarkedDates();
      
      setIsSuccess(true);
      setTimeout(() => setIsSuccess(false), 3000);
      setModule(''); // Limpiar selección tras éxito
    } catch (err: any) {
      console.error("Error al registrar asistencia:", err);
      setError(err?.message || "No se pudo conectar con el servidor. Reintenta en unos momentos.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteAttendance = async (id: string, moduleName: string, dateStr: string) => {
    if (!isStaffUser) {
      setError("Solo un docente o administrador puede eliminar registros de asistencia.");
      setDeletingId(null);
      return;
    }
    try {
      const delRes = await authFetch(`/api/staff/attendance/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const delJson = await delRes.json().catch(() => ({}));
      if (!delRes.ok || !delJson.success) {
        throw new Error(delJson.error || 'No se pudo eliminar la asistencia.');
      }

      if (user?.id && user?.full_name) {
        logUserActivity(user.id, user.full_name, 'attendance_delete', `Eliminó asistencia en: ${moduleName} del día ${dateStr}`);
      }

      await fetchMarkedDates();
      
      setSelectedDayDetails(prev => {
        if (!prev) return null;
        const updatedItems = prev.items.filter(item => item.id !== id);
        if (updatedItems.length === 0) {
          return null;
        }
        return { ...prev, items: updatedItems };
      });
      
      setDeletingId(null);
    } catch (err: any) {
      console.error("Error al eliminar asistencia:", err);
      setError("No se pudo eliminar la asistencia. Reintenta.");
    }
  };

  const handleDayClick = (dayStr: string | null) => {
    if (!dayStr) return;
    const itemsOfDate = attendanceMap[dayStr] || [];
    setSelectedDayDetails({ date: dayStr, items: itemsOfDate });
  };

  const handleHistoryItemClick = (classDateStr: string) => {
    if (!classDateStr) return;
    const parts = classDateStr.split('-');
    if (parts.length === 3) {
      const year = Number(parts[0]);
      const month = Number(parts[1]) - 1;
      
      // Cambiar el mes del calendario para que coincida con el registro clickeado
      setCurrentCalendarDate(new Date(year, month, 1));
      
      // Abrir el detalle de ese día y desplazar al calendario
      setTimeout(() => {
        const itemsOfDate = attendanceMap[classDateStr] || [];
        setSelectedDayDetails({ date: classDateStr, items: itemsOfDate });
        
        const calendarEl = document.getElementById('attendance-calendar-grid');
        if (calendarEl) {
          calendarEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 50);
    }
  };

  const todayStr = getLocalDateString();

  return (
    <div className="space-y-6 md:space-y-8 animate-fade-in">
      {/* Encabezado Institucional */}
      
      {/* Panel de Enlace/QR Activo */}
      {(attendanceToken || tokenStatus !== 'idle') && (
        <div className="sbl-panel rounded-3xl p-6 sm:p-8 border-cyan-500/25 dark:border-cyan-400/25 animate-fade-in mb-6">
          <div className="flex flex-col items-center text-center max-w-md mx-auto space-y-4">
            <div className="w-16 h-16 bg-[#0a3352] dark:bg-[#fad02c] rounded-2xl flex items-center justify-center shadow-lg">
              <CheckCircle2 className="w-8 h-8 text-[#fad02c] dark:text-[#041423]" />
            </div>
            
            <h3 className="text-xl font-black text-slate-900 dark:text-white">
              Registro de Asistencia por QR
            </h3>
            
            {isProcessingToken ? (
              <div className="flex flex-col items-center gap-3 py-4">
                <Loader2 className="w-7 h-7 animate-spin text-sky-700 dark:text-cyan-300" />
                <p className="text-sm font-bold text-slate-600 dark:text-slate-300">Procesando sesión...</p>
              </div>
            ) : tokenStatus === 'success' ? (
              <div className="bg-emerald-500/12 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 p-5 rounded-2xl border border-emerald-500/30 w-full animate-fade-in space-y-3">
                <div className="flex items-center justify-center gap-2">
                  <CloudCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                  <span className="font-black text-base">¡Asistencia Registrada Exitosamente!</span>
                </div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {tokenMessage || 'Tu asistencia ha sido guardada correctamente en el sistema.'}
                </p>
                <button
                  type="button"
                  onClick={handleDismissBanner}
                  className="w-full mt-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow transition-colors cursor-pointer sbl-focus-ring"
                >
                  Volver a Asistencia
                </button>
              </div>
            ) : tokenStatus === 'already_registered' ? (
              <div className="bg-amber-500/12 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300 p-5 rounded-2xl border border-amber-500/30 w-full space-y-3">
                <div className="flex items-center justify-center gap-2">
                  <AlertCircle className="w-6 h-6 text-amber-600 dark:text-amber-400" />
                  <span className="font-black text-base">Asistencia Ya Registrada</span>
                </div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {tokenMessage || 'Ya has registrado tu asistencia para esta clase anteriormente.'}
                </p>
                <button
                  type="button"
                  onClick={handleDismissBanner}
                  className="w-full mt-2 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-black text-xs rounded-xl shadow transition-colors cursor-pointer sbl-focus-ring"
                >
                  Volver a Asistencia
                </button>
              </div>
            ) : tokenStatus === 'error' && tokenError ? (
              <div className="bg-rose-500/12 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 p-5 rounded-2xl border border-rose-500/30 w-full space-y-3">
                <div className="flex flex-col items-center gap-2">
                  <AlertCircle className="w-6 h-6 text-rose-600 dark:text-rose-400" />
                  <span className="font-black text-sm text-center">{tokenError}</span>
                </div>
                <button 
                  type="button"
                  onClick={handleDismissBanner}
                  className="w-full px-4 py-2 bg-rose-500/15 hover:bg-rose-500/25 text-rose-800 dark:text-rose-200 font-bold text-xs rounded-xl transition-colors cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            ) : sessionInfo ? (
              <div className="w-full space-y-4">
                <div className="sbl-card-inner rounded-2xl p-4 text-left">
                  <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1">Cátedra / Módulo</p>
                  <p className="font-black text-slate-900 dark:text-white text-base">{sessionInfo.module}</p>
                  
                  <div className="grid grid-cols-2 gap-4 mt-3 pt-3 border-t border-slate-200/60 dark:border-white/10">
                    <div>
                      <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-wider">Nivel Exigido</p>
                      <p className="font-bold text-slate-800 dark:text-slate-200 text-sm sbl-tabular">{sessionInfo.year_level}° Año</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-wider">Fecha Clase</p>
                      <p className="font-bold text-slate-800 dark:text-slate-200 text-sm sbl-tabular">{new Date(sessionInfo.class_date + 'T12:00:00').toLocaleDateString('es-CL')}</p>
                    </div>
                  </div>
                </div>
                
                <div className="flex gap-2">
                  <button 
                    type="button"
                    onClick={handleDismissBanner}
                    className="px-4 py-3 sbl-card-inner text-slate-700 dark:text-slate-200 rounded-xl font-bold text-sm hover:border-cyan-500/40 transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button 
                    type="button"
                    onClick={handleRegisterFromToken}
                    disabled={isProcessingToken}
                    className="flex-1 px-4 py-3 bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] rounded-xl font-black text-sm shadow-md hover:bg-[#0d4168] dark:hover:bg-[#ffe066] transition-colors flex justify-center items-center gap-2 disabled:opacity-50 cursor-pointer sbl-focus-ring"
                  >
                    <Send className="w-4 h-4" />
                    Registrar Asistencia
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
            {sectionHdr?.eyebrow || 'Control Académico'}
          </p>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black sbl-section-heading tracking-tight">
            {sectionHdr?.title || 'Asistencia'}
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 font-medium">
            {sectionHdr?.subtitle || 'Registra tus cátedras cursadas y verifica tu historial convalidado en la nube.'}
          </p>
        </div>

        {!isStaffUser && onJustifyAbsence && (
          <button
            type="button"
            onClick={() => onJustifyAbsence(undefined, module || visibleModules[0] || '')}
            className="self-start sm:self-auto px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-900 dark:text-[#fad02c] font-black text-xs inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 sbl-focus-ring"
          >
            <FileCheck2 className="w-4 h-4" />
            <span>Justificar una falta</span>
          </button>
        )}
      </div>

      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Columna Izquierda: Formulario de Registro */}
        <div className="lg:col-span-5 sbl-panel rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3.5 pb-4 border-b border-slate-200/70 dark:border-white/10">
            <div className="w-12 h-12 bg-cyan-500/12 dark:bg-cyan-400/15 text-sky-700 dark:text-cyan-300 border border-cyan-500/20 rounded-2xl flex items-center justify-center">
              <ClipboardCheck className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900 dark:text-white">Marcar Presencia</h3>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider sbl-tabular">
                Ciclo Académico · {currentCycle}
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3.5 bg-rose-500/12 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 text-xs font-bold rounded-2xl border border-rose-500/30 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loadingProfile ? (
            <div className="py-12 text-center space-y-3">
              <Loader2 className="w-8 h-8 text-sky-700 dark:text-cyan-300 animate-spin mx-auto" />
              <p className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-widest">
                Consultando nivel académico...
              </p>
            </div>
          ) : !hasValidYear ? (
            <div className="py-8 px-4 text-center sbl-card-inner rounded-2xl border-amber-500/30 space-y-3">
              <div className="w-10 h-10 bg-amber-500/15 text-amber-700 dark:text-amber-300 rounded-xl flex items-center justify-center mx-auto">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-black text-slate-900 dark:text-white">Nivel no configurado</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Tu perfil requiere asignación de nivel académico oficial. Contacta a secretaría académica.
                </p>
              </div>
            </div>
          ) : isSuccess ? (
            <div className="text-center py-8 space-y-4 animate-scale-up">
              <div className="w-16 h-16 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 rounded-2xl flex items-center justify-center mx-auto">
                <Check className="w-8 h-8" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">¡Asistencia Registrada!</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Tu participación ha sido guardada en la base de datos oficial.
                </p>
              </div>
              <button 
                type="button"
                onClick={() => setIsSuccess(false)}
                className="px-5 py-2.5 bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-xs font-black uppercase tracking-wider rounded-xl transition-colors shadow-sm cursor-pointer sbl-focus-ring"
              >
                Registrar Otra Cátedra
              </button>
            </div>
          ) : !isStaffUser ? (
            <div className="sbl-card-inner rounded-2xl p-5 sm:p-6 space-y-4 border border-cyan-500/25">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 text-sky-700 dark:text-cyan-300 flex items-center justify-center shrink-0">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-black text-slate-900 dark:text-white">
                    Registro por Código QR o Enlace Oficial
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Para mantener la validez académica, tu asistencia se registra únicamente escaneando el código QR o abriendo el enlace que tu profesor comparte durante la clase activa.
                  </p>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] font-bold text-amber-800 dark:text-amber-300 space-y-2.5">
                <p>Si tuviste un problema técnico o inasistencia, envía tu justificativo directamente desde la plataforma.</p>
                {onJustifyAbsence && (
                  <button
                    type="button"
                    onClick={() => onJustifyAbsence(undefined, module || visibleModules[0] || '')}
                    className="w-full py-2 px-3 rounded-lg bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs inline-flex items-center justify-center gap-2 cursor-pointer sbl-focus-ring"
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    <span>Justificar esta falta</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleMarkAttendance} className="space-y-4">
              {/* Fecha */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                  Fecha de la Cátedra
                </label>
                <div className="relative">
                  <input 
                    type="date" 
                    value={classDate}
                    onChange={(e) => setClassDate(e.target.value)}
                    max={todayStr}
                    className="w-full px-4 py-3 sbl-input-glass rounded-xl text-xs sm:text-sm font-bold outline-none sbl-focus-ring sbl-tabular"
                    required
                  />
                </div>
              </div>

              {/* Selector de Nivel */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                  Nivel Académico
                </label>
                {allowedLevels.length <= 1 ? (
                  <div className="w-full px-4 py-3 sbl-card-inner rounded-xl font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-200 flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <GraduationCap className="w-4 h-4 text-sky-700 dark:text-cyan-300" />
                      {academicLevel || 'Nivel asignado'}
                    </span>
                    <span className="text-[10px] uppercase font-black px-2 py-0.5 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 rounded-md">
                      Autorizado
                    </span>
                  </div>
                ) : (
                  <select 
                    value={academicLevel}
                    onChange={(e) => {
                      setAcademicLevel(e.target.value);
                      setModule('');
                    }}
                    className="w-full px-4 py-3 sbl-input-glass rounded-xl text-xs sm:text-sm font-bold outline-none sbl-focus-ring"
                  >
                    {allowedLevels.map(level => (
                      <option key={level} value={level}>{level}</option>
                    ))}
                  </select>
                )}
              </div>

              {/* Selector de Módulo */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                  Materia / Módulo
                </label>
                <div className="relative">
                  <select 
                    required
                    value={module}
                    onChange={(e) => setModule(e.target.value)}
                    className="w-full px-4 py-3 sbl-input-glass rounded-xl text-xs sm:text-sm font-bold outline-none sbl-focus-ring"
                  >
                    <option value="">Selecciona una asignatura...</option>
                    {visibleModules.map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>

              <button 
                type="submit"
                disabled={isSubmitting || !module || !hasValidYear}
                className="w-full min-h-[44px] py-3 px-4 bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] rounded-xl font-black text-xs uppercase tracking-wider hover:bg-[#0d4168] dark:hover:bg-[#ffe066] transition-colors shadow-md disabled:opacity-50 flex items-center justify-center gap-2 mt-4 cursor-pointer sbl-focus-ring"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    Registrar Asistencia
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        {/* Columna Derecha: Calendario Histórico del Alumno */}
        <div className="lg:col-span-7 space-y-6">
          <div className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex justify-between items-center gap-3">
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">Calendario de Asistencias</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 font-medium">Visualización mensual de cátedras cursadas</p>
              </div>
              <span className="bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-xs px-3 py-1.5 rounded-xl font-black shadow-xs sbl-tabular">
                {markedDates.length === 1 ? '1 Clase' : `${markedDates.length} Clases`}
              </span>
            </div>

            {/* Interfaz de Calendario Mensual */}
            <div id="attendance-calendar-grid" className="sbl-glass-subtle rounded-2xl p-3.5 sm:p-4">
              {/* Navegación del Calendario */}
              <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-200/70 dark:border-white/10">
                <button 
                  type="button"
                  onClick={handlePrevMonth}
                  className="w-8 h-8 flex items-center justify-center rounded-xl sbl-card-inner hover:border-cyan-500/40 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  title="Mes Anterior"
                  aria-label="Mes Anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h4 className="font-black text-slate-900 dark:text-white capitalize text-sm sm:text-base sbl-tabular">
                  {MONTHS_SPANISH[calendarMonth]} {calendarYear}
                </h4>
                <button 
                  type="button"
                  onClick={handleNextMonth}
                  className="w-8 h-8 flex items-center justify-center rounded-xl sbl-card-inner hover:border-cyan-500/40 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  title="Mes Siguiente"
                  aria-label="Mes Siguiente"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Cabecera del día de la semana */}
              <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2 text-center">
                {WEEKDAYS.map(dayLabel => (
                  <div key={dayLabel} className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase">
                    {dayLabel}
                  </div>
                ))}
              </div>

              {/* Grilla de Días */}
              <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center">
                {calendarDays.map((cell, idx) => {
                  const isMarked = cell.dateString ? !!attendanceMap[cell.dateString] : false;
                  const isToday = cell.dateString === todayStr;
                  const hasDayNum = cell.dayNum !== null;
                  const matchesSelected = selectedDayDetails?.date === cell.dateString;

                  if (!hasDayNum) {
                    return <div key={`empty-${idx}`} className="aspect-square opacity-0" />;
                  }

                  return (
                    <button
                      type="button"
                      key={`day-${cell.dayNum}`}
                      onClick={() => handleDayClick(cell.dateString)}
                      className={`aspect-square rounded-xl font-bold text-xs sbl-tabular flex flex-col items-center justify-center relative transition-all cursor-pointer
                        ${isMarked 
                          ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black shadow-xs' 
                          : 'sbl-card-inner hover:border-cyan-500/40 text-slate-700 dark:text-slate-200'}
                        ${isToday ? 'ring-2 ring-cyan-500 dark:ring-[#fad02c]' : ''}
                        ${matchesSelected ? 'scale-105 ring-2 ring-emerald-500' : ''}
                      `}
                    >
                      {cell.dayNum}
                      {isMarked && (
                        <span className="w-3 h-0.5 rounded-sm bg-white/90 dark:bg-[#041423]/90 absolute bottom-1.5"></span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Detalles del día seleccionado */}
            {selectedDayDetails ? (
              selectedDayDetails.items.length > 0 ? (
                <div className="p-4 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 space-y-2.5 animate-fade-in">
                  <div className="flex justify-between items-start">
                    <span className="text-[10px] font-black uppercase text-emerald-800 dark:text-emerald-300 tracking-wider">
                      Asistencias el {formatFriendlyDate(selectedDayDetails.date)}
                    </span>
                    <button 
                      type="button"
                      onClick={() => setSelectedDayDetails(null)}
                      className="text-slate-500 dark:text-slate-400 hover:text-rose-500 text-xs font-bold transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {selectedDayDetails.items.map((item, index) => (
                      <div key={item.id || index} className="flex items-center justify-between p-2.5 sbl-card-inner rounded-xl">
                        <div className="flex items-center gap-2">
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{item.module}</span>
                        </div>
                        {isStaffUser && (
                          deletingId === item.id ? (
                            <div className="flex items-center gap-1.5 animate-fade-in">
                              <span className="text-[10px] text-rose-600 dark:text-rose-400 font-bold">¿Borrar?</span>
                              <button
                                type="button"
                                onClick={() => handleDeleteAttendance(item.id, item.module, selectedDayDetails.date)}
                                className="bg-rose-600 text-white text-[10px] font-bold px-2 py-0.5 rounded transition-colors cursor-pointer"
                              >
                                Sí
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingId(null)}
                                className="bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold px-2 py-0.5 rounded transition-colors cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeletingId(item.id)}
                              className="p-1 text-slate-500 dark:text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                              title="Borrar asistencia"
                              aria-label="Borrar asistencia"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 space-y-3 animate-fade-in">
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <span className="text-[10px] font-black uppercase text-amber-800 dark:text-[#fad02c] tracking-wider block">
                        Sin asistencia registrada · {formatFriendlyDate(selectedDayDetails.date)}
                      </span>
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mt-1">
                        ¿Faltaste a la clase de ese día? Puedes enviar tu justificativo directamente desde aquí.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedDayDetails(null)}
                      className="text-slate-500 dark:text-slate-400 hover:text-rose-500 text-xs font-bold transition-colors cursor-pointer shrink-0"
                      aria-label="Cerrar detalle de fecha"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {!isStaffUser && onJustifyAbsence && (
                    <button
                      type="button"
                      onClick={() => onJustifyAbsence(selectedDayDetails.date, module || visibleModules[0] || '')}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-xs font-black inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer sbl-focus-ring"
                    >
                      <FileCheck2 className="w-4 h-4" />
                      <span>Justificar esta falta</span>
                    </button>
                  )}
                </div>
              )
            ) : (
              <div className="text-center py-2.5 sbl-glass-subtle rounded-xl">
                <p className="text-[10px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider">
                  Selecciona una fecha en el calendario para consultar o justificar una falta.
                </p>
              </div>
            )}
          </div>

          {/* Listado de Historial */}
          <div className="sbl-panel rounded-3xl p-6 sm:p-8 space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200/70 dark:border-white/10">
              <div>
                <h4 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                  Historial de Registros
                </h4>
                <p className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                  Clic para ubicar la fecha en el calendario
                </p>
              </div>
              <span className="text-[11px] font-bold text-sky-700 dark:text-cyan-300 sbl-tabular">
                {markedDates.length} registros
              </span>
            </div>

            {loadingDates ? (
              <div className="flex justify-center items-center py-8">
                <Loader2 className="w-6 h-6 text-sky-700 dark:text-cyan-300 animate-spin" />
              </div>
            ) : markedDates.length > 0 ? (
              <div className="max-h-80 overflow-y-auto space-y-2.5 pr-1 scrollbar-thin">
                {markedDates.map(item => (
                  <div 
                    key={item.id} 
                    className="flex items-center justify-between p-3 sbl-card-inner rounded-xl hover:border-cyan-500/40 transition-all"
                  >
                    <div 
                      role="button"
                      tabIndex={0}
                      onClick={() => handleHistoryItemClick(item.class_date)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleHistoryItemClick(item.class_date);
                        }
                      }}
                      className="flex-1 flex items-center justify-between cursor-pointer mr-3 text-left"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 bg-cyan-500/12 dark:bg-cyan-400/15 text-sky-700 dark:text-cyan-300 rounded-lg flex items-center justify-center text-xs">
                          <CalendarCheck className="w-4 h-4" />
                        </div>
                        <div>
                          <h5 className="font-bold text-slate-900 dark:text-white text-xs truncate max-w-[200px] sm:max-w-xs">
                            {item.module}
                          </h5>
                          <p className="text-[10px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider sbl-tabular">
                            {formatFriendlyDate(item.class_date)}
                          </p>
                        </div>
                      </div>
                    </div>

                    {isStaffUser && (
                      <div className="flex items-center gap-2">
                        {deletingId === item.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteAttendance(item.id, item.module, item.class_date)}
                              className="bg-rose-600 text-white text-[9px] font-bold px-2 py-0.5 rounded transition-colors cursor-pointer"
                            >
                              Sí
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingId(null)}
                              className="bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[9px] font-bold px-2 py-0.5 rounded transition-colors cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDeletingId(item.id)}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-500 rounded-lg transition-colors cursor-pointer"
                            title="Eliminar asistencia"
                            aria-label="Eliminar asistencia"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center sbl-glass-subtle rounded-2xl border border-dashed border-slate-300 dark:border-white/15">
                <p className="text-xs text-slate-600 dark:text-slate-400 font-bold">
                  No tienes ningún registro de asistencia guardado aún.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AttendanceSection;
