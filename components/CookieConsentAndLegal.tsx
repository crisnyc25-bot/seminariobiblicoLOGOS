import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  CookieConsentState,
  getCookieConsent,
  saveCookieConsent,
  subscribeCookieConsent,
} from '../services/cookieConsentService';
import { Cookie, ShieldCheck, X, CheckCircle2, Lock, FileText } from 'lucide-react';
import { useInstitutionalSettings, formatClp } from '../services/settingsService';

interface LegalDocumentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'cookies' | 'privacy';
}

export const LegalDocumentsModal: React.FC<LegalDocumentsModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'cookies',
}) => {
  const settings = useInstitutionalSettings();
  const [activeTab, setActiveTab] = useState<'cookies' | 'privacy'>(initialTab);
  const [consent, setConsent] = useState<CookieConsentState | null>(() => getCookieConsent());

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, isOpen]);

  useEffect(() => {
    return subscribeCookieConsent(setConsent);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleChoose = (decision: 'accepted' | 'essential_only') => {
    const saved = saveCookieConsent(decision);
    setConsent(saved);
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100001] bg-slate-950/75 dark:bg-[#020812]/88 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sbl-glass-strong rounded-3xl w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl animate-scale-up">
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-4 shrink-0 sbl-glass-subtle">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shrink-0">
              {activeTab === 'cookies' ? <Cookie className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-sky-700 dark:text-[#fad02c]">
                Marco Legal y Transparencia SBL
              </p>
              <h3 id="legal-modal-title" className="text-lg sm:text-xl font-black text-slate-900 dark:text-white truncate">
                Declaración de Cookies y Política de Privacidad
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar documentos legales"
            className="w-9 h-9 rounded-xl sbl-card-inner text-slate-600 dark:text-slate-300 hover:text-rose-500 flex items-center justify-center cursor-pointer sbl-focus-ring shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Selector de pestaña */}
        <div className="px-5 sm:px-6 py-3 border-b border-slate-200/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('cookies')}
              className={`whitespace-nowrap shrink-0 px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer sbl-focus-ring ${
                activeTab === 'cookies'
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-xs'
                  : 'sbl-card-inner text-slate-700 dark:text-slate-300'
              }`}
            >
              <Cookie className="w-3.5 h-3.5" />
              <span>Declaración de Cookies</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('privacy')}
              className={`whitespace-nowrap shrink-0 px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer sbl-focus-ring ${
                activeTab === 'privacy'
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-xs'
                  : 'sbl-card-inner text-slate-700 dark:text-slate-300'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Política de Privacidad</span>
            </button>
          </div>

          {consent && (
            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Preferencia actual: {consent.decision === 'accepted' ? 'Todas aceptadas' : 'Solo esenciales'}
            </span>
          )}
        </div>

        {/* Cuerpo */}
        <div className="p-5 sm:p-6 overflow-y-auto overscroll-contain space-y-5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed flex-1 min-h-0">
          {activeTab === 'cookies' ? (
            <>
              <div className="space-y-2">
                <h4 className="text-base font-black text-slate-900 dark:text-white">
                  1. ¿Qué cookies y almacenamiento local utiliza el Portal SBL?
                </h4>
                <p>
                  El Portal Académico del Seminario Bíblico Logos utiliza cookies técnicas y almacenamiento local del navegador (<span className="font-mono text-xs">localStorage</span> / <span className="font-mono text-xs">sessionStorage</span>) estrictamente necesarios para autenticar tu sesión, recordar tu preferencia visual (modo claro/oscuro) y, únicamente con tu autorización, registrar métricas internas de uso académico.
                </p>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-white/10">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-100/80 dark:bg-slate-800/70 text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      <th className="px-4 py-3">Categoría</th>
                      <th className="px-4 py-3">Finalidad</th>
                      <th className="px-4 py-3">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
                    <tr>
                      <td className="px-4 py-3 font-black text-slate-900 dark:text-white whitespace-nowrap">
                        Estrictamente Esenciales
                      </td>
                      <td className="px-4 py-3">
                        Sesión segura en Supabase Auth, protección contra solicitudes indebidas, tema claro/oscuro y registro de esta preferencia de cookies.
                      </td>
                      <td className="px-4 py-3 font-black text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        Siempre activas
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-black text-slate-900 dark:text-white whitespace-nowrap">
                        Caché de Clases y Biblioteca
                      </td>
                      <td className="px-4 py-3">
                        Memoria temporal de videos y listas de reproducción en <span className="font-mono">sessionStorage</span> para evitar recargas innecesarias al cambiar de pestaña.
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        Opcional / Sesión
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-black text-slate-900 dark:text-white whitespace-nowrap">
                        Analítica Académica Interna
                      </td>
                      <td className="px-4 py-3">
                        Registro de actividad del portal (ingresos, descargas y navegación) para estadísticas docentes y seguimiento estudiantil. <strong>No</strong> se comparte con redes publicitarias ni terceros comerciales.
                      </td>
                      <td className="px-4 py-3 font-bold whitespace-nowrap">
                        {consent?.analytics ? (
                          <span className="text-emerald-700 dark:text-emerald-400">Autorizada</span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-300">Desactivada / Pendiente</span>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="p-4 rounded-2xl sbl-card-inner space-y-1.5">
                <p className="font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Lock className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
                  <span>Cero rastreo publicitario de terceros</span>
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  El Seminario Bíblico Logos no vende ni cede datos de navegación a redes publicitarias. Al seleccionar «Solo esenciales», se desactiva el registro de analítica de navegación manteniendo operativa tu cuenta estudiantil o docente.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2">
                <h4 className="text-base font-black text-slate-900 dark:text-white">
                  1. Responsable del Tratamiento de Datos
                </h4>
                <p>
                  El <strong>Seminario Bíblico Logos (SBL)</strong>, institución teológica fundada en 2020 (contacto oficial:{' '}
                  <a href={`mailto:${settings.treasury_email}`} className="underline font-bold">
                    {settings.treasury_email}
                  </a>
                  ), es responsable de resguardar los datos personales ingresados en este portal y en su formulario de admisión.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="text-base font-black text-slate-900 dark:text-white">
                  2. Datos que recopilamos y su finalidad académica
                </h4>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong>Identificación y contacto:</strong> Nombre completo, correo electrónico, teléfono/WhatsApp, RUT/documento de identidad y firma electrónica en solicitudes de admisión.
                  </li>
                  <li>
                    <strong>Historial académico y asistencia:</strong> Calificaciones, asistencias digitales (QR o manual), módulo en curso, avances curriculares, solicitudes y participaciones en la comunidad de su año.
                  </li>
                  <li>
                    <strong>Registros administrativos y aranceles:</strong> Estado de matrícula ({formatClp(settings.enrollment_fee_clp)}) y mensualidades ({formatClp(settings.monthly_fee_clp)}) en modalidad Regular, para emisión de certificados oficiales e informes académicos.
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <h4 className="text-base font-black text-slate-900 dark:text-white">
                  3. Seguridad, acceso por roles y conservación
                </h4>
                <p>
                  El acceso a la información está protegido mediante autenticación cifrada y políticas de control por fila (RLS): cada estudiante solo visualiza sus propios registros académicos y financieros, mientras que docentes y administradores acceden únicamente a las funciones requeridas para su labor pastoral y educativa.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="text-base font-black text-slate-900 dark:text-white">
                  4. Derechos del titular (Acceso, Rectificación y Eliminación)
                </h4>
                <p>
                  Todo alumno, postulante o egresado puede solicitar en cualquier momento la revisión, rectificación o eliminación de sus datos personales, así como revocar su consentimiento de cookies analíticas, escribiendo directamente a{' '}
                  <a href={`mailto:${settings.treasury_email}`} className="underline font-bold">
                    {settings.treasury_email}
                  </a>
                  .
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer de decisión */}
        <div className="p-4 sm:p-5 border-t border-slate-200/70 dark:border-white/10 sbl-glass-subtle flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 shrink-0">
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
            Versión vigente · 30 de noviembre de 2026
          </span>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => handleChoose('essential_only')}
              className="whitespace-nowrap shrink-0 px-4 py-2.5 rounded-xl sbl-card-inner text-slate-700 dark:text-slate-200 hover:border-slate-400 font-bold text-xs cursor-pointer sbl-focus-ring"
            >
              Solo esenciales (Rechazar analíticas)
            </button>
            <button
              type="button"
              onClick={() => handleChoose('accepted')}
              className="whitespace-nowrap shrink-0 px-5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs shadow-md hover:opacity-95 cursor-pointer sbl-focus-ring"
            >
              Aceptar todas y guardar
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface CookieConsentBannerProps {
  onOpenLegal: (tab: 'cookies' | 'privacy') => void;
}

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({ onOpenLegal }) => {
  const [consent, setConsent] = useState<CookieConsentState | null>(() => getCookieConsent());

  useEffect(() => {
    return subscribeCookieConsent(setConsent);
  }, []);

  if (consent !== null) return null;

  return (
    <aside
      aria-label="Aviso de cookies y privacidad"
      className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-lg z-[95] animate-fade-in"
    >
      <div className="sbl-glass-strong rounded-2xl p-3.5 sm:p-4 shadow-2xl border border-cyan-500/25 dark:border-[#fad02c]/25 flex flex-col gap-2.5">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shrink-0 mt-0.5">
            <Cookie className="w-4 h-4" />
          </div>
          <p className="text-[11px] sm:text-xs text-slate-700 dark:text-slate-200 leading-snug font-medium">
            Usamos cookies esenciales para tu sesión y, si lo autorizas, métricas internas académicas para mejorar el portal.{' '}
            <button
              type="button"
              onClick={() => onOpenLegal('cookies')}
              className="font-extrabold text-sky-800 dark:text-[#fad02c] underline cursor-pointer"
            >
              Ver cookies y privacidad
            </button>
          </p>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => saveCookieConsent('essential_only')}
            className="whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg sbl-card-inner text-slate-700 dark:text-slate-200 text-[11px] font-bold hover:border-slate-400 cursor-pointer sbl-focus-ring"
          >
            Solo esenciales
          </button>
          <button
            type="button"
            onClick={() => saveCookieConsent('accepted')}
            className="whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-lg bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-[11px] font-black shadow-sm hover:opacity-95 cursor-pointer sbl-focus-ring"
          >
            Aceptar
          </button>
        </div>
      </div>
    </aside>
  );
};
