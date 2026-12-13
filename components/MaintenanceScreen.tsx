import React, { useState } from 'react';
import { InstitutionalSettings } from '../types';
import { supabase } from '../supabase';
import { authFetch } from '../services/authFetch';
import { buildWhatsappHref } from '../services/settingsService';
import { useVisualIdentity } from '../contexts/VisualIdentityContext';
import {
  SBL_CREST_LOGO_PATH,
  SBL_TRIPLE_LOGO_PATH,
  SblWatermarkBackground,
} from './InstitutionalBanner';
import {
  ShieldCheck,
  Mail,
  MessageCircle,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  X,
  LogOut,
  AlertCircle,
  Sparkles,
} from 'lucide-react';

interface MaintenanceScreenProps {
  settings: InstitutionalSettings;
  onGeneralAdminLogin: (role: 'student' | 'teacher' | 'admin', name: string, id: string) => void;
  blockedNonGeneralAdmin?: boolean;
  blockedUserName?: string;
  onLogoutBlockedUser?: () => void;
}

const MaintenanceScreen: React.FC<MaintenanceScreenProps> = ({
  settings,
  onGeneralAdminLogin,
  blockedNonGeneralAdmin = false,
  blockedUserName,
  onLogoutBlockedUser,
}) => {
  const { isEditorial } = useVisualIdentity();
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const maintenanceMessage =
    settings.maintenance_message?.trim() ||
    'Estamos realizando mejoras en nuestra plataforma para seguir sirviéndote con excelencia académica y espiritual.';

  const maintenanceVerse =
    settings.maintenance_verse?.trim() ||
    '«Todo lo que hagáis, hacedlo de corazón, como para el Señor» — Colosenses 3:23';

  const treasuryEmail = settings.treasury_email?.trim() || 'seminariobiblicop@gmail.com';
  const whatsappHref = buildWhatsappHref(settings.treasury_whatsapp);

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    setLoginError(null);

    const cleanId = identifier.trim();
    if (!cleanId || !password) {
      setLoginError('Ingresa tu correo o usuario y contraseña.');
      setIsLoggingIn(false);
      return;
    }

    const email = cleanId.includes('@') ? cleanId.toLowerCase() : `${cleanId.toLowerCase()}@logos.cl`;

    try {
      const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (authErr || !authData.user) {
        setLoginError('Credenciales incorrectas o sesión inválida.');
        setIsLoggingIn(false);
        return;
      }

      const meRes = await authFetch('/api/auth/me');
      const meData = await meRes.json().catch(() => ({}));

      if (!meRes.ok || meData?.role !== 'admin' || !meData?.is_general_admin) {
        await supabase.auth.signOut();
        setLoginError(
          'Acceso restringido: solo el Administrador General puede ingresar mientras la web está en mantención.'
        );
        setIsLoggingIn(false);
        return;
      }

      setShowAdminModal(false);
      onGeneralAdminLogin(
        'admin',
        meData.full_name || 'Administrador General',
        meData.id || authData.user.id
      );
    } catch {
      try {
        await supabase.auth.signOut();
      } catch {
        // Ignorar
      }
      setLoginError('No fue posible validar el acceso en este momento.');
      setIsLoggingIn(false);
    }
  };

  return (
    <div
      className={`min-h-screen sbl-page-shell flex flex-col justify-between antialiased relative overflow-x-clip ${
        isEditorial
          ? 'selection:bg-[#A98B51] selection:text-[#FAF7F0]'
          : 'selection:bg-[#fad02c] selection:text-[#040c18]'
      }`}
    >
      {/* Cortinas Aurora (solo Tecnológico) + Filigrana del Escudo SBL */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        {!isEditorial && (
          <>
            <div className="sbl-aurora-ribbon-a absolute -top-40 -left-32 w-[42rem] h-[42rem] rounded-full bg-gradient-to-br from-cyan-400/24 via-sky-500/14 to-transparent dark:from-cyan-400/28 dark:via-blue-600/20 blur-3xl" />
            <div className="sbl-aurora-ribbon-b absolute top-1/4 -right-32 w-[38rem] h-[38rem] rounded-full bg-gradient-to-bl from-blue-500/18 via-amber-400/10 to-transparent dark:from-blue-600/24 dark:via-[#fad02c]/12 blur-3xl" />
          </>
        )}
        <SblWatermarkBackground />
      </div>

      {/* Contenido Principal Centrado */}
      <main className="relative z-10 flex-grow flex items-center justify-center px-4 py-10 sm:py-16">
        <div
          className={`w-full max-w-2xl p-6 sm:p-10 md:p-12 text-center space-y-7 relative overflow-hidden ${
            isEditorial
              ? 'bg-[#FAF7F0] rounded-2xl border border-[#C9C2B4] shadow-[0_14px_34px_-10px_rgba(24,43,58,0.12)]'
              : 'sbl-glass-strong rounded-[2.25rem] shadow-2xl border border-cyan-500/25 dark:border-sky-300/20'
          }`}
        >
          {/* Emblema */}
          {isEditorial ? (
            <div className="relative mx-auto flex flex-col items-center justify-center space-y-3">
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-[#182B3A] border border-[#A98B51]/60 p-3 flex items-center justify-center shadow-sm">
                <img
                  src={SBL_CREST_LOGO_PATH}
                  alt="Escudo Seminario Bíblico Logos"
                  className="w-full h-full object-contain select-none"
                />
              </div>
              <span className="sbl-editorial-kicker">Aviso Institucional · Renovación</span>
            </div>
          ) : (
            <div className="relative mx-auto w-44 h-44 sm:w-48 sm:h-48 flex items-center justify-center">
              <div
                className="sbl-maintenance-glow absolute inset-4 rounded-full bg-gradient-to-tr from-cyan-400/30 via-sky-400/15 to-[#fad02c]/30 blur-xl pointer-events-none"
                aria-hidden="true"
              />
              <svg
                viewBox="0 0 200 200"
                className="sbl-maintenance-orbit absolute inset-0 w-full h-full pointer-events-none"
                aria-hidden="true"
              >
                <circle
                  cx="100"
                  cy="100"
                  r="92"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeDasharray="6 8"
                  className="text-cyan-600/45 dark:text-[#fad02c]/45"
                />
                <circle cx="100" cy="8" r="4" className="fill-[#fad02c]" />
                <circle cx="192" cy="100" r="3" className="fill-cyan-400" />
              </svg>
              <svg
                viewBox="0 0 200 200"
                className="sbl-maintenance-orbit-reverse absolute inset-3 w-[calc(100%-1.5rem)] h-[calc(100%-1.5rem)] pointer-events-none"
                aria-hidden="true"
              >
                <circle
                  cx="100"
                  cy="100"
                  r="82"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1"
                  strokeDasharray="2 10"
                  className="text-sky-600/40 dark:text-cyan-300/35"
                />
                <circle cx="100" cy="182" r="3.5" className="fill-sky-400 dark:fill-cyan-300" />
              </svg>
              <div className="sbl-maintenance-float relative z-10 flex flex-col items-center justify-center">
                <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-gradient-to-br from-[#072238] via-[#0b385a] to-[#041426] border border-[#fad02c]/45 shadow-[0_14px_32px_-8px_rgba(6,182,212,0.45)] p-3 flex items-center justify-center">
                  <img
                    src={SBL_CREST_LOGO_PATH}
                    alt="Escudo Seminario Bíblico Logos"
                    className="w-full h-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)] select-none"
                  />
                </div>
                <div className="-mt-3 px-3 py-1 rounded-full bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] border border-white/25 shadow-md flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  <span>SBL · Renovando</span>
                </div>
              </div>
            </div>
          )}

          {/* Título Principal */}
          <div className="space-y-3">
            <div
              className={`flex items-center justify-center gap-2 text-xs font-extrabold uppercase tracking-[0.22em] ${
                isEditorial ? 'text-[#A98B51]' : 'text-cyan-800 dark:text-[#fad02c]'
              }`}
            >
              <span>Seminario Bíblico Logos</span>
            </div>

            <h1
              className={`text-3xl sm:text-4xl md:text-5xl tracking-tight leading-tight ${
                isEditorial
                  ? 'sbl-editorial-serif font-bold text-[#182B3A]'
                  : 'font-black sbl-section-heading'
              }`}
              style={{ textWrap: 'balance' }}
            >
              Página en Mantención
            </h1>

            <p
              className={`text-sm sm:text-base leading-relaxed max-w-xl mx-auto font-medium ${
                isEditorial ? 'text-[#303438]' : 'text-slate-700 dark:text-slate-200'
              }`}
            >
              {maintenanceMessage}
            </p>
          </div>

          {/* Frase alusiva / Versículo bíblico editable */}
          <blockquote
            className={`rounded-2xl p-5 sm:p-6 relative overflow-hidden ${
              isEditorial
                ? 'bg-[#182B3A] border border-[#A98B51]/45 text-[#F5F1E8] shadow-md'
                : 'sbl-hero-card text-white shadow-lg'
            }`}
          >
            <div className="relative z-10 space-y-2">
              <p
                className={`font-serif italic text-base sm:text-lg leading-relaxed ${
                  isEditorial ? 'text-[#EDE7DA]' : 'text-[#fad02c]'
                }`}
              >
                {maintenanceVerse}
              </p>
              <div
                className={`pt-2 border-t flex items-center justify-center gap-3 text-[11px] font-semibold ${
                  isEditorial
                    ? 'border-[#A98B51]/25 text-[#F5F1E8]/80'
                    : 'border-white/15 text-sky-100/85'
                }`}
              >
                <img
                  src={SBL_TRIPLE_LOGO_PATH}
                  alt="La Palabra, Las Personas, El Mundo"
                  className="h-5 w-auto object-contain select-none"
                />
                <span>“La Palabra a las personas, las personas al mundo”</span>
              </div>
            </div>
          </blockquote>

          {/* Aviso si había una sesión normal iniciada cuando se restringió la web */}
          {blockedNonGeneralAdmin && (
            <div
              className={`p-4 rounded-2xl border text-xs sm:text-sm flex flex-col sm:flex-row items-center justify-between gap-3 text-left ${
                isEditorial
                  ? 'bg-[#FAF5E9] border-[#A98B51] text-[#182B3A]'
                  : 'bg-amber-500/14 border-amber-500/35 text-amber-950 dark:text-amber-100'
              }`}
            >
              <p className="font-semibold">
                {blockedUserName ? `Hola ${blockedUserName}: tu ` : 'Tu '}
                sesión está en pausa temporalmente mientras el Administrador General finaliza la mantención del portal.
              </p>
              {onLogoutBlockedUser && (
                <button
                  type="button"
                  onClick={onLogoutBlockedUser}
                  className={`shrink-0 px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer ${
                    isEditorial
                      ? 'bg-[#182B3A] hover:bg-[#213A4E] text-[#F5F1E8]'
                      : 'bg-amber-600 hover:bg-amber-700 text-white'
                  }`}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Cerrar sesión</span>
                </button>
              )}
            </div>
          )}

          {/* Canales de Secretaría / Contacto */}
          <div className="pt-2 space-y-3">
            <p
              className={`text-xs font-bold uppercase tracking-wider ${
                isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              ¿Necesitas comunicarte con Secretaría Académica?
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <a
                href={`mailto:${treasuryEmail}`}
                className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all sbl-focus-ring ${
                  isEditorial
                    ? 'bg-[#F5F1E8] border border-[#DCD7CD] hover:border-[#A98B51] text-[#182B3A]'
                    : 'sbl-card-inner hover:border-cyan-500/40 text-slate-800 dark:text-slate-100'
                }`}
              >
                <Mail className={`w-4 h-4 ${isEditorial ? 'text-[#A98B51]' : 'text-sky-700 dark:text-[#fad02c]'}`} />
                <span>{treasuryEmail}</span>
              </a>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#20ba5a] text-white font-extrabold text-xs shadow-sm flex items-center gap-2 transition-all sbl-focus-ring"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp Secretaría</span>
              </a>
            </div>
          </div>
        </div>
      </main>

      {/* Pie discreto con Acceso exclusivo para Administrador General */}
      <footer className="relative z-10 py-5 px-4 text-center">
        <div
          className={`max-w-2xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] ${
            isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <span>Seminario Bíblico Logos · Portal en Mantención Programada</span>
          <button
            type="button"
            onClick={() => {
              setLoginError(null);
              setShowAdminModal(true);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold text-[11px] cursor-pointer transition-all sbl-focus-ring ${
              isEditorial
                ? 'bg-[#FAF7F0] border border-[#DCD7CD] hover:border-[#A98B51] text-[#182B3A]'
                : 'sbl-card-inner hover:border-amber-500/40 text-slate-700 dark:text-slate-200'
            }`}
          >
            <ShieldCheck className={`w-3.5 h-3.5 ${isEditorial ? 'text-[#A98B51]' : 'text-[#0a3352] dark:text-[#fad02c]'}`} />
            <span>Acceso Administrador General</span>
          </button>
        </div>
      </footer>

      {/* Modal de Ingreso Exclusivo Administrador General */}
      {showAdminModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="general-admin-login-title"
          className="fixed inset-0 z-[99999] bg-slate-950/75 dark:bg-[#020812]/88 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAdminModal(false);
          }}
        >
          <div className="sbl-glass-strong rounded-3xl w-full max-w-md p-6 sm:p-8 shadow-2xl space-y-5 animate-scale-up">
            <div className="flex items-center justify-between pb-3 border-b border-slate-300/60 dark:border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h2
                    id="general-admin-login-title"
                    className="text-base sm:text-lg font-black text-slate-900 dark:text-white"
                  >
                    Administrador General
                  </h2>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 font-medium">
                    Acceso autorizado durante mantención
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAdminModal(false)}
                aria-label="Cerrar"
                className="w-9 h-9 rounded-xl sbl-card-inner text-slate-600 dark:text-slate-300 hover:text-rose-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loginError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleAdminSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Correo o usuario
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="administrador@logos.cl"
                  autoComplete="username"
                  className="w-full px-4 py-3 sbl-input-glass rounded-xl outline-none text-sm font-semibold sbl-focus-ring"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Contraseña
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    className="w-full pl-4 pr-11 py-3 sbl-input-glass rounded-xl outline-none text-sm font-semibold sbl-focus-ring"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full py-3 rounded-xl bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-60 sbl-focus-ring"
              >
                {isLoggingIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verificando perfil...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Ingresar al Portal</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default MaintenanceScreen;
