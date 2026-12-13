import React, { useState } from 'react';
import { supabase } from '../../supabase';

interface ResetPasswordProps {
  onSuccess: () => void;
}

const ResetPassword: React.FC<ResetPasswordProps> = ({ onSuccess }) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setMessage({ type: 'error', text: 'Las contraseñas no coinciden.' });
      return;
    }
    if (password.length < 6) {
      setMessage({ type: 'error', text: 'La contraseña debe tener al menos 6 caracteres.' });
      return;
    }

    setIsLoading(true);
    setMessage(null);

    try {
      const { error } = await supabase.auth.updateUser({ password: password });
      if (error) throw error;

      setMessage({ type: 'success', text: 'Contraseña actualizada correctamente.' });
      setTimeout(() => {
        onSuccess();
      }, 2000);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Error al actualizar la contraseña.' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4 sm:p-6">
      <div className="sbl-panel rounded-3xl sm:rounded-[2.5rem] p-8 sm:p-10 w-full max-w-md animate-scale-up">
        <div className="text-center mb-8">
          <div className="w-16 h-16 sm:w-20 sm:h-20 bg-emerald-500/15 dark:bg-emerald-500/20 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 rounded-3xl flex items-center justify-center mx-auto mb-5 shadow-lg">
            <i className="fa-solid fa-key text-3xl sm:text-4xl" aria-hidden="true"></i>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black sbl-section-heading">Nueva Contraseña</h2>
          <p className="text-sky-700 dark:text-cyan-300 font-bold text-xs mt-2 uppercase tracking-widest">
            Establece tu nueva clave de acceso
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {message && (
            <div
              role="alert"
              className={`p-4 rounded-2xl text-xs font-semibold border ${
                message.type === 'success'
                  ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/35'
                  : 'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/35'
              } animate-shake`}
            >
              <p>{message.text}</p>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="reset-password" className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider block ml-1">
              Nueva Contraseña
            </label>
            <div className="relative flex items-center">
              <i className="fa-solid fa-lock absolute left-4 text-slate-500 dark:text-slate-400 text-sm" aria-hidden="true"></i>
              <input
                id="reset-password"
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-11 pr-12 py-3.5 sbl-input-glass rounded-2xl outline-none sbl-focus-ring transition-all font-semibold text-base sm:text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 p-2 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 rounded-lg sbl-focus-ring cursor-pointer"
                aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
              >
                <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'} text-sm`} aria-hidden="true"></i>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="reset-confirm-password" className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider block ml-1">
              Confirmar Contraseña
            </label>
            <div className="relative flex items-center">
              <i className="fa-solid fa-lock absolute left-4 text-slate-500 dark:text-slate-400 text-sm" aria-hidden="true"></i>
              <input
                id="reset-confirm-password"
                type={showPassword ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-11 pr-12 py-3.5 sbl-input-glass rounded-2xl outline-none sbl-focus-ring transition-all font-semibold text-base sm:text-sm"
              />
            </div>
          </div>

          <div className="text-center text-xs font-medium min-h-[1.5rem] flex items-center justify-center">
            {password.length === 0 || confirmPassword.length === 0 ? (
              <span className="text-slate-600 dark:text-slate-400">Completa ambos campos</span>
            ) : password.length < 6 ? (
              <span className="text-amber-700 dark:text-amber-400">Mínimo 6 caracteres</span>
            ) : password !== confirmPassword ? (
              <span className="text-amber-700 dark:text-amber-400">Las contraseñas no coinciden</span>
            ) : (
              <span className="text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1">
                <i className="fa-solid fa-check-circle" aria-hidden="true"></i> Contraseñas válidas
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={isLoading || password.length < 6 || password !== confirmPassword}
            className="w-full bg-[#0a3352] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:hover:bg-[#ffe066] text-white dark:text-[#041423] font-extrabold py-4 rounded-2xl shadow-xl active:scale-[0.98] transition-all flex items-center justify-center gap-3 disabled:opacity-50 cursor-pointer text-sm sbl-focus-ring"
          >
            {isLoading ? <i className="fa-solid fa-circle-notch animate-spin text-lg" aria-hidden="true"></i> : 'ACTUALIZAR CONTRASEÑA'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default ResetPassword;
