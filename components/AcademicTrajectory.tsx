import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { UserProfile, Grade, CurriculumModule, StudentModuleProgress, StudentModuleStatus } from '../types';
import { getDeduplicatedGrades } from '../services/gradeService';
import { CURRICULUM } from '../constants';
import { supabase } from '../supabase';
import { 
  GraduationCap, 
  Calendar, 
  RotateCcw, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  FileText, 
  Award, 
  Layers, 
  Edit3, 
  Save, 
  X, 
  Info,
  Check,
  BookOpen,
  DollarSign,
  UserCheck
} from 'lucide-react';

interface AcademicTrajectoryProps {
  student: UserProfile;
  grades?: Grade[];
  isEditable?: boolean; // True for teachers/admins
  onProfileUpdated?: (updatedStudent: UserProfile) => void;
  onOpenAdminEdit?: (student: UserProfile) => void;
}

const NOMINAL_YEARS = [
  { year: 1, name: '1° Año: Estudios Bíblicos' },
  { year: 2, name: '2° Año: Estudios Bíblicos' },
  { year: 3, name: '3° Año: Estudios Teológicos' },
  { year: 4, name: '4° Año: Estudios Teológicos' },
  { year: 5, name: '5° Año: Bachiller en Biblia y Teología' },
  { year: 6, name: '6° Año: Bachiller en Biblia y Teología' },
];

const STATUS_CONFIG: Record<StudentModuleStatus, { label: string; badgeClass: string; bgCardClass: string; borderClass: string; icon: any }> = {
  passed: {
    label: 'Aprobado',
    badgeClass: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
    bgCardClass: 'bg-emerald-500/8 dark:bg-emerald-500/12 backdrop-blur-md',
    borderClass: 'border-emerald-500/30',
    icon: CheckCircle2
  },
  enrolled: {
    label: 'Cursando',
    badgeClass: 'bg-cyan-500/15 text-sky-800 dark:text-cyan-300 border-cyan-500/30',
    bgCardClass: 'bg-cyan-500/8 dark:bg-cyan-500/12 backdrop-blur-md',
    borderClass: 'border-cyan-500/35',
    icon: BookOpen
  },
  pending: {
    label: 'Pendiente',
    badgeClass: 'sbl-glass-subtle text-slate-600 dark:text-slate-300 border-slate-300/60 dark:border-white/10',
    bgCardClass: 'sbl-card-inner',
    borderClass: '',
    icon: Clock
  },
  failed: {
    label: 'Reprobado',
    badgeClass: 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/30',
    bgCardClass: 'bg-rose-500/8 dark:bg-rose-500/12 backdrop-blur-md',
    borderClass: 'border-rose-500/30',
    icon: AlertCircle
  },
  validated: {
    label: 'Convalidado',
    badgeClass: 'bg-violet-500/15 text-violet-800 dark:text-violet-300 border-violet-500/30',
    bgCardClass: 'bg-violet-500/8 dark:bg-violet-500/12 backdrop-blur-md',
    borderClass: 'border-violet-500/30',
    icon: Award
  },
  exempted: {
    label: 'Eximido',
    badgeClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
    bgCardClass: 'bg-amber-500/8 dark:bg-amber-500/12 backdrop-blur-md',
    borderClass: 'border-amber-500/30',
    icon: Check
  }
};

const AcademicTrajectory: React.FC<AcademicTrajectoryProps> = ({
  student,
  grades = [],
  isEditable = false,
  onProfileUpdated,
  onOpenAdminEdit
}) => {
  const [modules, setModules] = useState<CurriculumModule[]>([]);
  const [progressList, setProgressList] = useState<StudentModuleProgress[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditingHeader, setIsEditingHeader] = useState(false);
  const [isSavingHeader, setIsSavingHeader] = useState(false);
  const [selectedModuleForEdit, setSelectedModuleForEdit] = useState<{
    module: CurriculumModule;
    progress?: StudentModuleProgress;
  } | null>(null);
  const [isSavingProgress, setIsSavingProgress] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [schemaReady, setSchemaReady] = useState(true);

  // Formulario de Cabecera Académica
  const [headerForm, setHeaderForm] = useState({
    admission_year: student.admission_year || '',
    admission_date: student.admission_date || '',
    billing_start_date: student.billing_start_date || '',
    billing_end_date: student.billing_end_date || '',
    current_group_level: student.current_group_level || student.year_level || 4,
    curriculum_round: student.curriculum_round || 1,
    academic_status: student.academic_status || 'active',
    curriculum_plan_version: student.curriculum_plan_version || 'PLAN_6_YEARS',
    academic_notes: student.academic_notes || ''
  });

  // Formulario de edición de módulo
  const [moduleEditForm, setModuleEditForm] = useState<{
    status: StudentModuleStatus;
    grade: string;
    academic_cycle: string;
    attendance_percentage: string;
    completed_at: string;
    notes: string;
  }>({
    status: 'pending',
    grade: '',
    academic_cycle: '',
    attendance_percentage: '',
    completed_at: '',
    notes: ''
  });

  // Normalizador de cadenas para matching con grades
  const normalize = (str: string) => {
    return str
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/\(.*\)/g, "")
      .replace(/[°º]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  };

  // Cargar módulos del catálogo y progreso
  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      // 1. Obtener catálogo desde DB
      const { data: dbModules, error: modError } = await supabase
        .from('curriculum_modules')
        .select('*')
        .order('nominal_year', { ascending: true })
        .order('module_order', { ascending: true });

      let allModules: CurriculumModule[] = [];
      if (!modError && dbModules && dbModules.length > 0) {
        allModules = dbModules;
        setSchemaReady(true);
      } else {
        if (modError?.message?.includes('relation') || modError?.message?.includes('does not exist') || modError?.code === '42P01') {
          setSchemaReady(false);
        }
        // Fallback a CURRICULUM constante estructurado
        let orderCountByYear: Record<number, number> = {};
        allModules = CURRICULUM.map((c) => {
          const year = c.year;
          orderCountByYear[year] = (orderCountByYear[year] || 0) + 1;
          return {
            id: `static-${year}-${orderCountByYear[year]}`,
            code: `Y${year}-M${orderCountByYear[year]}`,
            name: c.name,
            nominal_year: year,
            module_order: orderCountByYear[year],
            active: true
          };
        });
      }
      setModules(allModules);

      // 2. Obtener progreso registrado
      const { data: progressData, error: progError } = await supabase
        .from('student_module_progress')
        .select('*')
        .eq('user_id', student.id);

      if (!progError && progressData) {
        setProgressList(progressData);
      }
    } catch (err) {
      console.error("Error cargando trayectoria académica:", err);
    } finally {
      setIsLoading(false);
    }
  }, [student.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Sincronizar formulario de cabecera si cambia el alumno
  useEffect(() => {
    setHeaderForm({
      admission_year: student.admission_year || '',
      admission_date: student.admission_date || '',
      billing_start_date: student.billing_start_date || '',
      billing_end_date: student.billing_end_date || '',
      current_group_level: student.current_group_level || student.year_level || 4,
      curriculum_round: student.curriculum_round || 1,
      academic_status: student.academic_status || 'active',
      curriculum_plan_version: student.curriculum_plan_version || 'PLAN_6_YEARS',
      academic_notes: student.academic_notes || ''
    });
  }, [student]);

  // Combinar módulos con progreso guardado o inferido
  const combinedModules = useMemo(() => {
    const groupLevel = student.current_group_level || student.year_level || 4;
    const isRound1 = (student.curriculum_round || 1) === 1;
    const deduplicatedGrades = getDeduplicatedGrades(grades);

    return modules.map(m => {
      // 1. Buscar si hay progreso guardado explícito
      const saved = progressList.find(p => p.module_id === m.id || (p.module?.code === m.code));
      if (saved) {
        return {
          module: m,
          progress: saved,
          effectiveStatus: saved.status,
          grade: saved.grade,
          isPendingSecondRound: isRound1 && m.nominal_year < groupLevel && saved.status === 'pending'
        };
      }

      // 2. Si no hay progreso explícito, buscar coincidencia en tabla de calificaciones histórica
      const mNorm = normalize(m.name);
      const gradeMatch = deduplicatedGrades.find(g => {
        const gNorm = normalize(g.subject);
        const mIsII = /\b(ii|2)\b/.test(mNorm);
        const gIsII = /\b(ii|2)\b/.test(gNorm);
        if (mIsII !== gIsII) return false;
        return gNorm === mNorm || gNorm.includes(mNorm) || mNorm.includes(gNorm);
      });

      if (gradeMatch) {
        const isApproved = gradeMatch.grade >= 4.0;
        return {
          module: m,
          progress: {
            user_id: student.id,
            module_id: m.id,
            status: isApproved ? ('passed' as StudentModuleStatus) : ('failed' as StudentModuleStatus),
            grade: gradeMatch.grade,
            academic_cycle: new Date(gradeMatch.date).getFullYear()
          },
          effectiveStatus: isApproved ? ('passed' as StudentModuleStatus) : ('failed' as StudentModuleStatus),
          grade: gradeMatch.grade,
          isPendingSecondRound: false
        };
      }

      // 3. Estado predeterminado basado en grupo actual y ronda
      let inferredStatus: StudentModuleStatus = 'pending';
      const isCurrentGroup = m.nominal_year === groupLevel;
      const isPendingSecondRound = isRound1 && m.nominal_year < groupLevel;

      if (isCurrentGroup && m.module_order === 1 && student.academic_status !== 'suspended' && student.academic_status !== 'withdrawn') {
        inferredStatus = 'enrolled';
      }

      return {
        module: m,
        progress: undefined,
        effectiveStatus: inferredStatus,
        grade: null,
        isPendingSecondRound
      };
    });
  }, [modules, progressList, grades, student]);

  // Estadísticas de trayectoria
  const stats = useMemo(() => {
    const total = combinedModules.length || 24;
    const passed = combinedModules.filter(m => m.effectiveStatus === 'passed' || m.effectiveStatus === 'validated' || m.effectiveStatus === 'exempted').length;
    const enrolled = combinedModules.filter(m => m.effectiveStatus === 'enrolled').length;
    const failed = combinedModules.filter(m => m.effectiveStatus === 'failed').length;
    const pendingSecondRound = combinedModules.filter(m => m.isPendingSecondRound).length;
    const percentage = Math.round((passed / total) * 100) || 0;

    return {
      total,
      passed,
      enrolled,
      failed,
      pendingSecondRound,
      percentage
    };
  }, [combinedModules]);

  // Manejo de cambio de estado académico para sugerir billing_end_date
  const handleAcademicStatusChange = (newStatus: 'active' | 'suspended' | 'withdrawn' | 'graduated') => {
    const prevStatus = headerForm.academic_status;
    let nextBillingEndDate = headerForm.billing_end_date;

    // Si pasa de activo a suspendido o retirado y no tenía fecha de término, sugerir fecha actual
    if (prevStatus === 'active' && (newStatus === 'suspended' || newStatus === 'withdrawn') && !nextBillingEndDate) {
      nextBillingEndDate = new Date().toISOString().split('T')[0];
    }

    setHeaderForm(prev => ({
      ...prev,
      academic_status: newStatus,
      billing_end_date: nextBillingEndDate
    }));
  };

  // Guardar datos de cabecera
  const handleSaveHeader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditable) return;
    setIsSavingHeader(true);
    setFeedbackMessage(null);

    // Validación de fechas de cobro
    if (headerForm.billing_start_date && headerForm.billing_end_date) {
      if (headerForm.billing_end_date < headerForm.billing_start_date) {
        setIsSavingHeader(false);
        setFeedbackMessage({
          type: 'error',
          text: 'La fecha de cese de cobros no puede ser anterior a la fecha de inicio de cobros. Por favor, verifica las fechas.'
        });
        return;
      }
    }

    try {
      const updates: Record<string, any> = {
        admission_year: headerForm.admission_year ? parseInt(headerForm.admission_year.toString(), 10) : null,
        admission_date: headerForm.admission_date || null,
        billing_start_date: headerForm.billing_start_date || null,
        billing_end_date: headerForm.billing_end_date || null,
        current_group_level: parseInt(headerForm.current_group_level.toString(), 10),
        curriculum_round: parseInt(headerForm.curriculum_round.toString(), 10),
        academic_status: headerForm.academic_status as any,
        curriculum_plan_version: headerForm.curriculum_plan_version,
        academic_notes: headerForm.academic_notes || null,
        year_level: parseInt(headerForm.current_group_level.toString(), 10), // sincronizar compatibilidad
        updated_at: new Date().toISOString()
      };

      const candidate = { ...updates };
      let lastError: any = null;
      let strippedAny = false;

      for (let attempt = 0; attempt < 12; attempt++) {
        const { error } = await supabase
          .from('profiles')
          .update(candidate)
          .eq('id', student.id);

        if (!error) {
          lastError = null;
          break;
        }
        lastError = error;
        const msg = String(error.message || '');
        const code = String((error as any).code || '');
        const isMissingCol =
          code === 'PGRST204' ||
          code === '42703' ||
          msg.toLowerCase().includes('column') ||
          msg.toLowerCase().includes('schema cache');

        if (!isMissingCol) break;

        const match =
          msg.match(/Could not find the '([a-zA-Z0-9_]+)' column/i) ||
          msg.match(/column\s+"?([a-zA-Z0-9_]+)"?/i);
        if (match?.[1] && match[1] in candidate) {
          delete candidate[match[1]];
          strippedAny = true;
          continue;
        }
        break;
      }

      if (lastError) throw lastError;

      const updatedStudent: UserProfile = {
        ...student,
        ...candidate
      };

      if (onProfileUpdated) {
        onProfileUpdated(updatedStudent);
      }

      setIsEditingHeader(false);
      setFeedbackMessage({
        type: 'success',
        text: strippedAny
          ? 'Datos básicos actualizados (ejecuta la migración pendiente en Supabase para habilitar todas las fechas de trayectoria).'
          : 'Trayectoria académica del estudiante actualizada exitosamente.'
      });
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || 'Error al actualizar trayectoria.' });
    } finally {
      setIsSavingHeader(false);
    }
  };

  // Abrir modal de edición de módulo
  const handleOpenEditModule = (item: typeof combinedModules[0]) => {
    if (!isEditable) return;
    setSelectedModuleForEdit({
      module: item.module,
      progress: item.progress
    });
    setModuleEditForm({
      status: item.effectiveStatus,
      grade: item.grade !== null && item.grade !== undefined ? item.grade.toString() : '',
      academic_cycle: item.progress?.academic_cycle ? item.progress.academic_cycle.toString() : new Date().getFullYear().toString(),
      attendance_percentage: item.progress?.attendance_percentage ? item.progress.attendance_percentage.toString() : '',
      completed_at: item.progress?.completed_at || '',
      notes: item.progress?.notes || ''
    });
  };

  // Guardar estado del módulo
  const handleSaveModuleProgress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedModuleForEdit || !isEditable) return;
    setIsSavingProgress(true);

    try {
      if (!schemaReady) {
        throw new Error("Configuración académica pendiente en Supabase. Por favor ejecute la migración.");
      }

      const parsedGrade = moduleEditForm.grade ? parseFloat(moduleEditForm.grade) : null;
      const parsedCycle = moduleEditForm.academic_cycle ? parseInt(moduleEditForm.academic_cycle, 10) : null;
      const parsedAttendance = moduleEditForm.attendance_percentage ? parseFloat(moduleEditForm.attendance_percentage) : null;

      // Upsert a la tabla student_module_progress
      const payload: any = {
        user_id: student.id,
        module_id: selectedModuleForEdit.module.id.startsWith('static-') ? null : selectedModuleForEdit.module.id,
        status: moduleEditForm.status,
        academic_cycle: parsedCycle,
        grade: parsedGrade,
        attendance_percentage: parsedAttendance,
        completed_at: moduleEditForm.completed_at || (moduleEditForm.status === 'passed' ? new Date().toISOString().split('T')[0] : null),
        notes: moduleEditForm.notes || null,
        updated_at: new Date().toISOString()
      };

      // Si el id es estático (por falta de DB seed inicial), buscar o crear el módulo en DB
      if (selectedModuleForEdit.module.id.startsWith('static-')) {
        const { data: dbMod } = await supabase
          .from('curriculum_modules')
          .select('id')
          .eq('code', selectedModuleForEdit.module.code)
          .single();

        if (dbMod) {
          payload.module_id = dbMod.id;
        }
      }

      if (payload.module_id) {
        const { error } = await supabase
          .from('student_module_progress')
          .upsert(payload, { onConflict: 'user_id,module_id' });

        if (error) throw error;
      } else {
        throw new Error("Módulo no encontrado en la base de datos.");
      }

      setSelectedModuleForEdit(null);
      await loadData();
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || "Error al guardar progreso." });
    } finally {
      setIsSavingProgress(false);
    }
  };

  const groupLevel = student.current_group_level || student.year_level || 4;
  const isRound1 = (student.curriculum_round || 1) === 1;
  const hasPendingEarlierYears = isRound1 && groupLevel > 1;

  return (
    <div className="space-y-6 animate-fade-in text-slate-800 dark:text-slate-100 pb-6">
      {/* Notificación Feedback */}
      {!schemaReady && (
        <div 
          role="status"
          className="p-4 rounded-2xl flex items-start gap-3 text-sm font-bold border bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/80 mb-4"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <p>
            <strong>Configuración académica pendiente en Supabase.</strong><br/>
            Las funcionalidades de edición y guardado están deshabilitadas hasta que se ejecute la migración de las tablas correspondientes.
          </p>
        </div>
      )}

      {feedbackMessage && (
        <div 
          role="alert"
          aria-live="polite"
          className={`p-4 rounded-2xl flex items-center justify-between gap-3 text-xs font-bold border animate-scale-up ${
            feedbackMessage.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/80'
              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/80'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedbackMessage.type === 'success' ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <AlertCircle className="w-5 h-5 text-rose-600" />}
            <span>{feedbackMessage.text}</span>
          </div>
          <button 
            type="button" 
            onClick={() => setFeedbackMessage(null)}
            className="p-1 hover:opacity-75"
            aria-label="Cerrar mensaje"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Cabecera Principal y Métricas */}
      <div className="sbl-panel rounded-3xl p-6 sm:p-8 relative overflow-hidden">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
          <div className="space-y-1.5 max-w-xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] text-sky-700 dark:text-cyan-300">
                Gestión de Carrera
              </span>
              <span className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-black uppercase tracking-wider ${
                student.academic_status === 'suspended' ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30' :
                student.academic_status === 'withdrawn' ? 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/30' :
                student.academic_status === 'graduated' ? 'bg-violet-500/15 text-violet-800 dark:text-violet-300 border-violet-500/30' :
                'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
              }`}>
                {student.academic_status === 'suspended' ? 'Suspendido' :
                 student.academic_status === 'withdrawn' ? 'Retirado' :
                 student.academic_status === 'graduated' ? 'Graduado' : 'Alumno Activo'}
              </span>
            </div>
            <h3 className="text-2xl sm:text-3xl font-black sbl-section-heading tracking-tight">
              Trayectoria Académica
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium">
              Control curricular individual, registro de avance y seguimiento de materias para primera y segunda vuelta.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-start lg:justify-end">
            <div className="flex items-center gap-4 sbl-card-inner p-3.5 sm:p-4 rounded-2xl">
              <div className="text-right">
                <p className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Avance del Plan</p>
                <p className="text-2xl sm:text-3xl font-black text-[#0a3352] dark:text-[#fad02c] sbl-tabular">{stats.percentage}%</p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-cyan-500/12 dark:bg-[#fad02c]/15 text-sky-700 dark:text-[#fad02c] border border-cyan-500/20 dark:border-[#fad02c]/25 flex items-center justify-center">
                <GraduationCap className="w-6 h-6" />
              </div>
            </div>

            {isEditable && schemaReady && !isEditingHeader && (
              <button
                type="button"
                onClick={() => {
                  if (onOpenAdminEdit) {
                    onOpenAdminEdit(student);
                  } else {
                    setIsEditingHeader(true);
                  }
                }}
                className="px-4 py-3 rounded-2xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-xs font-black shadow-md hover:bg-[#0d4168] dark:hover:bg-[#ffe066] active:scale-95 transition-all flex items-center gap-2 cursor-pointer sbl-focus-ring"
              >
                <Edit3 className="w-4 h-4" />
                <span>Configurar Ficha</span>
              </button>
            )}
          </div>
        </div>

        {/* Formulario de Edición de Cabecera */}
        {isEditingHeader && (
          <form onSubmit={handleSaveHeader} className="mt-6 pt-6 border-t border-slate-200/70 dark:border-white/10 space-y-4 animate-scale-up">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-black text-sky-700 dark:text-[#fad02c] uppercase tracking-wider flex items-center gap-2">
                <UserCheck className="w-4 h-4" />
                <span>Edición de Parámetros de Trayectoria</span>
              </h4>
              <button
                type="button"
                onClick={() => setIsEditingHeader(false)}
                className="p-1.5 rounded-full sbl-card-inner text-slate-500 hover:text-rose-500 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Año de Ingreso</label>
                <input
                  type="number"
                  min="2018"
                  max="2035"
                  value={headerForm.admission_year}
                  onChange={(e) => setHeaderForm({ ...headerForm, admission_year: e.target.value ? parseInt(e.target.value) : '' })}
                  className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring sbl-tabular"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Fecha Exacta Ingreso</label>
                <input
                  type="date"
                  value={headerForm.admission_date}
                  onChange={(e) => setHeaderForm({ ...headerForm, admission_date: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring sbl-tabular"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Inicio de Cobros</label>
                <input
                  type="date"
                  value={headerForm.billing_start_date}
                  onChange={(e) => setHeaderForm({ ...headerForm, billing_start_date: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring sbl-tabular"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Cese de Cobros</label>
                <input
                  type="date"
                  value={headerForm.billing_end_date}
                  onChange={(e) => setHeaderForm({ ...headerForm, billing_end_date: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring sbl-tabular"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Grupo Actual (Año)</label>
                <select
                  value={headerForm.current_group_level}
                  onChange={(e) => setHeaderForm({ ...headerForm, current_group_level: parseInt(e.target.value) })}
                  className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring cursor-pointer"
                >
                  <option value={1}>1° Año</option>
                  <option value={2}>2° Año</option>
                  <option value={3}>3° Año</option>
                  <option value={4}>4° Año</option>
                  <option value={5}>5° Año</option>
                  <option value={6}>6° Año</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Ronda Curricular</label>
                <select
                  value={headerForm.curriculum_round}
                  onChange={(e) => setHeaderForm({ ...headerForm, curriculum_round: parseInt(e.target.value) })}
                  className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring cursor-pointer"
                >
                  <option value={1}>1ª Vuelta (Módulos activos)</option>
                  <option value={2}>2ª Vuelta (Recuperación pendientes)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Estado Académico</label>
                <select
                  value={headerForm.academic_status}
                  onChange={(e) => handleAcademicStatusChange(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring cursor-pointer"
                >
                  <option value="active">Activo</option>
                  <option value="suspended">Suspendido</option>
                  <option value="withdrawn">Retirado</option>
                  <option value="graduated">Graduado</option>
                </select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Versión Plan</label>
                <input
                  type="text"
                  value={headerForm.curriculum_plan_version}
                  onChange={(e) => setHeaderForm({ ...headerForm, curriculum_plan_version: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Observaciones Académicas / Notas de Secretaría</label>
              <textarea
                rows={2}
                value={headerForm.academic_notes}
                onChange={(e) => setHeaderForm({ ...headerForm, academic_notes: e.target.value })}
                placeholder="Ej: Ingresó directo al ciclo de 4° Año en 2026. Pendiente cursar 1° a 3° en 2ª vuelta..."
                className="w-full px-3.5 py-2.5 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsEditingHeader(false)}
                className="px-4 py-2.5 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-cyan-500/40 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingHeader}
                className="px-5 py-2.5 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-xs font-black shadow-md hover:bg-[#0d4168] dark:hover:bg-[#ffe066] disabled:opacity-50 flex items-center gap-2 cursor-pointer sbl-focus-ring"
              >
                {isSavingHeader ? <i className="fa-solid fa-circle-notch animate-spin"></i> : <Save className="w-4 h-4" />}
                <span>Guardar Cambios</span>
              </button>
            </div>
          </form>
        )}

        {/* Tarjetas de Resumen de Ficha */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3 mt-6 pt-6 border-t border-slate-200/70 dark:border-white/10 text-xs">
          <div className="p-3 rounded-2xl sbl-card-inner">
            <p className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400">Año de Ingreso</p>
            <p className="text-sm font-black text-slate-900 dark:text-white mt-0.5 flex items-center gap-1.5 sbl-tabular">
              <Calendar className="w-3.5 h-3.5 text-amber-500 dark:text-[#fad02c]" />
              {student.admission_year || 'Por completar'}
            </p>
          </div>

          <div className="p-3 rounded-2xl sbl-card-inner">
            <p className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400">Inicio Cobros</p>
            <p className="text-sm font-black text-slate-900 dark:text-white mt-0.5 flex items-center gap-1.5 sbl-tabular">
              <DollarSign className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              {student.billing_start_date ? student.billing_start_date : 'Por completar'}
            </p>
          </div>

          <div className="p-3 rounded-2xl sbl-card-inner">
            <p className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400">Cese Cobros</p>
            <p className="text-sm font-black text-slate-900 dark:text-white mt-0.5 flex items-center gap-1.5 truncate sbl-tabular">
              <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
              <span className="truncate">{student.billing_end_date ? student.billing_end_date : 'Sin cese'}</span>
            </p>
          </div>

          <div className="p-3 rounded-2xl sbl-card-inner">
            <p className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400">Grupo Actual</p>
            <p className="text-sm font-black text-sky-700 dark:text-[#fad02c] mt-0.5 flex items-center gap-1.5 sbl-tabular">
              <Layers className="w-3.5 h-3.5" />
              {groupLevel}° Año
            </p>
          </div>

          <div className="p-3 rounded-2xl sbl-card-inner">
            <p className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400">Ronda Curricular</p>
            <p className="text-sm font-black text-slate-900 dark:text-white mt-0.5 flex items-center gap-1.5 sbl-tabular">
              <RotateCcw className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              {student.curriculum_round === 2 ? '2ª Vuelta' : '1ª Vuelta'}
            </p>
          </div>

          <div className="p-3 rounded-2xl sbl-card-inner">
            <p className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400">Aprobados / Total</p>
            <p className="text-sm font-black text-emerald-700 dark:text-emerald-400 mt-0.5 flex items-center gap-1.5 sbl-tabular">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {stats.passed} / {stats.total}
            </p>
          </div>

          <div className="p-3 rounded-2xl sbl-card-inner">
            <p className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400">Pendientes 2ª Vuelta</p>
            <p className="text-sm font-black text-amber-700 dark:text-amber-400 mt-0.5 flex items-center gap-1.5 sbl-tabular">
              <Clock className="w-3.5 h-3.5" />
              {stats.pendingSecondRound} Módulos
            </p>
          </div>
        </div>

        {/* Notas Académicas Si Existen */}
        {student.academic_notes && (
          <div className="mt-4 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
            <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold uppercase text-[10px] tracking-wider text-amber-800 dark:text-amber-300">Observación de Secretaría</p>
              <p className="font-medium mt-0.5">{student.academic_notes}</p>
            </div>
          </div>
        )}
      </div>

      {/* Banner Informativo de Lógica de Rotación y Segunda Vuelta */}
      {hasPendingEarlierYears && (
        <div className="sbl-panel p-5 rounded-3xl border-cyan-500/25 bg-cyan-500/8 dark:bg-cyan-500/10 flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="w-10 h-10 rounded-2xl bg-cyan-500/15 text-sky-700 dark:text-cyan-300 border border-cyan-500/25 flex items-center justify-center shrink-0">
            <RotateCcw className="w-5 h-5" />
          </div>
          <div className="space-y-0.5 text-xs">
            <h4 className="font-black text-slate-900 dark:text-white text-sm">
              Régimen de Rotación Docente (Grupo Actual: {groupLevel}° Año)
            </h4>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
              El alumno ingresó e interactúa directamente en el grupo activo de <strong>{groupLevel}° Año</strong>. Las materias nominales de los años anteriores permanecen marcadas como <strong>Pendientes para 2ª Vuelta</strong> y no son cobradas retroactivamente ni limitan su participación en las clases actuales.
            </p>
          </div>
        </div>
      )}

      {/* Malla Curricular Desglosada por Años Nominales */}
      <div className="space-y-6">
        {NOMINAL_YEARS.map(nominal => {
          const yearModules = combinedModules.filter(m => m.module.nominal_year === nominal.year);
          const isCurrentActiveYear = nominal.year === groupLevel;
          const isPriorYear = nominal.year < groupLevel && isRound1;

          return (
            <div 
              key={nominal.year}
              className={`sbl-panel rounded-3xl p-5 sm:p-7 transition-all ${
                isCurrentActiveYear 
                  ? 'border-cyan-500/45 ring-2 ring-cyan-500/15 dark:border-[#fad02c]/45 dark:ring-[#fad02c]/15' 
                  : ''
              }`}
            >
              {/* Encabezado del Año */}
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-4 pb-3 border-b border-slate-200/70 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black sbl-tabular shadow-xs ${
                    isCurrentActiveYear 
                      ? 'bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423]' 
                      : 'sbl-glass-subtle text-slate-700 dark:text-slate-300'
                  }`}>
                    {nominal.year}
                  </div>
                  <div>
                    <h4 className="text-base font-black text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                      <span>{nominal.name}</span>
                      {isCurrentActiveYear && (
                        <span className="px-2.5 py-0.5 rounded-lg border border-cyan-500/30 dark:border-[#fad02c]/30 text-[10px] font-black uppercase bg-cyan-500/15 dark:bg-[#fad02c]/20 text-sky-800 dark:text-[#fad02c]">
                          Grupo Actual
                        </span>
                      )}
                    </h4>
                  </div>
                </div>

                {isPriorYear && (
                  <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300 bg-amber-500/12 px-3 py-1 rounded-xl border border-amber-500/25">
                    Pendiente para 2ª Vuelta
                  </span>
                )}
              </div>

              {/* Grid de los 4 módulos del año */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {yearModules.map(item => {
                  const cfg = STATUS_CONFIG[item.effectiveStatus] || STATUS_CONFIG.pending;
                  const Icon = cfg.icon;

                  return (
                    <div
                      key={item.module.code}
                      onClick={() => isEditable && schemaReady && handleOpenEditModule(item)}
                      className={`p-4 rounded-2xl border transition-all flex flex-col justify-between min-h-[120px] shadow-2xs relative ${
                        cfg.bgCardClass
                      } ${cfg.borderClass} ${
                        isEditable ? 'cursor-pointer hover:scale-[1.02] hover:shadow-md' : ''
                      }`}
                    >
                      <div>
                        <div className="flex justify-between items-start gap-2 mb-2">
                          <span className="text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest sbl-tabular">
                            {item.module.code}
                          </span>
                          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border flex items-center gap-1 ${cfg.badgeClass}`}>
                            <Icon className="w-3 h-3" />
                            <span>{cfg.label}</span>
                          </span>
                        </div>
                        <h5 className="font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                          {item.module.name}
                        </h5>
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-slate-200/60 dark:border-white/10 flex items-center justify-between text-xs">
                        {item.grade !== null && item.grade !== undefined ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase">Nota:</span>
                            <span className={`px-1.5 py-0.5 rounded-md font-black text-xs sbl-tabular ${
                              item.grade >= 4.0 ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                            }`}>
                              {item.grade.toFixed(1)}
                            </span>
                          </div>
                        ) : item.effectiveStatus === 'validated' ? (
                          <span className="text-[10px] text-violet-700 dark:text-violet-300 font-bold truncate max-w-[150px]" title={item.progress?.notes || 'Convalidado por Administración'}>
                            {item.progress?.notes ? item.progress.notes.replace('[CONVALIDACIÓN] ', '') : 'Convalidado'}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-600 dark:text-slate-400 font-medium italic">
                            {item.isPendingSecondRound ? 'Para 2ª Vuelta' : 'Sin calificar'}
                          </span>
                        )}

                        {isEditable && schemaReady && (
                          <span className="text-[10px] font-bold text-sky-700 dark:text-[#fad02c] hover:underline flex items-center gap-1">
                            <Edit3 className="w-3 h-3" />
                            Editar
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* MODAL DE EDICIÓN DE MÓDULO (Para Docentes y Administradores) */}
      {selectedModuleForEdit && (
        <div 
          className="fixed inset-0 z-[9999] bg-slate-950/75 dark:bg-[#020813]/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-module-edit-title"
        >
          <div className="sbl-glass-strong rounded-3xl shadow-2xl w-full max-w-lg p-6 sm:p-8 animate-scale-up">
            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#0a3352] dark:bg-[#fad02c] text-[#fad02c] dark:text-[#041423] flex items-center justify-center shadow-xs shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[10px] font-black text-sky-700 dark:text-cyan-300 uppercase tracking-widest sbl-tabular">{selectedModuleForEdit.module.code}</p>
                  <h4 id="modal-module-edit-title" className="text-lg font-black text-slate-900 dark:text-white">
                    {selectedModuleForEdit.module.name}
                  </h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedModuleForEdit(null)}
                aria-label="Cerrar modal de módulo"
                className="p-2 sbl-card-inner text-slate-500 hover:text-rose-500 dark:text-slate-300 rounded-full cursor-pointer sbl-focus-ring"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveModuleProgress} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Estado del Módulo</label>
                <select
                  value={moduleEditForm.status}
                  onChange={(e) => setModuleEditForm({ ...moduleEditForm, status: e.target.value as StudentModuleStatus })}
                  className="w-full px-4 py-3 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring cursor-pointer"
                >
                  <option value="pending">Pendiente</option>
                  <option value="enrolled">Cursando Actualmente</option>
                  <option value="passed">Aprobado</option>
                  <option value="failed">Reprobado</option>
                  <option value="validated">Convalidado</option>
                  <option value="exempted">Eximido</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Nota Final (1.0 - 7.0)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="1.0"
                    max="7.0"
                    placeholder="Ej: 6.5"
                    value={moduleEditForm.grade}
                    onChange={(e) => setModuleEditForm({ ...moduleEditForm, grade: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring sbl-tabular"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Ciclo / Año Cursado</label>
                  <input
                    type="number"
                    min="2018"
                    max="2035"
                    placeholder="Ej: 2026"
                    value={moduleEditForm.academic_cycle}
                    onChange={(e) => setModuleEditForm({ ...moduleEditForm, academic_cycle: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring sbl-tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Asistencia (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    placeholder="Ej: 85"
                    value={moduleEditForm.attendance_percentage}
                    onChange={(e) => setModuleEditForm({ ...moduleEditForm, attendance_percentage: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring sbl-tabular"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Fecha Aprobación</label>
                  <input
                    type="date"
                    value={moduleEditForm.completed_at}
                    onChange={(e) => setModuleEditForm({ ...moduleEditForm, completed_at: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring sbl-tabular"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase">Observación Docente</label>
                <textarea
                  rows={2}
                  placeholder="Comentarios adicionales o resolución de convalidación..."
                  value={moduleEditForm.notes}
                  onChange={(e) => setModuleEditForm({ ...moduleEditForm, notes: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl sbl-input-glass text-xs font-bold outline-none sbl-focus-ring"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setSelectedModuleForEdit(null)}
                  className="px-4 py-3 rounded-xl sbl-card-inner text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingProgress}
                  className="px-6 py-3 rounded-xl bg-[#0a3352] dark:bg-[#fad02c] text-white dark:text-[#041423] text-xs font-black shadow-md hover:bg-[#0d4168] dark:hover:bg-[#ffe066] disabled:opacity-50 flex items-center gap-2 cursor-pointer sbl-focus-ring"
                >
                  {isSavingProgress ? <i className="fa-solid fa-circle-notch animate-spin"></i> : <Check className="w-4 h-4" />}
                  <span>Guardar Estado</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AcademicTrajectory;
