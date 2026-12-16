import React, { useState, useEffect, useRef } from 'react';
import { TabType } from '../types';
import { useVisualIdentity } from '../contexts/VisualIdentityContext';
import { useSiteCmsConfig } from '../services/settingsService';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Home,
  User,
  Video,
  Library as LibraryIcon,
  MoreHorizontal,
  X,
  CreditCard,
  FileText,
  Calendar,
  ClipboardCheck,
  Bell,
  BookOpen,
  Wrench,
  Award,
  LayoutGrid,
  Settings,
  Users,
  FileCheck2,
  MessageCircle,
  HeartHandshake
} from 'lucide-react';

interface TabNavigationProps {
  activeTab: TabType;
  setActiveTab: (tab: TabType) => void;
  userRole: 'student' | 'teacher' | 'admin';
  unreadChatCount?: number;
}

const TabNavigation: React.FC<TabNavigationProps> = ({
  activeTab,
  setActiveTab,
  userRole,
  unreadChatCount = 0,
}) => {
  const { isEditorial } = useVisualIdentity();
  const cms = useSiteCmsConfig();
  const dock = cms.portal.dockLabels;
  const tabLbls = cms.portal.tabLabels;
  const [isHubOpen, setIsHubOpen] = useState(false);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const hubContentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isHubOpen) {
        setIsHubOpen(false);
        triggerButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isHubOpen]);

  useEffect(() => {
    if (isHubOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [isHubOpen]);

  const studentDockTabs = [
    { id: TabType.DASHBOARD, label: dock.dashboard || 'Inicio', icon: <Home className="w-5 h-5" /> },
    { id: TabType.RECORDED_CLASSES, label: dock.classes || 'Clases', icon: <Video className="w-5 h-5" /> },
    { id: TabType.COMMUNITY, label: dock.chat || 'Chat', icon: <MessageCircle className="w-5 h-5" /> },
    { id: TabType.ATTENDANCE, label: dock.attendance || 'Asistencia', icon: <ClipboardCheck className="w-5 h-5" /> },
    { id: TabType.MY_GRADES, label: dock.grades || 'Perfil', icon: <User className="w-5 h-5" /> },
  ];

  const teacherDockTabs = [
    { id: TabType.DASHBOARD, label: dock.dashboard || 'Inicio', icon: <Home className="w-5 h-5" /> },
    { id: TabType.TEACHER_PANEL, label: dock.teacher || 'Gestión', icon: <Users className="w-5 h-5" /> },
    { id: TabType.COMMUNITY, label: dock.chat || 'Chat', icon: <MessageCircle className="w-5 h-5" /> },
    { id: TabType.ADMINISTRATION, label: dock.admin || 'Admin', icon: <Settings className="w-5 h-5" /> },
    { id: TabType.BIBLE, label: dock.bible || 'Biblia', icon: <BookOpen className="w-5 h-5" /> },
  ];

  const dockTabs = userRole === 'student' ? studentDockTabs : teacherDockTabs;
  const formattedUnread = unreadChatCount > 99 ? '99+' : unreadChatCount > 0 ? String(unreadChatCount) : null;

  const allTabs = [
    { id: TabType.DASHBOARD, label: tabLbls[TabType.DASHBOARD] || 'Inicio', icon: <Home />, color: 'bg-gradient-to-br from-sky-500 to-blue-600' },
    { id: TabType.MY_GRADES, label: tabLbls[TabType.MY_GRADES] || 'Perfil y Notas', icon: <User />, color: 'bg-gradient-to-br from-indigo-500 to-blue-700' },
    { id: TabType.RECORDED_CLASSES, label: tabLbls[TabType.RECORDED_CLASSES] || 'Clases Grabadas', icon: <Video />, color: 'bg-gradient-to-br from-amber-500 to-orange-600' },
    { id: TabType.LIBRARY, label: tabLbls[TabType.LIBRARY] || 'Biblioteca', icon: <LibraryIcon />, color: 'bg-gradient-to-br from-emerald-500 to-teal-600' },
    { id: TabType.TRANSFER, label: tabLbls[TabType.TRANSFER] || 'Pagos y Tesorería', icon: <CreditCard />, color: 'bg-gradient-to-br from-rose-500 to-pink-600' },
    { id: TabType.ACADEMIC_PROGRESS, label: tabLbls[TabType.ACADEMIC_PROGRESS] || 'Malla Curricular', icon: <LayoutGrid />, color: 'bg-gradient-to-br from-violet-500 to-indigo-600' },
    { id: TabType.ATTENDANCE, label: tabLbls[TabType.ATTENDANCE] || 'Asistencia', icon: <ClipboardCheck />, color: 'bg-gradient-to-br from-teal-500 to-cyan-600' },
    { id: TabType.CERTIFICATES, label: tabLbls[TabType.CERTIFICATES] || 'Certificados', icon: <Award />, color: 'bg-gradient-to-br from-amber-400 to-amber-600' },
    { id: TabType.CALENDAR, label: tabLbls[TabType.CALENDAR] || 'Calendario', icon: <Calendar />, color: 'bg-gradient-to-br from-cyan-500 to-sky-600' },
    { id: TabType.ANNOUNCEMENTS, label: tabLbls[TabType.ANNOUNCEMENTS] || 'Anuncios', icon: <Bell />, color: 'bg-gradient-to-br from-pink-500 to-rose-600' },
    { id: TabType.REQUESTS, label: tabLbls[TabType.REQUESTS] || 'Solicitudes', icon: <FileCheck2 />, color: 'bg-gradient-to-br from-orange-500 to-amber-600' },
    { id: TabType.COMMUNITY, label: tabLbls[TabType.COMMUNITY] || 'Chat Grupal', icon: <MessageCircle />, color: 'bg-gradient-to-br from-teal-500 to-emerald-600' },
    { id: TabType.PRAYER_WALL, label: tabLbls[TabType.PRAYER_WALL] || 'Muro de Oración', icon: <HeartHandshake />, color: 'bg-gradient-to-br from-rose-500 to-amber-500' },
    { id: TabType.BIBLE, label: tabLbls[TabType.BIBLE] || 'Biblia Online', icon: <BookOpen />, color: 'bg-gradient-to-br from-emerald-600 to-cyan-700' },
    { id: TabType.DOCUMENTS, label: tabLbls[TabType.DOCUMENTS] || 'Documentos', icon: <FileText />, color: 'bg-gradient-to-br from-slate-600 to-slate-800' },
    { id: TabType.TOOLS, label: tabLbls[TabType.TOOLS] || 'Herramientas de estudio', icon: <Wrench />, color: 'bg-gradient-to-br from-amber-500 to-yellow-600' },
  ];

  const filteredHubTabs = allTabs.filter(tab => {
    if (userRole === 'teacher' || userRole === 'admin') {
      return ![TabType.MY_GRADES, TabType.ACADEMIC_PROGRESS, TabType.ATTENDANCE].includes(tab.id);
    }
    return true;
  });

  const handleTabClick = (id: TabType) => {
    setActiveTab(id);
    setIsHubOpen(false);
    triggerButtonRef.current?.focus();
  };

  const handleCloseHub = () => {
    setIsHubOpen(false);
    triggerButtonRef.current?.focus();
  };

  return (
    <>
      {/* Floating Dock */}
      <nav
        aria-label="Navegación principal del portal"
        style={{ bottom: 'max(12px, env(safe-area-inset-bottom, 12px))' }}
        className="fixed left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-24px)] max-w-lg select-none"
      >
        <div
          className={
            isEditorial
              ? 'bg-[#FAF7F0] border border-[#C9C2B4] rounded-2xl p-1.5 px-2 sm:px-3 flex items-center justify-between gap-1 transition-all shadow-[0_14px_34px_-8px_rgba(24,43,58,0.18)]'
              : 'sbl-glass-strong rounded-3xl p-1.5 px-2 sm:px-3 flex items-center justify-between gap-1 transition-all shadow-[0_18px_42px_-6px_rgba(4,12,24,0.35)] dark:shadow-[0_20px_48px_-6px_rgba(0,0,0,0.7),0_0_24px_-6px_rgba(6,182,212,0.18)]'
          }
        >
          {dockTabs.map((tab) => {
            const isActive = activeTab === tab.id && !isHubOpen;
            const showUnreadBadge = tab.id === TabType.COMMUNITY && formattedUnread !== null;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabClick(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={
                  showUnreadBadge
                    ? `Ir a ${tab.label} (${formattedUnread} mensajes sin leer)`
                    : `Ir a pestaña ${tab.label}`
                }
                className={`relative flex flex-col items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[52px] sm:min-h-[48px] px-2 sm:px-2.5 transition-all duration-200 cursor-pointer sbl-focus-ring ${
                  isEditorial
                    ? isActive
                      ? 'rounded-xl text-[#182B3A] bg-[#EDE7DA] border border-[#A98B51]/60 font-bold'
                      : 'rounded-xl text-[#5A5F64] hover:text-[#182B3A] hover:bg-[#F5F1E8]'
                    : isActive
                      ? 'rounded-2xl text-[#0a3352] dark:text-[#fad02c] bg-cyan-500/14 dark:bg-sky-400/15 border border-cyan-600/20 dark:border-sky-300/25 shadow-2xs font-black'
                      : 'rounded-2xl text-slate-700 dark:text-slate-300 hover:text-[#0a3352] dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/8'
                }`}
              >
                <span className="relative inline-flex">
                  {tab.icon}
                  {showUnreadBadge && (
                    <span
                      className={`absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full text-white text-[9px] font-black leading-none flex items-center justify-center shadow-sm ring-2 sbl-tabular ${
                        isEditorial ? 'bg-[#8E3B46] ring-[#FAF7F0]' : 'bg-rose-600 ring-white dark:ring-[#07182d]'
                      }`}
                    >
                      {formattedUnread}
                    </span>
                  )}
                </span>
                <span className="text-[10px] sm:text-[11px] font-bold tracking-tight mt-0.5 whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            );
          })}

          <button
            ref={triggerButtonRef}
            type="button"
            onClick={() => setIsHubOpen(!isHubOpen)}
            aria-expanded={isHubOpen}
            aria-label={isHubOpen ? 'Cerrar menú de navegación completo' : 'Abrir menú con todas las secciones del portal'}
            className={`flex flex-col items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[52px] sm:min-h-[48px] px-3 transition-all duration-200 cursor-pointer sbl-focus-ring ${
              isEditorial
                ? isHubOpen
                  ? 'rounded-xl bg-[#8E3B46] text-[#FAF7F0] hover:bg-[#7A303A]'
                  : 'rounded-xl bg-[#182B3A] text-[#F5F1E8] border border-[#A98B51]/45 hover:bg-[#213A4E] active:scale-95'
                : isHubOpen
                  ? 'rounded-2xl shadow-md bg-rose-600 text-white hover:bg-rose-700'
                  : 'rounded-2xl shadow-md bg-[#0a3352] text-[#fad02c] hover:bg-[#0d4168] dark:bg-[#fad02c] dark:text-[#040c18] dark:hover:bg-[#ffe066] active:scale-95'
            }`}
          >
            {isHubOpen ? <X className="w-5 h-5" /> : <MoreHorizontal className="w-5 h-5" />}
            <span className="text-[10px] sm:text-[11px] font-black tracking-tight mt-0.5 whitespace-nowrap">
              {isHubOpen ? 'Cerrar' : 'Más'}
            </span>
          </button>
        </div>
      </nav>

      {/* Hub Explorador */}
      <AnimatePresence>
        {isHubOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            onClick={(e) => {
              if (hubContentRef.current && !hubContentRef.current.contains(e.target as Node)) {
                handleCloseHub();
              }
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Explorador de secciones del portal"
            className={`fixed inset-0 z-[120] p-3 sm:p-6 pb-[calc(5.5rem+env(safe-area-inset-bottom,16px))] sm:pb-6 flex items-center justify-center ${
              isEditorial
                ? 'bg-[#182B3A]/55 backdrop-blur-xs'
                : 'bg-slate-900/55 dark:bg-[#020812]/80 backdrop-blur-md'
            }`}
          >
            <div
              ref={hubContentRef}
              className={`w-full max-w-2xl max-h-[calc(100dvh-7rem)] sm:max-h-[86dvh] flex flex-col overflow-hidden animate-scale-up relative ${
                isEditorial
                  ? 'bg-[#FAF7F0] border border-[#C9C2B4] rounded-2xl shadow-2xl'
                  : 'sbl-glass-strong rounded-3xl shadow-2xl'
              }`}
            >
              {/* Cabecera Fija del Menú */}
              <div
                className={`px-5 pt-5 pb-3.5 sm:px-7 sm:pt-6 sm:pb-4 border-b flex items-center justify-between shrink-0 ${
                  isEditorial
                    ? 'border-[#DCD7CD] bg-[#FAF7F0]'
                    : 'border-slate-300/60 dark:border-sky-200/10'
                }`}
              >
                <div className="text-left space-y-0.5 min-w-0 pr-2">
                  {isEditorial && (
                    <span className="sbl-editorial-kicker block">Índice Académico</span>
                  )}
                  <h2
                    className={`text-xl sm:text-2xl md:text-3xl truncate ${
                      isEditorial
                        ? 'sbl-editorial-serif font-bold text-[#182B3A] tracking-tight'
                        : 'font-black sbl-section-heading'
                    }`}
                  >
                    {cms.portal.hubTitle || 'Explorar Portal'}
                  </h2>
                  <p
                    className={`font-medium text-xs sm:text-sm truncate ${
                      isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {cms.portal.hubSubtitle || 'Acceso directo a todas las herramientas del portal'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCloseHub}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors shrink-0 sbl-focus-ring cursor-pointer ${
                    isEditorial
                      ? 'bg-[#F5F1E8] border border-[#DCD7CD] text-[#182B3A] hover:border-[#8E3B46] hover:text-[#8E3B46]'
                      : 'sbl-card-inner text-slate-700 dark:text-slate-200 hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-300'
                  }`}
                  title="Cerrar (Esc)"
                  aria-label="Cerrar menú de exploración"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Cuerpo Desplazable con todas las opciones */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 sm:px-7 sm:py-5 space-y-5">
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
                  {filteredHubTabs.map((tab) => {
                    const isActive = activeTab === tab.id;
                    const showUnread = tab.id === TabType.COMMUNITY && formattedUnread !== null;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => handleTabClick(tab.id)}
                        className={`relative overflow-hidden p-3.5 sm:p-5 flex flex-col items-start justify-between min-h-[96px] sm:h-28 border transition-all text-left sbl-focus-ring cursor-pointer ${
                          isEditorial
                            ? isActive
                              ? 'rounded-xl bg-[#EDE7DA] border-[#182B3A] ring-1 ring-[#A98B51]/45'
                              : 'rounded-xl bg-[#F5F1E8] border-[#DCD7CD] hover:border-[#A98B51]'
                            : isActive
                              ? 'rounded-2xl bg-cyan-500/12 dark:bg-sky-400/14 border-cyan-600/40 dark:border-[#fad02c]/70 shadow-md ring-1 ring-cyan-600/30 dark:ring-[#fad02c]/40'
                              : 'rounded-2xl sbl-card-inner hover:border-cyan-500/35 dark:hover:border-sky-300/30 hover:scale-[1.01]'
                        }`}
                      >
                        <div className="w-full flex items-start justify-between">
                          <div
                            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              isEditorial
                                ? isActive
                                  ? 'bg-[#182B3A] text-[#F5F1E8] border border-[#A98B51]/40'
                                  : 'bg-[#FAF7F0] text-[#182B3A] border border-[#DCD7CD]'
                                : `text-white shadow-sm ${tab.color}`
                            }`}
                          >
                            {React.cloneElement(tab.icon as React.ReactElement<{ className?: string }>, { className: 'w-4 h-4 sm:w-5 sm:h-5' })}
                          </div>
                          {showUnread && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-white text-[10px] font-black sbl-tabular shadow-xs ${
                                isEditorial ? 'bg-[#8E3B46]' : 'bg-rose-600'
                              }`}
                            >
                              {formattedUnread} nuevo{unreadChatCount === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                        <div className="text-left mt-2.5 min-w-0 w-full">
                          <p
                            className={`text-xs sm:text-sm leading-snug line-clamp-2 ${
                              isEditorial
                                ? isActive
                                  ? 'sbl-editorial-serif font-bold text-[#182B3A]'
                                  : 'font-bold text-[#182B3A]'
                                : `font-black ${isActive ? 'text-cyan-900 dark:text-[#fad02c]' : 'text-slate-900 dark:text-white'}`
                            }`}
                          >
                            {tab.label}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {(userRole === 'teacher' || userRole === 'admin') && (
                  <div className="pt-1 pb-1 space-y-3">
                    <p
                      className={`text-[10px] font-black uppercase tracking-[0.2em] px-1 ${
                        isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {cms.portal.hubStaffSectionTitle || 'Gestión Docente y Administrativa'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => handleTabClick(TabType.TEACHER_PANEL)}
                        className={`w-full p-4 flex items-center justify-between group overflow-hidden relative transition-all sbl-focus-ring cursor-pointer border ${
                          isEditorial
                            ? activeTab === TabType.TEACHER_PANEL
                              ? 'rounded-xl bg-[#182B3A] text-[#F5F1E8] border-[#A98B51]'
                              : 'rounded-xl bg-[#F5F1E8] text-[#182B3A] border-[#DCD7CD] hover:border-[#A98B51]'
                            : activeTab === TabType.TEACHER_PANEL
                              ? 'rounded-2xl hover:scale-[1.01] sbl-hero-card text-white border-[#fad02c]/60 ring-1 ring-[#fad02c]/40'
                              : 'rounded-2xl hover:scale-[1.01] sbl-card-inner text-slate-900 dark:text-white hover:border-cyan-500/40'
                        }`}
                      >
                        <div className="flex items-center gap-3 relative z-10 min-w-0 pr-2">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              isEditorial
                                ? activeTab === TabType.TEACHER_PANEL
                                  ? 'bg-white/12 text-[#A98B51]'
                                  : 'bg-[#EDE7DA] text-[#697565]'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            <Users className="w-5 h-5" />
                          </div>
                          <div className="text-left min-w-0">
                            <p className="text-sm font-black truncate">{tabLbls[TabType.TEACHER_PANEL] || 'Gestión Docente'}</p>
                            <p
                              className={`text-[11px] font-medium truncate ${
                                isEditorial
                                  ? activeTab === TabType.TEACHER_PANEL
                                    ? 'text-[#F5F1E8]/80'
                                    : 'text-[#5A5F64]'
                                  : activeTab === TabType.TEACHER_PANEL
                                    ? 'text-slate-200'
                                    : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              Notas, asistencia QR y avisos
                            </p>
                          </div>
                        </div>
                        <MoreHorizontal className="w-4 h-4 opacity-70 relative z-10 shrink-0" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleTabClick(TabType.ADMINISTRATION)}
                        className={`w-full p-4 flex items-center justify-between group overflow-hidden relative transition-all sbl-focus-ring cursor-pointer ${
                          isEditorial
                            ? 'rounded-xl bg-[#182B3A] text-[#F5F1E8] border border-[#A98B51]/55 hover:bg-[#213A4E]'
                            : 'rounded-2xl sbl-hero-card text-white hover:scale-[1.01]'
                        }`}
                      >
                        <div className="flex items-center gap-3 relative z-10 min-w-0 pr-2">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              isEditorial ? 'bg-white/10 text-[#A98B51]' : 'bg-white/12'
                            }`}
                          >
                            <Settings className={`w-5 h-5 ${isEditorial ? 'text-[#A98B51]' : 'text-[#fad02c]'}`} />
                          </div>
                          <div className="text-left min-w-0">
                            <p className="text-sm font-black text-white truncate">{tabLbls[TabType.ADMINISTRATION] || 'Administración'}</p>
                            <p
                              className={`text-[11px] font-medium truncate ${
                                isEditorial ? 'text-[#F5F1E8]/80' : 'text-slate-200'
                              }`}
                            >
                              CMS web, usuarios, pagos y sistema
                            </p>
                          </div>
                        </div>
                        <MoreHorizontal className="w-4 h-4 text-slate-200 relative z-10 shrink-0" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Pie Fijo del Menú */}
              <div
                className={`px-5 py-3.5 sm:px-7 sm:py-4 border-t flex items-center justify-between gap-3 shrink-0 ${
                  isEditorial
                    ? 'border-[#DCD7CD] bg-[#EDE7DA]'
                    : 'border-slate-300/60 dark:border-sky-200/10 sbl-glass-subtle'
                }`}
              >
                <span
                  className={`text-[11px] font-bold hidden sm:inline ${
                    isEditorial ? 'text-[#5A5F64]' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Desliza para ver todas las opciones ({filteredHubTabs.length})
                </span>
                <button
                  type="button"
                  onClick={handleCloseHub}
                  className={`mx-auto sm:mx-0 px-6 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer sbl-focus-ring ${
                    isEditorial
                      ? 'bg-[#FAF7F0] border border-[#DCD7CD] text-[#182B3A] hover:border-[#8E3B46] hover:text-[#8E3B46]'
                      : 'sbl-card-inner text-slate-800 dark:text-slate-100 hover:bg-rose-500/15 hover:text-rose-700 dark:hover:text-rose-300'
                  }`}
                >
                  <X className="w-4 h-4" />
                  <span>Cerrar Menú</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default TabNavigation;
