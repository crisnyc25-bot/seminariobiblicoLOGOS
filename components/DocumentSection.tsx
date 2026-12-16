import React from 'react';
import { TabType } from '../types';
import { logUserActivity } from '../services/activityService';
import { useVisualIdentity } from '../contexts/VisualIdentityContext';
import { useSiteCmsConfig } from '../services/settingsService';
import { sanitizeSafeHref } from '../services/cmsDefaults';
import { FileText, Eye, BookOpen, UserPlus, Compass, Lightbulb } from 'lucide-react';

interface DocumentSectionProps {
  onOpenPdf: (url: string, title: string) => void;
  user: { id?: string; full_name?: string } | null;
}

const getDocumentIcon = (id: string) => {
  switch (id) {
    case 'doc1':
      return BookOpen;
    case 'doc2':
      return UserPlus;
    case 'doc3':
      return Compass;
    case 'doc4':
      return Lightbulb;
    default:
      return FileText;
  }
};

const DocumentSection: React.FC<DocumentSectionProps> = ({ onOpenPdf, user }) => {
  const { isEditorial } = useVisualIdentity();
  const cms = useSiteCmsConfig();
  const header = cms.portal.sectionHeaders?.[TabType.DOCUMENTS];
  const documents = cms.portal.documents || [];

  return (
    <div className="space-y-6 md:space-y-8 animate-fade-in">
      {/* Encabezado Institucional */}
      <div className="space-y-1">
        <p
          className={
            isEditorial
              ? 'sbl-editorial-kicker'
              : 'text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300'
          }
        >
          {header?.eyebrow || 'Recursos Académicos'}
        </p>
        <h2
          className={`text-2xl sm:text-3xl lg:text-4xl tracking-tight ${
            isEditorial
              ? 'sbl-editorial-serif font-bold text-[#182B3A]'
              : 'font-black sbl-section-heading'
          }`}
        >
          {header?.title || 'Documentos y Materiales'}
        </h2>
        <p
          className={`text-sm sm:text-base font-medium ${
            isEditorial ? 'text-[#303438]' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          {header?.subtitle || 'Materiales oficiales, guías de estudio y fichas institucionales para descarga y consulta.'}
        </p>
      </div>

      {documents.length === 0 ? (
        <div className="sbl-panel rounded-3xl p-8 text-center text-sm text-slate-600 dark:text-slate-300">
          No hay documentos publicados por el momento.
        </div>
      ) : (
        <div className="grid gap-4 sm:gap-6 sm:grid-cols-2">
          {documents.map((doc) => {
            const IconComponent = getDocumentIcon(doc.id);
            const safeUrl = sanitizeSafeHref(doc.url, '#');
            return (
              <div 
                key={doc.id} 
                className="sbl-panel rounded-3xl p-5 sm:p-6 transition-all duration-300 flex flex-col justify-between gap-5 group"
              >
                <div className="flex items-start gap-4">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${
                      isEditorial
                        ? 'bg-[#EDE7DA] border border-[#DCD7CD] text-[#182B3A]'
                        : 'bg-sky-500/15 dark:bg-cyan-400/15 text-sky-800 dark:text-cyan-300'
                    }`}
                  >
                    <IconComponent className="w-6 h-6" />
                  </div>
                  
                  <div className="min-w-0 flex-1 space-y-1">
                    <h4
                      className={`text-base sm:text-lg truncate ${
                        isEditorial
                          ? 'sbl-editorial-serif font-bold text-[#182B3A]'
                          : 'font-bold text-slate-900 dark:text-white'
                      }`}
                    >
                      {doc.title}
                    </h4>
                    <p
                      className={`text-xs sm:text-sm leading-relaxed line-clamp-2 ${
                        isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {doc.description}
                    </p>
                  </div>
                </div>

                <div
                  className={`flex items-center justify-between pt-3 border-t ${
                    isEditorial ? 'border-[#DCD7CD]' : 'border-slate-200/70 dark:border-white/10'
                  }`}
                >
                  <span
                    className={`text-[11px] font-bold uppercase tracking-wider ${
                      isEditorial ? 'text-[#A98B51]' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Documento {doc.type || 'PDF'}
                  </span>
                  <button 
                    type="button"
                    disabled={safeUrl === '#'}
                    onClick={() => {
                      if (safeUrl === '#') return;
                      onOpenPdf(safeUrl, doc.title);
                      if (user?.id && user?.full_name) {
                        logUserActivity(user.id, user.full_name, 'open_pdf', `Abrió documento: ${doc.title}`);
                      }
                    }}
                    className={`min-h-[44px] px-4 py-2 font-black text-xs uppercase tracking-wider rounded-xl active:scale-95 transition-all flex items-center gap-2 cursor-pointer sbl-focus-ring disabled:opacity-50 ${
                      isEditorial
                        ? 'bg-[#182B3A] hover:bg-[#213A4E] text-[#F5F1E8]'
                        : 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] shadow-xs hover:bg-[#0d4168] dark:hover:bg-[#ffe066]'
                    }`}
                  >
                    <Eye className="w-4 h-4" />
                    <span>Visualizar</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default DocumentSection;
