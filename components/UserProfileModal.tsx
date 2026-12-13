import React, { useState, useEffect } from 'react';
import { supabase } from '../supabase';
import { authFetch } from '../services/authFetch';
import { UserProfile } from '../types';
import {
  Eye,
  EyeOff,
  Check,
  X,
  ShieldAlert,
  CheckCircle2,
  Lock,
  Presentation,
  ArrowRight,
  Sparkles,
  Phone,
  MapPin,
  Church,
  UserCheck,
  HeartPulse,
  Save,
  UserCog,
  GraduationCap,
  Repeat,
  ShieldCheck
} from 'lucide-react';
import { StudentPreviewConfig } from '../services/adminStudentPreviewService';
import { sendClientEmailViaEmailJS } from '../services/emailService';

interface UserProfileModalProps {
  user: Partial<UserProfile> & {
    role: 'student' | 'teacher' | 'admin';
    is_general_admin?: boolean;
    full_name?: string;
    id?: string;
    email?: string;
    student_type?: 'regular' | 'auditor' | 'graduate';
  };
  onClose: () => void;
  onViewPresentation?: () => void;
  onViewUpdates?: () => void;
  onProfileUpdated?: (updated: Partial<UserProfile>) => void;
  canUseStudentPreview?: boolean;
  studentPreview?: StudentPreviewConfig;
  onUpdateStudentPreviewConfig?: (patch: Partial<StudentPreviewConfig>) => void;
  onToggleStudentPreview?: (activate?: boolean) => void;
}

const UserProfileModal: React.FC<UserProfileModalProps> = ({
  user,
  onClose,
  onViewPresentation,
  onViewUpdates,
  onProfileUpdated,
  canUseStudentPreview = false,
  studentPreview,
  onUpdateStudentPreviewConfig,
  onToggleStudentPreview,
}) => {
  // Datos editables por el propio usuario
  const [contactForm, setContactForm] = useState({
    phone: user.phone || '',
    city: user.city || '',
    church_name: user.church_name || '',
    pastor_reference: user.pastor_reference || '',
    emergency_contact: user.emergency_contact || ''
  });
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Cambio de contraseña
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isMinLength = newPassword.length >= 6;
  const isMatching = newPassword.length > 0 && newPassword === confirmPassword;
  const isFormValid = isMinLength && isMatching;

  // Cerrar con Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Cargar datos completos del perfil propio desde servidor (con respaldo en user_metadata)
  useEffect(() => {
    let mounted = true;
    const loadMyProfile = async () => {
      setIsLoadingProfile(true);
      try {
        const res = await authFetch('/api/profile/me');
        const data = await res.json().catch(() => ({}));
        if (mounted && res.ok && data?.profile) {
          setContactForm({
            phone: data.profile.phone || '',
            city: data.profile.city || '',
            church_name: data.profile.church_name || '',
            pastor_reference: data.profile.pastor_reference || '',
            emergency_contact: data.profile.emergency_contact || ''
          });
        }
      } catch {
        // Mantener valores iniciales en memoria
      } finally {
        if (mounted) setIsLoadingProfile(false);
      }
    };
    loadMyProfile();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSaveProfileDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingProfile) return;

    setIsSavingProfile(true);
    setProfileMessage(null);

    try {
      const res = await authFetch('/api/profile/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contactForm)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'No se pudieron actualizar tus datos.');
      }

      const updatedFields: Partial<UserProfile> = {
        id: data.profile?.id || user.id,
        phone: data.profile?.phone ?? contactForm.phone,
        city: data.profile?.city ?? contactForm.city,
        church_name: data.profile?.church_name ?? contactForm.church_name,
        pastor_reference: data.profile?.pastor_reference ?? contactForm.pastor_reference,
        emergency_contact: data.profile?.emergency_contact ?? contactForm.emergency_contact
      };
      onProfileUpdated?.(updatedFields);
      setProfileMessage({
        type: 'success',
        text: 'Tus datos de contacto y congregación fueron guardados correctamente.'
      });
    } catch (err: any) {
      setProfileMessage({
        type: 'error',
        text: err?.message || 'Error al guardar tus datos personales.'
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid || isLoading) return;

    setIsLoading(true);
    setMessage(null);

    try {
      // 1. Actualizar contraseña en Supabase Auth
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;

      // 2. Enviar correo de confirmación si EmailJS y el email están configurados
      let userEmail = user.email;
      if (!userEmail && user.id) {
        const { data } = await supabase.from('profiles').select('email').eq('id', user.id).single();
        userEmail = data?.email;
      }

      if (userEmail) {
        await sendClientEmailViaEmailJS(
          user.full_name || 'Usuario',
          userEmail,
          'Confirmación de Cambio de Contraseña - SBL',
          `Hola ${user.full_name},\n\nTu contraseña ha sido actualizada exitosamente.\n\nSi no fuiste tú quien realizó este cambio, por favor contacta a administración inmediatamente.\n\nSaludos,\nSeminario Bíblico Logos`
        );
      }

      setMessage({ type: 'success', text: 'Contraseña actualizada correctamente.' });
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Error al actualizar la contraseña.' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9999] bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-profile-title"
    >
      <div className="sbl-glass-strong rounded-[2.25rem] w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden animate-scale-up">
        <div className="bg-white/55 dark:bg-[#06182c]/70 p-6 border-b border-slate-200/70 dark:border-white/10 backdrop-blur-md flex justify-between items-center shrink-0">
          <h3 id="modal-profile-title" className="text-xl font-black sbl-section-heading flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shadow-xs shrink-0">
              <UserCog className="w-5 h-5" />
            </div>
            <span>Mi Perfil</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal de perfil"
            className="w-10 h-10 sbl-card-inner rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-500 transition-all cursor-pointer sbl-focus-ring"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 sm:p-8 space-y-6 overflow-y-auto overscroll-contain flex-1 min-h-0">
          {/* Identidad y Datos Institucionales (Solo lectura) */}
          <div className="space-y-4">
            <div className="flex items-center gap-4 sm:gap-5">
              <div className="w-16 h-16 sm:w-20 sm:h-20 bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] rounded-2xl flex items-center justify-center text-2xl sm:text-3xl font-black shadow-md shrink-0">
                {user.full_name ? user.full_name[0].toUpperCase() : '?'}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-black text-sky-700 dark:text-cyan-300 uppercase tracking-widest">
                  Cuenta de Usuario
                </p>
                <h4 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white truncate">
                  {user.full_name}
                </h4>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                      user.role === 'teacher'
                        ? 'bg-cyan-500/15 text-sky-800 dark:text-cyan-300'
                        : user.role === 'admin' && user.is_general_admin
                          ? 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-500/30'
                          : user.role === 'admin'
                            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            : user.student_type === 'graduate'
                              ? 'bg-violet-500/15 text-violet-800 dark:text-violet-300'
                              : user.student_type === 'auditor'
                                ? 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-300'
                                : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                    }`}
                  >
                    {user.role === 'teacher'
                      ? 'Profesor / Docente'
                      : user.role === 'admin' && user.is_general_admin
                        ? 'Administrador General'
                        : user.role === 'admin'
                          ? 'Administrador'
                          : user.student_type === 'graduate'
                            ? 'Alumno Graduado'
                            : user.student_type === 'auditor'
                              ? 'Alumno Oyente'
                              : 'Estudiante Regular'}
                  </span>
                  {user.email && (
                    <span className="text-xs text-slate-600 dark:text-slate-400 truncate max-w-[230px]">
                      {user.email}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {(user.rut || user.admission_year || user.current_group_level || user.year_level) && (
              <div className="grid grid-cols-3 gap-2.5">
                <div className="sbl-card-inner rounded-xl p-2.5">
                  <p className="text-[9px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    RUT / Doc.
                  </p>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate sbl-tabular">
                    {user.rut || 'Sin registro'}
                  </p>
                </div>
                <div className="sbl-card-inner rounded-xl p-2.5">
                  <p className="text-[9px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Ingreso
                  </p>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100 sbl-tabular">
                    {user.admission_year || 'SBL'}
                  </p>
                </div>
                <div className="sbl-card-inner rounded-xl p-2.5">
                  <p className="text-[9px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Nivel Actual
                  </p>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100 sbl-tabular">
                    {user.role === 'student'
                      ? `${user.current_group_level || user.year_level || 1}° Año`
                      : 'Planta'}
                  </p>
                </div>
              </div>
            )}
          </div>

          {canUseStudentPreview && studentPreview && onToggleStudentPreview && (
            <div className={`rounded-2xl p-4 sm:p-5 border space-y-3.5 ${
              studentPreview.active
                ? 'bg-amber-500/12 border-amber-500/40'
                : 'bg-cyan-500/10 border-cyan-500/30'
            }`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    studentPreview.active
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]'
                  }`}>
                    <GraduationCap className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h5 className="text-sm font-black text-slate-900 dark:text-white">
                        Usuario de Prueba (Vista Alumno)
                      </h5>
                      {studentPreview.active && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[9px] font-black uppercase tracking-wider">
                          Activo
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300 mt-0.5 leading-snug">
                      Prueba todo el portal como si fueras un estudiante, sin cerrar tu sesión de Administrador.
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Año del Alumno Ficticio
                  </span>
                  <div className="grid grid-cols-6 gap-1.5">
                    {[1, 2, 3, 4, 5, 6].map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => onUpdateStudentPreviewConfig?.({ yearLevel: yr })}
                        className={`py-1.5 rounded-xl text-xs font-black sbl-tabular transition-all cursor-pointer ${
                          studentPreview.yearLevel === yr
                            ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-xs'
                            : 'sbl-card-inner text-slate-700 dark:text-slate-200 hover:opacity-90'
                        }`}
                      >
                        {yr}°
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      Tipo de Alumno
                    </span>
                    <select
                      value={studentPreview.studentType}
                      onChange={(e) =>
                        onUpdateStudentPreviewConfig?.({
                          studentType: e.target.value as StudentPreviewConfig['studentType'],
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl sbl-input-glass text-xs font-bold outline-none"
                    >
                      <option value="regular">Estudiante Regular</option>
                      <option value="auditor">Alumno Oyente</option>
                      <option value="graduate">Alumno Graduado</option>
                    </select>
                  </div>

                  <label className="flex items-center gap-2.5 p-2.5 rounded-xl sbl-card-inner cursor-pointer select-none self-end">
                    <input
                      type="checkbox"
                      checked={studentPreview.simulateDemoData}
                      onChange={(e) =>
                        onUpdateStudentPreviewConfig?.({ simulateDemoData: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#0a3352] dark:accent-[#fad02c] cursor-pointer"
                    />
                    <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200 leading-tight">
                      Cargar notas y pagos de ejemplo
                    </span>
                  </label>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleStudentPreview(!studentPreview.active);
                }}
                className={`w-full py-3 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer sbl-focus-ring ${
                  studentPreview.active
                    ? 'bg-[#0a3352] hover:bg-[#0d4168] text-white dark:bg-[#fad02c] dark:text-[#041423]'
                    : 'bg-cyan-600 hover:bg-cyan-700 text-white'
                }`}
              >
                {studentPreview.active ? (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Volver a mi Perfil Administrador</span>
                  </>
                ) : (
                  <>
                    <Repeat className="w-4 h-4" />
                    <span>Cambiar a Alumno de Prueba ({studentPreview.yearLevel}° Año)</span>
                  </>
                )}
              </button>
            </div>
          )}

          {studentPreview?.active ? (
            <div className="rounded-2xl p-4 sbl-card-inner text-xs font-semibold text-slate-600 dark:text-slate-300 text-center">
              Estás navegando en Modo Alumno de Prueba. Vuelve a tu Perfil Administrador para modificar tus datos personales o contraseña real.
            </div>
          ) : (
            <>
          {/* Formulario Directo: Datos de Contacto y Congregación */}
          <div className="border-t border-slate-200/70 dark:border-white/10 pt-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h5 className="font-black text-slate-900 dark:text-slate-100 flex items-center gap-2 text-sm">
                  <Phone className="w-4 h-4 text-sky-700 dark:text-cyan-300" />
                  <span>Mis Datos de Contacto y Congregación</span>
                </h5>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Mantén al día tu teléfono, iglesia local y contacto de emergencia.
                </p>
              </div>
              {isLoadingProfile && (
                <span className="text-[10px] font-bold text-sky-700 dark:text-cyan-300 uppercase tracking-wider shrink-0">
                  Cargando...
                </span>
              )}
            </div>

            {profileMessage && (
              <div
                role="alert"
                aria-live="polite"
                className={`p-3.5 rounded-2xl text-xs flex items-center gap-3 border ${
                  profileMessage.type === 'success'
                    ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/35'
                    : 'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/35'
                }`}
              >
                {profileMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                )}
                <p className="font-bold">{profileMessage.text}</p>
              </div>
            )}

            <form onSubmit={handleSaveProfileDetails} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="profile-phone"
                    className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1 flex items-center gap-1"
                  >
                    <Phone className="w-3 h-3" />
                    <span>Teléfono / WhatsApp</span>
                  </label>
                  <input
                    id="profile-phone"
                    type="tel"
                    maxLength={40}
                    placeholder="+56 9 1234 5678"
                    value={contactForm.phone}
                    onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass font-bold outline-none text-xs sbl-focus-ring sbl-tabular"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="profile-city"
                    className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1 flex items-center gap-1"
                  >
                    <MapPin className="w-3 h-3" />
                    <span>Ciudad / Comuna</span>
                  </label>
                  <input
                    id="profile-city"
                    type="text"
                    maxLength={80}
                    placeholder="Ej: Santiago, Chile"
                    value={contactForm.city}
                    onChange={(e) => setContactForm({ ...contactForm, city: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass font-bold outline-none text-xs sbl-focus-ring"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="profile-church"
                    className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1 flex items-center gap-1"
                  >
                    <Church className="w-3 h-3" />
                    <span>Iglesia Local / Congregación</span>
                  </label>
                  <input
                    id="profile-church"
                    type="text"
                    maxLength={140}
                    placeholder="Nombre de tu iglesia"
                    value={contactForm.church_name}
                    onChange={(e) => setContactForm({ ...contactForm, church_name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass font-bold outline-none text-xs sbl-focus-ring"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="profile-pastor"
                    className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1 flex items-center gap-1"
                  >
                    <UserCheck className="w-3 h-3" />
                    <span>Pastor / Líder de Referencia</span>
                  </label>
                  <input
                    id="profile-pastor"
                    type="text"
                    maxLength={140}
                    placeholder="Nombre del pastor o guía"
                    value={contactForm.pastor_reference}
                    onChange={(e) => setContactForm({ ...contactForm, pastor_reference: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass font-bold outline-none text-xs sbl-focus-ring"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="profile-emergency"
                  className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1 flex items-center gap-1"
                >
                  <HeartPulse className="w-3 h-3" />
                  <span>Contacto de Emergencia (Nombre y Teléfono)</span>
                </label>
                <input
                  id="profile-emergency"
                  type="text"
                  maxLength={140}
                  placeholder="Ej: María Pérez · +56 9 8765 4321"
                  value={contactForm.emergency_contact}
                  onChange={(e) => setContactForm({ ...contactForm, emergency_contact: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass font-bold outline-none text-xs sbl-focus-ring"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingProfile || isLoadingProfile}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black py-3 rounded-xl shadow-md active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-45 disabled:scale-100 cursor-pointer sbl-focus-ring text-xs uppercase tracking-wider"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingProfile ? 'Guardando cambios...' : 'Guardar Datos de Contacto'}</span>
              </button>
            </form>
          </div>

          {(onViewPresentation || onViewUpdates) && (
            <div className="border-t border-slate-200/70 dark:border-white/10 pt-5 space-y-2.5">
              {onViewUpdates && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewUpdates();
                  }}
                  className="w-full p-4 rounded-2xl sbl-card-inner hover:border-cyan-500/40 dark:hover:border-[#fad02c]/45 transition-all flex items-center justify-between gap-3 text-left group cursor-pointer sbl-focus-ring"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate group-hover:text-sky-800 dark:group-hover:text-[#fad02c] transition-colors">
                        Explorar Portal Versión 2.0
                      </p>
                      <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 truncate">
                        Recorrido visual por las nuevas herramientas y mejoras
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-500 dark:text-slate-300 group-hover:translate-x-0.5 transition-transform shrink-0" />
                </button>
              )}

              {onViewPresentation && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewPresentation();
                  }}
                  className="w-full p-4 rounded-2xl sbl-card-inner hover:border-cyan-500/40 dark:hover:border-[#fad02c]/45 transition-all flex items-center justify-between gap-3 text-left group cursor-pointer sbl-focus-ring"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/15 dark:bg-[#fad02c]/15 text-sky-800 dark:text-[#fad02c] flex items-center justify-center shrink-0">
                      <Presentation className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate group-hover:text-sky-800 dark:group-hover:text-[#fad02c] transition-colors">
                        Ver presentación inicial
                      </p>
                      <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 truncate">
                        Explora la página institucional sin cerrar sesión
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-500 dark:text-slate-300 group-hover:translate-x-0.5 transition-transform shrink-0" />
                </button>
              )}
            </div>
          )}

          {/* Actualizar Contraseña */}
          <div className="border-t border-slate-200/70 dark:border-white/10 pt-6">
            <h5 className="font-black text-slate-900 dark:text-slate-100 mb-4 flex items-center gap-2 text-sm">
              <Lock className="w-4 h-4 text-sky-700 dark:text-cyan-300" />
              <span>Actualizar Contraseña</span>
            </h5>

            <form onSubmit={handlePasswordChange} className="space-y-4">
              {message && (
                <div
                  role="alert"
                  aria-live="polite"
                  className={`p-3.5 rounded-2xl text-xs flex items-center gap-3 border ${
                    message.type === 'success'
                      ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/35'
                      : 'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/35'
                  }`}
                >
                  {message.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  )}
                  <p className="font-bold">{message.text}</p>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-new-password"
                  className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1"
                >
                  Nueva Contraseña
                </label>
                <div className="relative">
                  <input
                    id="profile-new-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full pl-4 pr-11 py-3 rounded-xl sbl-input-glass font-bold outline-none text-xs sm:text-sm sbl-focus-ring"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 p-1 cursor-pointer"
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-confirm-password"
                  className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider ml-1"
                >
                  Confirmar Contraseña
                </label>
                <div className="relative">
                  <input
                    id="profile-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repetir nueva contraseña"
                    className="w-full pl-4 pr-11 py-3 rounded-xl sbl-input-glass font-bold outline-none text-xs sm:text-sm sbl-focus-ring"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 p-1 cursor-pointer"
                    aria-label={showConfirmPassword ? 'Ocultar confirmación' : 'Ver confirmación'}
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Mensaje de Validación en Tiempo Real */}
              <div className="text-center text-xs font-medium min-h-[1.5rem] flex items-center justify-center p-2">
                {newPassword.length === 0 || confirmPassword.length === 0 ? (
                  <span className="text-slate-600 dark:text-slate-400">Completa ambos campos</span>
                ) : newPassword.length < 6 ? (
                  <span className="text-amber-700 dark:text-amber-400">Mínimo 6 caracteres</span>
                ) : newPassword !== confirmPassword ? (
                  <span className="text-amber-700 dark:text-amber-400">Las contraseñas no coinciden</span>
                ) : (
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" /> Contraseñas válidas
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={!isFormValid || isLoading}
                className="w-full bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black py-3.5 rounded-xl shadow-md hover:bg-[#0d4168] dark:hover:bg-[#ffe066] active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-40 disabled:scale-100 mt-2 cursor-pointer sbl-focus-ring text-xs uppercase tracking-wider"
              >
                {isLoading && <i className="fa-solid fa-circle-notch animate-spin"></i>}
                <span>{isLoading ? 'ACTUALIZANDO...' : 'ACTUALIZAR CONTRASEÑA'}</span>
              </button>
            </form>
          </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default UserProfileModal;
