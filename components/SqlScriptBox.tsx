import React, { useState } from 'react';
import { Copy, Check, Database, ChevronDown, ChevronUp } from 'lucide-react';

interface SqlScriptBoxProps {
  title: string;
  description: string;
  sql: string;
  defaultOpen?: boolean;
  tone?: 'amber' | 'neutral';
}

const SqlScriptBox: React.FC<SqlScriptBoxProps> = ({
  title,
  description,
  sql,
  defaultOpen = false,
  tone = 'amber',
}) => {
  const [copied, setCopied] = useState(false);
  const [showSql, setShowSql] = useState(defaultOpen);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(sql);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    } catch {
      setShowSql(true);
    }
  };

  const containerClass =
    tone === 'amber'
      ? 'bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200'
      : 'sbl-card-inner border border-slate-300/50 dark:border-white/10 text-slate-800 dark:text-slate-100';

  return (
    <div className={`rounded-2xl p-4 sm:p-5 space-y-3 ${containerClass}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-800 dark:text-[#fad02c] flex items-center justify-center shrink-0 mt-0.5">
            <Database className="w-4 h-4" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs sm:text-sm font-black leading-snug">{title}</p>
            <p className="text-[11px] font-medium opacity-90 leading-relaxed">{description}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shadow-xs transition-all cursor-pointer sbl-focus-ring"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? '¡SQL Copiado!' : 'Copiar SQL'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowSql((prev) => !prev)}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl sbl-card-inner text-xs font-bold hover:opacity-90 transition-all cursor-pointer sbl-focus-ring"
          >
            <span>{showSql ? 'Ocultar SQL' : 'Ver SQL'}</span>
            {showSql ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {showSql && (
        <pre className="p-3.5 rounded-xl bg-slate-950/90 text-cyan-200 text-[11px] leading-relaxed overflow-x-auto max-h-72 border border-white/10 font-mono select-all">
          {sql}
        </pre>
      )}
    </div>
  );
};

export default SqlScriptBox;
