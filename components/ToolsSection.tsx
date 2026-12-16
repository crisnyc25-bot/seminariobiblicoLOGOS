import React from 'react';
import { TabType } from '../types';
import { useSiteCmsConfig } from '../services/settingsService';
import { sanitizeSafeHref } from '../services/cmsDefaults';
import { BookOpen, ExternalLink, MessageSquareQuote, Languages, ArrowUpRight } from 'lucide-react';

const getToolIcon = (id: string) => {
  switch (id) {
    case 'tool1':
      return BookOpen;
    case 'tool2':
      return MessageSquareQuote;
    case 'tool3':
      return Languages;
    default:
      return ExternalLink;
  }
};

const ToolsSection: React.FC = () => {
  const cms = useSiteCmsConfig();
  const header = cms.portal.sectionHeaders?.[TabType.TOOLS];
  const tools = cms.portal.tools || [];

  return (
    <div className="space-y-6 md:space-y-8 animate-fade-in">
      {/* Encabezado Institucional */}
      <div className="space-y-1">
        <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
          {header?.eyebrow || 'Recursos Externos'}
        </p>
        <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black sbl-section-heading tracking-tight">
          {header?.title || 'Herramientas de Estudio'}
        </h2>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 font-medium">
          {header?.subtitle || 'Plataformas seleccionadas para investigación exegética, teológica y bíblica.'}
        </p>
      </div>
      
      {tools.length === 0 ? (
        <div className="sbl-panel rounded-3xl p-8 text-center text-sm text-slate-600 dark:text-slate-300">
          No hay herramientas publicadas por el momento.
        </div>
      ) : (
        <div className="grid gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => {
            const IconComponent = getToolIcon(tool.id);
            const safeUrl = sanitizeSafeHref(tool.url, '#');
            return (
              <a 
                key={tool.id}
                href={safeUrl} 
                target={safeUrl === '#' ? undefined : '_blank'} 
                rel={safeUrl === '#' ? undefined : 'noopener noreferrer'}
                className="sbl-panel rounded-3xl p-6 hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group sbl-focus-ring"
              >
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-sky-500/15 dark:bg-cyan-400/15 text-sky-800 dark:text-cyan-300 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <IconComponent className="w-6 h-6" />
                  </div>
                  
                  <div className="space-y-2">
                    <h4 className="font-bold text-slate-900 dark:text-white text-lg tracking-tight">
                      {tool.name}
                    </h4>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {tool.description}
                    </p>
                  </div>
                </div>

                <div className="pt-6 mt-4 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between text-xs font-black uppercase tracking-wider text-sky-700 dark:text-[#fad02c]">
                  <span>Acceder</span>
                  <ArrowUpRight className="w-4 h-4 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                </div>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ToolsSection;
