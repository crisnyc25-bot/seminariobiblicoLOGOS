import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { TabType, UserProfile } from '../types';
import { CURRICULUM } from '../constants';
import { useVisualIdentity } from '../contexts/VisualIdentityContext';
import {
  Search,
  X,
  ArrowRight,
  Users,
  BookOpen,
  Compass,
  GraduationCap,
} from 'lucide-react';

interface QuickSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole: 'student' | 'teacher' | 'admin';
  allUsers?: UserProfile[];
  onNavigateTab: (tab: TabType) => void;
  onSelectStudent?: (student: UserProfile) => void;
}

interface SearchResultItem {
  id: string;
  group: 'Secciones' | 'Alumnos' | 'Plan de Estudios';
  title: string;
  subtitle: string;
  action: () => void;
}

const QuickSearchModal: React.FC<QuickSearchModalProps> = ({
  isOpen,
  onClose,
  userRole,
  allUsers = [],
  onNavigateTab,
  onSelectStudent,
}) => {
  const { isEditorial } = useVisualIdentity();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelectedIndex(0);
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(timer);
  }, [isOpen]);

  const tabCatalog = useMemo(() => {
    const items: Array<{ tab: TabType; title: string; subtitle: string; staffOnly?: boolean; studentOnly?: boolean }> = [
      { tab: TabType.DASHBOARD, title: 'Inicio del Portal', subtitle: 'Resumen general, clases activas y accesos rápidos' },
      { tab: TabType.RECORDED_CLASSES, title: 'Clases Grabadas', subtitle: 'Listas de reproducción y avance por módulo' },
      { tab: TabType.LIBRARY, title: 'Biblioteca Digital', subtitle: 'Carpetas y libros en Google Drive' },
      { tab: TabType.BIBLE, title: 'Biblia Online y Notas', subtitle: 'Lector de Escrituras, resaltados y planes de lectura' },
      { tab: TabType.CALENDAR, title: 'Calendario Académico', subtitle: 'Fechas de clases, evaluaciones y rotación anual' },
      { tab: TabType.COMMUNITY, title: 'Chat Grupal', subtitle: 'Conversación por año y encuestas de coordinación' },
      { tab: TabType.PRAYER_WALL, title: 'Muro de Oración', subtitle: 'Peticiones de oración y testimonios de la comunidad' },
      { tab: TabType.ANNOUNCEMENTS, title: 'Comunicados y Anuncios', subtitle: 'Avisos oficiales del seminario' },
      { tab: TabType.DOCUMENTS, title: 'Documentos Institucionales', subtitle: 'Reglamentos, formularios y guías oficiales' },
      { tab: TabType.TRANSFER, title: 'Pagos y Tesorería', subtitle: 'Datos bancarios, estado de cuotas y convenios' },
      { tab: TabType.REQUESTS, title: 'Solicitudes Académicas', subtitle: 'Justificativos, certificados y prórrogas' },
      { tab: TabType.CERTIFICATES, title: 'Certificados Verificables', subtitle: 'Emisión y verificación con código QR' },
      { tab: TabType.TOOLS, title: 'Herramientas de Estudio', subtitle: 'Recursos bíblicos y académicos complementarios' },
      { tab: TabType.MY_GRADES, title: 'Mi Perfil y Notas', subtitle: 'Calificaciones, promedio e historial personal', studentOnly: true },
      { tab: TabType.ACADEMIC_PROGRESS, title: 'Malla Curricular', subtitle: 'Avance de los 24 módulos (1° a 6° Año)', studentOnly: true },
      { tab: TabType.ATTENDANCE, title: 'Registro de Asistencia', subtitle: 'Asistencia a clases e historial por módulo', studentOnly: true },
      { tab: TabType.TEACHER_PANEL, title: 'Gestión Docente', subtitle: 'Planilla de notas, asistencia y radar de retención', staffOnly: true },
      { tab: TabType.ADMINISTRATION, title: 'Panel Administrativo', subtitle: 'Alumnos, admisión, becas, playlists y sistema', staffOnly: true },
    ];

    return items.filter((item) => {
      if (item.staffOnly && userRole === 'student') return false;
      if (item.studentOnly && userRole !== 'student') return false;
      return true;
    });
  }, [userRole]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: SearchResultItem[] = [];

    // 1. Secciones del portal
    const matchingTabs = tabCatalog.filter(
      (t) =>
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.subtitle.toLowerCase().includes(q)
    );
    for (const t of matchingTabs.slice(0, q ? 6 : 5)) {
      list.push({
        id: `tab:${t.tab}`,
        group: 'Secciones',
        title: t.title,
        subtitle: t.subtitle,
        action: () => {
          onNavigateTab(t.tab);
          onClose();
        },
      });
    }

    // 2. Alumnos (solo docentes/administradores)
    if ((userRole === 'admin' || userRole === 'teacher') && onSelectStudent && allUsers.length > 0) {
      const students = allUsers.filter((u) => u.role === 'student' || !q);
      const matchingUsers = students
        .filter((u) => {
          if (!q) return false;
          const haystack = `${u.full_name || ''} ${u.email || ''} ${u.rut || ''} ${u.church_name || ''}`.toLowerCase();
          return haystack.includes(q);
        })
        .slice(0, 6);

      for (const st of matchingUsers) {
        list.push({
          id: `student:${st.id}`,
          group: 'Alumnos',
          title: st.full_name || st.email || 'Estudiante',
          subtitle: `${st.year_level || st.current_group_level || 1}° Año${st.church_name ? ` · ${st.church_name}` : ''}${st.email ? ` · ${st.email}` : ''}`,
          action: () => {
            onSelectStudent(st);
            onClose();
          },
        });
      }
    }

    // 3. Módulos del Plan de Estudios
    if (q) {
      const CATEGORY_LABELS: Record<string, string> = {
        biblicos: 'Estudios Bíblicos',
        teologicos: 'Estudios Teológicos',
        bachiller: 'Bachiller en Biblia y Teología',
      };
      const matchingCurriculum = CURRICULUM.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          `${m.year}`.includes(q) ||
          (CATEGORY_LABELS[m.category] || '').toLowerCase().includes(q)
      ).slice(0, 5);

      for (const mod of matchingCurriculum) {
        list.push({
          id: `mod:${mod.year}:${mod.name}`,
          group: 'Plan de Estudios',
          title: mod.name,
          subtitle: `${mod.year}° Año · ${CATEGORY_LABELS[mod.category] || 'Plan de Estudios'}`,
          action: () => {
            onNavigateTab(userRole === 'student' ? TabType.ACADEMIC_PROGRESS : TabType.RECORDED_CLASSES);
            onClose();
          },
        });
      }
    }

    return list;
  }, [query, tabCatalog, userRole, allUsers, onNavigateTab, onSelectStudent, onClose]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, results.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (results.length > 0 ? (prev - 1 + results.length) % results.length : 0));
      } else if (e.key === 'Enter' && results[selectedIndex]) {
        e.preventDefault();
        results[selectedIndex].action();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, results, selectedIndex, onClose]);

  if (!isOpen) return null;

  const getGroupIcon = (group: SearchResultItem['group']) => {
    if (group === 'Alumnos') return <Users className="w-4 h-4 shrink-0" />;
    if (group === 'Plan de Estudios') return <GraduationCap className="w-4 h-4 shrink-0" />;
    return <Compass className="w-4 h-4 shrink-0" />;
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10050] bg-slate-950/75 dark:bg-[#020812]/85 backdrop-blur-md flex items-start justify-center pt-[10vh] px-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Buscador rápido del portal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full max-w-2xl rounded-3xl overflow-hidden shadow-2xl border animate-scale-up ${
          isEditorial
            ? 'bg-[#FAF7F0] border-[#C9C2B4] text-[#182B3A]'
            : 'sbl-glass-strong border-slate-200/80 dark:border-white/15'
        }`}
      >
        <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-200/70 dark:border-white/10">
          <Search className="w-5 h-5 text-sky-700 dark:text-[#fad02c] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              userRole === 'student'
                ? 'Buscar secciones, materias del plan de estudios...'
                : 'Buscar alumno, sección del portal o módulo curricular...'
            }
            className="flex-1 bg-transparent outline-none text-sm sm:text-base font-bold text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400"
          />
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider sbl-card-inner text-slate-600 dark:text-slate-300">
            ESC
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador"
            className="w-8 h-8 rounded-xl sbl-card-inner flex items-center justify-center text-slate-600 dark:text-slate-300 hover:opacity-80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-3 space-y-1.5">
          {results.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl sbl-card-inner flex items-center justify-center mx-auto text-slate-500">
                <BookOpen className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                No encontramos coincidencias para "{query}"
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Prueba escribiendo el nombre de una pestaña, un módulo (ej. Hermenéutica) o un estudiante.
              </p>
            </div>
          ) : (
            results.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={item.action}
                  className={`w-full text-left px-4 py-3 rounded-2xl flex items-center justify-between gap-3 transition-all cursor-pointer ${
                    active
                      ? isEditorial
                        ? 'bg-[#EDE7DA] border border-[#A98B51]/60 text-[#182B3A]'
                        : 'bg-cyan-500/14 dark:bg-sky-400/15 border border-cyan-500/35 text-slate-900 dark:text-white'
                      : 'border border-transparent hover:bg-white/40 dark:hover:bg-white/5 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423]'
                          : 'sbl-card-inner text-sky-700 dark:text-[#fad02c]'
                      }`}
                    >
                      {getGroupIcon(item.group)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-sm truncate">{item.title}</span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider sbl-card-inner text-slate-600 dark:text-slate-300 shrink-0">
                          {item.group}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className={`w-4 h-4 shrink-0 transition-transform ${active ? 'translate-x-0.5 text-sky-700 dark:text-[#fad02c]' : 'opacity-40'}`} />
                </button>
              );
            })
          )}
        </div>

        <div className="px-5 py-2.5 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
          <span>Usa ↑ ↓ para moverte y Enter para abrir</span>
          <span className="hidden sm:inline">Atajo: Ctrl+K / Cmd+K</span>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default QuickSearchModal;
