import React, { useState, useEffect } from 'react';
import { supabase } from '../supabase';
import { ShieldCheck, ShieldAlert, XCircle, AlertCircle, Award, Calendar, User, Building, ArrowLeft } from 'lucide-react';
import { SblCrestBadge, SblWatermarkBackground, SBL_TRIPLE_LOGO_PATH } from './InstitutionalBanner';

interface VerifiedCertData {
  verification_code: string;
  holder_name: string;
  certificate_type: string;
  title: string;
  academic_year: number;
  level?: string | null;
  issued_at: string;
  certificate_status: 'valid' | 'revoked';
  revoked_at?: string;
}

interface VerificationResult {
  status: 'valid' | 'revoked' | 'not_found' | 'config_pending' | 'error';
  message?: string;
  data?: VerifiedCertData;
}

interface CertificateVerificationPageProps {
  code: string;
  onClose?: () => void;
}

const CertificateVerificationPage: React.FC<CertificateVerificationPageProps> = ({ code, onClose }) => {
  const [isLoading, setIsLoading] = useState(true);
  const [result, setResult] = useState<VerificationResult | null>(null);

  const verifyCode = async (searchCode: string) => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.rpc('verify_certificate', { p_code: searchCode.trim() });
      
      if (error) {
        console.warn("RPC verify_certificate error:", error);
        if (error.code === 'PGRST202' || error.code === '42P01' || error.message?.includes('function') || error.message?.includes('does not exist')) {
          setResult({
            status: 'config_pending',
            message: 'El módulo de verificación digital requiere que la base de datos esté sincronizada. Si necesita validar este certificado, contacte a la Secretaría Académica de SBL.'
          });
        } else {
          setResult({
            status: 'error',
            message: 'Ocurrió un error al consultar el código de verificación.'
          });
        }
      } else if (data) {
        setResult(data as VerificationResult);
      } else {
        setResult({
          status: 'not_found',
          message: 'No se obtuvo respuesta del servicio de verificación.'
        });
      }
    } catch (err: any) {
      console.error("Error verificando certificado:", err);
      setResult({
        status: 'config_pending',
        message: 'Configuración pendiente: La base de datos aún no dispone de las funciones de verificación.'
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (code) {
      verifyCode(code);
    }
  }, [code]);

  const handleReturnToApp = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('verify');
      window.history.replaceState({}, '', url.pathname + (url.search ? url.search : '') + url.hash);
    } catch (e) {
      console.error("Error clearing verify param from URL:", e);
    }
    if (onClose) {
      onClose();
    } else {
      window.location.reload();
    }
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return 'N/A';
    try {
      return new Date(dateStr).toLocaleDateString('es-CL', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });
    } catch (e) {
      return dateStr;
    }
  };

  return (
    <div className="sbl-page-shell min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 md:p-10 font-sans relative overflow-hidden">
      {/* Orbes Aurora Ambientales + Filigrana Escudo SBL */}
      <div className="sbl-aurora-ribbon-a pointer-events-none fixed -top-36 -left-32 w-[420px] h-[420px] rounded-full bg-cyan-500/20 dark:bg-cyan-500/18 blur-3xl"></div>
      <div className="sbl-aurora-ribbon-b pointer-events-none fixed -bottom-40 -right-32 w-[440px] h-[440px] rounded-full bg-blue-600/15 dark:bg-[#fad02c]/12 blur-3xl"></div>
      <SblWatermarkBackground />

      <div className="w-full max-w-2xl relative z-10 space-y-6">
        {/* Cabecera */}
        <div className="text-center space-y-2.5">
          <div className="flex items-center justify-center gap-3.5">
            <SblCrestBadge sizeClass="w-14 h-16" alt="Escudo Seminario Bíblico Logos" />
            <img
              src={SBL_TRIPLE_LOGO_PATH}
              alt="Insignia triple SBL"
              className="h-7 w-auto object-contain select-none drop-shadow-[0_2px_8px_rgba(4,12,24,0.28)]"
            />
          </div>
          <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-sky-800 dark:text-cyan-300">
            Seminario Bíblico Logos
          </p>
          <p className="font-serif italic text-xs text-cyan-800 dark:text-[#fad02c]">
            “La Palabra a las personas, las personas al mundo”
          </p>
          <h1 className="text-2xl sm:text-3xl font-black sbl-section-heading tracking-tight">
            Sistema de Verificación Digital
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium">
            Validación pública de documentos y certificados académicos oficiales
          </p>
        </div>

        {/* Tarjeta de Resultado */}
        <div className="sbl-glass-strong rounded-3xl p-6 sm:p-8 md:p-10 space-y-6">
          {isLoading ? (
            <div className="py-16 text-center space-y-4">
              <div className="w-10 h-10 border-3 border-sky-600 dark:border-cyan-400 border-t-transparent rounded-full animate-spin mx-auto"></div>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-widest">
                Consultando código <code className="text-sky-800 dark:text-[#fad02c] font-mono">{code}</code>...
              </p>
            </div>
          ) : result?.status === 'valid' && result.data && result.data.certificate_status === 'valid' ? (
            <div className="space-y-6 animate-fade-in">
              {/* Badge de Validez */}
              <div className="p-4 rounded-2xl bg-emerald-500/12 border border-emerald-500/35 text-emerald-800 dark:text-emerald-300 flex items-center gap-3">
                <div className="w-10 h-10 bg-emerald-500/20 rounded-xl flex items-center justify-center shrink-0 text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-black text-sm uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                    Certificado Válido y Auténtico
                  </h3>
                  <p className="text-xs text-emerald-700 dark:text-emerald-200/85">
                    {result.message || 'Este documento fue emitido oficialmente por la institución.'}
                  </p>
                </div>
              </div>

              {/* Detalles Públicos del Certificado */}
              <div className="space-y-4 pt-2 border-t border-slate-200/70 dark:border-white/10">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl sbl-card-inner space-y-1">
                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <User className="w-3 h-3 text-sky-700 dark:text-cyan-300" /> Estudiante Titular
                    </span>
                    <p className="font-black text-base text-slate-900 dark:text-white">
                      {result.data.holder_name}
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl sbl-card-inner space-y-1">
                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Award className="w-3 h-3 text-sky-700 dark:text-cyan-300" /> Tipo de Documento
                    </span>
                    <p className="font-bold text-sm text-sky-800 dark:text-[#fad02c]">
                      {result.data.title}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl sbl-card-inner space-y-1">
                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Calendar className="w-3 h-3 text-sky-700 dark:text-cyan-300" /> Fecha de Emisión
                    </span>
                    <p className="font-semibold text-xs text-slate-800 dark:text-slate-200 sbl-tabular">
                      {formatDate(result.data.issued_at)}
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl sbl-card-inner space-y-1">
                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Building className="w-3 h-3 text-sky-700 dark:text-cyan-300" /> Ciclo Académico
                    </span>
                    <p className="font-semibold text-xs text-slate-800 dark:text-slate-200 sbl-tabular">
                      Año {result.data.academic_year} {result.data.level ? `— ${result.data.level}` : ''}
                    </p>
                  </div>
                </div>

                {/* Código de Verificación */}
                <div className="p-3.5 rounded-xl sbl-glass-subtle text-center">
                  <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-widest block">
                    Código de Validación Digital
                  </span>
                  <code className="text-sm font-mono font-black text-sky-800 dark:text-[#fad02c] sbl-tabular">
                    {result.data.verification_code}
                  </code>
                </div>
              </div>
            </div>
          ) : result?.status === 'revoked' && result.data && result.data.certificate_status === 'revoked' ? (
            <div className="space-y-6 animate-fade-in">
              {/* Badge de Revocación */}
              <div className="p-4 rounded-2xl bg-rose-500/12 border border-rose-500/35 text-rose-800 dark:text-rose-300 flex items-center gap-3">
                <div className="w-10 h-10 bg-rose-500/20 rounded-xl flex items-center justify-center shrink-0 text-rose-600 dark:text-rose-400">
                  <XCircle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-black text-sm uppercase tracking-wider text-rose-700 dark:text-rose-300">
                    Certificado Revocado
                  </h3>
                  <p className="text-xs text-rose-700 dark:text-rose-200/85">
                    Este documento ha sido revocado oficialmente por la institución y carece de validez académica.
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/10 text-sm">
                <div className="p-4 rounded-2xl sbl-card-inner space-y-1">
                  <span className="text-[10px] text-slate-600 dark:text-slate-400 uppercase font-bold">Estudiante:</span>
                  <p className="font-bold text-slate-900 dark:text-white">{result.data.holder_name}</p>
                </div>
                <div className="p-4 rounded-2xl sbl-card-inner space-y-1">
                  <span className="text-[10px] text-slate-600 dark:text-slate-400 uppercase font-bold">Fecha de Revocación:</span>
                  <p className="font-medium text-xs text-slate-700 dark:text-slate-300 sbl-tabular">{formatDate(result.data.revoked_at)}</p>
                </div>
              </div>
            </div>
          ) : result?.status === 'config_pending' ? (
            <div className="py-8 text-center space-y-4 animate-fade-in">
              <div className="w-12 h-12 bg-amber-500/20 rounded-2xl flex items-center justify-center mx-auto text-amber-600 dark:text-amber-400">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div className="space-y-2 max-w-md mx-auto">
                <h3 className="font-black text-base text-amber-800 dark:text-amber-300 uppercase tracking-wider">
                  Configuración Pendiente
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {result.message}
                </p>
              </div>
            </div>
          ) : (
            <div className="py-8 text-center space-y-4 animate-fade-in">
              <div className="w-12 h-12 bg-rose-500/20 rounded-2xl flex items-center justify-center mx-auto text-rose-600 dark:text-rose-400">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="space-y-2 max-w-md mx-auto">
                <h3 className="font-black text-base text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                  Certificado No Encontrado
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  El código <code className="font-mono text-sky-800 dark:text-[#fad02c] px-1.5 py-0.5 sbl-glass-subtle rounded">{code}</code> no corresponde a ningún certificado registrado.
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 italic pt-1">
                  Verifique el código ingresado o contacte a la Secretaría Académica.
                </p>
              </div>
            </div>
          )}

          {/* Botón Volver */}
          <div className="pt-4 border-t border-slate-200/70 dark:border-white/10 text-center">
            <button
              type="button"
              onClick={handleReturnToApp}
              className="px-6 py-3 bg-[#0a3352] dark:bg-[#fad02c] hover:bg-[#0d4168] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] rounded-xl font-black text-xs uppercase tracking-wider transition-all inline-flex items-center gap-2 shadow-md cursor-pointer sbl-focus-ring"
            >
              <ArrowLeft className="w-4 h-4" /> Volver a la Aplicación
            </button>
          </div>
        </div>

        {/* Pie de página institucional */}
        <p className="text-[10px] text-center text-slate-600 dark:text-slate-400 sbl-tabular">
          &copy; {new Date().getFullYear()} Seminario Bíblico Logos — Plataforma de Gestión Académica Digital
        </p>
      </div>
    </div>
  );
};

export default CertificateVerificationPage;
