import React from 'react';
import { CmsCustomBlock } from '../types';
import { sanitizeSafeHref } from '../services/cmsDefaults';
import { useSiteCmsConfig } from '../services/settingsService';
import { useVisualIdentity } from '../contexts/VisualIdentityContext';
import { ArrowUpRight, Info, Sparkles, AlertTriangle, CheckCircle2 } from 'lucide-react';

interface CmsCustomBlocksProps {
  placement:
    | 'landing'
    | 'dashboard'
    | 'students'
    | Array<'landing' | 'dashboard' | 'students'>;
  className?: string;
}

const TONE_ICON: Record<CmsCustomBlock['tone'], React.ReactNode> = {
  info: <Info className="w-4 h-4 shrink-0" />,
  highlight: <Sparkles className="w-4 h-4 shrink-0" />,
  warning: <AlertTriangle className="w-4 h-4 shrink-0" />,
  success: <CheckCircle2 className="w-4 h-4 shrink-0" />,
};

const TONE_CLASSES: Record<CmsCustomBlock['tone'], string> = {
  info: 'border-sky-500/25 bg-sky-500/6 text-sky-900 dark:text-sky-100',
  highlight: 'border-amber-500/30 bg-amber-500/8 text-amber-950 dark:text-amber-100',
  warning: 'border-rose-500/30 bg-rose-500/8 text-rose-950 dark:text-rose-100',
  success: 'border-emerald-500/30 bg-emerald-500/8 text-emerald-950 dark:text-emerald-100',
};

const TONE_ICON_BG: Record<CmsCustomBlock['tone'], string> = {
  info: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  highlight: 'bg-amber-500/20 text-amber-800 dark:text-[#fad02c]',
  warning: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  success: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
};

export const CmsCustomBlocks: React.FC<CmsCustomBlocksProps> = ({ placement, className = '' }) => {
  const cms = useSiteCmsConfig();
  const { isEditorial } = useVisualIdentity();
  const allowedPlacements = Array.isArray(placement) ? placement : [placement];

  const blocks = (cms.portal?.customBlocks || []).filter(
    (b) =>
      b &&
      b.visible !== false &&
      (allowedPlacements.includes(b.placement as 'landing' | 'dashboard' | 'students') ||
        b.placement === 'all') &&
      (b.title?.trim() || b.body?.trim())
  );

  if (blocks.length === 0) return null;

  return (
    <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 ${className}`}>
      {blocks.map((block) => {
        const tone = block.tone || 'info';
        const safeHref = sanitizeSafeHref(block.ctaHref, '');
        const hasLink = Boolean(block.ctaLabel?.trim() && safeHref && safeHref !== '#');
        const isExternal = safeHref.startsWith('http://') || safeHref.startsWith('https://');

        return (
          <div
            key={block.id}
            className={`rounded-2xl p-5 border transition-colors ${
              blocks.length === 1 ? 'md:col-span-2' : ''
            } ${
              isEditorial
                ? 'bg-[#FAF7F0] border-[#DCD7CD] text-[#182B3A]'
                : `sbl-panel ${TONE_CLASSES[tone] || TONE_CLASSES.info}`
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    isEditorial ? 'bg-[#EDE7DA] text-[#182B3A] border border-[#DCD7CD]' : TONE_ICON_BG[tone] || TONE_ICON_BG.info
                  }`}
                >
                  {TONE_ICON[tone] || TONE_ICON.info}
                </div>
                <div className="space-y-1 min-w-0">
                  {block.subtitle?.trim() && (
                    <p
                      className={`text-xs font-semibold ${
                        isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {block.subtitle}
                    </p>
                  )}
                  {block.title?.trim() && (
                    <h3
                      className={`text-base font-bold leading-snug ${
                        isEditorial ? 'sbl-editorial-serif text-[#182B3A]' : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {block.title}
                    </h3>
                  )}
                  {block.body?.trim() && (
                    <p
                      className={`text-sm leading-relaxed whitespace-pre-line ${
                        isEditorial ? 'text-[#3A444D]' : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {block.body}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {hasLink && (
              <div className="mt-4 pt-3 border-t border-black/5 dark:border-white/10 flex justify-end">
                <a
                  href={safeHref}
                  target={isExternal ? '_blank' : undefined}
                  rel={isExternal ? 'noopener noreferrer' : undefined}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors sbl-focus-ring ${
                    isEditorial
                      ? 'bg-[#182B3A] text-[#F5F1E8] hover:bg-[#233E54]'
                      : 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] hover:opacity-90'
                  }`}
                >
                  <span>{block.ctaLabel}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default CmsCustomBlocks;
