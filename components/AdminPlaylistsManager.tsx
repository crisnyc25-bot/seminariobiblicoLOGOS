import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  youtubeCacheService,
  ManagedModulePlaylist,
  PlaylistCycle,
} from '../services/youtubeCacheService';
import {
  Youtube,
  Save,
  RotateCcw,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Trash2,
  RefreshCw,
  Sparkles,
  Lock,
  Unlock,
  Plus,
  Pencil,
  Calendar,
  Eye,
  EyeOff,
  Search,
  X,
  Copy,
  Database,
  ChevronDown,
  ChevronUp,
  Layers,
} from 'lucide-react';

interface AdminPlaylistsManagerProps {
  onPlaylistsUpdated?: () => void;
}

const YEAR_LABELS: Record<number, string> = {
  1: '1° Año · Fundamentos',
  2: '2° Año · Antiguo y Nuevo Testamento',
  3: '3° Año · Teología y Hechos',
  4: '4° Año · Epístolas y Profetas',
  5: '5° Año · Escatología y Ministerio',
  6: '6° Año · Síntesis Ministerial',
};

const MODULE_ICON_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'fa-play-circle', label: 'Video / Clase' },
  { value: 'fa-book-bible', label: 'Biblia' },
  { value: 'fa-layer-group', label: 'Teología' },
  { value: 'fa-scroll', label: 'Escrituras' },
  { value: 'fa-microphone', label: 'Predicación' },
  { value: 'fa-users', label: 'Liderazgo' },
  { value: 'fa-landmark', label: 'Historia' },
  { value: 'fa-cross', label: 'Evangelios' },
  { value: 'fa-envelope-open-text', label: 'Epístolas' },
  { value: 'fa-fire-alt', label: 'Profetas' },
  { value: 'fa-shield-alt', label: 'Apologética' },
  { value: 'fa-balance-scale', label: 'Ética / Comparadas' },
];

const PLAYLIST_SQL_MIGRATION = `-- Migración: Playlists CRUD y Ciclos Lectivos (2025, 2026, 2027...)
CREATE TABLE IF NOT EXISTS public.playlist_cycles (
  year INTEGER PRIMARY KEY CHECK (year BETWEEN 2020 AND 2100),
  label TEXT NOT NULL,
  is_visible BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.playlist_cycles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "playlist_cycles_select_all" ON public.playlist_cycles;
CREATE POLICY "playlist_cycles_select_all" ON public.playlist_cycles FOR SELECT TO authenticated, anon USING (true);

DROP POLICY IF EXISTS "playlist_cycles_staff_insert" ON public.playlist_cycles;
CREATE POLICY "playlist_cycles_staff_insert" ON public.playlist_cycles FOR INSERT TO authenticated WITH CHECK (public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "playlist_cycles_staff_update" ON public.playlist_cycles;
CREATE POLICY "playlist_cycles_staff_update" ON public.playlist_cycles FOR UPDATE TO authenticated USING (public.is_staff_user(auth.uid())) WITH CHECK (public.is_staff_user(auth.uid()));

DROP POLICY IF EXISTS "playlist_cycles_staff_delete" ON public.playlist_cycles;
CREATE POLICY "playlist_cycles_staff_delete" ON public.playlist_cycles FOR DELETE TO authenticated USING (public.is_staff_user(auth.uid()));

INSERT INTO public.playlist_cycles (year, label, is_visible, sort_order)
VALUES (2025, 'Ciclo 2025', true, 2025), (2026, 'Ciclo 2026', true, 2026)
ON CONFLICT (year) DO NOTHING;

ALTER TABLE public.module_playlists
  ADD COLUMN IF NOT EXISTS academic_year INTEGER NULL CHECK (academic_year IS NULL OR (academic_year BETWEEN 2020 AND 2100)),
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS icon TEXT NOT NULL DEFAULT 'fa-play-circle',
  ADD COLUMN IF NOT EXISTS is_custom BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;`;

function moduleBelongsToCycleFilter(mod: ManagedModulePlaylist, cycleFilter: number | 'all'): boolean {
  if (cycleFilter === 'all') return true;
  if (mod.academic_year !== null && mod.academic_year !== undefined) {
    return mod.academic_year === cycleFilter;
  }
  return cycleFilter <= 2026;
}

function formatModuleCycleTag(mod: ManagedModulePlaylist): string {
  if (mod.academic_year !== null && mod.academic_year !== undefined) {
    return `Ciclo ${mod.academic_year}`;
  }
  return 'Base 2025–2026';
}

const AdminPlaylistsManager: React.FC<AdminPlaylistsManagerProps> = ({ onPlaylistsUpdated }) => {
  const [modules, setModules] = useState<ManagedModulePlaylist[]>([]);
  const [cycles, setCycles] = useState<PlaylistCycle[]>([
    { year: 2025, label: 'Ciclo 2025', is_visible: true },
    { year: 2026, label: 'Ciclo 2026', is_visible: true },
  ]);
  const [draftUrls, setDraftUrls] = useState<Record<string, string>>({});
  const [selectedCycle, setSelectedCycle] = useState<number | 'all'>('all');
  const [selectedYear, setSelectedYear] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [bulkBusyKey, setBulkBusyKey] = useState<string | null>(null);
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);
  const [showSqlBox, setShowSqlBox] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);
  const [confirmDeleteModuleId, setConfirmDeleteModuleId] = useState<string | null>(null);
  const [confirmDeleteCycleYear, setConfirmDeleteCycleYear] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  // Modal Crear / Editar Playlist
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [editingModule, setEditingModule] = useState<ManagedModulePlaylist | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formYearLevel, setFormYearLevel] = useState<number>(1);
  const [formAcademicYear, setFormAcademicYear] = useState<string>('2026');
  const [formPlaylistUrl, setFormPlaylistUrl] = useState('');
  const [formIcon, setFormIcon] = useState('fa-play-circle');
  const [formIsReleased, setFormIsReleased] = useState(true);
  const [isSubmittingPlaylist, setIsSubmittingPlaylist] = useState(false);

  // Modal Crear Año / Ciclo Lectivo
  const [cycleModalOpen, setCycleModalOpen] = useState(false);
  const [newCycleYear, setNewCycleYear] = useState<string>('2027');
  const [newCycleLabel, setNewCycleLabel] = useState<string>('');
  const [newCycleCopyMode, setNewCycleCopyMode] = useState<'empty' | 'structure_only' | 'with_urls'>('empty');
  const [newCycleCopyFrom, setNewCycleCopyFrom] = useState<string>('2026');
  const [newCycleHideOthers, setNewCycleHideOthers] = useState<boolean>(false);
  const [isCreatingCycle, setIsCreatingCycle] = useState(false);

  const loadPlaylists = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await youtubeCacheService.getModulePlaylists();
      setModules(res.modules);
      if (Array.isArray(res.cycles) && res.cycles.length > 0) {
        setCycles(res.cycles);
      }
      setMigrationPending(Boolean(res.migrationPending));
      const initialDrafts: Record<string, string> = {};
      for (const m of res.modules) {
        initialDrafts[m.id] = m.playlistUrl || '';
      }
      setDraftUrls(initialDrafts);
    } catch {
      setFeedback({ type: 'error', text: 'No se pudieron cargar las listas de reproducción desde el servidor.' });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlaylists();
  }, [loadPlaylists]);

  useEffect(() => {
    if (!playlistModalOpen && !cycleModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (playlistModalOpen && !isSubmittingPlaylist) setPlaylistModalOpen(false);
        if (cycleModalOpen && !isCreatingCycle) setCycleModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [playlistModalOpen, cycleModalOpen, isSubmittingPlaylist, isCreatingCycle]);

  const modifiedModules = useMemo(() => {
    return modules.filter((m) => (draftUrls[m.id] ?? '').trim() !== (m.playlistUrl || '').trim());
  }, [modules, draftUrls]);

  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return modules.filter((m) => {
      if (!moduleBelongsToCycleFilter(m, selectedCycle)) return false;
      if (selectedYear !== 'all' && m.year_level !== selectedYear) return false;
      if (q) {
        const hay = `${m.title} ${m.description || ''} ${m.playlistUrl || ''} ${m.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [modules, selectedCycle, selectedYear, searchQuery]);

  const groupedByYear = useMemo(() => {
    const groups: Record<number, ManagedModulePlaylist[]> = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    for (const m of filteredModules) {
      if (!groups[m.year_level]) groups[m.year_level] = [];
      groups[m.year_level].push(m);
    }
    return groups;
  }, [filteredModules]);

  const cycleModuleCounts = useMemo(() => {
    const counts: Record<number, { total: number; released: number }> = {};
    for (const c of cycles) {
      const matching = modules.filter((m) => moduleBelongsToCycleFilter(m, c.year));
      counts[c.year] = {
        total: matching.length,
        released: matching.filter((m) => m.isReleased).length,
      };
    }
    return counts;
  }, [cycles, modules]);

  const openCreatePlaylistModal = (defaultYearLevel?: number) => {
    setEditingModule(null);
    setFormTitle('');
    setFormDescription('');
    setFormYearLevel(defaultYearLevel || (selectedYear !== 'all' ? selectedYear : 1));
    const fallbackCycle =
      selectedCycle !== 'all'
        ? String(selectedCycle)
        : String(cycles[cycles.length - 1]?.year || 2026);
    setFormAcademicYear(fallbackCycle);
    setFormPlaylistUrl('');
    setFormIcon('fa-play-circle');
    setFormIsReleased(true);
    setPlaylistModalOpen(true);
  };

  const openEditPlaylistModal = (mod: ManagedModulePlaylist) => {
    setEditingModule(mod);
    setFormTitle(mod.title);
    setFormDescription(mod.description || '');
    setFormYearLevel(mod.year_level);
    setFormAcademicYear(
      mod.academic_year !== null && mod.academic_year !== undefined ? String(mod.academic_year) : 'base'
    );
    setFormPlaylistUrl(draftUrls[mod.id] ?? mod.playlistUrl ?? '');
    setFormIcon(mod.icon || 'fa-play-circle');
    setFormIsReleased(mod.isReleased);
    setPlaylistModalOpen(true);
  };

  const openCreateCycleModal = () => {
    const maxYear = cycles.reduce((acc, c) => Math.max(acc, c.year), 2026);
    const nextYr = maxYear + 1;
    setNewCycleYear(String(nextYr));
    setNewCycleLabel(`Ciclo ${nextYr}`);
    setNewCycleCopyMode('empty');
    setNewCycleCopyFrom(String(maxYear));
    setNewCycleHideOthers(false);
    setCycleModalOpen(true);
  };

  const handleSubmitPlaylistModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      setFeedback({ type: 'error', text: 'El nombre de la clase o módulo es obligatorio.' });
      return;
    }

    const parsedAy = formAcademicYear === 'base' ? null : Number(formAcademicYear);
    setIsSubmittingPlaylist(true);
    setFeedback(null);

    if (editingModule) {
      const res = await youtubeCacheService.saveModulePlaylists([
        {
          module_id: editingModule.id,
          title: formTitle.trim(),
          description: formDescription.trim(),
          year_level: formYearLevel,
          academic_year: parsedAy,
          playlist_url: formPlaylistUrl.trim(),
          icon: formIcon,
          is_released: formIsReleased,
        },
      ]);
      setIsSubmittingPlaylist(false);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'No se pudo actualizar la clase.' });
        return;
      }
      setMigrationPending(Boolean(res.migrationPending));
      setPlaylistModalOpen(false);
      setFeedback({
        type: res.migrationPending ? 'warning' : 'success',
        text: `Se actualizó "${formTitle.trim()}" correctamente.`,
      });
    } else {
      const res = await youtubeCacheService.createModulePlaylist({
        title: formTitle.trim(),
        description: formDescription.trim(),
        year_level: formYearLevel,
        academic_year: parsedAy,
        playlist_url: formPlaylistUrl.trim(),
        icon: formIcon,
        is_released: formIsReleased,
      });
      setIsSubmittingPlaylist(false);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'No se pudo crear la clase.' });
        return;
      }
      setMigrationPending(Boolean(res.migrationPending));
      setPlaylistModalOpen(false);
      if (parsedAy !== null) {
        setSelectedCycle(parsedAy);
      }
      setFeedback({
        type: res.migrationPending ? 'warning' : 'success',
        text: res.message || `Clase "${formTitle.trim()}" agregada correctamente.`,
      });
    }

    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleSubmitCreateCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    const yr = parseInt(newCycleYear, 10);
    if (!Number.isInteger(yr) || yr < 2020 || yr > 2100) {
      setFeedback({ type: 'error', text: 'Ingresa un año válido entre 2020 y 2100 (ejemplo: 2027).' });
      return;
    }

    setIsCreatingCycle(true);
    setFeedback(null);
    const res = await youtubeCacheService.createPlaylistCycle({
      year: yr,
      label: newCycleLabel.trim() || `Ciclo ${yr}`,
      is_visible: true,
      hide_other_cycles: newCycleHideOthers,
      copy_mode: newCycleCopyMode,
      copy_from_year: newCycleCopyFrom === 'base' ? null : Number(newCycleCopyFrom),
    });
    setIsCreatingCycle(false);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'No se pudo crear el año lectivo.' });
      return;
    }

    setMigrationPending(Boolean(res.migrationPending));
    setCycleModalOpen(false);
    setSelectedCycle(yr);
    setSelectedYear('all');
    setFeedback({
      type: res.migrationPending ? 'warning' : 'success',
      text: res.message || `Ciclo ${yr} creado correctamente.`,
    });
    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleToggleCycleVisibility = async (cycle: PlaylistCycle) => {
    const nextVisible = !cycle.is_visible;
    setBulkBusyKey(`cycle-toggle-${cycle.year}`);
    setFeedback(null);
    const res = await youtubeCacheService.updatePlaylistCycle(cycle.year, {
      is_visible: nextVisible,
    });
    setBulkBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'No se pudo cambiar la visibilidad del año.' });
      return;
    }
    setMigrationPending(Boolean(res.migrationPending));
    setFeedback({
      type: res.migrationPending ? 'warning' : 'success',
      text: res.message || `${cycle.label}: ${nextVisible ? 'Visible' : 'Oculto a alumnos'}.`,
    });
    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleKeepOnlyCycle = async (targetYear: number) => {
    setBulkBusyKey(`only-cycle-${targetYear}`);
    setFeedback(null);
    const res = await youtubeCacheService.bulkCycleVisibility({ only_year: targetYear });
    setBulkBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'No se pudo ocultar el resto de años.' });
      return;
    }
    setMigrationPending(Boolean(res.migrationPending));
    setFeedback({
      type: res.migrationPending ? 'warning' : 'success',
      text: res.message || `Solo el Ciclo ${targetYear} quedó visible para alumnos.`,
    });
    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleShowAllCycles = async () => {
    setBulkBusyKey('show-all-cycles');
    setFeedback(null);
    const res = await youtubeCacheService.bulkCycleVisibility({ show_all: true });
    setBulkBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'No se pudieron liberar los ciclos.' });
      return;
    }
    setMigrationPending(Boolean(res.migrationPending));
    setFeedback({
      type: res.migrationPending ? 'warning' : 'success',
      text: res.message || 'Todos los ciclos quedaron visibles.',
    });
    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleDeleteCycle = async (yr: number) => {
    setBulkBusyKey(`delete-cycle-${yr}`);
    setConfirmDeleteCycleYear(null);
    setFeedback(null);
    const res = await youtubeCacheService.deletePlaylistCycle(yr);
    setBulkBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'No se pudo eliminar el ciclo.' });
      return;
    }
    if (selectedCycle === yr) setSelectedCycle('all');
    setMigrationPending(Boolean(res.migrationPending));
    setFeedback({
      type: res.migrationPending ? 'warning' : 'success',
      text: res.message || `Ciclo ${yr} eliminado.`,
    });
    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleDeleteModule = async (mod: ManagedModulePlaylist) => {
    setSavingId(mod.id);
    setConfirmDeleteModuleId(null);
    setFeedback(null);
    const res = await youtubeCacheService.deleteModulePlaylist(mod.id);
    setSavingId(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'No se pudo eliminar el módulo.' });
      return;
    }
    setMigrationPending(Boolean(res.migrationPending));
    setFeedback({
      type: res.migrationPending ? 'warning' : 'success',
      text: res.message || `Se eliminó "${mod.title}".`,
    });
    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleSaveSingle = async (mod: ManagedModulePlaylist) => {
    setSavingId(mod.id);
    setFeedback(null);
    const nextUrl = (draftUrls[mod.id] ?? '').trim();
    const res = await youtubeCacheService.saveModulePlaylists([
      { module_id: mod.id, playlist_url: nextUrl },
    ]);
    setSavingId(null);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Error al guardar la lista.' });
      return;
    }

    setMigrationPending(Boolean(res.migrationPending));
    setFeedback({
      type: res.migrationPending ? 'warning' : 'success',
      text: `${mod.title}: ${res.message || 'Lista actualizada en vivo.'}`,
    });
    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleToggleModuleRelease = async (mod: ManagedModulePlaylist) => {
    setTogglingId(mod.id);
    setFeedback(null);
    const nextReleased = !mod.isReleased;
    const res = await youtubeCacheService.saveModulePlaylists([
      { module_id: mod.id, is_released: nextReleased },
    ]);
    setTogglingId(null);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'No se pudo cambiar el estado de liberación.' });
      return;
    }

    setMigrationPending(Boolean(res.migrationPending));
    setFeedback({
      type: res.migrationPending ? 'warning' : 'success',
      text: `${mod.title}: ${nextReleased ? 'Liberado para alumnos.' : 'Ocultado para alumnos.'}`,
    });
    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleKeepOnlySingleModuleInLevel = async (targetMod: ManagedModulePlaylist, siblings: ManagedModulePlaylist[]) => {
    setBulkBusyKey(`only-mod-${targetMod.id}`);
    setFeedback(null);
    const items = siblings.map((m) => ({
      module_id: m.id,
      is_released: m.id === targetMod.id,
    }));
    const res = await youtubeCacheService.saveModulePlaylists(items);
    setBulkBusyKey(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'No se pudo ocultar el resto de módulos.' });
      return;
    }
    setMigrationPending(Boolean(res.migrationPending));
    setFeedback({
      type: res.migrationPending ? 'warning' : 'success',
      text: `Solo "${targetMod.title}" quedó liberado en ${targetMod.year_level}° Año (los demás quedaron ocultos).`,
    });
    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleToggleYearRelease = async (yr: number, list: ManagedModulePlaylist[], nextReleased: boolean) => {
    if (list.length === 0) return;
    setBulkBusyKey(`year-toggle-${yr}`);
    setFeedback(null);
    const items = list.map((m) => ({ module_id: m.id, is_released: nextReleased }));
    const res = await youtubeCacheService.saveModulePlaylists(items);
    setBulkBusyKey(null);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'No se pudo actualizar el nivel completo.' });
      return;
    }

    setMigrationPending(Boolean(res.migrationPending));
    setFeedback({
      type: res.migrationPending ? 'warning' : 'success',
      text: `${yr}° Año: ${list.length} módulo(s) ${nextReleased ? 'liberados para alumnos' : 'ocultos temporalmente'}.`,
    });
    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleKeepOnlyCurriculumYear = async (targetYr: number) => {
    const scopeModules = modules.filter((m) => moduleBelongsToCycleFilter(m, selectedCycle));
    if (scopeModules.length === 0) return;
    setBulkBusyKey(`only-level-${targetYr}`);
    setFeedback(null);
    const items = scopeModules.map((m) => ({
      module_id: m.id,
      is_released: m.year_level === targetYr,
    }));
    const res = await youtubeCacheService.saveModulePlaylists(items);
    setBulkBusyKey(null);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'No se pudo ocultar el resto de niveles.' });
      return;
    }

    setMigrationPending(Boolean(res.migrationPending));
    setFeedback({
      type: res.migrationPending ? 'warning' : 'success',
      text: `Solo ${targetYr}° Año quedó liberado${selectedCycle !== 'all' ? ` en el Ciclo ${selectedCycle}` : ''}; los demás niveles quedaron ocultos.`,
    });
    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleBulkVisibleModulesRelease = async (nextReleased: boolean) => {
    if (filteredModules.length === 0) return;
    setBulkBusyKey(nextReleased ? 'bulk-release-all' : 'bulk-hide-all');
    setFeedback(null);
    const items = filteredModules.map((m) => ({ module_id: m.id, is_released: nextReleased }));
    const res = await youtubeCacheService.saveModulePlaylists(items);
    setBulkBusyKey(null);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'No se pudo aplicar el cambio masivo.' });
      return;
    }

    setMigrationPending(Boolean(res.migrationPending));
    setFeedback({
      type: res.migrationPending ? 'warning' : 'success',
      text: `${items.length} módulo(s) del filtro actual quedaron ${nextReleased ? 'liberados' : 'ocultos'}.`,
    });
    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleSaveAllModified = async () => {
    if (modifiedModules.length === 0) return;
    setIsSavingAll(true);
    setFeedback(null);
    const items = modifiedModules.map((m) => ({
      module_id: m.id,
      playlist_url: (draftUrls[m.id] ?? '').trim(),
    }));
    const res = await youtubeCacheService.saveModulePlaylists(items);
    setIsSavingAll(false);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'No se pudieron guardar los cambios.' });
      return;
    }

    setMigrationPending(Boolean(res.migrationPending));
    setFeedback({
      type: res.migrationPending ? 'warning' : 'success',
      text: res.message || `Se guardaron ${items.length} módulo(s) y se actualizaron las clases en el portal.`,
    });
    await loadPlaylists();
    onPlaylistsUpdated?.();
  };

  const handleRestoreDefault = (mod: ManagedModulePlaylist) => {
    setDraftUrls((prev) => ({
      ...prev,
      [mod.id]: mod.defaultPlaylistUrl || '',
    }));
  };

  const handleClearDraft = (mod: ManagedModulePlaylist) => {
    setDraftUrls((prev) => ({
      ...prev,
      [mod.id]: '',
    }));
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(PLAYLIST_SQL_MIGRATION);
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 2500);
    } catch {
      // Ignorar si restringido
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Cabecera Principal */}
      <div className="sbl-panel rounded-3xl p-6 sm:p-8 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <p className="text-[11px] font-black uppercase tracking-[0.2em] text-rose-700 dark:text-[#fad02c] flex items-center gap-2">
            <Youtube className="w-4 h-4" />
            <span>Catálogo Dinámico de Clases, Ciclos y Acceso</span>
          </p>
          <h3 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            Playlists, Años Lectivos y Módulos
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
            Crea nuevos años lectivos (como <strong>2027</strong>), agrega o edita cualquier clase y su enlace de YouTube, y decide con un clic qué años o módulos están visibles u ocultos para los alumnos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openCreateCycleModal}
            className="whitespace-nowrap shrink-0 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black text-xs shadow-sm flex items-center gap-2 cursor-pointer sbl-focus-ring"
          >
            <Calendar className="w-4 h-4" />
            <span>+ Crear Año</span>
          </button>

          <button
            type="button"
            onClick={() => openCreatePlaylistModal()}
            className="whitespace-nowrap shrink-0 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-sm flex items-center gap-2 cursor-pointer sbl-focus-ring"
          >
            <Plus className="w-4 h-4" />
            <span>+ Agregar Clase / Playlist</span>
          </button>

          <button
            type="button"
            onClick={handleSaveAllModified}
            disabled={modifiedModules.length === 0 || isSavingAll}
            className="whitespace-nowrap shrink-0 px-4 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs shadow-md hover:opacity-95 disabled:opacity-45 flex items-center gap-2 cursor-pointer sbl-focus-ring"
          >
            {isSavingAll ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>
              {modifiedModules.length > 0
                ? `Guardar URLs (${modifiedModules.length})`
                : 'URLs al día'}
            </span>
          </button>

          <button
            type="button"
            onClick={loadPlaylists}
            disabled={isLoading}
            title="Recargar catálogo"
            className="whitespace-nowrap shrink-0 p-2.5 rounded-xl sbl-card-inner text-slate-700 dark:text-slate-200 hover:border-cyan-500/40 cursor-pointer sbl-focus-ring"
            aria-label="Recargar playlists"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Aviso de migración SQL pendiente con script copiable */}
      {migrationPending && (
        <div className="p-4 sm:p-5 rounded-2xl bg-amber-500/12 border border-amber-400/40 text-amber-950 dark:text-amber-100 text-xs font-semibold space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Database className="w-5 h-5 shrink-0 text-amber-700 dark:text-[#fad02c] mt-0.5" />
              <div className="space-y-1">
                <p className="font-black text-sm">
                  Cambios activos en vivo · Falta actualizar tabla en Supabase
                </p>
                <p className="opacity-90">
                  Tus cambios funcionan de inmediato en el portal, pero para que queden guardados permanentemente en tu base de datos ejecuta este SQL en Supabase (SQL Editor).
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopySql}
                className="px-3.5 py-2 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] font-black text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{sqlCopied ? '¡SQL Copiado!' : 'Copiar SQL'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSqlBox((prev) => !prev)}
                className="px-3 py-2 rounded-xl bg-white/70 dark:bg-white/10 text-slate-800 dark:text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <span>{showSqlBox ? 'Ocultar SQL' : 'Ver SQL'}</span>
                {showSqlBox ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {showSqlBox && (
            <pre className="p-3 rounded-xl bg-slate-950 text-emerald-300 text-[11px] font-mono overflow-x-auto max-h-60 select-all">
              {PLAYLIST_SQL_MIGRATION}
            </pre>
          )}
        </div>
      )}

      {feedback && (
        <div
          role="alert"
          className={`p-4 rounded-2xl text-xs sm:text-sm font-bold flex items-center justify-between gap-3 border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
              : feedback.type === 'warning'
                ? 'bg-amber-500/12 text-amber-800 dark:text-amber-200 border-amber-500/30'
                : 'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/30'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 cursor-pointer shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Panel 1: Años Lectivos / Ciclos (2025, 2026, 2027...) */}
      <div className="sbl-panel rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="font-black text-slate-900 dark:text-white text-base sm:text-lg flex items-center gap-2">
              <Calendar className="w-4 h-4 text-sky-700 dark:text-[#fad02c]" />
              <span>Años / Ciclos Lectivos ({cycles.length})</span>
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
              Selecciona un ciclo para ver y gestionar sus clases, o usa los botones para ocultar/mostrar un año completo a los alumnos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {selectedCycle !== 'all' && (
              <button
                type="button"
                disabled={bulkBusyKey === `only-cycle-${selectedCycle}`}
                onClick={() => handleKeepOnlyCycle(selectedCycle)}
                className="whitespace-nowrap px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 dark:text-amber-200 border border-amber-500/35 text-xs font-black flex items-center gap-1.5 cursor-pointer sbl-focus-ring"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>Ocultar otros años (dejar solo {selectedCycle})</span>
              </button>
            )}

            {cycles.some((c) => !c.is_visible) && (
              <button
                type="button"
                disabled={bulkBusyKey === 'show-all-cycles'}
                onClick={handleShowAllCycles}
                className="whitespace-nowrap px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-300 border border-emerald-500/35 text-xs font-black flex items-center gap-1.5 cursor-pointer sbl-focus-ring"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Mostrar todos los años</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {/* Tarjeta "Todos los años" */}
          <button
            type="button"
            onClick={() => setSelectedCycle('all')}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 sbl-focus-ring ${
              selectedCycle === 'all'
                ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] border-transparent shadow-md'
                : 'sbl-card-inner hover:border-cyan-500/40 text-slate-900 dark:text-white'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="font-black text-sm">Todos los Ciclos</span>
              <Layers className="w-4 h-4 opacity-80" />
            </div>
            <p className={`text-[11px] font-semibold sbl-tabular ${selectedCycle === 'all' ? 'opacity-85' : 'text-slate-600 dark:text-slate-400'}`}>
              {modules.length} módulos totales en catálogo
            </p>
          </button>

          {/* Tarjeta por cada año lectivo (2025, 2026, 2027...) */}
          {cycles.map((c) => {
            const isSelected = selectedCycle === c.year;
            const stats = cycleModuleCounts[c.year] || { total: 0, released: 0 };
            const isConfirmingDel = confirmDeleteCycleYear === c.year;
            const isBusy =
              bulkBusyKey === `cycle-toggle-${c.year}` ||
              bulkBusyKey === `delete-cycle-${c.year}`;

            return (
              <div
                key={c.year}
                className={`p-4 rounded-2xl border transition-all space-y-3 ${
                  isSelected
                    ? 'bg-sky-500/12 dark:bg-[#132b45] border-sky-600/60 dark:border-[#fad02c]/70 ring-1 ring-sky-500/30 shadow-sm'
                    : 'sbl-card-inner hover:border-cyan-500/35'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedCycle(c.year)}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <p className="font-black text-base text-slate-900 dark:text-white truncate">
                      {c.label}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 sbl-tabular mt-0.5">
                      {stats.total} {stats.total === 1 ? 'clase' : 'clases'} · {stats.released} liberada{stats.released === 1 ? '' : 's'}
                    </p>
                  </button>

                  <span
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase shrink-0 ${
                      c.is_visible
                        ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                        : 'bg-rose-500/15 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    {c.is_visible ? 'Visible' : 'Oculto'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/60 dark:border-white/10">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleCycleVisibility(c)}
                    className={`flex-1 px-2.5 py-1.5 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      c.is_visible
                        ? 'bg-amber-500/12 text-amber-900 dark:text-amber-200 hover:bg-amber-500/20'
                        : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/25'
                    }`}
                  >
                    {c.is_visible ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Ocultar año</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Mostrar año</span>
                      </>
                    )}
                  </button>

                  {cycles.length > 1 && (
                    isConfirmingDel ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteCycle(c.year)}
                          className="px-2 py-1.5 rounded-lg bg-rose-600 text-white text-[10px] font-black cursor-pointer"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCycleYear(null)}
                          className="px-2 py-1.5 rounded-lg sbl-glass-subtle text-slate-600 dark:text-slate-300 text-[10px] font-bold cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteCycleYear(c.year)}
                        title={`Eliminar ${c.label}`}
                        aria-label={`Eliminar ${c.label}`}
                        className="p-1.5 rounded-xl sbl-glass-subtle text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Panel 2: Filtro por Nivel Curricular, Buscador y Acciones Masivas */}
      <div className="sbl-panel rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedYear('all')}
              className={`whitespace-nowrap shrink-0 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer sbl-focus-ring ${
                selectedYear === 'all'
                  ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-sm'
                  : 'sbl-card-inner text-slate-700 dark:text-slate-300 hover:border-cyan-500/40'
              }`}
            >
              Todos los niveles ({filteredModules.length})
            </button>
            {[1, 2, 3, 4, 5, 6].map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setSelectedYear(yr)}
                className={`whitespace-nowrap shrink-0 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer sbl-focus-ring ${
                  selectedYear === yr
                    ? 'bg-[#0a3352] text-white dark:bg-[#fad02c] dark:text-[#041423] shadow-sm'
                    : 'sbl-card-inner text-slate-700 dark:text-slate-300 hover:border-cyan-500/40'
                }`}
              >
                {yr}° Año
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar módulo o enlace..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
              />
            </div>

            {filteredModules.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={bulkBusyKey !== null}
                  onClick={() => handleBulkVisibleModulesRelease(true)}
                  className="whitespace-nowrap px-3 py-2 rounded-xl bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/20 text-[11px] font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Liberar filtro</span>
                </button>
                <button
                  type="button"
                  disabled={bulkBusyKey !== null}
                  onClick={() => handleBulkVisibleModulesRelease(false)}
                  className="whitespace-nowrap px-3 py-2 rounded-xl bg-amber-500/12 text-amber-900 dark:text-amber-200 border border-amber-500/30 hover:bg-amber-500/20 text-[11px] font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Ocultar filtro</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Listado de módulos por nivel */}
      {isLoading ? (
        <div className="sbl-panel rounded-3xl p-12 text-center">
          <RefreshCw className="w-8 h-8 animate-spin text-[#0a3352] dark:text-[#fad02c] mx-auto mb-3" />
          <p className="text-xs font-black uppercase tracking-widest text-slate-600 dark:text-slate-300">
            Cargando catálogo de clases y playlists...
          </p>
        </div>
      ) : filteredModules.length === 0 ? (
        <div className="sbl-panel rounded-3xl p-10 text-center space-y-4">
          <Youtube className="w-10 h-10 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <h4 className="font-black text-lg text-slate-900 dark:text-white">
              {selectedCycle !== 'all'
                ? `Aún no hay clases cargadas para el Ciclo ${selectedCycle}`
                : 'No se encontraron clases con los filtros actuales'}
            </h4>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
              Haz clic en el botón verde para agregar nuevas clases o listas de YouTube a este año.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openCreatePlaylistModal()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>
              {selectedCycle !== 'all'
                ? `Agregar Primera Clase del Ciclo ${selectedCycle}`
                : 'Agregar Nueva Clase'}
            </span>
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {[1, 2, 3, 4, 5, 6].map((yr) => {
            const list = groupedByYear[yr] || [];
            if (list.length === 0) return null;
            const releasedCount = list.filter((m) => m.isReleased).length;
            const isLevelBusy =
              bulkBusyKey === `year-toggle-${yr}` ||
              bulkBusyKey === `only-level-${yr}`;

            return (
              <div key={yr} className="sbl-panel rounded-3xl p-5 sm:p-7 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-white/10">
                  <div className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] font-black text-sm flex items-center justify-center shrink-0">
                      {yr}°
                    </span>
                    <div>
                      <h4 className="font-black text-slate-900 dark:text-white text-base sm:text-lg">
                        {YEAR_LABELS[yr] || `${yr}° Año`}
                      </h4>
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 sbl-tabular">
                        {list.filter((m) => Boolean((draftUrls[m.id] ?? '').trim())).length}/{list.length} con enlace ·{' '}
                        <strong>{releasedCount}/{list.length}</strong> liberados para alumnos
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openCreatePlaylistModal(yr)}
                      className="whitespace-nowrap shrink-0 px-3 py-1.5 rounded-xl bg-sky-600/12 text-sky-800 dark:text-cyan-300 border border-sky-500/30 hover:bg-sky-600/20 text-[11px] font-black flex items-center gap-1 cursor-pointer sbl-focus-ring"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar en {yr}°</span>
                    </button>
                    <button
                      type="button"
                      disabled={isLevelBusy || releasedCount === list.length}
                      onClick={() => handleToggleYearRelease(yr, list, true)}
                      className="whitespace-nowrap shrink-0 px-3 py-1.5 rounded-xl bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/20 disabled:opacity-40 text-[11px] font-black flex items-center gap-1.5 cursor-pointer sbl-focus-ring"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>Liberar todo {yr}°</span>
                    </button>
                    <button
                      type="button"
                      disabled={isLevelBusy || releasedCount === 0}
                      onClick={() => handleToggleYearRelease(yr, list, false)}
                      className="whitespace-nowrap shrink-0 px-3 py-1.5 rounded-xl bg-amber-500/12 text-amber-800 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/20 disabled:opacity-40 text-[11px] font-black flex items-center gap-1.5 cursor-pointer sbl-focus-ring"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Ocultar todo {yr}°</span>
                    </button>
                    {selectedYear === 'all' && (
                      <button
                        type="button"
                        disabled={isLevelBusy}
                        onClick={() => handleKeepOnlyCurriculumYear(yr)}
                        title={`Dejar visible solo ${yr}° Año y ocultar los demás niveles`}
                        className="whitespace-nowrap shrink-0 px-3 py-1.5 rounded-xl sbl-card-inner text-slate-700 dark:text-slate-200 hover:border-amber-500/40 text-[11px] font-black flex items-center gap-1.5 cursor-pointer sbl-focus-ring"
                      >
                        <EyeOff className="w-3.5 h-3.5 text-amber-600 dark:text-[#fad02c]" />
                        <span>Solo {yr}°</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5">
                  {list.map((mod) => {
                    const currentDraft = draftUrls[mod.id] ?? '';
                    const isDirty = currentDraft.trim() !== (mod.playlistUrl || '').trim();
                    const isSaving = savingId === mod.id;
                    const isToggling = togglingId === mod.id;
                    const hasValidPreview = currentDraft.trim().startsWith('https://');
                    const isConfirmingDelete = confirmDeleteModuleId === mod.id;

                    return (
                      <div
                        key={mod.id}
                        className={`p-4 rounded-2xl sbl-card-inner transition-all space-y-3 ${
                          isDirty ? 'border-amber-400/70 dark:border-[#fad02c]/60' : ''
                        }`}
                      >
                        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-[#0a3352]/10 dark:bg-white/10 text-[#0a3352] dark:text-[#fad02c] flex items-center justify-center shrink-0 mt-0.5">
                              <i className={`fa-solid ${mod.icon || 'fa-play-circle'} text-sm`} aria-hidden="true"></i>
                            </div>
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <h5 className="font-black text-sm sm:text-base text-slate-900 dark:text-white truncate">
                                  {mod.title}
                                </h5>
                                <span className="px-2 py-0.5 rounded-md bg-sky-500/12 text-sky-800 dark:text-cyan-300 text-[10px] font-black shrink-0">
                                  {formatModuleCycleTag(mod)}
                                </span>
                                {mod.isCustom && (
                                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1 shrink-0">
                                    <Sparkles className="w-3 h-3" /> Agregada
                                  </span>
                                )}
                                {isDirty && (
                                  <span className="text-[10px] font-black text-amber-700 dark:text-[#fad02c] shrink-0">
                                    · URL sin guardar
                                  </span>
                                )}
                              </div>
                              {mod.description && (
                                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                                  {mod.description}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditPlaylistModal(mod)}
                              className="whitespace-nowrap shrink-0 px-3 py-1.5 rounded-xl sbl-glass-subtle hover:border-cyan-500/40 text-slate-800 dark:text-slate-100 text-[11px] font-black flex items-center gap-1.5 cursor-pointer sbl-focus-ring"
                              title="Editar título, descripción, año, nivel o enlace"
                            >
                              <Pencil className="w-3.5 h-3.5 text-sky-700 dark:text-[#fad02c]" />
                              <span>Editar</span>
                            </button>

                            {list.length > 1 && (
                              <button
                                type="button"
                                disabled={bulkBusyKey === `only-mod-${mod.id}`}
                                onClick={() => handleKeepOnlySingleModuleInLevel(mod, list)}
                                title={`Dejar visible solo "${mod.title}" y ocultar las demás clases de ${yr}° Año`}
                                className="whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-xl sbl-glass-subtle hover:border-amber-500/40 text-slate-700 dark:text-slate-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer sbl-focus-ring"
                              >
                                <EyeOff className="w-3.5 h-3.5 text-amber-600 dark:text-[#fad02c]" />
                                <span className="hidden sm:inline">Solo este</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isToggling}
                              onClick={() => handleToggleModuleRelease(mod)}
                              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-black flex items-center gap-1.5 transition-all cursor-pointer sbl-focus-ring border ${
                                mod.isReleased
                                  ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25'
                                  : 'bg-amber-500/15 text-amber-900 dark:text-amber-200 border-amber-500/40 hover:bg-amber-500/25'
                              }`}
                            >
                              {isToggling ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : mod.isReleased ? (
                                <Unlock className="w-3.5 h-3.5" />
                              ) : (
                                <Lock className="w-3.5 h-3.5" />
                              )}
                              <span>{mod.isReleased ? 'Liberado' : 'Oculto'}</span>
                            </button>

                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => handleDeleteModule(mod)}
                                  className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-black cursor-pointer"
                                >
                                  Eliminar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteModuleId(null)}
                                  className="px-2.5 py-1.5 rounded-xl sbl-glass-subtle text-slate-600 dark:text-slate-300 text-[11px] font-bold cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteModuleId(mod.id)}
                                title="Eliminar clase del catálogo"
                                aria-label={`Eliminar ${mod.title}`}
                                className="p-1.5 rounded-xl sbl-glass-subtle text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer sbl-focus-ring"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center">
                          <input
                            type="url"
                            value={currentDraft}
                            onChange={(e) =>
                              setDraftUrls((prev) => ({
                                ...prev,
                                [mod.id]: e.target.value,
                              }))
                            }
                            placeholder="https://www.youtube.com/playlist?list=... (o enlace de video YouTube)"
                            aria-label={`URL de lista de reproducción para ${mod.title}`}
                            className="flex-1 min-w-0 px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-mono outline-none sbl-focus-ring"
                          />

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {hasValidPreview && (
                              <a
                                href={currentDraft.trim()}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Abrir enlace en YouTube"
                                className="whitespace-nowrap shrink-0 px-3 py-2.5 rounded-xl sbl-glass-subtle text-slate-700 dark:text-slate-200 hover:text-sky-700 dark:hover:text-[#fad02c] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Probar</span>
                              </a>
                            )}

                            {mod.defaultPlaylistUrl && currentDraft.trim() !== mod.defaultPlaylistUrl && (
                              <button
                                type="button"
                                onClick={() => handleRestoreDefault(mod)}
                                title="Restaurar enlace original del programa"
                                className="whitespace-nowrap shrink-0 px-3 py-2.5 rounded-xl sbl-glass-subtle text-slate-700 dark:text-slate-300 hover:text-sky-700 dark:hover:text-cyan-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Base</span>
                              </button>
                            )}

                            {currentDraft.trim() !== '' && (
                              <button
                                type="button"
                                onClick={() => handleClearDraft(mod)}
                                title="Vaciar campo de URL"
                                className="whitespace-nowrap shrink-0 p-2.5 rounded-xl sbl-glass-subtle text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                                aria-label={`Limpiar enlace de ${mod.title}`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleSaveSingle(mod)}
                              disabled={isSaving || !isDirty}
                              className="whitespace-nowrap shrink-0 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-black text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer sbl-focus-ring"
                            >
                              {isSaving ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Save className="w-3.5 h-3.5" />
                              )}
                              <span>Guardar URL</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Agregar / Editar Clase o Playlist */}
      {playlistModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingModule ? 'Editar clase o playlist' : 'Agregar nueva clase o playlist'}
            className="fixed inset-0 z-[140] bg-slate-950/75 backdrop-blur-md p-3 sm:p-6 flex items-center justify-center animate-fade-in"
          >
            <div className="w-full max-w-xl max-h-[92dvh] sbl-glass-strong rounded-3xl overflow-hidden flex flex-col shadow-2xl border border-slate-300/60 dark:border-white/15">
              <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
                <div>
                  <h4 className="font-black text-lg text-slate-900 dark:text-white">
                    {editingModule ? 'Editar Clase / Playlist' : 'Agregar Nueva Clase / Playlist'}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Configura el nombre, año lectivo, nivel curricular y enlace de YouTube.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPlaylistModalOpen(false)}
                  className="p-2 rounded-xl sbl-card-inner text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitPlaylistModal} className="p-6 space-y-4 overflow-y-auto">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Nombre del Módulo o Clase *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Ej: Escatología Bíblica / Seminario Especial"
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-sm font-bold outline-none sbl-focus-ring"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Año / Ciclo Lectivo
                    </label>
                    <select
                      value={formAcademicYear}
                      onChange={(e) => setFormAcademicYear(e.target.value)}
                      className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer sbl-focus-ring"
                    >
                      <option value="base">Base (2025 y 2026)</option>
                      {cycles.map((c) => (
                        <option key={c.year} value={String(c.year)}>
                          {c.label} {!c.is_visible ? '(Oculto)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Nivel Curricular
                    </label>
                    <select
                      value={formYearLevel}
                      onChange={(e) => setFormYearLevel(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer sbl-focus-ring"
                    >
                      {[1, 2, 3, 4, 5, 6].map((yr) => (
                        <option key={yr} value={yr}>
                          {YEAR_LABELS[yr]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Enlace de YouTube (Playlist o Video)
                  </label>
                  <input
                    type="url"
                    value={formPlaylistUrl}
                    onChange={(e) => setFormPlaylistUrl(e.target.value)}
                    placeholder="https://www.youtube.com/playlist?list=..."
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-mono outline-none sbl-focus-ring"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Descripción breve
                  </label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Resumen de lo que verán los alumnos en este módulo..."
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-semibold outline-none sbl-focus-ring"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-center">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Ícono
                    </label>
                    <select
                      value={formIcon}
                      onChange={(e) => setFormIcon(e.target.value)}
                      className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer sbl-focus-ring"
                    >
                      {MODULE_ICON_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex items-center gap-2.5 pt-4 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={formIsReleased}
                      onChange={(e) => setFormIsReleased(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                    />
                    <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                      Liberado inmediatamente para alumnos
                    </span>
                  </label>
                </div>

                <div className="pt-4 border-t border-slate-200/70 dark:border-white/10 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPlaylistModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingPlaylist}
                    className="px-5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-xs font-black shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmittingPlaylist ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>{editingModule ? 'Guardar Cambios' : 'Crear Clase / Playlist'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Modal: Crear Nuevo Año / Ciclo Lectivo (2027, 2028...) */}
      {cycleModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Crear nuevo año lectivo de clases"
            className="fixed inset-0 z-[140] bg-slate-950/75 backdrop-blur-md p-3 sm:p-6 flex items-center justify-center animate-fade-in"
          >
            <div className="w-full max-w-lg max-h-[92dvh] sbl-glass-strong rounded-3xl overflow-hidden flex flex-col shadow-2xl border border-slate-300/60 dark:border-white/15">
              <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
                <div>
                  <h4 className="font-black text-lg text-slate-900 dark:text-white">
                    Crear Nuevo Año / Ciclo Lectivo
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Crea un ciclo como 2027 para cargar sus clases y controlar su visibilidad.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCycleModalOpen(false)}
                  className="p-2 rounded-xl sbl-card-inner text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitCreateCycle} className="p-6 space-y-4 overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Año *
                    </label>
                    <input
                      type="number"
                      min={2020}
                      max={2100}
                      required
                      value={newCycleYear}
                      onChange={(e) => {
                        setNewCycleYear(e.target.value);
                        if (!newCycleLabel || /^Ciclo \d{4}$/.test(newCycleLabel.trim())) {
                          setNewCycleLabel(`Ciclo ${e.target.value}`);
                        }
                      }}
                      className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-sm font-black outline-none sbl-tabular sbl-focus-ring"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Etiqueta visible
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={newCycleLabel}
                      onChange={(e) => setNewCycleLabel(e.target.value)}
                      placeholder="Ej: Ciclo 2027"
                      className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-sm font-bold outline-none sbl-focus-ring"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Contenido inicial del nuevo año
                  </label>
                  <select
                    value={newCycleCopyMode}
                    onChange={(e) => setNewCycleCopyMode(e.target.value as 'empty' | 'structure_only' | 'with_urls')}
                    className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer sbl-focus-ring"
                  >
                    <option value="empty">Empezar vacío (agregar clases manualmente desde cero)</option>
                    <option value="structure_only">Copiar estructura de materias (sin enlaces YouTube)</option>
                    <option value="with_urls">Copiar materias con sus enlaces actuales</option>
                  </select>
                </div>

                {newCycleCopyMode !== 'empty' && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Copiar materias desde:
                    </label>
                    <select
                      value={newCycleCopyFrom}
                      onChange={(e) => setNewCycleCopyFrom(e.target.value)}
                      className="w-full px-3.5 py-2.5 sbl-input-glass rounded-xl text-xs font-bold outline-none cursor-pointer sbl-focus-ring"
                    >
                      <option value="base">Programa Base (2025 / 2026)</option>
                      {cycles.map((c) => (
                        <option key={c.year} value={String(c.year)}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={newCycleHideOthers}
                    onChange={(e) => setNewCycleHideOthers(e.target.checked)}
                    className="w-4 h-4 accent-amber-600 rounded mt-0.5 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-snug">
                    Ocultar todos los años anteriores a los alumnos (dejar visible solo este nuevo ciclo)
                  </span>
                </label>

                <div className="pt-4 border-t border-slate-200/70 dark:border-white/10 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCycleModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isCreatingCycle}
                    className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isCreatingCycle ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Calendar className="w-4 h-4" />}
                    <span>Crear Año {newCycleYear}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default AdminPlaylistsManager;
