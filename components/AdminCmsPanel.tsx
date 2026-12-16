import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  SiteCmsConfig,
  TabType,
  DocumentItem,
  ToolItem,
  CmsCustomBlock,
} from '../types';
import {
  DEFAULT_SITE_CMS_CONFIG,
  mergeSiteCmsConfig,
  sanitizeSafeHref,
} from '../services/cmsDefaults';
import {
  useSiteCmsConfig,
  saveCmsConfig,
  resetCmsConfig,
} from '../services/settingsService';
import {
  Search,
  Save,
  RotateCcw,
  Download,
  Upload,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Users,
  Inbox,
  Award,
  BarChart3,
  FileText,
  Youtube,
  Wallet,
  BadgePercent,
  CalendarRange,
  History,
  Sliders,
  ShieldAlert,
  Wrench,
  LayoutDashboard,
  Globe,
  Sparkles,
  BookOpen,
  Monitor,
  GraduationCap,
  Clock,
  HelpCircle,
  Compass,
  FolderKanban,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Eye,
  EyeOff,
} from 'lucide-react';

export type AdminSubTabId =
  | 'cms'
  | 'users'
  | 'admissions'
  | 'validations'
  | 'scholarships'
  | 'rotation'
  | 'analytics'
  | 'reports'
  | 'playlists'
  | 'finances'
  | 'history'
  | 'settings'
  | 'system'
  | 'maintenance'
  | 'audit';

interface AdminCmsPanelProps {
  onQuickNavigateSubTab: (tab: AdminSubTabId) => void;
  totalUsersCount: number;
  currentUserRole: 'student' | 'teacher' | 'admin';
  currentUserIsGeneralAdmin: boolean;
  onNotify?: (msg: { type: 'success' | 'error' | 'info' | 'warning'; text: string }) => void;
}

type CmsCategoryId =
  | 'overview'
  | 'brand'
  | 'hero'
  | 'history'
  | 'identity'
  | 'campus'
  | 'curriculum'
  | 'methodology'
  | 'team'
  | 'faq'
  | 'portal'
  | 'resources';

const CATEGORIES: Array<{
  id: CmsCategoryId;
  label: string;
  description: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'overview',
    label: 'Centro General',
    description: 'Accesos directos a toda la administración y resumen editorial',
    icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'brand',
    label: 'Marca, Cabecera y Pie',
    description: 'Nombre institucional, lema, modal de ingreso y enlaces del pie',
    icon: <Globe className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'hero',
    label: 'Portada Hero y Secciones',
    description: 'Titular principal, métricas y visibilidad de secciones públicas',
    icon: <Sparkles className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'history',
    label: 'Historia y Hitos',
    description: 'Relato fundacional, fotografía e hitos en la línea de tiempo',
    icon: <History className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'identity',
    label: 'Identidad y Pilares',
    description: 'Visión, misión, pilares formativos y banda de compromiso',
    icon: <BookOpen className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'campus',
    label: 'Campus Virtual',
    description: 'Pestañas interactivas y viñetas de presentación del campus',
    icon: <Monitor className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'curriculum',
    label: 'Malla Pública y Títulos',
    description: 'Ciclos, asignaturas públicas, respaldo en Chile y llamado a postular',
    icon: <GraduationCap className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'methodology',
    label: 'Metodología y Aranceles',
    description: 'Pasos pedagógicos, horarios Zoom, requisitos y tarjeta aranceles',
    icon: <Clock className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'team',
    label: 'Docentes y Testimonios',
    description: 'Fundadores, profesores y testimonios visibles en la portada',
    icon: <Users className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'faq',
    label: 'Preguntas e Inscripción',
    description: 'Preguntas frecuentes y bloque final de inscripción en línea',
    icon: <HelpCircle className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'portal',
    label: 'Portal, Menús y Títulos',
    description: 'Menú inferior, explorador, bienvenida Inicio y encabezados internos',
    icon: <Compass className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'resources',
    label: 'Documentos, Tools y Bloques',
    description: 'Materiales, herramientas externas, tesorería y bloques propios',
    icon: <FolderKanban className="w-4 h-4 shrink-0" />,
  },
];

const LANDING_SECTION_LABELS: Record<keyof SiteCmsConfig['landing']['sectionVisibility'], string> = {
  historia: 'Historia Institucional',
  identidad: 'Identidad, Visión y Misión',
  bandaContraste: 'Franja de Lema y Cifras',
  campus: 'Campus Virtual por Dentro',
  formacion: 'Malla Curricular y Certificaciones',
  metodologia: 'Metodología y Acompañamiento',
  horariosAranceles: 'Horarios, Requisitos y Aranceles',
  comunidadDocente: 'Fundadores y Docentes',
  testimonios: 'Testimonios de Alumnos',
  faq: 'Preguntas Frecuentes (FAQ)',
  inscripcion: 'Bloque Final de Inscripción',
};

const PORTAL_HEADER_KEYS: Array<{ key: string; label: string }> = [
  { key: TabType.MY_GRADES, label: 'Perfil y Notas (Hoja de Vida)' },
  { key: TabType.RECORDED_CLASSES, label: 'Clases Grabadas' },
  { key: TabType.LIBRARY, label: 'Biblioteca Digital' },
  { key: TabType.TRANSFER, label: 'Datos de Transferencia / Tesorería' },
  { key: TabType.ACADEMIC_PROGRESS, label: 'Malla Curricular y Avance' },
  { key: TabType.ATTENDANCE, label: 'Asistencia' },
  { key: TabType.CERTIFICATES, label: 'Certificados Verificables' },
  { key: TabType.CALENDAR, label: 'Calendario Académico' },
  { key: TabType.ANNOUNCEMENTS, label: 'Tablón de Anuncios' },
  { key: TabType.REQUESTS, label: 'Solicitudes y Justificativos' },
  { key: TabType.COMMUNITY, label: 'Chat Grupal en Vivo' },
  { key: TabType.PRAYER_WALL, label: 'Muro Vivo de Oración' },
  { key: TabType.BIBLE, label: 'Biblia Online de Estudio' },
  { key: TabType.DOCUMENTS, label: 'Documentos y Materiales' },
  { key: TabType.TOOLS, label: 'Herramientas de Estudio' },
  { key: TabType.ADMINISTRATION, label: 'Panel Administrativo General' },
];

const TAB_LABEL_KEYS: Array<{ key: TabType; label: string }> = [
  { key: TabType.DASHBOARD, label: 'Pestaña Inicio' },
  { key: TabType.MY_GRADES, label: 'Pestaña Perfil y Notas' },
  { key: TabType.RECORDED_CLASSES, label: 'Pestaña Clases Grabadas' },
  { key: TabType.LIBRARY, label: 'Pestaña Biblioteca' },
  { key: TabType.TRANSFER, label: 'Pestaña Pagos y Tesorería' },
  { key: TabType.ACADEMIC_PROGRESS, label: 'Pestaña Malla Curricular' },
  { key: TabType.ATTENDANCE, label: 'Pestaña Asistencia' },
  { key: TabType.CERTIFICATES, label: 'Pestaña Certificados' },
  { key: TabType.CALENDAR, label: 'Pestaña Calendario' },
  { key: TabType.ANNOUNCEMENTS, label: 'Pestaña Anuncios' },
  { key: TabType.REQUESTS, label: 'Pestaña Solicitudes' },
  { key: TabType.COMMUNITY, label: 'Pestaña Chat Grupal' },
  { key: TabType.PRAYER_WALL, label: 'Pestaña Muro de Oración' },
  { key: TabType.BIBLE, label: 'Pestaña Biblia Online' },
  { key: TabType.DOCUMENTS, label: 'Pestaña Documentos' },
  { key: TabType.TOOLS, label: 'Pestaña Herramientas' },
  { key: TabType.TEACHER_PANEL, label: 'Pestaña Gestión Docente' },
  { key: TabType.ADMINISTRATION, label: 'Pestaña Administración' },
];

function reorderItem<T>(arr: T[], index: number, direction: -1 | 1): T[] {
  const nextIdx = index + direction;
  if (nextIdx < 0 || nextIdx >= arr.length) return arr;
  const copy = [...arr];
  const [moved] = copy.splice(index, 1);
  copy.splice(nextIdx, 0, moved);
  return copy;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function setValueAtPath(obj: any, path: (string | number)[], value: any): any {
  if (path.length === 0) return value;
  const [head, ...tail] = path;
  if (Array.isArray(obj)) {
    const idx = Number(head);
    const copy = [...obj];
    copy[idx] = setValueAtPath(copy[idx], tail, value);
    return copy;
  }
  return {
    ...(obj || {}),
    [head]: setValueAtPath(obj?.[head], tail, value),
  };
}

function categoryForPath(path: (string | number)[]): CmsCategoryId {
  const s0 = String(path[0] || '');
  const s1 = String(path[1] || '');
  if (s0 === 'brand') return 'brand';
  if (s0 === 'portal') {
    if (s1 === 'documents' || s1 === 'tools' || s1 === 'transfer' || s1 === 'customBlocks') {
      return 'resources';
    }
    return 'portal';
  }
  if (s0 === 'landing') {
    if (s1 === 'hero' || s1 === 'sectionVisibility') return 'hero';
    if (s1 === 'history') return 'history';
    if (s1 === 'identity') return 'identity';
    if (s1 === 'campus') return 'campus';
    if (s1 === 'curriculum') return 'curriculum';
    if (s1 === 'methodology' || s1 === 'practical') return 'methodology';
    if (s1 === 'team') return 'team';
    if (s1 === 'faq' || s1 === 'enrollmentCta') return 'faq';
  }
  return 'brand';
}

const INPUT_CLASS =
  'w-full px-3.5 py-2.5 sbl-input-glass rounded-xl outline-none text-sm font-medium sbl-focus-ring transition-colors';
const LABEL_CLASS = 'block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1';
const SECTION_PANEL_CLASS =
  'sbl-panel rounded-2xl p-5 sm:p-6 border border-slate-200/80 dark:border-white/10 space-y-5';
const ITEM_CARD_CLASS =
  'rounded-xl p-4 border border-slate-200/80 dark:border-white/10 bg-white/60 dark:bg-white/[0.03] space-y-3';

const AdminCmsPanel: React.FC<AdminCmsPanelProps> = ({
  onQuickNavigateSubTab,
  totalUsersCount,
  currentUserRole,
  currentUserIsGeneralAdmin,
  onNotify,
}) => {
  const liveCms = useSiteCmsConfig();
  const [draft, setDraft] = useState<SiteCmsConfig>(() => mergeSiteCmsConfig(liveCms));
  const [activeCategory, setActiveCategory] = useState<CmsCategoryId>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'success' | 'error' | 'warning' | 'info';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isDirty = useMemo(() => {
    try {
      return JSON.stringify(draft) !== JSON.stringify(mergeSiteCmsConfig(liveCms));
    } catch {
      return true;
    }
  }, [draft, liveCms]);

  useEffect(() => {
    if (!isDirty) {
      setDraft(mergeSiteCmsConfig(liveCms));
    }
  }, [liveCms, isDirty]);

  const updateDraft = (updater: (prev: SiteCmsConfig) => SiteCmsConfig) => {
    setDraft((prev) => updater(prev));
  };

  const handleSaveAll = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setStatusNotice(null);
    const result = await saveCmsConfig(draft);
    setIsSaving(false);

    if (!result.ok) {
      const errText = result.error || 'No se pudieron guardar los cambios.';
      setStatusNotice({ type: 'error', text: errText });
      onNotify?.({ type: 'error', text: errText });
      return;
    }

    if (result.cmsConfig) {
      setDraft(mergeSiteCmsConfig(result.cmsConfig));
    }
    const okText = result.migrationPending
      ? 'Cambios aplicados en memoria del servidor. Ejecuta la migración SQL de CMS en Supabase (pestaña Sistema) para persistencia definitiva.'
      : 'Todos los textos, secciones y configuraciones se guardaron y publicaron correctamente.';
    setStatusNotice({
      type: result.migrationPending ? 'warning' : 'success',
      text: okText,
    });
    onNotify?.({
      type: result.migrationPending ? 'warning' : 'success',
      text: okText,
    });
  };

  const handleResetAll = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    if (isResetting) return;
    setIsResetting(true);
    setStatusNotice(null);
    const result = await resetCmsConfig();
    setIsResetting(false);
    setConfirmReset(false);

    if (!result.ok) {
      const errText = result.error || 'No se pudo restaurar la configuración original.';
      setStatusNotice({ type: 'error', text: errText });
      onNotify?.({ type: 'error', text: errText });
      return;
    }
    const restored = mergeSiteCmsConfig(DEFAULT_SITE_CMS_CONFIG);
    setDraft(restored);
    const msg = 'Todos los textos y elementos volvieron a su configuración original.';
    setStatusNotice({ type: 'success', text: msg });
    onNotify?.({ type: 'success', text: msg });
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SBL_Autoadministracion_CMS_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setStatusNotice({
      type: 'info',
      text: 'Archivo JSON exportado. Puedes editarlo o conservarlo como respaldo editorial.',
    });
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 700_000) {
      setStatusNotice({ type: 'error', text: 'El archivo JSON supera el tamaño máximo de 700 KB.' });
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Estructura JSON incompatible');
      }
      const merged = mergeSiteCmsConfig(parsed);
      setDraft(merged);
      setStatusNotice({
        type: 'info',
        text: 'Archivo JSON cargado en el editor. Presiona "Guardar Todo" para publicar los cambios.',
      });
    } catch {
      setStatusNotice({
        type: 'error',
        text: 'No se pudo importar el archivo: verifica que sea un JSON válido exportado desde este panel.',
      });
    }
  };

  // Búsqueda global instantánea de cualquier texto en toda la aplicación
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: Array<{
      key: string;
      path: (string | number)[];
      category: CmsCategoryId;
      categoryLabel: string;
      value: string;
    }> = [];

    const skipKeys = new Set(['id', 'icon', 'updated_at', 'updated_by_name', 'step', 'num']);

    const walk = (node: any, path: (string | number)[]) => {
      if (results.length >= 60) return;
      if (typeof node === 'string') {
        const lastKey = String(path[path.length - 1] || '');
        if (skipKeys.has(lastKey)) return;
        if (node.toLowerCase().includes(q) || path.join('.').toLowerCase().includes(q)) {
          const cat = categoryForPath(path);
          const catMeta = CATEGORIES.find((c) => c.id === cat);
          results.push({
            key: path.join('.'),
            path,
            category: cat,
            categoryLabel: catMeta?.label || 'General',
            value: node,
          });
        }
        return;
      }
      if (Array.isArray(node)) {
        node.forEach((item, idx) => walk(item, [...path, idx]));
        return;
      }
      if (node && typeof node === 'object') {
        Object.entries(node).forEach(([k, v]) => walk(v, [...path, k]));
      }
    };

    walk(draft, []);
    return results;
  }, [draft, searchQuery]);

  const hubLinks: Array<{
    tab: AdminSubTabId;
    title: string;
    desc: string;
    icon: React.ReactNode;
    stat?: string;
    onlyGeneralAdmin?: boolean;
  }> = [
    {
      tab: 'users',
      title: 'Usuarios y Perfiles',
      desc: 'Crear, editar credenciales, iglesia, ciudad, roles, años y estado académico.',
      icon: <Users className="w-4 h-4" />,
      stat: `${totalUsersCount} cuentas`,
    },
    {
      tab: 'admissions',
      title: 'Bandeja de Postulantes',
      desc: 'Revisar postulaciones online, aprobar ingresos y prellenar fichas.',
      icon: <Inbox className="w-4 h-4" />,
    },
    {
      tab: 'playlists',
      title: 'Clases y Playlists',
      desc: 'Editar asignaturas, años, enlaces de YouTube y módulos oficiales.',
      icon: <Youtube className="w-4 h-4" />,
    },
    {
      tab: 'settings',
      title: 'Aranceles y Banco',
      desc: 'Ciclo académico, monto matrícula, mensualidad, cuenta y WhatsApp.',
      icon: <Sliders className="w-4 h-4" />,
    },
    {
      tab: 'finances',
      title: 'Finanzas y Tesorería',
      desc: 'Control de ingresos, egresos, cuotas y balances del seminario.',
      icon: <Wallet className="w-4 h-4" />,
    },
    {
      tab: 'scholarships',
      title: 'Becas y Convenios',
      desc: 'Descuentos o exenciones arancelarias específicas por alumno.',
      icon: <BadgePercent className="w-4 h-4" />,
    },
    {
      tab: 'validations',
      title: 'Convalidaciones',
      desc: 'Aprobar ramos cursados previamente en otros institutos.',
      icon: <Award className="w-4 h-4" />,
    },
    {
      tab: 'rotation',
      title: 'Rotación Anual',
      desc: 'Calendario de módulos trimestrales por año formativo.',
      icon: <CalendarRange className="w-4 h-4" />,
    },
    {
      tab: 'analytics',
      title: 'Estadísticas',
      desc: 'Indicadores globales de avance, asistencia y comunidad.',
      icon: <BarChart3 className="w-4 h-4" />,
    },
    {
      tab: 'reports',
      title: 'Informes Estudiantiles',
      desc: 'Exportación y lectura consolidada de rendimiento.',
      icon: <FileText className="w-4 h-4" />,
    },
    {
      tab: 'system',
      title: 'Sistema y Salud SQL',
      desc: 'Migraciones en Supabase, sincronización y respaldos.',
      icon: <Wrench className="w-4 h-4" />,
    },
    {
      tab: 'maintenance',
      title: 'Modo Mantención Web',
      desc: 'Restringir temporalmente el portal con mensaje y versículo.',
      icon: <Wrench className="w-4 h-4" />,
      onlyGeneralAdmin: true,
    },
    {
      tab: 'audit',
      title: 'Auditoría de Cambios',
      desc: 'Bitácora de operaciones administrativas y ediciones CMS.',
      icon: <ShieldAlert className="w-4 h-4" />,
      onlyGeneralAdmin: true,
    },
  ];

  const visibleHubLinks = hubLinks.filter(
    (item) => !item.onlyGeneralAdmin || (currentUserRole === 'admin' && currentUserIsGeneralAdmin)
  );

  const hiddenSectionsCount = Object.values(draft.landing.sectionVisibility).filter(
    (v) => v === false
  ).length;

  return (
    <div className="space-y-6">
      {/* Barra superior del espacio de trabajo CMS */}
      <div className="sbl-panel rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-white/10 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
              Autoadministración General de la Web y Portal
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Edita textos, tarjetas, menús, documentos, herramientas, visibilidad de secciones y crea bloques nuevos sin tocar código.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span
              className={`text-xs font-bold mr-1 whitespace-nowrap ${
                isDirty
                  ? 'text-amber-700 dark:text-[#fad02c]'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {isDirty ? 'Cambios sin guardar' : 'Publicado y al día'}
            </span>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportJson}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleExportJson}
              className="px-3 py-2 rounded-xl text-xs font-bold sbl-card-inner border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-cyan-500/40 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer sbl-focus-ring"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar JSON</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-2 rounded-xl text-xs font-bold sbl-card-inner border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-cyan-500/40 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer sbl-focus-ring"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Importar JSON</span>
            </button>
            <button
              type="button"
              onClick={handleResetAll}
              disabled={isResetting}
              onBlur={() => setConfirmReset(false)}
              className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer sbl-focus-ring transition-colors ${
                confirmReset
                  ? 'bg-rose-600 text-white border-rose-500'
                  : 'sbl-card-inner border-rose-500/30 text-rose-700 dark:text-rose-300 hover:bg-rose-500/10'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {isResetting
                  ? 'Restaurando...'
                  : confirmReset
                    ? 'Confirmar Restauración'
                    : 'Restaurar Originales'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl text-xs font-black bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] hover:opacity-90 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 sbl-focus-ring shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Guardando...' : 'Guardar Todo'}</span>
            </button>
          </div>
        </div>

        {/* Buscador global de cualquier texto */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar cualquier texto en toda la aplicación para editarlo al instante (ej: Lunes, Matrícula, Bienvenido, Biblia)..."
            className="w-full pl-10 pr-24 py-2.5 sbl-input-glass rounded-xl outline-none text-sm font-medium sbl-focus-ring"
          />
          {searchQuery.trim() && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"
            >
              Limpiar
            </button>
          )}
        </div>

        {statusNotice && (
          <div
            role="status"
            className={`p-3.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2.5 ${
              statusNotice.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
                : statusNotice.type === 'warning'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
                  : statusNotice.type === 'error'
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'
                    : 'bg-sky-500/10 border-sky-500/30 text-sky-900 dark:text-sky-200'
            }`}
          >
            {statusNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusNotice.text}</span>
          </div>
        )}
      </div>

      {/* Resultados de Búsqueda Global */}
      {searchQuery.trim().length >= 2 ? (
        <div className={SECTION_PANEL_CLASS}>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-white/10">
            <div>
              <h4 className="text-base font-black text-slate-900 dark:text-white">
                Coincidencias encontradas (<span className="sbl-tabular">{searchMatches.length}</span>)
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Edita directamente aquí cualquier texto coincidente o abre su sección completa.
              </p>
            </div>
          </div>

          {searchMatches.length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-slate-300 py-6 text-center">
              No se encontraron textos con “{searchQuery.trim()}”. Prueba con otra palabra o limpia el buscador.
            </p>
          ) : (
            <div className="space-y-3">
              {searchMatches.map((m) => (
                <div key={m.key} className={ITEM_CARD_CLASS}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 min-w-0">
                      <span className="font-bold text-sky-700 dark:text-cyan-300">{m.categoryLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] truncate">{m.key}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCategory(m.category);
                        setSearchQuery('');
                      }}
                      className="text-xs font-bold text-sky-700 dark:text-[#fad02c] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Ir a {m.categoryLabel}
                    </button>
                  </div>
                  {m.value.length > 90 ? (
                    <textarea
                      rows={3}
                      value={m.value}
                      onChange={(e) =>
                        updateDraft((prev) => setValueAtPath(prev, m.path, e.target.value))
                      }
                      className={INPUT_CLASS}
                    />
                  ) : (
                    <input
                      type="text"
                      value={m.value}
                      onChange={(e) =>
                        updateDraft((prev) => setValueAtPath(prev, m.path, e.target.value))
                      }
                      className={INPUT_CLASS}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Layout Workspace: Sidebar 256px en Desktop + Pestañas horizontales en Móvil */
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* Sidebar Izquierdo */}
          <aside className="w-full lg:w-64 shrink-0 sbl-panel rounded-2xl p-2 border border-slate-200/80 dark:border-white/10">
            <div className="flex lg:flex-col overflow-x-auto lg:overflow-visible gap-1 pb-1 lg:pb-0 scrollbar-hide">
              {CATEGORIES.map((cat) => {
                const isActive = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs font-bold transition-colors whitespace-nowrap lg:whitespace-normal shrink-0 cursor-pointer sbl-focus-ring ${
                      isActive
                        ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423]'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/8'
                    }`}
                  >
                    {cat.icon}
                    <span className="truncate">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Área de Contenido Principal */}
          <div className="flex-1 min-w-0 w-full space-y-6">
            {/* 0. CENTRO DE CONTROL GENERAL */}
            {activeCategory === 'overview' && (
              <div className="space-y-6">
                <div className={SECTION_PANEL_CLASS}>
                  <div>
                    <h4 className="text-base font-black text-slate-900 dark:text-white">
                      Resumen de Contenido Autoadministrable
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Estado actual de los textos, secciones públicas, documentos y bloques propios de la plataforma.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div className={ITEM_CARD_CLASS}>
                      <span className="text-xs text-slate-600 dark:text-slate-300 block">Hitos Historia</span>
                      <span className="text-xl font-black text-slate-900 dark:text-white sbl-tabular">
                        {draft.landing.history.milestones.length}
                      </span>
                    </div>
                    <div className={ITEM_CARD_CLASS}>
                      <span className="text-xs text-slate-600 dark:text-slate-300 block">Preguntas FAQ</span>
                      <span className="text-xl font-black text-slate-900 dark:text-white sbl-tabular">
                        {draft.landing.faq.items.length}
                      </span>
                    </div>
                    <div className={ITEM_CARD_CLASS}>
                      <span className="text-xs text-slate-600 dark:text-slate-300 block">Docentes / Team</span>
                      <span className="text-xl font-black text-slate-900 dark:text-white sbl-tabular">
                        {draft.landing.team.members.length}
                      </span>
                    </div>
                    <div className={ITEM_CARD_CLASS}>
                      <span className="text-xs text-slate-600 dark:text-slate-300 block">Documentos</span>
                      <span className="text-xl font-black text-slate-900 dark:text-white sbl-tabular">
                        {draft.portal.documents.length}
                      </span>
                    </div>
                    <div className={ITEM_CARD_CLASS}>
                      <span className="text-xs text-slate-600 dark:text-slate-300 block">Herramientas</span>
                      <span className="text-xl font-black text-slate-900 dark:text-white sbl-tabular">
                        {draft.portal.tools.length}
                      </span>
                    </div>
                    <div className={ITEM_CARD_CLASS}>
                      <span className="text-xs text-slate-600 dark:text-slate-300 block">Bloques Extra</span>
                      <span className="text-xl font-black text-slate-900 dark:text-white sbl-tabular">
                        {draft.portal.customBlocks.length}
                      </span>
                    </div>
                  </div>

                  {hiddenSectionsCount > 0 && (
                    <p className="text-xs font-semibold text-amber-700 dark:text-[#fad02c]">
                      Nota: Tienes {hiddenSectionsCount} sección(es) pública(s) oculta(s) actualmente desde “Portada Hero y Secciones”.
                    </p>
                  )}
                </div>

                <div className={SECTION_PANEL_CLASS}>
                  <div>
                    <h4 className="text-base font-black text-slate-900 dark:text-white">
                      Módulos Operativos de Administración General
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Salta directamente a cualquier área operativa del sistema: usuarios, finanzas, clases, becas o SQL.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                    {visibleHubLinks.map((link) => (
                      <button
                        key={link.tab}
                        type="button"
                        onClick={() => onQuickNavigateSubTab(link.tab)}
                        className="text-left rounded-xl p-4 border border-slate-200/80 dark:border-white/10 bg-white/60 dark:bg-white/[0.03] hover:border-cyan-500/45 transition-colors flex flex-col justify-between gap-2 cursor-pointer sbl-focus-ring"
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="inline-flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                            <span className="w-7 h-7 rounded-lg bg-[#0a3352]/10 dark:bg-[#fad02c]/15 text-[#0a3352] dark:text-[#fad02c] flex items-center justify-center shrink-0">
                              {link.icon}
                            </span>
                            {link.title}
                          </span>
                          {link.stat && (
                            <span className="text-xs font-bold text-sky-700 dark:text-cyan-300 sbl-tabular">
                              {link.stat}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {link.desc}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 1. MARCA, CABECERA Y PIE */}
            {activeCategory === 'brand' && (
              <div className="space-y-6">
                <div className={SECTION_PANEL_CLASS}>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    Identidad Global, Cabeceras y Pie de Página
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Nombre de la Institución</label>
                      <input
                        type="text"
                        value={draft.brand.institutionName}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, institutionName: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Sigla / Nombre Corto</label>
                      <input
                        type="text"
                        value={draft.brand.institutionShortName}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, institutionShortName: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Subtítulo Superior de Cabecera</label>
                      <input
                        type="text"
                        value={draft.brand.headerTopSubtitle}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, headerTopSubtitle: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Derecha de Cabecera</label>
                      <input
                        type="text"
                        value={draft.brand.headerBadgeLabel}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, headerBadgeLabel: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Lema Principal (Español)</label>
                      <input
                        type="text"
                        value={draft.brand.slogan}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, slogan: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Lema en Latín</label>
                      <input
                        type="text"
                        value={draft.brand.latinSlogan}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, latinSlogan: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Año de Fundación (ej: 2020)</label>
                      <input
                        type="text"
                        value={draft.brand.foundedYearLabel}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, foundedYearLabel: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Tarjeta Hero (Arriba / Subtítulo)</label>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={draft.brand.heroCampusLabel}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              brand: { ...p.brand, heroCampusLabel: e.target.value },
                            }))
                          }
                          placeholder="Comunidad SBL"
                          className={INPUT_CLASS}
                        />
                        <input
                          type="text"
                          value={draft.brand.heroCampusSubLabel}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              brand: { ...p.brand, heroCampusSubLabel: e.target.value },
                            }))
                          }
                          placeholder="Campus Virtual"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Subtítulo Modal de Ingreso</label>
                      <input
                        type="text"
                        value={draft.brand.loginModalSubtitle}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, loginModalSubtitle: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Título Pie de Página del Portal Interno</label>
                      <input
                        type="text"
                        value={draft.brand.portalFooterTitle}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, portalFooterTitle: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Descripción Modal de Ingreso</label>
                      <textarea
                        rows={2}
                        value={draft.brand.loginModalDescription}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, loginModalDescription: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Texto Copyright Pie Público</label>
                      <input
                        type="text"
                        value={draft.brand.publicFooterCopyright}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, publicFooterCopyright: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                </div>

                <div className={SECTION_PANEL_CLASS}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-base font-black text-slate-900 dark:text-white">
                        Enlaces de Navegación Superior y Pie
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Agrega, oculta, reordena o cambia las etiquetas y destinos (#seccion o https://...).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          brand: {
                            ...p.brand,
                            footerNavLinks: [
                              ...p.brand.footerNavLinks,
                              { id: makeId('nav'), label: 'Nuevo Enlace', href: '#historia', visible: true },
                            ],
                          },
                        }))
                      }
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Enlace</span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {draft.brand.footerNavLinks.map((nav, idx) => (
                      <div key={nav.id} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center p-3 rounded-xl border border-slate-200/80 dark:border-white/10">
                        <div className="md:col-span-4">
                          <input
                            type="text"
                            value={nav.label}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.brand.footerNavLinks];
                                next[idx] = { ...next[idx], label: e.target.value };
                                return { ...p, brand: { ...p.brand, footerNavLinks: next } };
                              })
                            }
                            placeholder="Texto enlace"
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div className="md:col-span-5">
                          <input
                            type="text"
                            value={nav.href}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.brand.footerNavLinks];
                                next[idx] = { ...next[idx], href: e.target.value };
                                return { ...p, brand: { ...p.brand, footerNavLinks: next } };
                              })
                            }
                            placeholder="#historia o https://..."
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div className="md:col-span-3 flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((p) => {
                                const next = [...p.brand.footerNavLinks];
                                next[idx] = { ...next[idx], visible: next[idx].visible === false };
                                return { ...p, brand: { ...p.brand, footerNavLinks: next } };
                              })
                            }
                            title={nav.visible === false ? 'Mostrar' : 'Ocultar'}
                            className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-white/10 cursor-pointer"
                          >
                            {nav.visible === false ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                brand: { ...p.brand, footerNavLinks: reorderItem(p.brand.footerNavLinks, idx, -1) },
                              }))
                            }
                            className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-white/10 cursor-pointer"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                brand: { ...p.brand, footerNavLinks: reorderItem(p.brand.footerNavLinks, idx, 1) },
                              }))
                            }
                            className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-white/10 cursor-pointer"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                brand: {
                                  ...p.brand,
                                  footerNavLinks: p.brand.footerNavLinks.filter((_, i) => i !== idx),
                                },
                              }))
                            }
                            className="p-2 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 2. PORTADA HERO Y VISIBILIDAD */}
            {activeCategory === 'hero' && (
              <div className="space-y-6">
                <div className={SECTION_PANEL_CLASS}>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    Portada Principal (Hero)
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Etiqueta Superior (Eyebrow)</label>
                      <input
                        type="text"
                        value={draft.landing.hero.eyebrow}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, hero: { ...p.landing.hero, eyebrow: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Título Parte 1</label>
                      <input
                        type="text"
                        value={draft.landing.hero.titlePrefix}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, hero: { ...p.landing.hero, titlePrefix: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Título Destacado</label>
                      <input
                        type="text"
                        value={draft.landing.hero.titleHighlight}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, hero: { ...p.landing.hero, titleHighlight: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Lema debajo del Título</label>
                      <input
                        type="text"
                        value={draft.landing.hero.slogan}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, hero: { ...p.landing.hero, slogan: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Párrafo Descriptivo Principal</label>
                      <textarea
                        rows={3}
                        value={draft.landing.hero.description}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, hero: { ...p.landing.hero, description: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Botón Postular</label>
                      <input
                        type="text"
                        value={draft.landing.hero.ctaApplyLabel}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, hero: { ...p.landing.hero, ctaApplyLabel: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Botón Ingresar al Portal</label>
                      <input
                        type="text"
                        value={draft.landing.hero.ctaLoginLabel}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, hero: { ...p.landing.hero, ctaLoginLabel: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Botón Volver al Portal (sesión activa)</label>
                      <input
                        type="text"
                        value={draft.landing.hero.ctaReturnLabel}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, hero: { ...p.landing.hero, ctaReturnLabel: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>URL Fotografía Hero</label>
                      <input
                        type="text"
                        value={draft.landing.hero.imageUrl}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, hero: { ...p.landing.hero, imageUrl: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                </div>

                {/* Cifras debajo del Hero */}
                <div className={SECTION_PANEL_CLASS}>
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-base font-black text-slate-900 dark:text-white">
                      Cifras Clave de Portada
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          landing: {
                            ...p.landing,
                            hero: {
                              ...p.landing.hero,
                              metrics: [...p.landing.hero.metrics, { id: makeId('hm'), label: 'Dato', value: 'Valor' }],
                            },
                          },
                        }))
                      }
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Cifra</span>
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {draft.landing.hero.metrics.map((m, idx) => (
                      <div key={m.id} className="grid grid-cols-1 sm:grid-cols-11 gap-2.5 items-center">
                        <div className="sm:col-span-5">
                          <input
                            type="text"
                            value={m.label}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.landing.hero.metrics];
                                next[idx] = { ...next[idx], label: e.target.value };
                                return { ...p, landing: { ...p.landing, hero: { ...p.landing.hero, metrics: next } } };
                              })
                            }
                            placeholder="Etiqueta"
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <input
                            type="text"
                            value={m.value}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.landing.hero.metrics];
                                next[idx] = { ...next[idx], value: e.target.value };
                                return { ...p, landing: { ...p.landing, hero: { ...p.landing.hero, metrics: next } } };
                              })
                            }
                            placeholder="Valor"
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                landing: {
                                  ...p.landing,
                                  hero: {
                                    ...p.landing.hero,
                                    metrics: p.landing.hero.metrics.filter((_, i) => i !== idx),
                                  },
                                },
                              }))
                            }
                            className="p-2 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Visibilidad de secciones públicas */}
                <div className={SECTION_PANEL_CLASS}>
                  <div>
                    <h4 className="text-base font-black text-slate-900 dark:text-white">
                      Mostrar u Ocultar Secciones de la Portada Pública
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Controla qué bloques completos aparecen visibles en la web pública de presentación.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {(Object.keys(LANDING_SECTION_LABELS) as Array<keyof typeof LANDING_SECTION_LABELS>).map((key) => (
                      <label
                        key={key}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/80 dark:border-white/10 cursor-pointer hover:border-cyan-500/40"
                      >
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {LANDING_SECTION_LABELS[key]}
                        </span>
                        <input
                          type="checkbox"
                          checked={draft.landing.sectionVisibility[key] !== false}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              landing: {
                                ...p.landing,
                                sectionVisibility: {
                                  ...p.landing.sectionVisibility,
                                  [key]: e.target.checked,
                                },
                              },
                            }))
                          }
                          className="w-4 h-4 accent-[#0a3352] dark:accent-[#fad02c] cursor-pointer"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 3. HISTORIA Y HITOS */}
            {activeCategory === 'history' && (
              <div className="space-y-6">
                <div className={SECTION_PANEL_CLASS}>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    Sección Nuestra Historia
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Superior</label>
                      <input
                        type="text"
                        value={draft.landing.history.eyebrow}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, history: { ...p.landing.history, eyebrow: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Titular de Historia</label>
                      <input
                        type="text"
                        value={draft.landing.history.title}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, history: { ...p.landing.history, title: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Texto Inicio Lead</label>
                      <input
                        type="text"
                        value={draft.landing.history.leadText}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, history: { ...p.landing.history, leadText: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Texto Destacado Fundadores</label>
                      <input
                        type="text"
                        value={draft.landing.history.leadHighlightText}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              history: { ...p.landing.history, leadHighlightText: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Texto Continuación Lead</label>
                      <textarea
                        rows={2}
                        value={draft.landing.history.leadTailText}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, history: { ...p.landing.history, leadTailText: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Resumen Lateral</label>
                      <textarea
                        rows={2}
                        value={draft.landing.history.sideSummary}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, history: { ...p.landing.history, sideSummary: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Pie de Foto (Etiqueta)</label>
                      <input
                        type="text"
                        value={draft.landing.history.photoCaptionEyebrow}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              history: { ...p.landing.history, photoCaptionEyebrow: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Pie de Foto (Texto)</label>
                      <input
                        type="text"
                        value={draft.landing.history.photoCaptionText}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              history: { ...p.landing.history, photoCaptionText: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>URL Fotografía de Historia</label>
                      <input
                        type="text"
                        value={draft.landing.history.photoUrl}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, history: { ...p.landing.history, photoUrl: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                </div>

                <div className={SECTION_PANEL_CLASS}>
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-base font-black text-slate-900 dark:text-white">
                      Hitos de Línea de Tiempo
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          landing: {
                            ...p.landing,
                            history: {
                              ...p.landing.history,
                              milestones: [
                                ...p.landing.history.milestones,
                                {
                                  id: makeId('hist'),
                                  year: String(new Date().getFullYear()),
                                  title: 'Nuevo hito institucional',
                                  detail: 'Descripción del hito.',
                                  isFuture: false,
                                },
                              ],
                            },
                          },
                        }))
                      }
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Hito</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {draft.landing.history.milestones.map((ms, idx) => (
                      <div key={ms.id} className={ITEM_CARD_CLASS}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-sky-700 dark:text-cyan-300">
                            Hito #{idx + 1}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <label className="inline-flex items-center gap-1.5 text-xs font-semibold mr-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(ms.isFuture)}
                                onChange={(e) =>
                                  updateDraft((p) => {
                                    const next = [...p.landing.history.milestones];
                                    next[idx] = { ...next[idx], isFuture: e.target.checked };
                                    return { ...p, landing: { ...p.landing, history: { ...p.landing.history, milestones: next } } };
                                  })
                                }
                              />
                              <span>Hito Futuro</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  landing: {
                                    ...p.landing,
                                    history: {
                                      ...p.landing.history,
                                      milestones: reorderItem(p.landing.history.milestones, idx, -1),
                                    },
                                  },
                                }))
                              }
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  landing: {
                                    ...p.landing,
                                    history: {
                                      ...p.landing.history,
                                      milestones: reorderItem(p.landing.history.milestones, idx, 1),
                                    },
                                  },
                                }))
                              }
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  landing: {
                                    ...p.landing,
                                    history: {
                                      ...p.landing.history,
                                      milestones: p.landing.history.milestones.filter((_, i) => i !== idx),
                                    },
                                  },
                                }))
                              }
                              className="p-1.5 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className={LABEL_CLASS}>Año / Fecha</label>
                            <input
                              type="text"
                              value={ms.year}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.history.milestones];
                                  next[idx] = { ...next[idx], year: e.target.value };
                                  return { ...p, landing: { ...p.landing, history: { ...p.landing.history, milestones: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLASS}>Título</label>
                            <input
                              type="text"
                              value={ms.title}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.history.milestones];
                                  next[idx] = { ...next[idx], title: e.target.value };
                                  return { ...p, landing: { ...p.landing, history: { ...p.landing.history, milestones: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLASS}>Subtítulo opcional</label>
                            <input
                              type="text"
                              value={ms.badge || ''}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.history.milestones];
                                  next[idx] = { ...next[idx], badge: e.target.value };
                                  return { ...p, landing: { ...p.landing, history: { ...p.landing.history, milestones: next } } };
                                })
                              }
                              placeholder="Ej: Próximo hito previsto"
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className={LABEL_CLASS}>Relato del Hito</label>
                            <textarea
                              rows={2}
                              value={ms.detail}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.history.milestones];
                                  next[idx] = { ...next[idx], detail: e.target.value };
                                  return { ...p, landing: { ...p.landing, history: { ...p.landing.history, milestones: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 4. IDENTIDAD Y PILARES */}
            {activeCategory === 'identity' && (
              <div className="space-y-6">
                <div className={SECTION_PANEL_CLASS}>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    Identidad, Visión y Misión
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Superior</label>
                      <input
                        type="text"
                        value={draft.landing.identity.eyebrow}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, identity: { ...p.landing.identity, eyebrow: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Titular de Sección</label>
                      <input
                        type="text"
                        value={draft.landing.identity.title}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, identity: { ...p.landing.identity, title: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Introducción</label>
                      <textarea
                        rows={2}
                        value={draft.landing.identity.intro}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, identity: { ...p.landing.identity, intro: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Título Visión</label>
                      <input
                        type="text"
                        value={draft.landing.identity.visionTitle}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, identity: { ...p.landing.identity, visionTitle: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Subtítulo Visión</label>
                      <input
                        type="text"
                        value={draft.landing.identity.visionBadge}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, identity: { ...p.landing.identity, visionBadge: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Texto de Visión</label>
                      <textarea
                        rows={2}
                        value={draft.landing.identity.visionText}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, identity: { ...p.landing.identity, visionText: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Título Misión</label>
                      <input
                        type="text"
                        value={draft.landing.identity.missionTitle}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, identity: { ...p.landing.identity, missionTitle: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Subtítulo Misión</label>
                      <input
                        type="text"
                        value={draft.landing.identity.missionBadge}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, identity: { ...p.landing.identity, missionBadge: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Texto de Misión</label>
                      <textarea
                        rows={2}
                        value={draft.landing.identity.missionText}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, identity: { ...p.landing.identity, missionText: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                </div>

                {/* Pilares */}
                <div className={SECTION_PANEL_CLASS}>
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-base font-black text-slate-900 dark:text-white">
                      Pilares Formativos
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          landing: {
                            ...p.landing,
                            identity: {
                              ...p.landing.identity,
                              pillars: [
                                ...p.landing.identity.pillars,
                                {
                                  id: makeId('pil'),
                                  num: String(p.landing.identity.pillars.length + 1).padStart(2, '0'),
                                  icon: 'fa-book-bible',
                                  title: 'Nuevo Pilar',
                                  text: 'Descripción del pilar.',
                                },
                              ],
                            },
                          },
                        }))
                      }
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Pilar</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {draft.landing.identity.pillars.map((pil, idx) => (
                      <div key={pil.id} className={ITEM_CARD_CLASS}>
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                          <div className="sm:col-span-2">
                            <label className={LABEL_CLASS}>N°</label>
                            <input
                              type="text"
                              value={pil.num}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.identity.pillars];
                                  next[idx] = { ...next[idx], num: e.target.value };
                                  return { ...p, landing: { ...p.landing, identity: { ...p.landing.identity, pillars: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-5">
                            <label className={LABEL_CLASS}>Título del Pilar</label>
                            <input
                              type="text"
                              value={pil.title}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.identity.pillars];
                                  next[idx] = { ...next[idx], title: e.target.value };
                                  return { ...p, landing: { ...p.landing, identity: { ...p.landing.identity, pillars: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className={LABEL_CLASS}>Ícono FA</label>
                            <input
                              type="text"
                              value={pil.icon}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.identity.pillars];
                                  next[idx] = { ...next[idx], icon: e.target.value };
                                  return { ...p, landing: { ...p.landing, identity: { ...p.landing.identity, pillars: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-2 flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  landing: {
                                    ...p.landing,
                                    identity: {
                                      ...p.landing.identity,
                                      pillars: p.landing.identity.pillars.filter((_, i) => i !== idx),
                                    },
                                  },
                                }))
                              }
                              className="p-2 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                          <div className="sm:col-span-12">
                            <label className={LABEL_CLASS}>Texto del Pilar</label>
                            <textarea
                              rows={2}
                              value={pil.text}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.identity.pillars];
                                  next[idx] = { ...next[idx], text: e.target.value };
                                  return { ...p, landing: { ...p.landing, identity: { ...p.landing.identity, pillars: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Banda de Contraste */}
                <div className={SECTION_PANEL_CLASS}>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    Franja de Compromiso Formativo (Contraste Oscuro)
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Superior</label>
                      <input
                        type="text"
                        value={draft.landing.identity.contrastBand.eyebrow}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              identity: {
                                ...p.landing.identity,
                                contrastBand: { ...p.landing.identity.contrastBand, eyebrow: e.target.value },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Frase / Cita Principal</label>
                      <input
                        type="text"
                        value={draft.landing.identity.contrastBand.quote}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              identity: {
                                ...p.landing.identity,
                                contrastBand: { ...p.landing.identity.contrastBand, quote: e.target.value },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    {draft.landing.identity.contrastBand.metrics.map((cm, idx) => (
                      <div key={cm.id} className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={cm.label}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.landing.identity.contrastBand.metrics];
                              next[idx] = { ...next[idx], label: e.target.value };
                              return {
                                ...p,
                                landing: {
                                  ...p.landing,
                                  identity: {
                                    ...p.landing.identity,
                                    contrastBand: { ...p.landing.identity.contrastBand, metrics: next },
                                  },
                                },
                              };
                            })
                          }
                          className={INPUT_CLASS}
                        />
                        <input
                          type="text"
                          value={cm.value}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.landing.identity.contrastBand.metrics];
                              next[idx] = { ...next[idx], value: e.target.value };
                              return {
                                ...p,
                                landing: {
                                  ...p.landing,
                                  identity: {
                                    ...p.landing.identity,
                                    contrastBand: { ...p.landing.identity.contrastBand, metrics: next },
                                  },
                                },
                              };
                            })
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 5. CAMPUS VIRTUAL */}
            {activeCategory === 'campus' && (
              <div className="space-y-6">
                <div className={SECTION_PANEL_CLASS}>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    Sección Campus Virtual por Dentro
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Superior</label>
                      <input
                        type="text"
                        value={draft.landing.campus.eyebrow}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, campus: { ...p.landing.campus, eyebrow: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Titular</label>
                      <input
                        type="text"
                        value={draft.landing.campus.title}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, campus: { ...p.landing.campus, title: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Descripción</label>
                      <textarea
                        rows={2}
                        value={draft.landing.campus.description}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, campus: { ...p.landing.campus, description: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta sobre Foto</label>
                      <input
                        type="text"
                        value={draft.landing.campus.photoKicker}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, campus: { ...p.landing.campus, photoKicker: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Pie de Foto Campus</label>
                      <input
                        type="text"
                        value={draft.landing.campus.photoCaption}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, campus: { ...p.landing.campus, photoCaption: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>URL Fotografía</label>
                      <input
                        type="text"
                        value={draft.landing.campus.photoUrl}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, campus: { ...p.landing.campus, photoUrl: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Texto Enlace Malla Curricular</label>
                      <input
                        type="text"
                        value={draft.landing.campus.footerLinkLabel}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, campus: { ...p.landing.campus, footerLinkLabel: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Nota al Pie de Pestañas</label>
                      <input
                        type="text"
                        value={draft.landing.campus.footerNote}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, campus: { ...p.landing.campus, footerNote: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                </div>

                <div className={SECTION_PANEL_CLASS}>
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-base font-black text-slate-900 dark:text-white">
                      Pestañas del Campus Virtual
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          landing: {
                            ...p.landing,
                            campus: {
                              ...p.landing.campus,
                              tabs: [
                                ...p.landing.campus.tabs,
                                {
                                  id: makeId('tab'),
                                  label: 'Nueva Función',
                                  icon: 'fa-sparkles',
                                  kicker: 'Recurso del Campus',
                                  title: 'Título de la función',
                                  description: 'Descripción de cómo apoya al estudiante.',
                                  highlights: ['Beneficio principal 1', 'Beneficio principal 2'],
                                },
                              ],
                            },
                          },
                        }))
                      }
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Pestaña</span>
                    </button>
                  </div>

                  <div className="space-y-4">
                    {draft.landing.campus.tabs.map((tab, idx) => (
                      <div key={tab.id} className={ITEM_CARD_CLASS}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-sky-700 dark:text-cyan-300">
                            Pestaña: {tab.label}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                landing: {
                                  ...p.landing,
                                  campus: {
                                    ...p.landing.campus,
                                    tabs: p.landing.campus.tabs.filter((_, i) => i !== idx),
                                  },
                                },
                              }))
                            }
                            className="p-1.5 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className={LABEL_CLASS}>Etiqueta Botón</label>
                            <input
                              type="text"
                              value={tab.label}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.campus.tabs];
                                  next[idx] = { ...next[idx], label: e.target.value };
                                  return { ...p, landing: { ...p.landing, campus: { ...p.landing.campus, tabs: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLASS}>Kicker</label>
                            <input
                              type="text"
                              value={tab.kicker}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.campus.tabs];
                                  next[idx] = { ...next[idx], kicker: e.target.value };
                                  return { ...p, landing: { ...p.landing, campus: { ...p.landing.campus, tabs: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLASS}>Ícono FA</label>
                            <input
                              type="text"
                              value={tab.icon}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.campus.tabs];
                                  next[idx] = { ...next[idx], icon: e.target.value };
                                  return { ...p, landing: { ...p.landing, campus: { ...p.landing.campus, tabs: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className={LABEL_CLASS}>Título</label>
                            <input
                              type="text"
                              value={tab.title}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.campus.tabs];
                                  next[idx] = { ...next[idx], title: e.target.value };
                                  return { ...p, landing: { ...p.landing, campus: { ...p.landing.campus, tabs: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className={LABEL_CLASS}>Descripción</label>
                            <textarea
                              rows={2}
                              value={tab.description}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.campus.tabs];
                                  next[idx] = { ...next[idx], description: e.target.value };
                                  return { ...p, landing: { ...p.landing, campus: { ...p.landing.campus, tabs: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className={LABEL_CLASS}>Puntos Destacados (uno por línea)</label>
                            <textarea
                              rows={3}
                              value={(tab.highlights || []).join('\n')}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.campus.tabs];
                                  next[idx] = {
                                    ...next[idx],
                                    highlights: e.target.value.split('\n').filter((line) => line.trim().length > 0),
                                  };
                                  return { ...p, landing: { ...p.landing, campus: { ...p.landing.campus, tabs: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 6. MALLA PÚBLICA Y TÍTULOS */}
            {activeCategory === 'curriculum' && (
              <div className="space-y-6">
                <div className={SECTION_PANEL_CLASS}>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    Encabezado Malla Curricular Pública y Certificaciones
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Superior</label>
                      <input
                        type="text"
                        value={draft.landing.curriculum.eyebrow}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, curriculum: { ...p.landing.curriculum, eyebrow: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Titular Malla</label>
                      <input
                        type="text"
                        value={draft.landing.curriculum.title}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, curriculum: { ...p.landing.curriculum, title: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Descripción General</label>
                      <textarea
                        rows={2}
                        value={draft.landing.curriculum.description}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, curriculum: { ...p.landing.curriculum, description: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Certificaciones · Etiqueta</label>
                      <input
                        type="text"
                        value={draft.landing.curriculum.certifications.eyebrow}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              curriculum: {
                                ...p.landing.curriculum,
                                certifications: { ...p.landing.curriculum.certifications, eyebrow: e.target.value },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Certificaciones · Titular</label>
                      <input
                        type="text"
                        value={draft.landing.curriculum.certifications.title}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              curriculum: {
                                ...p.landing.curriculum,
                                certifications: { ...p.landing.curriculum.certifications, title: e.target.value },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Certificaciones · Texto Respaldo</label>
                      <textarea
                        rows={3}
                        value={draft.landing.curriculum.certifications.description}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              curriculum: {
                                ...p.landing.curriculum,
                                certifications: { ...p.landing.curriculum.certifications, description: e.target.value },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Llamado Postulación · Título</label>
                      <input
                        type="text"
                        value={draft.landing.curriculum.ctaBlock.title}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              curriculum: {
                                ...p.landing.curriculum,
                                ctaBlock: { ...p.landing.curriculum.ctaBlock, title: e.target.value },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Llamado Postulación · Descripción</label>
                      <input
                        type="text"
                        value={draft.landing.curriculum.ctaBlock.description}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              curriculum: {
                                ...p.landing.curriculum,
                                ctaBlock: { ...p.landing.curriculum.ctaBlock, description: e.target.value },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Botón Postular</label>
                      <input
                        type="text"
                        value={draft.landing.curriculum.ctaBlock.applyLabel}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              curriculum: {
                                ...p.landing.curriculum,
                                ctaBlock: { ...p.landing.curriculum.ctaBlock, applyLabel: e.target.value },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Botón Consultar Estado</label>
                      <input
                        type="text"
                        value={draft.landing.curriculum.ctaBlock.statusLabel}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              curriculum: {
                                ...p.landing.curriculum,
                                ctaBlock: { ...p.landing.curriculum.ctaBlock, statusLabel: e.target.value },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-slate-200/70 dark:border-white/10">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Cifras Resumen de la Malla Curricular
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              curriculum: {
                                ...p.landing.curriculum,
                                summaryMetrics: [
                                  ...p.landing.curriculum.summaryMetrics,
                                  { id: makeId('cm'), label: 'Dato', value: 'Valor' },
                                ],
                              },
                            },
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Agregar</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {draft.landing.curriculum.summaryMetrics.map((m, mIdx) => (
                        <div key={m.id} className="grid grid-cols-11 gap-2 items-center">
                          <input
                            type="text"
                            value={m.label}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.landing.curriculum.summaryMetrics];
                                next[mIdx] = { ...next[mIdx], label: e.target.value };
                                return {
                                  ...p,
                                  landing: { ...p.landing, curriculum: { ...p.landing.curriculum, summaryMetrics: next } },
                                };
                              })
                            }
                            placeholder="Etiqueta"
                            className={`col-span-5 ${INPUT_CLASS}`}
                          />
                          <input
                            type="text"
                            value={m.value}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.landing.curriculum.summaryMetrics];
                                next[mIdx] = { ...next[mIdx], value: e.target.value };
                                return {
                                  ...p,
                                  landing: { ...p.landing, curriculum: { ...p.landing.curriculum, summaryMetrics: next } },
                                };
                              })
                            }
                            placeholder="Valor"
                            className={`col-span-5 ${INPUT_CLASS}`}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                landing: {
                                  ...p.landing,
                                  curriculum: {
                                    ...p.landing.curriculum,
                                    summaryMetrics: p.landing.curriculum.summaryMetrics.filter((_, i) => i !== mIdx),
                                  },
                                },
                              }))
                            }
                            className="col-span-1 p-2 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className={SECTION_PANEL_CLASS}>
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-base font-black text-slate-900 dark:text-white">
                      Ciclos y Asignaturas Públicas
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          landing: {
                            ...p.landing,
                            curriculum: {
                              ...p.landing.curriculum,
                              cycles: [
                                ...p.landing.curriculum.cycles,
                                {
                                  id: makeId('ciclo'),
                                  step: String(p.landing.curriculum.cycles.length + 1).padStart(2, '0'),
                                  name: 'Nuevo Ciclo Formativo',
                                  years: 'Años',
                                  yearRange: [1, 2],
                                  focus: 'Enfoque doctrinal',
                                  description: 'Descripción del ciclo.',
                                  certificateNote: 'Certificado interno de ciclo completado.',
                                  subjectsByYear: [{ yearLabel: 'Año', subjects: ['Asignatura 1', 'Asignatura 2'] }],
                                },
                              ],
                            },
                          },
                        }))
                      }
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Ciclo</span>
                    </button>
                  </div>

                  <div className="space-y-4">
                    {draft.landing.curriculum.cycles.map((cycle, cIdx) => (
                      <div key={cycle.id} className={ITEM_CARD_CLASS}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-sky-700 dark:text-cyan-300">
                            {cycle.step}. {cycle.name}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                landing: {
                                  ...p.landing,
                                  curriculum: {
                                    ...p.landing.curriculum,
                                    cycles: p.landing.curriculum.cycles.filter((_, i) => i !== cIdx),
                                  },
                                },
                              }))
                            }
                            className="p-1.5 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className={LABEL_CLASS}>Nombre del Ciclo</label>
                            <input
                              type="text"
                              value={cycle.name}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.curriculum.cycles];
                                  next[cIdx] = { ...next[cIdx], name: e.target.value };
                                  return { ...p, landing: { ...p.landing, curriculum: { ...p.landing.curriculum, cycles: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLASS}>Años (etiqueta)</label>
                            <input
                              type="text"
                              value={cycle.years}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.curriculum.cycles];
                                  next[cIdx] = { ...next[cIdx], years: e.target.value };
                                  return { ...p, landing: { ...p.landing, curriculum: { ...p.landing.curriculum, cycles: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLASS}>Enfoque</label>
                            <input
                              type="text"
                              value={cycle.focus}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.curriculum.cycles];
                                  next[cIdx] = { ...next[cIdx], focus: e.target.value };
                                  return { ...p, landing: { ...p.landing, curriculum: { ...p.landing.curriculum, cycles: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className={LABEL_CLASS}>Descripción del Ciclo</label>
                            <textarea
                              rows={2}
                              value={cycle.description}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.curriculum.cycles];
                                  next[cIdx] = { ...next[cIdx], description: e.target.value };
                                  return { ...p, landing: { ...p.landing, curriculum: { ...p.landing.curriculum, cycles: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className={LABEL_CLASS}>Nota de Certificación del Ciclo</label>
                            <input
                              type="text"
                              value={cycle.certificateNote}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.curriculum.cycles];
                                  next[cIdx] = { ...next[cIdx], certificateNote: e.target.value };
                                  return { ...p, landing: { ...p.landing, curriculum: { ...p.landing.curriculum, cycles: next } } };
                                })
                              }
                              className={INPUT_CLASS}
                            />
                          </div>
                        </div>

                        {/* Asignaturas por año dentro del ciclo */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                          {cycle.subjectsByYear.map((yr, yIdx) => (
                            <div key={`${cycle.id}-yr-${yIdx}`} className="p-3 rounded-xl border border-slate-200/70 dark:border-white/10 space-y-2">
                              <input
                                type="text"
                                value={yr.yearLabel}
                                onChange={(e) =>
                                  updateDraft((p) => {
                                    const nextCycles = [...p.landing.curriculum.cycles];
                                    const nextSub = [...nextCycles[cIdx].subjectsByYear];
                                    nextSub[yIdx] = { ...nextSub[yIdx], yearLabel: e.target.value };
                                    nextCycles[cIdx] = { ...nextCycles[cIdx], subjectsByYear: nextSub };
                                    return {
                                      ...p,
                                      landing: { ...p.landing, curriculum: { ...p.landing.curriculum, cycles: nextCycles } },
                                    };
                                  })
                                }
                                placeholder="Ej: 1° Año"
                                className={INPUT_CLASS}
                              />
                              <textarea
                                rows={3}
                                value={yr.subjects.join('\n')}
                                onChange={(e) =>
                                  updateDraft((p) => {
                                    const nextCycles = [...p.landing.curriculum.cycles];
                                    const nextSub = [...nextCycles[cIdx].subjectsByYear];
                                    nextSub[yIdx] = {
                                      ...nextSub[yIdx],
                                      subjects: e.target.value.split('\n').filter((s) => s.trim().length > 0),
                                    };
                                    nextCycles[cIdx] = { ...nextCycles[cIdx], subjectsByYear: nextSub };
                                    return {
                                      ...p,
                                      landing: { ...p.landing, curriculum: { ...p.landing.curriculum, cycles: nextCycles } },
                                    };
                                  })
                                }
                                placeholder="Una asignatura por línea"
                                className={INPUT_CLASS}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 7. METODOLOGÍA, HORARIOS Y ARANCELES */}
            {activeCategory === 'methodology' && (
              <div className="space-y-6">
                <div className={SECTION_PANEL_CLASS}>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    Metodología y Acompañamiento
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Superior</label>
                      <input
                        type="text"
                        value={draft.landing.methodology.eyebrow}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, methodology: { ...p.landing.methodology, eyebrow: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Titular</label>
                      <input
                        type="text"
                        value={draft.landing.methodology.title}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, methodology: { ...p.landing.methodology, title: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Descripción</label>
                      <textarea
                        rows={2}
                        value={draft.landing.methodology.description}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, methodology: { ...p.landing.methodology, description: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Foto Zoom</label>
                      <input
                        type="text"
                        value={draft.landing.methodology.photoKicker}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, methodology: { ...p.landing.methodology, photoKicker: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Sello Humano (Badge de pasos)</label>
                      <input
                        type="text"
                        value={draft.landing.methodology.humanSealLabel}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, methodology: { ...p.landing.methodology, humanSealLabel: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Pie de Foto Metodología</label>
                      <input
                        type="text"
                        value={draft.landing.methodology.photoCaption}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, methodology: { ...p.landing.methodology, photoCaption: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="space-y-3 pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">Pasos de Estudio</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              methodology: {
                                ...p.landing.methodology,
                                steps: [
                                  ...p.landing.methodology.steps,
                                  {
                                    id: makeId('meth'),
                                    step: String(p.landing.methodology.steps.length + 1).padStart(2, '0'),
                                    icon: 'fa-book-open',
                                    title: 'Nuevo paso',
                                    detail: 'Detalle del paso.',
                                    highlight: false,
                                  },
                                ],
                              },
                            },
                          }))
                        }
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Agregar Paso</span>
                      </button>
                    </div>

                    {draft.landing.methodology.steps.map((st, idx) => (
                      <div key={st.id} className={ITEM_CARD_CLASS}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-sky-700 dark:text-cyan-300">Paso {st.step}</span>
                          <div className="flex items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(st.highlight)}
                                onChange={(e) =>
                                  updateDraft((p) => {
                                    const next = [...p.landing.methodology.steps];
                                    next[idx] = { ...next[idx], highlight: e.target.checked };
                                    return {
                                      ...p,
                                      landing: { ...p.landing, methodology: { ...p.landing.methodology, steps: next } },
                                    };
                                  })
                                }
                              />
                              <span>Destacado (Sello Humano)</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  landing: {
                                    ...p.landing,
                                    methodology: {
                                      ...p.landing.methodology,
                                      steps: p.landing.methodology.steps.filter((_, i) => i !== idx),
                                    },
                                  },
                                }))
                              }
                              className="p-1.5 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <input
                          type="text"
                          value={st.title}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.landing.methodology.steps];
                              next[idx] = { ...next[idx], title: e.target.value };
                              return {
                                ...p,
                                landing: { ...p.landing, methodology: { ...p.landing.methodology, steps: next } },
                              };
                            })
                          }
                          className={INPUT_CLASS}
                        />
                        <textarea
                          rows={2}
                          value={st.detail}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.landing.methodology.steps];
                              next[idx] = { ...next[idx], detail: e.target.value };
                              return {
                                ...p,
                                landing: { ...p.landing, methodology: { ...p.landing.methodology, steps: next } },
                              };
                            })
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Horarios, Requisitos y Aranceles */}
                <div className={SECTION_PANEL_CLASS}>
                  <div>
                    <h4 className="text-base font-black text-slate-900 dark:text-white">
                      Horarios, Requisitos y Aranceles (Textos Públicos)
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Puedes usar la variable <code className="font-mono">{'{{academic_year}}'}</code> para insertar automáticamente el año vigente.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Superior</label>
                      <input
                        type="text"
                        value={draft.landing.practical.eyebrow}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, practical: { ...p.landing.practical, eyebrow: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Titular</label>
                      <input
                        type="text"
                        value={draft.landing.practical.title}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, practical: { ...p.landing.practical, title: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Descripción</label>
                      <textarea
                        rows={2}
                        value={draft.landing.practical.description}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, practical: { ...p.landing.practical, description: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div className={ITEM_CARD_CLASS}>
                      <h5 className="text-sm font-black text-slate-900 dark:text-white">Tarjeta Horario</h5>
                      <input
                        type="text"
                        value={draft.landing.practical.scheduleCard.title}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              practical: {
                                ...p.landing.practical,
                                scheduleCard: { ...p.landing.practical.scheduleCard, title: e.target.value },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                      <input
                        type="text"
                        value={draft.landing.practical.scheduleCard.headline}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              practical: {
                                ...p.landing.practical,
                                scheduleCard: { ...p.landing.practical.scheduleCard, headline: e.target.value },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                      <textarea
                        rows={3}
                        value={draft.landing.practical.scheduleCard.items.join('\n')}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              practical: {
                                ...p.landing.practical,
                                scheduleCard: {
                                  ...p.landing.practical.scheduleCard,
                                  items: e.target.value.split('\n').filter((l) => l.trim().length > 0),
                                },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div className={ITEM_CARD_CLASS}>
                      <h5 className="text-sm font-black text-slate-900 dark:text-white">Tarjeta Aranceles</h5>
                      <input
                        type="text"
                        value={draft.landing.practical.feesCard.titlePrefix}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              practical: {
                                ...p.landing.practical,
                                feesCard: { ...p.landing.practical.feesCard, titlePrefix: e.target.value },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={draft.landing.practical.feesCard.enrollmentLabel}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              landing: {
                                ...p.landing,
                                practical: {
                                  ...p.landing.practical,
                                  feesCard: { ...p.landing.practical.feesCard, enrollmentLabel: e.target.value },
                                },
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                        <input
                          type="text"
                          value={draft.landing.practical.feesCard.monthlyLabel}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              landing: {
                                ...p.landing,
                                practical: {
                                  ...p.landing.practical,
                                  feesCard: { ...p.landing.practical.feesCard, monthlyLabel: e.target.value },
                                },
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                      <textarea
                        rows={3}
                        value={draft.landing.practical.feesCard.note}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              practical: {
                                ...p.landing.practical,
                                feesCard: { ...p.landing.practical.feesCard, note: e.target.value },
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                      <input
                        type="text"
                        value={draft.landing.practical.feesCard.linkLabel}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              practical: {
                                ...p.landing.practical,
                                feesCard: { ...p.landing.practical.feesCard, linkLabel: e.target.value },
                              },
                            },
                          }))
                        }
                        placeholder="Texto enlace final aranceles"
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div className={`${ITEM_CARD_CLASS} md:col-span-2`}>
                      <div className="flex items-center justify-between gap-2">
                        <h5 className="text-sm font-black text-slate-900 dark:text-white">Tarjeta Requisitos y Convalidación</h5>
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              landing: {
                                ...p.landing,
                                practical: {
                                  ...p.landing.practical,
                                  requirementsCard: {
                                    ...p.landing.practical.requirementsCard,
                                    items: [
                                      ...p.landing.practical.requirementsCard.items,
                                      {
                                        id: makeId('req'),
                                        icon: 'fa-check',
                                        boldPrefix: 'Requisito:',
                                        text: 'detalle del requisito.',
                                      },
                                    ],
                                  },
                                },
                              },
                            }))
                          }
                          className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Agregar Requisito</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={draft.landing.practical.requirementsCard.badge}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              landing: {
                                ...p.landing,
                                practical: {
                                  ...p.landing.practical,
                                  requirementsCard: {
                                    ...p.landing.practical.requirementsCard,
                                    badge: e.target.value,
                                  },
                                },
                              },
                            }))
                          }
                          placeholder="Etiqueta superior (ej: Edad Mínima · 16 años)"
                          className={INPUT_CLASS}
                        />
                        <input
                          type="text"
                          value={draft.landing.practical.requirementsCard.title}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              landing: {
                                ...p.landing,
                                practical: {
                                  ...p.landing.practical,
                                  requirementsCard: {
                                    ...p.landing.practical.requirementsCard,
                                    title: e.target.value,
                                  },
                                },
                              },
                            }))
                          }
                          placeholder="Título de tarjeta"
                          className={INPUT_CLASS}
                        />
                        <div className="sm:col-span-2">
                          <input
                            type="text"
                            value={draft.landing.practical.requirementsCard.intro}
                            onChange={(e) =>
                              updateDraft((p) => ({
                                ...p,
                                landing: {
                                  ...p.landing,
                                  practical: {
                                    ...p.landing.practical,
                                    requirementsCard: {
                                      ...p.landing.practical.requirementsCard,
                                      intro: e.target.value,
                                    },
                                  },
                                },
                              }))
                            }
                            placeholder="Introducción"
                            className={INPUT_CLASS}
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        {draft.landing.practical.requirementsCard.items.map((reqItem, rIdx) => (
                          <div key={reqItem.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                            <input
                              type="text"
                              value={reqItem.boldPrefix}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.practical.requirementsCard.items];
                                  next[rIdx] = { ...next[rIdx], boldPrefix: e.target.value };
                                  return {
                                    ...p,
                                    landing: {
                                      ...p.landing,
                                      practical: {
                                        ...p.landing.practical,
                                        requirementsCard: { ...p.landing.practical.requirementsCard, items: next },
                                      },
                                    },
                                  };
                                })
                              }
                              placeholder="Prefijo en negrita"
                              className={`sm:col-span-4 ${INPUT_CLASS}`}
                            />
                            <input
                              type="text"
                              value={reqItem.text}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.practical.requirementsCard.items];
                                  next[rIdx] = { ...next[rIdx], text: e.target.value };
                                  return {
                                    ...p,
                                    landing: {
                                      ...p.landing,
                                      practical: {
                                        ...p.landing.practical,
                                        requirementsCard: { ...p.landing.practical.requirementsCard, items: next },
                                      },
                                    },
                                  };
                                })
                              }
                              placeholder="Detalle"
                              className={`sm:col-span-7 ${INPUT_CLASS}`}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  landing: {
                                    ...p.landing,
                                    practical: {
                                      ...p.landing.practical,
                                      requirementsCard: {
                                        ...p.landing.practical.requirementsCard,
                                        items: p.landing.practical.requirementsCard.items.filter((_, i) => i !== rIdx),
                                      },
                                    },
                                  },
                                }))
                              }
                              className="sm:col-span-1 p-2 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 8. FUNDADORES, DOCENTES Y TESTIMONIOS */}
            {activeCategory === 'team' && (
              <div className="space-y-6">
                <div className={SECTION_PANEL_CLASS}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-base font-black text-slate-900 dark:text-white">
                        Fundadores y Cuerpo Docente
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Edita perfiles, roles, biografías y fotografías o añade nuevos profesores.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          landing: {
                            ...p.landing,
                            team: {
                              ...p.landing.team,
                              members: [
                                ...p.landing.team.members,
                                {
                                  id: makeId('team'),
                                  name: 'Nuevo Docente',
                                  role: 'Profesor del Seminario',
                                  bio: 'Reseña ministerial y académica.',
                                  photo: '',
                                },
                              ],
                            },
                          },
                        }))
                      }
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Docente</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Superior</label>
                      <input
                        type="text"
                        value={draft.landing.team.eyebrow}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, team: { ...p.landing.team, eyebrow: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Titular Sección</label>
                      <input
                        type="text"
                        value={draft.landing.team.title}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, team: { ...p.landing.team, title: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Descripción</label>
                      <input
                        type="text"
                        value={draft.landing.team.description}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, team: { ...p.landing.team, description: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="space-y-3">
                    {draft.landing.team.members.map((member, idx) => (
                      <div key={member.id} className={ITEM_CARD_CLASS}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-sky-700 dark:text-cyan-300">
                            Integrante #{idx + 1}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  landing: {
                                    ...p.landing,
                                    team: { ...p.landing.team, members: reorderItem(p.landing.team.members, idx, -1) },
                                  },
                                }))
                              }
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  landing: {
                                    ...p.landing,
                                    team: { ...p.landing.team, members: reorderItem(p.landing.team.members, idx, 1) },
                                  },
                                }))
                              }
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  landing: {
                                    ...p.landing,
                                    team: {
                                      ...p.landing.team,
                                      members: p.landing.team.members.filter((_, i) => i !== idx),
                                    },
                                  },
                                }))
                              }
                              className="p-1.5 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <input
                            type="text"
                            value={member.name}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.landing.team.members];
                                next[idx] = { ...next[idx], name: e.target.value };
                                return { ...p, landing: { ...p.landing, team: { ...p.landing.team, members: next } } };
                              })
                            }
                            placeholder="Nombre"
                            className={INPUT_CLASS}
                          />
                          <input
                            type="text"
                            value={member.role}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.landing.team.members];
                                next[idx] = { ...next[idx], role: e.target.value };
                                return { ...p, landing: { ...p.landing, team: { ...p.landing.team, members: next } } };
                              })
                            }
                            placeholder="Cargo o rol"
                            className={INPUT_CLASS}
                          />
                          <input
                            type="text"
                            value={member.photo}
                            onChange={(e) =>
                              updateDraft((p) => {
                                const next = [...p.landing.team.members];
                                next[idx] = { ...next[idx], photo: e.target.value };
                                return { ...p, landing: { ...p.landing, team: { ...p.landing.team, members: next } } };
                              })
                            }
                            placeholder="/assets/... o https://..."
                            className={INPUT_CLASS}
                          />
                          <div className="sm:col-span-3">
                            <textarea
                              rows={2}
                              value={member.bio}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.team.members];
                                  next[idx] = { ...next[idx], bio: e.target.value };
                                  return { ...p, landing: { ...p.landing, team: { ...p.landing.team, members: next } } };
                                })
                              }
                              placeholder="Biografía"
                              className={INPUT_CLASS}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Testimonios */}
                <div className={SECTION_PANEL_CLASS}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-base font-black text-slate-900 dark:text-white">
                        Testimonios Reales de Alumnos
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Solo se publicarán en la portada los testimonios marcados como autorizados.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          landing: {
                            ...p.landing,
                            team: {
                              ...p.landing.team,
                              testimonials: [
                                ...p.landing.team.testimonials,
                                {
                                  id: makeId('test'),
                                  studentName: 'Nombre del Alumno',
                                  cohortOrYear: 'Cohorte 2026',
                                  quote: 'Testimonio real del estudiante.',
                                  authorized: true,
                                },
                              ],
                            },
                          },
                        }))
                      }
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Testimonio</span>
                    </button>
                  </div>

                  {draft.landing.team.testimonials.length === 0 ? (
                    <p className="text-xs text-slate-600 dark:text-slate-300 py-3">
                      Aún no hay testimonios agregados. Puedes añadir los testimonios autorizados de alumnos cuando estén disponibles.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {draft.landing.team.testimonials.map((t, idx) => (
                        <div key={t.id} className={ITEM_CARD_CLASS}>
                          <div className="flex items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={t.authorized}
                                onChange={(e) =>
                                  updateDraft((p) => {
                                    const next = [...p.landing.team.testimonials];
                                    next[idx] = { ...next[idx], authorized: e.target.checked };
                                    return {
                                      ...p,
                                      landing: { ...p.landing, team: { ...p.landing.team, testimonials: next } },
                                    };
                                  })
                                }
                              />
                              <span>Autorizado y visible en portada</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  landing: {
                                    ...p.landing,
                                    team: {
                                      ...p.landing.team,
                                      testimonials: p.landing.team.testimonials.filter((_, i) => i !== idx),
                                    },
                                  },
                                }))
                              }
                              className="p-1.5 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="text"
                              value={t.studentName}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.team.testimonials];
                                  next[idx] = { ...next[idx], studentName: e.target.value };
                                  return {
                                    ...p,
                                    landing: { ...p.landing, team: { ...p.landing.team, testimonials: next } },
                                  };
                                })
                              }
                              placeholder="Nombre del estudiante"
                              className={INPUT_CLASS}
                            />
                            <input
                              type="text"
                              value={t.cohortOrYear}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.landing.team.testimonials];
                                  next[idx] = { ...next[idx], cohortOrYear: e.target.value };
                                  return {
                                    ...p,
                                    landing: { ...p.landing, team: { ...p.landing.team, testimonials: next } },
                                  };
                                })
                              }
                              placeholder="Año o generación"
                              className={INPUT_CLASS}
                            />
                            <div className="sm:col-span-2">
                              <textarea
                                rows={2}
                                value={t.quote}
                                onChange={(e) =>
                                  updateDraft((p) => {
                                    const next = [...p.landing.team.testimonials];
                                    next[idx] = { ...next[idx], quote: e.target.value };
                                    return {
                                      ...p,
                                      landing: { ...p.landing, team: { ...p.landing.team, testimonials: next } },
                                    };
                                  })
                                }
                                placeholder="Cita testimonial"
                                className={INPUT_CLASS}
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 9. PREGUNTAS FRECUENTES E INSCRIPCIÓN */}
            {activeCategory === 'faq' && (
              <div className="space-y-6">
                <div className={SECTION_PANEL_CLASS}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-base font-black text-slate-900 dark:text-white">
                        Preguntas Frecuentes (FAQ)
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Variables disponibles: <code className="font-mono">{'{{academic_year}}'}</code>,{' '}
                        <code className="font-mono">{'{{enrollment_fee}}'}</code>,{' '}
                        <code className="font-mono">{'{{monthly_fee}}'}</code>,{' '}
                        <code className="font-mono">{'{{billing_months}}'}</code>.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          landing: {
                            ...p.landing,
                            faq: {
                              ...p.landing.faq,
                              items: [
                                ...p.landing.faq.items,
                                {
                                  id: makeId('faq'),
                                  question: '¿Nueva pregunta frecuente?',
                                  answer: 'Respuesta clara para el postulante.',
                                },
                              ],
                            },
                          },
                        }))
                      }
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Pregunta</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Superior FAQ</label>
                      <input
                        type="text"
                        value={draft.landing.faq.eyebrow}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, faq: { ...p.landing.faq, eyebrow: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Titular Sección FAQ</label>
                      <input
                        type="text"
                        value={draft.landing.faq.title}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, faq: { ...p.landing.faq, title: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Descripción Sección FAQ</label>
                      <input
                        type="text"
                        value={draft.landing.faq.description}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: { ...p.landing, faq: { ...p.landing.faq, description: e.target.value } },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="space-y-3">
                    {draft.landing.faq.items.map((item, idx) => (
                      <div key={item.id} className={ITEM_CARD_CLASS}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-sky-700 dark:text-cyan-300">
                            Pregunta #{idx + 1}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  landing: {
                                    ...p.landing,
                                    faq: { ...p.landing.faq, items: reorderItem(p.landing.faq.items, idx, -1) },
                                  },
                                }))
                              }
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  landing: {
                                    ...p.landing,
                                    faq: { ...p.landing.faq, items: reorderItem(p.landing.faq.items, idx, 1) },
                                  },
                                }))
                              }
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  landing: {
                                    ...p.landing,
                                    faq: {
                                      ...p.landing.faq,
                                      items: p.landing.faq.items.filter((_, i) => i !== idx),
                                    },
                                  },
                                }))
                              }
                              className="p-1.5 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <input
                          type="text"
                          value={item.question}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.landing.faq.items];
                              next[idx] = { ...next[idx], question: e.target.value };
                              return { ...p, landing: { ...p.landing, faq: { ...p.landing.faq, items: next } } };
                            })
                          }
                          className={INPUT_CLASS}
                        />
                        <textarea
                          rows={2}
                          value={item.answer}
                          onChange={(e) =>
                            updateDraft((p) => {
                              const next = [...p.landing.faq.items];
                              next[idx] = { ...next[idx], answer: e.target.value };
                              return { ...p, landing: { ...p.landing, faq: { ...p.landing.faq, items: next } } };
                            })
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Bloque final Inscripción */}
                <div className={SECTION_PANEL_CLASS}>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    Sección Final de Inscripción y Secretaría
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Titular</label>
                      <input
                        type="text"
                        value={draft.landing.enrollmentCta.title}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              enrollmentCta: { ...p.landing.enrollmentCta, title: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Descripción</label>
                      <input
                        type="text"
                        value={draft.landing.enrollmentCta.description}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              enrollmentCta: { ...p.landing.enrollmentCta, description: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Botón Postular</label>
                      <input
                        type="text"
                        value={draft.landing.enrollmentCta.applyLabel}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              enrollmentCta: { ...p.landing.enrollmentCta, applyLabel: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Botón Consultar Estado</label>
                      <input
                        type="text"
                        value={draft.landing.enrollmentCta.statusLabel}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            landing: {
                              ...p.landing,
                              enrollmentCta: { ...p.landing.enrollmentCta, statusLabel: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 10. PORTAL INTERNO, MENÚS Y ENCABEZADOS */}
            {activeCategory === 'portal' && (
              <div className="space-y-6">
                <div className={SECTION_PANEL_CLASS}>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    Textos del Panel de Inicio y Menú Explorador
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Título Menú Explorar</label>
                      <input
                        type="text"
                        value={draft.portal.hubTitle}
                        onChange={(e) =>
                          updateDraft((p) => ({ ...p, portal: { ...p.portal, hubTitle: e.target.value } }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Subtítulo Menú Explorar</label>
                      <input
                        type="text"
                        value={draft.portal.hubSubtitle}
                        onChange={(e) =>
                          updateDraft((p) => ({ ...p, portal: { ...p.portal, hubSubtitle: e.target.value } }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Sección Staff en Explorador</label>
                      <input
                        type="text"
                        value={draft.portal.hubStaffSectionTitle}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            portal: { ...p.portal, hubStaffSectionTitle: e.target.value },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Prefijo Saludo Inicio (ej: Bienvenido)</label>
                      <input
                        type="text"
                        value={draft.portal.dashboard.greetingPrefix}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            portal: {
                              ...p.portal,
                              dashboard: { ...p.portal.dashboard, greetingPrefix: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Subtítulo Inicio para Estudiantes</label>
                      <input
                        type="text"
                        value={draft.portal.dashboard.studentSubtitle}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            portal: {
                              ...p.portal,
                              dashboard: { ...p.portal.dashboard, studentSubtitle: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Subtítulo Inicio para Docentes / Admin</label>
                      <input
                        type="text"
                        value={draft.portal.dashboard.teacherSubtitle}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            portal: {
                              ...p.portal,
                              dashboard: { ...p.portal.dashboard, teacherSubtitle: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Botón Carnet Digital</label>
                      <input
                        type="text"
                        value={draft.portal.dashboard.digitalCardButton}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            portal: {
                              ...p.portal,
                              dashboard: { ...p.portal.dashboard, digitalCardButton: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Perfil Staff</label>
                      <input
                        type="text"
                        value={draft.portal.dashboard.staffBadge}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            portal: {
                              ...p.portal,
                              dashboard: { ...p.portal.dashboard, staffBadge: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200/70 dark:border-white/10">
                      <div>
                        <label className={LABEL_CLASS}>Tarjeta Finanzas</label>
                        <input
                          type="text"
                          value={draft.portal.dashboard.quickAccessFinancesTitle}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              portal: {
                                ...p.portal,
                                dashboard: { ...p.portal.dashboard, quickAccessFinancesTitle: e.target.value },
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>Tarjeta Promedio</label>
                        <input
                          type="text"
                          value={draft.portal.dashboard.quickAccessGradesTitle}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              portal: {
                                ...p.portal,
                                dashboard: { ...p.portal.dashboard, quickAccessGradesTitle: e.target.value },
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>Tarjeta Asistencia</label>
                        <input
                          type="text"
                          value={draft.portal.dashboard.quickAccessAttendanceTitle}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              portal: {
                                ...p.portal,
                                dashboard: { ...p.portal.dashboard, quickAccessAttendanceTitle: e.target.value },
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>Tarjeta Clases</label>
                        <input
                          type="text"
                          value={draft.portal.dashboard.quickAccessClassesTitle}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              portal: {
                                ...p.portal,
                                dashboard: { ...p.portal.dashboard, quickAccessClassesTitle: e.target.value },
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Etiquetas Barra Inferior y Pestañas */}
                <div className={SECTION_PANEL_CLASS}>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    Nombres de Pestañas en Menú y Dock Inferior
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {(Object.keys(draft.portal.dockLabels) as Array<keyof typeof draft.portal.dockLabels>).map((dk) => (
                      <div key={dk}>
                        <label className={LABEL_CLASS}>Dock: {dk}</label>
                        <input
                          type="text"
                          value={draft.portal.dockLabels[dk]}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              portal: {
                                ...p.portal,
                                dockLabels: { ...p.portal.dockLabels, [dk]: e.target.value },
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-3 border-t border-slate-200/70 dark:border-white/10">
                    {TAB_LABEL_KEYS.map((item) => (
                      <div key={item.key}>
                        <label className={LABEL_CLASS}>{item.label}</label>
                        <input
                          type="text"
                          value={draft.portal.tabLabels[item.key] || ''}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              portal: {
                                ...p.portal,
                                tabLabels: { ...p.portal.tabLabels, [item.key]: e.target.value },
                              },
                            }))
                          }
                          className={INPUT_CLASS}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Encabezados de todas las vistas internas */}
                <div className={SECTION_PANEL_CLASS}>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    Encabezados y Descripciones de Cada Sección Interna
                  </h4>
                  <div className="space-y-3">
                    {PORTAL_HEADER_KEYS.map((sec) => {
                      const val = draft.portal.sectionHeaders[sec.key] || {
                        eyebrow: '',
                        title: '',
                        subtitle: '',
                      };
                      return (
                        <div key={sec.key} className={ITEM_CARD_CLASS}>
                          <p className="text-xs font-bold text-sky-700 dark:text-cyan-300">{sec.label}</p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="text"
                              value={val.eyebrow}
                              onChange={(e) =>
                                updateDraft((p) => ({
                                  ...p,
                                  portal: {
                                    ...p.portal,
                                    sectionHeaders: {
                                      ...p.portal.sectionHeaders,
                                      [sec.key]: { ...val, eyebrow: e.target.value },
                                    },
                                  },
                                }))
                              }
                              placeholder="Etiqueta superior"
                              className={INPUT_CLASS}
                            />
                            <input
                              type="text"
                              value={val.title}
                              onChange={(e) =>
                                updateDraft((p) => ({
                                  ...p,
                                  portal: {
                                    ...p.portal,
                                    sectionHeaders: {
                                      ...p.portal.sectionHeaders,
                                      [sec.key]: { ...val, title: e.target.value },
                                    },
                                  },
                                }))
                              }
                              placeholder="Título de sección"
                              className={INPUT_CLASS}
                            />
                            <div className="sm:col-span-2">
                              <input
                                type="text"
                                value={val.subtitle}
                                onChange={(e) =>
                                  updateDraft((p) => ({
                                    ...p,
                                    portal: {
                                      ...p.portal,
                                      sectionHeaders: {
                                        ...p.portal.sectionHeaders,
                                        [sec.key]: { ...val, subtitle: e.target.value },
                                      },
                                    },
                                  }))
                                }
                                placeholder="Subtítulo descriptivo"
                                className={INPUT_CLASS}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* 11. DOCUMENTOS, HERRAMIENTAS, TESORERÍA Y BLOQUES EXTRA */}
            {activeCategory === 'resources' && (
              <div className="space-y-6">
                {/* Documentos y Materiales */}
                <div className={SECTION_PANEL_CLASS}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-base font-black text-slate-900 dark:text-white">
                        Documentos y Materiales Descargables
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Administra los materiales mostrados en la pestaña Documentos.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          portal: {
                            ...p.portal,
                            documents: [
                              ...p.portal.documents,
                              {
                                id: makeId('doc'),
                                title: 'Nuevo Documento',
                                description: 'Descripción breve del recurso.',
                                url: 'https://',
                                type: 'PDF',
                                icon: 'fa-solid fa-file-pdf',
                                accentClass: 'bg-sky-500/15 text-sky-600 dark:text-cyan-300',
                              } as DocumentItem,
                            ],
                          },
                        }))
                      }
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Documento</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {draft.portal.documents.map((doc, idx) => (
                      <div key={doc.id} className={ITEM_CARD_CLASS}>
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                          <div className="sm:col-span-4">
                            <input
                              type="text"
                              value={doc.title}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.portal.documents];
                                  next[idx] = { ...next[idx], title: e.target.value };
                                  return { ...p, portal: { ...p.portal, documents: next } };
                                })
                              }
                              placeholder="Título"
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-5">
                            <input
                              type="text"
                              value={doc.url}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.portal.documents];
                                  next[idx] = { ...next[idx], url: e.target.value };
                                  return { ...p, portal: { ...p.portal, documents: next } };
                                })
                              }
                              placeholder="https://..."
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <select
                              value={doc.type || 'PDF'}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.portal.documents];
                                  next[idx] = { ...next[idx], type: e.target.value as DocumentItem['type'] };
                                  return { ...p, portal: { ...p.portal, documents: next } };
                                })
                              }
                              className={INPUT_CLASS}
                            >
                              <option value="PDF">PDF</option>
                              <option value="PPTX">PPTX</option>
                              <option value="DRIVE">DRIVE</option>
                              <option value="LINK">LINK</option>
                            </select>
                          </div>
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  portal: {
                                    ...p.portal,
                                    documents: p.portal.documents.filter((_, i) => i !== idx),
                                  },
                                }))
                              }
                              className="p-2 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                          <div className="sm:col-span-12">
                            <input
                              type="text"
                              value={doc.description}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.portal.documents];
                                  next[idx] = { ...next[idx], description: e.target.value };
                                  return { ...p, portal: { ...p.portal, documents: next } };
                                })
                              }
                              placeholder="Descripción"
                              className={INPUT_CLASS}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Herramientas de Estudio */}
                <div className={SECTION_PANEL_CLASS}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-base font-black text-slate-900 dark:text-white">
                        Herramientas Externas de Estudio
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Agrega o modifica enlaces útiles en la sección Herramientas.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          portal: {
                            ...p.portal,
                            tools: [
                              ...p.portal.tools,
                              {
                                id: makeId('tool'),
                                name: 'Nueva Herramienta',
                                description: 'Descripción de la herramienta de estudio.',
                                url: 'https://',
                                icon: 'fa-book-open',
                              } as ToolItem,
                            ],
                          },
                        }))
                      }
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Herramienta</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {draft.portal.tools.map((tool, idx) => (
                      <div key={tool.id} className={ITEM_CARD_CLASS}>
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                          <div className="sm:col-span-4">
                            <input
                              type="text"
                              value={tool.name}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.portal.tools];
                                  next[idx] = { ...next[idx], name: e.target.value };
                                  return { ...p, portal: { ...p.portal, tools: next } };
                                })
                              }
                              placeholder="Nombre"
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-5">
                            <input
                              type="text"
                              value={tool.url}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.portal.tools];
                                  next[idx] = { ...next[idx], url: e.target.value };
                                  return { ...p, portal: { ...p.portal, tools: next } };
                                })
                              }
                              placeholder="https://..."
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <input
                              type="text"
                              value={tool.icon}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.portal.tools];
                                  next[idx] = { ...next[idx], icon: e.target.value };
                                  return { ...p, portal: { ...p.portal, tools: next } };
                                })
                              }
                              placeholder="fa-book"
                              className={INPUT_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  portal: {
                                    ...p.portal,
                                    tools: p.portal.tools.filter((_, i) => i !== idx),
                                  },
                                }))
                              }
                              className="p-2 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                          <div className="sm:col-span-12">
                            <input
                              type="text"
                              value={tool.description}
                              onChange={(e) =>
                                updateDraft((p) => {
                                  const next = [...p.portal.tools];
                                  next[idx] = { ...next[idx], description: e.target.value };
                                  return { ...p, portal: { ...p.portal, tools: next } };
                                })
                              }
                              placeholder="Descripción"
                              className={INPUT_CLASS}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Instrucciones de Transferencia */}
                <div className={SECTION_PANEL_CLASS}>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    Instrucciones de Tesorería y Transferencias
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={LABEL_CLASS}>Etiqueta Tarjeta Cuenta</label>
                      <input
                        type="text"
                        value={draft.portal.transfer.cardKicker}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            portal: {
                              ...p.portal,
                              transfer: { ...p.portal.transfer, cardKicker: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Título Envío de Comprobante</label>
                      <input
                        type="text"
                        value={draft.portal.transfer.proofTitle}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            portal: {
                              ...p.portal,
                              transfer: { ...p.portal.transfer, proofTitle: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className={LABEL_CLASS}>Instrucciones de Comprobante</label>
                      <textarea
                        rows={2}
                        value={draft.portal.transfer.proofInstructions}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            portal: {
                              ...p.portal,
                              transfer: { ...p.portal.transfer, proofInstructions: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Asuntos Sugeridos (uno por línea)</label>
                      <textarea
                        rows={2}
                        value={draft.portal.transfer.suggestedSubjects.join('\n')}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            portal: {
                              ...p.portal,
                              transfer: {
                                ...p.portal.transfer,
                                suggestedSubjects: e.target.value
                                  .split('\n')
                                  .filter((s) => s.trim().length > 0),
                              },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Título Tarjeta Contacto Tesorería</label>
                      <input
                        type="text"
                        value={draft.portal.transfer.contactCardTitle}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            portal: {
                              ...p.portal,
                              transfer: { ...p.portal.transfer, contactCardTitle: e.target.value },
                            },
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                </div>

                {/* Bloques Personalizados Extra */}
                <div className={SECTION_PANEL_CLASS}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-base font-black text-slate-900 dark:text-white">
                        Bloques de Información Personalizados (Agregar / Quitar)
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Crea avisos, recordatorios o secciones nuevas en Portada Pública, Inicio del Portal o Vista de Alumnos.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          portal: {
                            ...p.portal,
                            customBlocks: [
                              ...p.portal.customBlocks,
                              {
                                id: makeId('blk'),
                                title: 'Nuevo Bloque Informativo',
                                subtitle: 'Comunicado SBL',
                                body: 'Escribe aquí el contenido que verán tus estudiantes o visitantes.',
                                placement: 'dashboard',
                                tone: 'info',
                                ctaLabel: '',
                                ctaHref: '',
                                visible: true,
                              } as CmsCustomBlock,
                            ],
                          },
                        }))
                      }
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Crear Bloque</span>
                    </button>
                  </div>

                  {draft.portal.customBlocks.length === 0 ? (
                    <p className="text-xs text-slate-600 dark:text-slate-300 py-2">
                      No hay bloques personalizados creados aún. Pulsa “Crear Bloque” para añadir uno en la portada o el portal.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {draft.portal.customBlocks.map((blk, idx) => (
                        <div key={blk.id} className={ITEM_CARD_CLASS}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={blk.visible !== false}
                                onChange={(e) =>
                                  updateDraft((p) => {
                                    const next = [...p.portal.customBlocks];
                                    next[idx] = { ...next[idx], visible: e.target.checked };
                                    return { ...p, portal: { ...p.portal, customBlocks: next } };
                                  })
                                }
                              />
                              <span>Visible en la plataforma</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  portal: {
                                    ...p.portal,
                                    customBlocks: p.portal.customBlocks.filter((_, i) => i !== idx),
                                  },
                                }))
                              }
                              className="p-1.5 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            <div>
                              <label className={LABEL_CLASS}>Título</label>
                              <input
                                type="text"
                                value={blk.title}
                                onChange={(e) =>
                                  updateDraft((p) => {
                                    const next = [...p.portal.customBlocks];
                                    next[idx] = { ...next[idx], title: e.target.value };
                                    return { ...p, portal: { ...p.portal, customBlocks: next } };
                                  })
                                }
                                className={INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLASS}>Subtítulo</label>
                              <input
                                type="text"
                                value={blk.subtitle}
                                onChange={(e) =>
                                  updateDraft((p) => {
                                    const next = [...p.portal.customBlocks];
                                    next[idx] = { ...next[idx], subtitle: e.target.value };
                                    return { ...p, portal: { ...p.portal, customBlocks: next } };
                                  })
                                }
                                className={INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLASS}>Ubicación</label>
                              <select
                                value={blk.placement}
                                onChange={(e) =>
                                  updateDraft((p) => {
                                    const next = [...p.portal.customBlocks];
                                    next[idx] = {
                                      ...next[idx],
                                      placement: e.target.value as CmsCustomBlock['placement'],
                                    };
                                    return { ...p, portal: { ...p.portal, customBlocks: next } };
                                  })
                                }
                                className={INPUT_CLASS}
                              >
                                <option value="landing">Portada Pública</option>
                                <option value="dashboard">Panel Inicio (Todos)</option>
                                <option value="students">Solo Alumnos (Inicio)</option>
                                <option value="all">Portada e Inicio</option>
                              </select>
                            </div>
                            <div>
                              <label className={LABEL_CLASS}>Estilo Visual</label>
                              <select
                                value={blk.tone}
                                onChange={(e) =>
                                  updateDraft((p) => {
                                    const next = [...p.portal.customBlocks];
                                    next[idx] = { ...next[idx], tone: e.target.value as CmsCustomBlock['tone'] };
                                    return { ...p, portal: { ...p.portal, customBlocks: next } };
                                  })
                                }
                                className={INPUT_CLASS}
                              >
                                <option value="info">Informativo (Azul)</option>
                                <option value="highlight">Destacado (Dorado)</option>
                                <option value="success">Confirmación (Verde)</option>
                                <option value="warning">Aviso Importante (Rosa)</option>
                              </select>
                            </div>
                            <div className="sm:col-span-2 lg:col-span-4">
                              <label className={LABEL_CLASS}>Contenido del Bloque</label>
                              <textarea
                                rows={2}
                                value={blk.body}
                                onChange={(e) =>
                                  updateDraft((p) => {
                                    const next = [...p.portal.customBlocks];
                                    next[idx] = { ...next[idx], body: e.target.value };
                                    return { ...p, portal: { ...p.portal, customBlocks: next } };
                                  })
                                }
                                className={INPUT_CLASS}
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className={LABEL_CLASS}>Texto Botón / Enlace (opcional)</label>
                              <input
                                type="text"
                                value={blk.ctaLabel || ''}
                                onChange={(e) =>
                                  updateDraft((p) => {
                                    const next = [...p.portal.customBlocks];
                                    next[idx] = { ...next[idx], ctaLabel: e.target.value };
                                    return { ...p, portal: { ...p.portal, customBlocks: next } };
                                  })
                                }
                                placeholder="Ej: Ver calendario o Ir al enlace"
                                className={INPUT_CLASS}
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className={LABEL_CLASS}>URL Destino (opcional, https:// o #seccion)</label>
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={blk.ctaHref || ''}
                                  onChange={(e) =>
                                    updateDraft((p) => {
                                      const next = [...p.portal.customBlocks];
                                      next[idx] = { ...next[idx], ctaHref: e.target.value };
                                      return { ...p, portal: { ...p.portal, customBlocks: next } };
                                    })
                                  }
                                  placeholder="https://... o #inscripcion"
                                  className={INPUT_CLASS}
                                />
                                {blk.ctaHref && sanitizeSafeHref(blk.ctaHref, '') && (
                                  <a
                                    href={sanitizeSafeHref(blk.ctaHref, '#')}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-sky-700 dark:text-cyan-300 shrink-0"
                                    title="Probar enlace"
                                  >
                                    <ExternalLink className="w-4 h-4" />
                                  </a>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminCmsPanel;
